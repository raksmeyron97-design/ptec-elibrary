import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { installSeededReaderSession } from "./utils/auth";

/**
 * Institutional Book Access, Phase 6 — offline copies and the members-only
 * audience, end to end against a real local stack.
 *
 *   * A copy saved while a book could be kept is REMOVED the next time the
 *     offline library or the offline reader opens online, once the book may
 *     no longer be kept (members-only here).
 *   * A different account signing in on the device clears the previous
 *     reader's copies (the shared-device rule, now covered end to end).
 *   * `?offline=1` is refused for a members-only book, to a member too.
 *   * An active member reads a members-only book online; a non-member does
 *     not; suspending the member refuses their very next request.
 *
 * Writes to the database (a throwaway book, a membership status), so it
 * refuses to run against anything but a LOCAL stack. The member account,
 * its Workspace identity and its membership are seeded in supabase/seed.sql.
 * The member half needs the server to run with INSTITUTIONAL_ACCESS=on, which
 * playwright.config.ts sets for the e2e dev server.
 */

const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE.replace(/\/$/, ""));
const FLAG_ON = (process.env.INSTITUTIONAL_ACCESS ?? "on").trim().toLowerCase() === "on";

const MEMBER_ID = "66666666-6666-6666-6666-666666666666";
const STUDENT_ID = "44444444-4444-4444-4444-444444444444";
/** The seeded public book (supabase/seed.sql) — may be kept offline. */
const PUBLIC_BOOK = { id: "33333333-3333-4333-8333-333333333301", slug: "foundations-of-education", title: "Foundations of Education" };

const headers = {
  apikey: SERVICE,
  Authorization: `Bearer ${SERVICE}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
};
const rest = (path: string) => `${SUPABASE}/rest/v1/${path}`;

/** Put a book on the device exactly as a save would: bytes, then record. */
async function seedSavedCopy(page: Page, book: { id: string; slug: string; title: string }, ownerKey: string | null) {
  await page.evaluate(
    async ({ book, ownerKey }) => {
      const cache = await caches.open("offline-books");
      await cache.put(
        `/api/books/${book.id}/file?offline=1`,
        new Response(new Uint8Array(600).fill(37), {
          status: 200,
          headers: { "content-type": "application/pdf", "content-length": "600" },
        }),
      );
      const records = JSON.parse(localStorage.getItem("ptec_offline_books") ?? "[]");
      records.push({
        id: book.id,
        slug: book.slug,
        title: book.title,
        author: "",
        coverUrl: null,
        pdfUrl: `/api/books/${book.id}/file`,
        cachedPdfUrl: `/api/books/${book.id}/file?offline=1`,
        sizeBytes: 600,
        savedAt: Date.now(),
        ownerKey,
        version: 2,
      });
      localStorage.setItem("ptec_offline_books", JSON.stringify(records));
      if (ownerKey) localStorage.setItem("ptec_offline_owner", ownerKey);
    },
    { book, ownerKey },
  );
}

async function savedIds(page: Page) {
  return page.evaluate(async () => {
    const cache = await caches.open("offline-books");
    const keys = (await cache.keys()).map((r) => new URL(r.url).pathname.split("/")[3]);
    const records = JSON.parse(localStorage.getItem("ptec_offline_books") ?? "[]") as { id: string }[];
    return { cached: keys.sort(), recorded: records.map((r) => r.id).sort() };
  });
}

/**
 * Stand on a same-origin page that runs NO offline check, and empty the
 * device. Seeding while on /offline-books races that page's own check: on a
 * cold dev compile it can run after the seed and remove the copy before the
 * test has looked.
 */
async function openEmptyDevice(page: Page) {
  await page.goto("/robots.txt");
  await clearDevice(page);
}

async function clearDevice(page: Page) {
  await page.evaluate(async () => {
    localStorage.removeItem("ptec_offline_books");
    localStorage.removeItem("ptec_offline_owner");
    await caches.delete("offline-books");
    await caches.delete("book-covers");
  });
}

test.describe("institutional access — offline copies and members-only reading", () => {
  test.skip(!LOCAL || !SERVICE, "needs the LOCAL Supabase stack and its service key");
  test.describe.configure({ mode: "serial" });

  let book: { id: string; slug: string; title: string };

  test.beforeAll(async ({ request }) => {
    const suffix = Date.now().toString(36);
    const slug = `e2e-members-only-${suffix}`;
    const created = await request.post(rest("books"), {
      headers,
      data: {
        title: `E2E members-only ${suffix}`,
        slug,
        status: "published",
        is_published: true,
        language: "English",
        audience_scope: "ptec_members",
      },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const [{ id }] = (await created.json()) as { id: string }[];
    // A bare legacy key: no local store holds it, so the dev server answers
    // with its labelled placeholder PDF (lib/dev/placeholder-pdf.ts).
    const file = await request.post(rest("book_files"), {
      headers,
      data: { book_id: id, format: "pdf", file_url: `books/e2e/${slug}.pdf`, file_size_kb: 1 },
    });
    expect(file.ok(), await file.text()).toBe(true);
    book = { id, slug, title: `E2E members-only ${suffix}` };
  });

  test.afterAll(async ({ request }) => {
    if (!book) return;
    await request.patch(rest(`institutional_memberships?user_id=eq.${MEMBER_ID}`), {
      headers,
      data: { status: "active" },
    });
    await request.delete(rest(`book_files?book_id=eq.${book.id}`), { headers });
    await request.delete(rest(`books?id=eq.${book.id}`), { headers });
    await request.delete(rest(`retired_url_queue?path=eq.${encodeURIComponent(`/books/${book.slug}`)}`), { headers });
  });

  test("the offline library removes a copy the book may no longer keep, and keeps the rest", async ({ page }) => {
    await openEmptyDevice(page);
    await seedSavedCopy(page, PUBLIC_BOOK, null);
    await seedSavedCopy(page, book, null);

    await page.goto("/offline-books");

    await expect(page.getByRole("status").filter({ hasText: /can no longer be kept offline/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: PUBLIC_BOOK.title })).toBeVisible();
    await expect(page.getByRole("heading", { name: book.title })).toHaveCount(0);
    // Bytes AND record, not just the row on screen.
    await expect.poll(() => savedIds(page)).toEqual({ cached: [PUBLIC_BOOK.id], recorded: [PUBLIC_BOOK.id] });
  });

  test("the offline reader removes a revoked copy instead of opening it", async ({ page }) => {
    await openEmptyDevice(page);
    await seedSavedCopy(page, book, null);

    await page.goto(`/offline-reader?id=${book.id}`);

    await expect(page.getByRole("heading", { name: "This book can no longer be kept offline" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the book page" })).toHaveAttribute("href", `/books/${book.slug}`);
    await expect.poll(() => savedIds(page)).toEqual({ cached: [], recorded: [] });
  });

  test("with no answer from the server, nothing is removed", async ({ page }) => {
    await openEmptyDevice(page);
    await seedSavedCopy(page, book, null);
    await page.route("**/api/books/offline-status*", (route) => route.fulfill({ status: 503, body: "{}" }));

    await page.goto("/offline-books");

    await expect(page.getByRole("heading", { name: book.title })).toBeVisible();
    expect(await savedIds(page)).toEqual({ cached: [book.id], recorded: [book.id] });
    await clearDevice(page);
  });

  test("a different account signing in clears the previous reader's copies", async ({ page }) => {
    await openEmptyDevice(page);
    await seedSavedCopy(page, PUBLIC_BOOK, STUDENT_ID);

    const signedIn = await installSeededReaderSession(page, { email: "student2@ptec.local" });
    test.skip(!signedIn, "seeded reader session unavailable");
    await page.goto("/offline-books");

    await expect(page.getByRole("status").filter({ hasText: /downloaded by another account/ })).toBeVisible();
    await expect.poll(() => savedIds(page)).toEqual({ cached: [], recorded: [] });
  });

  async function fileStatus(request: APIRequestContext, query = "") {
    const res = await request.get(`/api/books/${book.id}/file${query}`, { maxRedirects: 0 });
    const type = res.headers()["content-type"] ?? "";
    return { status: res.status(), body: type.includes("json") ? await res.json() : null };
  }

  test("?offline=1 is refused for a members-only book — to a member too", async ({ page }) => {
    test.skip(!(await installSeededReaderSession(page, { email: "member@ptec.local" })), "member session unavailable");
    const { status, body } = await fileStatus(page.request, "?offline=1");
    expect(status).toBe(403);
    expect(body).toMatchObject({ reason: "members-only", denial: "offline_not_allowed" });
  });

  test("a reader without a PTEC membership is refused the file", async ({ page }) => {
    test.skip(!(await installSeededReaderSession(page)), "seeded reader session unavailable");
    const { status, body } = await fileStatus(page.request);
    expect(status).toBe(403);
    expect(body?.reason).toBe("members-only");
  });

  test("an active member reads it online, and suspension refuses the very next request", async ({ page, request }) => {
    test.skip(!FLAG_ON, "the server runs with INSTITUTIONAL_ACCESS off");
    test.skip(!(await installSeededReaderSession(page, { email: "member@ptec.local" })), "member session unavailable");

    const open = await page.request.get(`/api/books/${book.id}/file`);
    expect(open.status()).toBeLessThan(300);
    expect(open.headers()["content-type"]).toContain("application/pdf");

    const suspended = await request.patch(rest(`institutional_memberships?user_id=eq.${MEMBER_ID}`), {
      headers,
      data: { status: "suspended" },
    });
    expect(suspended.ok(), await suspended.text()).toBe(true);
    try {
      const { status, body } = await fileStatus(page.request);
      expect(status).toBe(403);
      expect(body).toMatchObject({ reason: "members-only", denial: "membership_suspended" });
    } finally {
      await request.patch(rest(`institutional_memberships?user_id=eq.${MEMBER_ID}`), {
        headers,
        data: { status: "active" },
      });
    }
  });
});
