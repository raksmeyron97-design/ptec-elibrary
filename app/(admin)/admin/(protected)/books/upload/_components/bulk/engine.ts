/**
 * The bulk importer without its page: reading the CSV, sending one book, and
 * the queue that runs them. Nothing here renders.
 */
import { saveBookRecord } from "@/app/(admin)/admin/(protected)/books/actions";
import { deleteZimaFile } from "@/app/actions/upload";
import type { AlreadyImported } from "@/app/(admin)/admin/(protected)/books/upload/import-run-actions";
import { describeStoragePathError, type FolderNameNote } from "@/lib/storage/folder-name";
import { QueueCancelled, postFile, type QueueGate } from "@/lib/admin/import-queue";
import { getPdfPageCount } from "@/lib/pdf-client-utils";
import { uploadChunked } from "@/lib/upload-chunked";

// ─── Types ────────────────────────────────────────────────────────────────────

export type RowStatus =
  | "pending"
  | "uploading-pdf"
  | "uploading-cover"
  | "saving"
  | "done"
  | "skipped"
  | "error";

export interface CsvRow {
  title: string;
  author: string;
  category: string;
  department: string;
  language: string;
  isbn?: string;
  year?: string;
  pages?: string;
  summary?: string;
  keywords?: string;
  pdf_file: string;
  cover_file?: string;
}

export interface BookJob {
  id: string;         // row index as string
  row: CsvRow;
  pdfFile: File | null;
  coverFile: File | null;
  status: RowStatus;
  error?: string;
  slug?: string;
  /** Destination folder, decided when the job is built rather than when it
   *  runs, so Step 3 can show and validate it BEFORE anything is sent — and so
   *  a retry lands in the same place instead of minting a second folder. */
  folder: string;
  /**
   * Upload session id for the chunked path, fixed for the life of the job.
   *
   * Same reasoning as `folder`, one layer down: a row that failed at the SAVE
   * step already has its PDF in storage, and retrying it with a fresh id would
   * upload the whole file a second time and leave the first copy unreferenced.
   * Reusing the id makes the retry resume — the server replays the stored
   * result and the save proceeds. Rebuilt on a page reload, which is correct:
   * the browser no longer holds the File either.
   */
  uploadId: string;
  /** Whether the title fit the storage segment, was cut, or fell back. */
  folderNote: FolderNameNote;
  /** Non-fatal problem on an otherwise successful row (e.g. cover rejected). */
  warning?: string;
  /** What this row collides with — an existing book, or an earlier row of the
   *  same file. Scored by lib/books/duplicate-detection, so the importer and
   *  the single-upload form reach the same verdict. */
  alreadyImported?: AlreadyImported;
}

// ─── CSV Parser ───────────────────────────────────────────────────────────────

export function parseCsv(text: string): CsvRow[] {
  // Handle Windows (\r\n), Unix (\n), and old Mac (\r) line endings
  const lines = text.trim().split(/\r\n|\n|\r/);
  if (lines.length < 2) throw new Error("CSV must have a header row and at least one data row");

  const headerLine = lines[0].replace(/^\uFEFF/, '');
  
  // Detect delimiter
  let delimiter = ",";
  if (headerLine.includes("\t")) delimiter = "\t";
  else if (headerLine.includes(";")) delimiter = ";";

  const headers = headerLine.split(delimiter).map((h) => 
    h.trim().replace(/^"|"$/g, '').toLowerCase().replace(/\s+/g, "_")
  );
  const required = ["title", "author", "category", "department", "language", "pdf_file"];

  for (const r of required) {
    if (!headers.includes(r)) {
      throw new Error(`CSV is missing required column: "${r}". Found: ${headers.join(", ")}`);
    }
  }

  return lines.slice(1).filter((l) => l.trim()).map((line, i) => {
    const values: string[] = [];
    let cur = "";
    let inQuote = false;
    for (const ch of line) {
      if (ch === '"') { inQuote = !inQuote; continue; }
      if (ch === delimiter && !inQuote) { values.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    values.push(cur.trim());

    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => { 
      let val = values[idx] ?? "";
      val = val.replace(/^"|"$/g, '');
      obj[h] = val; 
    });

    if (!obj.title) throw new Error(`Row ${i + 2}: "title" is empty`);
    if (!obj.pdf_file) throw new Error(`Row ${i + 2}: "pdf_file" is empty`);

    return obj as unknown as CsvRow;
  });
}

/**
 * Which transport a row actually used, reported to the operator.
 *
 * Three, not two. `v1` is the batched storage endpoint (one request per book,
 * 120/hour); `legacy` is one request per file (60/hour); `chunked` is the
 * multi-request path large PDFs take, which reaches storage through the legacy
 * endpoint and therefore does NOT get the batched rate. Calling that third one
 * "v1" — which it was — told an operator watching a run of big textbooks that
 * they were on the fast path while they were spending quota twice as fast.
 */
export type Transport = "v1" | "legacy" | "chunked";

/** Higher is worse. The run reports the worst path any row took. */
export const TRANSPORT_RANK: Record<Transport, number> = { v1: 0, chunked: 1, legacy: 2 };

/**
 * Above this, a PDF is sent in chunks instead of in one request.
 *
 * The number is set by the PROXY, not by the file. Production is reached
 * through Cloudflare, whose origin-response timeout is 100 s: a single request
 * carrying the whole PDF has to complete the transfer to this server AND the
 * server's transfer of it into storage AND the hash and duplicate work within
 * that budget, or the operator gets a 524 with no explanation and a row that
 * failed for no visible reason. At the ~1 MB/s a Cambodian office link
 * realistically sustains, 8 MB is already most of the budget once storage's own
 * leg is counted.
 *
 * It was 15 MB, which put ordinary scanned coursebooks on the wrong side of it.
 * Chunking is cheap — the parts are staged and only assembled at the end — and
 * a chunk that fails is re-sent alone rather than costing the whole file, so
 * erring low costs a few extra requests and erring high costs the row.
 */
const CHUNKED_THRESHOLD_BYTES = 8 * 1024 * 1024;

/**
 * A session id for one row's chunked upload.
 *
 * Must satisfy UPLOAD_ID_RE in lib/uploads/state.ts — 8 to 64 characters of
 * `[A-Za-z0-9_-]`, an alphabet chosen so the id can safely become a directory
 * name. `randomUUID()` fits; the fallback is for the plain-http contexts where
 * `crypto.randomUUID` is absent.
 */
export function newUploadSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Lower-cased cover extension, defaulting the way bookCoverPath() did. */
function coverExt(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext && ext !== name.toLowerCase() ? ext : "jpg";
}

// ─── Upload a single book ─────────────────────────────────────────────────────

async function uploadBook(
  job: BookJob,
  gate: QueueGate,
  onStatus: (status: RowStatus, extra?: { error?: string; slug?: string; warning?: string }) => void,
  onTransport: (via: Transport) => void,
): Promise<void> {
  const { row, pdfFile, coverFile } = job;

  if (!pdfFile) { onStatus("error", { error: `PDF not found: "${row.pdf_file}"` }); return; }

  // Refuse locally what storage would refuse remotely, so a bad row costs
  // nothing rather than a full PDF upload followed by a 400.
  const folderProblem = describeStoragePathError(job.folder);
  if (folderProblem) { onStatus("error", { error: folderProblem }); return; }

  let uploadedPdfUrl: string | null = null;
  /* Hoisted out of the try so the catch can tell the two paths apart: a chunked
     upload has a session that owns its bytes, a single-request one does not. */
  let uploadId: string | undefined;
  try {
    // 1. PDF and cover in ONE request. Zima meters per request, not per file,
    //    so a book now costs one unit instead of two — see the route's header
    //    comment and docs/BULK-IMPORT.md.
    onStatus("uploading-pdf");
    const folder = job.folder;
    let pdfPublicUrl: string;
    let coverUrl: string | null = null;
    let contentHash: string | undefined;
    let warning: string | null = null;

    if (pdfFile.size > CHUNKED_THRESHOLD_BYTES) {
      if (gate.cancelled) throw new QueueCancelled();
      // Above the threshold: send in chunks so no single request has to survive
      // the proxy's idle timeout (see CHUNKED_THRESHOLD_BYTES).
      const chunkResult = await uploadChunked<{
        url: string;
        contentHash?: string | null;
        uploadId: string;
      }>(
        "/api/admin/upload/chunk",
        pdfFile,
        `${folder}/book.pdf`,
        {
          uploadId: job.uploadId,
          extraFields: { target: "private" },
        },
      );
      pdfPublicUrl = chunkResult.url;
      contentHash = chunkResult.contentHash ?? undefined;
      uploadId = chunkResult.uploadId;

      if (coverFile) {
        onStatus("uploading-cover");
        const coverPayload = new FormData();
        coverPayload.set("file", coverFile);
        coverPayload.set("key", `${folder}/cover.${coverExt(coverFile.name)}`);
        coverPayload.set("target", "public");

        const coverRes = await postFile("/api/admin/upload", {
          method: "POST",
          body: coverPayload,
        }, gate);
        if (coverRes.ok) {
          const coverJson = await coverRes.json();
          coverUrl = coverJson.url;
        }
      }
      // NOT "v1". The chunked route reaches storage through the legacy
      // one-file endpoint, so labelling it v1 told the operator they were on
      // the 120/hour batched path when they were not — the exact question the
      // indicator exists to answer.
      uploadedPdfUrl = pdfPublicUrl;
      onTransport("chunked");
    } else {
      const payload = new FormData();
      payload.set("folder", folder);
      payload.set("pdf", pdfFile);
      payload.set("pdfName", "book.pdf");
      if (coverFile) {
        payload.set("cover", coverFile);
        payload.set("coverName", `cover.${coverExt(coverFile.name)}`);
        payload.set("coverType", coverFile.type || "image/jpeg");
      }

      const pdfRes = await postFile("/api/admin/bulk-upload", {
        method: "POST",
        body: payload,
      }, gate);
      if (!pdfRes.ok) {
        const { error } = await pdfRes.json().catch(() => ({ error: pdfRes.statusText }));
        if (pdfRes.status === 409) { onStatus("skipped", { error }); return; }
        throw new Error(`PDF upload failed: ${error}`);
      }
      const resData = await pdfRes.json();
      pdfPublicUrl = resData.url;
      coverUrl = resData.coverUrl;
      contentHash = resData.contentHash;
      warning = resData.warning ?? null;
      uploadedPdfUrl = pdfPublicUrl;
      onTransport(resData.via === "legacy" ? "legacy" : "v1");
    }

    // 3. Save record
    onStatus("saving");

    // Auto-detect pages from PDF if not specified in CSV row
    let pages = (row.pages ?? "").trim();
    // pdfFile is already guaranteed non-null here (line 103's early return).
    if (!pages) {
      try {
        const detected = await getPdfPageCount(pdfFile);
        if (detected) pages = String(detected);
      } catch {
        // non-fatal fallback
      }
    }

    const result = await saveBookRecord({
      title:      row.title,
      author:     row.author,
      department: row.department,
      category:   row.category,
      language:   row.language,
      summary:    row.summary ?? "",
      isbn:       row.isbn ?? "",
      year:       row.year ?? "",
      pages,
      tags:       row.keywords ?? "",
      fileUrl:    pdfPublicUrl,
      fileSizeKb: String(Math.round(pdfFile.size / 1024)),
      coverUrl:   coverUrl ?? "",
      contentHash: contentHash ?? "",
      // Recorded so a later title edit cannot send the app looking for a
      // folder that was never created (migration 0128).
      storageFolder: folder,
      // Present only on the chunked path. It makes a retried row idempotent:
      // the save replays the book the first attempt created instead of
      // inserting a second one or being refused as its own duplicate.
      uploadId,
    });
    if (result && "error" in result) throw new Error(result.error);
    uploadedPdfUrl = null; // committed — the row now owns the file

    // `result` is a discriminated union; the error branch is thrown above, so
    // the success branch's slug is reachable without an `as any` cast — which
    // is all the file-level no-explicit-any suppression was hiding here.
    onStatus("done", {
      slug: result && "slug" in result ? result.slug : undefined,
      // A book saved without its cover is a success WITH a caveat. Showing it
      // on the row is the difference between "no cover" and "no cover, and
      // nobody was told".
      warning: warning ?? undefined,
    });
  } catch (err) {
    /* A PDF that reached storage but never reached a book row is an orphan:
       invisible in the catalogue, still occupying the disk, and — because the
       duplicate check is by content hash — enough to make the retry of this very
       row fail with 409.

       ONLY THE SINGLE-REQUEST PATH IS CLEANED UP FROM HERE, because only it has
       no session behind it. A chunked upload's file belongs to its upload
       session (migration 0132): the session sits in STORED, a retry of this row
       reuses those exact bytes rather than uploading a second copy, and the
       reconciler — which can consult the database, unlike this catch block —
       decides whether it is really unreferenced. Deleting from here is how a
       save whose RESPONSE was lost took the file out from under its own
       successful insert.

       Not awaited: this is a storage call on a path where storage may be what
       just failed, and with two workers a stalled cleanup stalls the import.
       (zimaDelete is bounded — see lib/zima.ts.) */
    if (uploadedPdfUrl && !uploadId) {
      void deleteZimaFile(uploadedPdfUrl).catch(() => {});
    }
    // Stopping is not a row failure: leave the row pending so Start resumes it.
    if (err instanceof QueueCancelled) throw err;
    onStatus("error", { error: err instanceof Error ? err.message : "Unknown error" });
  }
}

// ─── Parallel queue runner ────────────────────────────────────────────────────

export async function runQueue(
  jobs: BookJob[],
  concurrency: number,
  gate: QueueGate,
  onJobUpdate: (id: string, status: RowStatus, extra?: { error?: string; slug?: string; warning?: string }) => void,
  onTransport: (via: Transport) => void,
) {
  let i = 0;

  async function next(): Promise<void> {
    if (gate.cancelled) return;
    const idx = i++;
    if (idx >= jobs.length) return;
    const job = jobs[idx];
    try {
      await uploadBook(job, gate, (status, extra) => onJobUpdate(job.id, status, extra), onTransport);
    } catch (err) {
      if (err instanceof QueueCancelled) return; // drain quietly
      throw err;
    }
    await next();
  }

  const workers = Array.from({ length: Math.min(concurrency, jobs.length) }, () => next());
  await Promise.all(workers);
}
