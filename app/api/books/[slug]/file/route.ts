/* eslint-disable @typescript-eslint/no-explicit-any */
// Inline PDF delivery for the in-app reader.
//
// PERFORMANCE SHAPE. pdf.js reads a book in byte ranges, so this handler is hit
// many times for one book — it is a hot path, not a one-shot download. Two
// things follow, and both are load-bearing:
//
//   * The book row is read through a tagged cache, not a query per chunk.
//     It changes when an admin saves the book, and every book mutation already
//     revalidates the `books` tag.
//   * A ranged continuation of an already-authorized read is metered against
//     `fileRange`, not `fileRead`. Counting each 512 KB of one open document as
//     a fresh "file read" made a reader exceed their own limit, and get a 429,
//     partway through opening a large book.
//
// What is NOT cached or relaxed: the session check. `auth.getUser()` runs on
// every request, so revoking a session stops the next chunk.
//
// See docs/LARGE-PDF-PERFORMANCE-AUDIT.md for the measurements behind this.
import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { BOOK_ACCESS_TAG } from "@/lib/books/access-tag";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { blockedResponse } from "@/lib/security/blocked-response";
import { ratePolicy } from "@/lib/rate-limit-policy";
import { logSecurityEvent } from "@/lib/security-log";
import { requestSignals } from "@/lib/security/request-signals";
import { zimaFetch } from "@/lib/zima";
import { clientIp } from "@/lib/client-ip";
import { resolveBookAccess } from "@/lib/books/audience";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { getMembershipViewer } from "@/lib/institutional/membership-server";
import { placeholderPdfResponse } from "@/lib/dev/placeholder-pdf";
import { lockdownResponse } from "@/lib/security/lockdown";

// Legacy R2 client — kept for backward compat with bare-key records in the DB.
const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

function r2ObjectKey(fileUrl: string): string {
  if (!fileUrl.startsWith("https://")) return fileUrl;
  try {
    return new URL(fileUrl).pathname.replace(/^\//, "");
  } catch {
    return fileUrl;
  }
}

/**
 * The book's identity and file location, cached under the `books` tag.
 *
 * Only fields that decide *where the bytes are and whether they may be served*
 * — nothing user-specific ever enters this cache.
 */
const getBookFileRecord = unstable_cache(
  async (bookId: string) => {
    const supabase = createServiceClient();
    // file_access (0151) and audience_scope (0187) decide whether ANY route
    // may serve these bytes, and to whom, so they belong in the same cached
    // read as the location of the bytes — a second query would let the
    // policy and the URL come from different moments.
    //
    // Each fallback drops ONE column, and only when the database says that
    // column does not exist. A missing column is a certainty (no book can be
    // restricted by it); any other error is not, and falling back on it would
    // read a members-only or catalogue-only book as public on a bad moment.
    const SELECTS = [
      `title, file_access, audience_scope, book_files ( file_url, format )`,
      `title, file_access, book_files ( file_url, format )`,
      `title, book_files ( file_url, format )`,
    ];
    let data: any = null;
    let error: { code?: string; message?: string } | null = null;
    for (const select of SELECTS) {
      ({ data, error } = await supabase
        .from("books")
        .select(select)
        .eq("id", bookId)
        .eq("is_published", true)
        .maybeSingle());
      if (!error || !(error.code === "42703" || error.code === "PGRST204")) break;
    }
    if (error || !data) return null;
    const files = Array.isArray(data.book_files) ? data.book_files : [data.book_files];
    const pdfFile = files.find((f: any) => f?.format === "pdf") ?? files[0];
    return {
      title: data.title as string,
      fileAccess: (data as { file_access?: string | null }).file_access ?? null,
      audienceScope: (data as { audience_scope?: string | null }).audience_scope ?? null,
      fileUrl: (pdfFile?.file_url as string | undefined) ?? null,
    };
  },
  // v2 with audience_scope (0187): an entry cached before it carries no
  // audience, which reads as public — it must never be served for this shape.
  ["book-file-record-v2"],
  { revalidate: 3600, tags: ["books", BOOK_ACCESS_TAG] },
);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const locked = lockdownResponse("downloads", "/api/books/[slug]/file");
  if (locked) return locked;

  const { slug } = await params;
  const { searchParams } = new URL(request.url);
  const download = searchParams.get("download") === "1";

  // Any `?download=1` request is funnelled to the single authoritative gated
  // route, which enforces the per-book download policy (0131), counts the
  // download exactly once, and streams with `private, no-store`.
  //
  // This route used to answer `?download=1` itself with an `attachment`
  // disposition. That made it a second, ungated download path — the one the
  // search results linked at — so a book's download policy could be sidestepped
  // by a query parameter. Redirecting rather than re-implementing is what keeps
  // there being exactly one gate. The redirect happens BEFORE any database or
  // storage work, so the bypass costs nothing to refuse.
  if (download) {
    // A RELATIVE Location, deliberately.
    //
    // `new URL(path, request.url)` resolves against the origin the SERVER sees,
    // which behind the Cloudflare Tunnel is the container's own bind address —
    // it shipped `Location: https://0.0.0.0:3000/...`, which no browser can
    // follow. This is the rule in CLAUDE.md ("redirect origins are never taken
    // from the request") in its least obvious form.
    //
    // A relative reference is resolved by the CLIENT against the URL it
    // actually requested (RFC 7231 §7.1.2), so it needs no origin at all: it
    // lands on the canonical host for a public visitor, and on the LAN address
    // for someone debugging over http — which is also the host that holds
    // their session cookie. `NextResponse.redirect` requires an absolute URL,
    // so the header is set directly.
    return new NextResponse(null, {
      status: 307,
      headers: {
        Location: `/api/books/${encodeURIComponent(slug)}/download`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const ip = clientIp(request.headers);
  const rangeHeader = request.headers.get("range");

  // A ranged request continues a document the caller already opened; an
  // unranged one opens it. Different events, different ceilings, different
  // buckets — see ratePolicy("fileRange").
  const isRangeRequest = !!rangeHeader;
  const { limit, windowMs } = ratePolicy(isRangeRequest ? "fileRange" : "fileRead");
  const rl = await rateLimit(
    `${isRangeRequest ? "book-file-range" : "book-file"}:${ip}`,
    limit,
    windowMs,
    { client: { headers: request.headers, where: "/api/books/[slug]/file" } },
  );
  const blocked = blockedResponse(rl);
  if (blocked) return blocked;
  if (!rl.success) {
    logSecurityEvent({ type: "rate_limited", where: "/api/books/[slug]/file", ip, ...requestSignals(request.headers) });
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429 },
    );
  }

  const book = await getBookFileRecord(slug);
  if (!book) {
    return new NextResponse("Book not found", { status: 404 });
  }
  if (!book.fileUrl) {
    return new NextResponse("File not found", { status: 404 });
  }

  // ── The file policy, decided FIRST and for everyone (0151) ────────────────
  //
  // A catalogue-record-only book is one the library has chosen not to
  // distribute, usually because it cannot establish the right to. That is a
  // property of the BOOK, not of who is asking, so this sits ABOVE the
  // session check: a signed-in reader and an anonymous visitor get the same
  // answer, and the answer does not depend on session state.
  //
  // It is also above every storage call, so a restricted book costs no
  // request to Zima and its URL is never constructed on this path.
  //
  // 403 rather than 404: the landing page exists, answers 200 and is indexed,
  // so a 404 from a sibling route about the same resource would be a lie.
  // Enumeration is not a concern — the restriction is stated on that page.
  //
  // Resolved here for a NEUTRAL viewer: a members-only book is refused by
  // that too, but for a reason that depends on who is asking, so only the
  // FILE layer's refusal (no audience denial) answers before the session.
  const policy = resolveBookAccess({
    file_access: book.fileAccess,
    audience_scope: book.audienceScope,
    fileUrl: book.fileUrl,
  });
  if (!policy.canServeBytes && policy.audienceDenial === null) {
    return new NextResponse("This book is available as a catalogue record only.", {
      status: 403,
      headers: { "Cache-Control": "private, no-cache, no-store" },
    });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Both inline viewing and downloading require a signed-in reader, so access
  // to book PDFs is tied to a user (tracking). There is no crawler exception
  // (SEO decision P3-1, D12): it existed so Google Scholar could fetch a
  // book's citation_pdf_url, and books publish none since SEO Phase 3 — a
  // full text anyone may fetch is served at its own /…/fulltext.pdf URL, to
  // every visitor alike, and only when it is open access.
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  // ── The audience (0187), decided per request for THIS reader ─────────────
  //
  // On EVERY request, ranged or not, and before any storage call: the
  // membership is read fresh (never cached), so a member suspended between
  // two range requests is refused the second one. A members-only book is
  // never saved for offline reading (`?offline=1` is the Save offline
  // fetch), whoever asks — an offline copy outlives the membership that
  // admitted it.
  if (policy.membersOnly) {
    const enabled = institutionalAccessEnabled();
    const offline = searchParams.get("offline") === "1";
    const viewer = enabled && !offline ? await getMembershipViewer(user) : null;
    const access = viewer
      ? resolveBookAccess(
          { file_access: book.fileAccess, audience_scope: book.audienceScope, fileUrl: book.fileUrl },
          { viewer, enabled },
        )
      : policy;
    if (offline || !access.canServeBytes) {
      logSecurityEvent({ type: "download_blocked", where: "/api/books/[slug]/file", userId: user.id });
      return NextResponse.json(
        {
          error: "This book is available to PTEC members only.",
          reason: "members-only",
          denial: offline ? "offline_not_allowed" : access.audienceDenial,
        },
        { status: 403, headers: { "Cache-Control": "private, no-cache, no-store" } },
      );
    }
  }

  // ── Keeping a copy (Phase 6) ───────────────────────────────────────────────
  //
  // `?offline=1` is the Save offline fetch, and only a book that may be KEPT
  // answers it. A read-online-only book streams to the viewer but is not
  // saved: a saved copy is served cache-first by the service worker and
  // outlives the policy that allowed it. The detail page never offers the
  // button for one; this is the server saying the same thing to a request
  // made by hand. (Members-only was refused above; catalogue-only and no-file
  // never get this far.)
  if (searchParams.get("offline") === "1" && !policy.canSaveOffline) {
    logSecurityEvent({ type: "download_blocked", where: "/api/books/[slug]/file", userId: user.id });
    return NextResponse.json(
      { error: "This book can be read online only.", reason: "offline-not-allowed" },
      { status: 403, headers: { "Cache-Control": "private, no-cache, no-store" } },
    );
  }

  const fileUrl = book.fileUrl;
  const safeTitle = encodeURIComponent(`${book.title}.pdf`);
  // Always inline. `attachment` is the gated /download route's business now;
  // reinstating it here would recreate the bypass the redirect above closed.
  const disposition = `inline; filename="${safeTitle}"; filename*=UTF-8''${safeTitle}`;

  // NOTE — there used to be a @vercel/blob branch here for records whose
  // file_url pointed at *.blob.vercel-storage.com. It is gone with the move to
  // self-hosting: that SDK reads a Vercel-issued token this deployment no
  // longer holds, so it could only ever have failed at runtime. Public blob
  // URLs still work, because the generic HTTP proxy below handles them like
  // any other absolute URL; a private one 404s with the same message as any
  // other unreachable object. Book files live in Zima Storage now.

  // ── Zima CDN or any full HTTP(S) URL — fetch & proxy server-side ─
  if (fileUrl.startsWith("https://") || fileUrl.startsWith("http://")) {
    const upstream = await zimaFetch(fileUrl, rangeHeader);
    if (!upstream.ok && upstream.status !== 206) {
      return new NextResponse("File not found in storage", { status: 404 });
    }
    const headers = new Headers();
    headers.set("Content-Type", "application/pdf");
    headers.set("Content-Disposition", disposition);
    headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
    headers.set("Accept-Ranges", "bytes");
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);
    return new NextResponse(upstream.body, { headers, status: upstream.status });
  }

  // ── Legacy: bare R2 object key (private bucket) ────────────────
  //
  // R2 is the legacy fallback — Zima is primary — so a deployment can quite
  // reasonably hold no R2 credentials at all, and every local checkout leaves
  // those vars EMPTY. Presigning with an empty bucket throws
  // `No value provided for input HTTP label: Bucket` deep inside the AWS SDK,
  // and the throw escaped as an unhandled 500 with a stack trace: both an
  // unhelpful answer and a worse one than the truth, which is simply that this
  // route cannot produce the file. Everything below resolves to the same
  // honest 404 the Zima branch already returns for an object storage lacks.
  // (Mirrors the guard app/api/publications/[slug]/file/route.ts already had.)
  if (!process.env.R2_ACCOUNT_ID || !process.env.R2_BUCKET_NAME || !process.env.R2_ACCESS_KEY_ID) {
    // Development only, and only once real storage has been ruled out: serve a
    // labelled placeholder so the reader can be opened by hand against the
    // seeded book, whose file_url points at an object no local store holds.
    const placeholder = placeholderPdfResponse({
      title: book.title,
      rangeHeader,
      disposition,
      source: "books/file",
    });
    if (placeholder) return placeholder;
    console.warn(`[books/file] legacy R2 key "${fileUrl}" but R2 is not configured`);
    return new NextResponse("File not found in storage", { status: 404 });
  }

  const fetchHeaders: HeadersInit = {};
  if (rangeHeader) fetchHeaders["Range"] = rangeHeader;

  let r2Res: Response;
  try {
    const key = r2ObjectKey(fileUrl);
    const command = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
    });
    const presignedUrl = await getSignedUrl(s3, command, { expiresIn: 60 });
    r2Res = await fetch(presignedUrl, { headers: fetchHeaders });
  } catch (storageError) {
    console.error("[books/file] legacy R2 read failed:", storageError);
    return new NextResponse("File not found in storage", { status: 404 });
  }

  if (!r2Res.ok && r2Res.status !== 206) {
    return new NextResponse("File not found in storage", { status: 404 });
  }

  const headers = new Headers();
  headers.set("Content-Type", "application/pdf");
  headers.set("Content-Disposition", disposition);
  headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  headers.set("Accept-Ranges", "bytes");

  const contentLength = r2Res.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  const contentRange = r2Res.headers.get("content-range");
  if (contentRange) headers.set("Content-Range", contentRange);

  return new NextResponse(r2Res.body, { headers, status: r2Res.status });
}
