"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useRef, useCallback, useEffect } from "react";
import {
  startImportRun,
  saveImportRunProgress,
  getResumableImportRun,
  closeImportRun,
  findAlreadyImported,
  recordDuplicateOverride,
  type AlreadyImported,
  type ImportRun,
  type ImportRunRow,
} from "@/app/(admin)/admin/(protected)/books/upload/import-run-actions";
import { makeUid, bookFolder } from "@/lib/book-utils";
import { describeStoragePathError, folderNameNote } from "@/lib/storage/folder-name";
import { type QueueGate } from "@/lib/admin/import-queue";
import {
  FormSection,
  StickyActionBar,
  ButtonBusy,
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
} from "@/components/admin/kit/form";
import {
  newUploadSessionId,
  parseCsv,
  runQueue,
  TRANSPORT_RANK,
  type BookJob,
  type CsvRow,
  type RowStatus,
  type Transport,
} from "./bulk/engine";
import FilePicks from "./bulk/FilePicks";
import JobsTable from "./bulk/JobsTable";
import QueueNotes, { type QueueNote } from "./bulk/QueueNotes";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import { RotateCcw, Square, Upload } from "lucide-react";

// ─── Main Component ─────────────────────────────────────────────────────────

export default function BulkUploadForm() {
  const t = useTranslations("adminUpload.bulk");
  // Parsed state
  const [csvRows,    setCsvRows]    = useState<CsvRow[]>([]);
  const [pdfIndex,   setPdfIndex]   = useState<Map<string, File>>(new Map());
  const [coverIndex, setCoverIndex] = useState<Map<string, File>>(new Map());

  // Job state
  const [jobs,    setJobs]    = useState<BookJob[]>([]);
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);

  // Parse error
  const [parseError, setParseError] = useState<string | null>(null);

  // Concurrency. Two, not four: Zima's quota is 60 uploads per HOUR shared
  // across the whole app, so parallelism buys nothing but a faster way to
  // exhaust it — and four workers meant four rows burned per 429 instead of
  // one. Two keeps the pipe busy while the server is healthy.
  const [concurrency] = useState(2);

  // Rate-limit pause, surfaced as a countdown.
  // Only the deadline is state. The server's own wording ("Too many
  // requests…") is English-only and says nothing the translated hint does not,
  // so the gate still reports a reason for future logging but the UI does not
  // render it into a Khmer page.
  const [pausedUntil, setPausedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const gateRef = useRef<QueueGate | null>(null);

  // Durable progress (migration 0129).
  const [resumable, setResumable] = useState<ImportRun | null>(null);
  // Which storage endpoint the run actually reached. Reported POSITIVELY, not
  // only on failure: "am I getting 120/hour or silently falling back to 60?"
  // must be answerable at a glance, and the absence of a warning is not an
  // answer. The WORST path seen wins, because that is the rate the run is
  // actually getting: legacy (60/hour, one request per file) beats chunked
  // (also the 60/hour endpoint, but only one request per book) beats v1
  // (120/hour, batched). A run of large textbooks is legitimately all-chunked
  // and must not be reported as batched.
  const [transport, setTransport] = useState<Transport | null>(null);
  // Rows that collide with the library or with each other, keyed by row id.
  // Advisory: the content-hash check in the upload route remains the guarantee.
  const [alreadyImported, setAlreadyImported] = useState<Map<string, AlreadyImported>>(new Map());
  // Rows whose duplicate verdict the operator has overruled.
  //
  // WHY THIS EXISTS. The pre-flight scores metadata, so it can be wrong — and a
  // wrong "already in the library" used to be a hard stop with no way through,
  // which is a worse failure than the duplicate it prevents. Fifteen Khmer
  // teacher's guides sharing a title frame were refused as copies of each other
  // (see lib/books/duplicate-detection/stepsam3.test.ts). The scorer is fixed;
  // this is the escape hatch for the next false positive, because there will be
  // one. It costs nothing in safety: the file's real content hash is checked at
  // save time, behind a unique index, and neither is overridable from here.
  const [duplicateOverrides, setDuplicateOverrides] = useState<Set<string>>(new Set());
  const [resumedRows, setResumedRows] = useState<Map<string, ImportRunRow>>(new Map());
  const runIdRef = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const csvLabel = useRef<string>("import.csv");

  // Tick only while a pause is actually pending — a permanent 1 Hz re-render
  // of a 500-row table is not worth a clock nobody is looking at.
  useEffect(() => {
    if (pausedUntil === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [pausedUntil]);

  // Offer to pick up an interrupted run. Fails silently: progress persistence
  // must never stand between an operator and a fresh import.
  useEffect(() => {
    let live = true;
    getResumableImportRun()
      .then((run) => { if (live && run) setResumable(run); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  // ── Handlers ──────────────────────────────────────────────────

  function handleCsvChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    csvLabel.current = file.name;
    setParseError(null);
    setCsvRows([]);
    setJobs([]);
    setStarted(false);
    // Overrides are keyed by row INDEX, so a new file must not inherit them.
    setDuplicateOverrides(new Set());
    setAlreadyImported(new Map());

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsv(reader.result as string);
        setCsvRows(rows);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : "CSV parse error");
      }
    };
    reader.readAsText(file);
  }

  function handleFolderChange(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<Map<string, File>>>,
    extensions?: string[],
  ) {
    const files = Array.from(e.target.files ?? []);
    const map = new Map<string, File>();
    for (const f of files) {
      const name = f.name.toLowerCase();
      if (!extensions || extensions.some((ext) => name.endsWith(ext))) {
        map.set(name, f);
      }
    }
    setter(map);
  }

  // Build jobs and cross-reference files
  /**
   * Does this verdict park the row before its file is transferred?
   *
   * A strong-or-blocking match pre-skips, so the upload quota is not spent
   * re-importing a book the library already has. A merely POSSIBLE match does
   * not: same title alone is also how a second edition looks, and silently
   * dropping those rows would make the importer lose books to protect against
   * a maybe. Those rows stay pending, flagged, and the operator decides.
   *
   * An override always wins — the verdict scores metadata and can be wrong.
   *
   * One function because two callers need the same answer: `buildJobs` when
   * the queue is rebuilt, and `handlePreview` when the verdicts first arrive.
   */
  const shouldPreSkip = useCallback(
    (verdict: AlreadyImported | undefined, rowId: string) =>
      Boolean(verdict && (verdict.blocked || verdict.confidence === "high")) &&
      !duplicateOverrides.has(rowId),
    [duplicateOverrides],
  );

  // `previous` lets a rebuild keep the folder a row was already assigned, so
  // picking more PDF files after previewing re-matches the files without
  // moving anybody's destination.
  const buildJobs = useCallback((previous: BookJob[] = []): BookJob[] => {
    const keptFolders = new Map(previous.map((j) => [j.id, j.folder] as const));
    const keptUploadIds = new Map(previous.map((j) => [j.id, j.uploadId] as const));
    return csvRows.map((row, i) => {
      const id = String(i);
      const uid = makeUid();
      // Kept across a rebuild for the same reason the folder is: a retry must
      // resume its session, not start a second one.
      const keptUploadId = keptUploadIds.get(id);
      // A resumed run contributes the row's outcome and its folder — but only
      // when the title still matches, so a different CSV loaded into a stale
      // run cannot inherit another book's destination.
      const prior = resumedRows.get(id);
      const priorApplies = prior !== undefined && prior.title === row.title;
      // handleStart() filters "skipped" out of the queue, so a pre-skipped row
      // needs no separate branch there.
      const existing = alreadyImported.get(id);
      const preSkip = shouldPreSkip(existing, id);
      return {
        id,
        row,
        pdfFile:   pdfIndex.get(row.pdf_file.toLowerCase()) ?? null,
        coverFile: row.cover_file ? (coverIndex.get(row.cover_file.toLowerCase()) ?? null) : null,
        status:    (priorApplies ? (prior.status as RowStatus) : preSkip ? "skipped" : "pending"),
        alreadyImported: existing,
        error:     priorApplies ? prior.error : undefined,
        slug:      priorApplies ? prior.slug : undefined,
        folder:
          keptFolders.get(id) ??
          (priorApplies && prior.folder ? prior.folder : bookFolder(row.category || "uncategorized", row.title, uid)),
        folderNote: folderNameNote(row.title, uid),
        uploadId: keptUploadId ?? newUploadSessionId(),
      };
    });
  }, [csvRows, pdfIndex, coverIndex, resumedRows, alreadyImported, shouldPreSkip]);

  async function handlePreview() {
    const built = buildJobs(jobs);
    setJobs(built);
    setStarted(false);
    // One query for the whole CSV, before anything is sent. Advisory only —
    // it never blocks, and a failure just means no rows are pre-flagged.
    const hits = await findAlreadyImported(
      built.map((j) => ({
        id: j.id,
        title: j.row.title,
        author: j.row.author,
        // Without these the pre-flight could not see an ISBN collision — the
        // one signal that should stop a row outright — nor tell a second
        // edition apart from a re-import.
        isbn: j.row.isbn,
        year: j.row.year,
      })),
    );
    const verdicts = new Map(hits.map((h) => [h.id, h]));
    setAlreadyImported(verdicts);

    // Apply them to the queue in the same pass. `buildJobs` closes over
    // `alreadyImported`, which has not updated yet, so rebuilding here would
    // re-run the pre-flight's own stale answer — and the verdicts would not
    // reach the table until the next rebuild, i.e. until Start. That put the
    // duplicate notes, and the control for overruling them, on the wrong side
    // of the button they are meant to inform.
    setJobs((prev) =>
      prev.map((job) => {
        const verdict = verdicts.get(job.id);
        // A row that already ran keeps its outcome; only a queued row moves.
        if (job.status !== "pending" && job.status !== "skipped") return job;
        if (job.error) return job;
        return {
          ...job,
          alreadyImported: verdict,
          status: shouldPreSkip(verdict, job.id) ? "skipped" : "pending",
        };
      }),
    );
  }

  /**
   * Overrule the pre-flight's duplicate verdict on one or more rows.
   *
   * Flips each row from `skipped` to `pending` directly rather than rebuilding
   * the queue: a rebuild re-derives folders and upload session ids, and a row
   * the operator has just decided to import must keep the destination Step 3
   * already showed them.
   *
   * Takes a list because "import all flagged rows anyway" is one decision, not
   * twelve — one state update, and one audit round trip per row rather than a
   * burst of them interleaved with re-renders.
   */
  function overrideDuplicates(ids: readonly string[]) {
    if (running || ids.length === 0) return;
    const claimed = ids.filter((id) => alreadyImported.has(id) && !duplicateOverrides.has(id));
    if (claimed.length === 0) return;

    setDuplicateOverrides((prev) => new Set([...prev, ...claimed]));
    setJobs((prev) =>
      prev.map((j) =>
        // A row skipped by the upload route's own 409 carries an error and is
        // not ours to reopen — that verdict came from a content hash.
        claimed.includes(j.id) && j.status === "skipped" && !j.error
          ? { ...j, status: "pending" }
          : j,
      ),
    );

    for (const id of claimed) {
      const verdict = alreadyImported.get(id);
      if (!verdict) continue;
      void recordDuplicateOverride({
        title: jobs.find((j) => j.id === id)?.row.title ?? "",
        matchedTitle: verdict.title,
        matchedBookId: verdict.bookId,
        score: verdict.score,
        confidence: verdict.confidence,
        source: verdict.source,
      });
    }
  }

  /** Put an overridden row back under its verdict. Recorded nowhere: choosing
   *  not to import a book is not a decision anyone has to audit. */
  function restoreDuplicateSkip(id: string) {
    if (running || !duplicateOverrides.has(id)) return;
    setDuplicateOverrides((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setJobs((prev) =>
      prev.map((j) => (j.id === id && j.status === "pending" ? { ...j, status: "skipped" } : j)),
    );
  }

  function updateJob(
    id: string,
    status: RowStatus,
    extra?: { error?: string; slug?: string; warning?: string },
  ) {
    setJobs((prev) =>
      prev.map((j) =>
        j.id === id
          ? { ...j, status, error: extra?.error, slug: extra?.slug, warning: extra?.warning }
          : j,
      ),
    );
  }

  /** Persist the queue, coalesced — one write per second at most. */
  const persist = useCallback(
    (rows: BookJob[], status: ImportRun["status"]) => {
      const id = runIdRef.current;
      if (!id) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const snapshot: ImportRunRow[] = rows.map((j) => ({
        id: j.id,
        title: j.row.title,
        pdfName: j.row.pdf_file,
        folder: j.folder,
        status: j.status,
        error: j.error,
        slug: j.slug,
      }));
      saveTimer.current = setTimeout(() => {
        saveImportRunProgress(id, snapshot, status).catch(() => {});
      }, 1000);
    },
    [],
  );

  /** Build the gate the workers share, wiring its pauses to the countdown. */
  function makeGate(): QueueGate {
    const gate: QueueGate = {
      pausedUntil: 0,
      cancelled: false,
      onPause: (until) => {
        setPausedUntil(until);
        setNow(Date.now());
      },
      onResume: () => setPausedUntil(null),
    };
    gateRef.current = gate;
    return gate;
  }

  async function runJobs(queue: BookJob[], all: BookJob[]) {
    const gate = makeGate();
    setRunning(true);
    let latest = all;
    try {
      await runQueue(queue, concurrency, gate, (id, status, extra) => {
        updateJob(id, status, extra);
        latest = latest.map((j) => (j.id === id ? { ...j, status, error: extra?.error, slug: extra?.slug } : j));
        persist(latest, gate.cancelled ? "paused" : "running");
      }, (via) =>
        setTransport((prev) =>
          prev === null || TRANSPORT_RANK[via] > TRANSPORT_RANK[prev] ? via : prev,
        ),
      );
    } finally {
      setRunning(false);
      setPausedUntil(null);
      gateRef.current = null;
      const finished = latest.every((j) => j.status === "done" || j.status === "skipped");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const id = runIdRef.current;
      if (id) {
        const snapshot: ImportRunRow[] = latest.map((j) => ({
          id: j.id, title: j.row.title, pdfName: j.row.pdf_file, folder: j.folder,
          status: j.status, error: j.error, slug: j.slug,
        }));
        await saveImportRunProgress(id, snapshot, finished ? "completed" : "paused").catch(() => {});
        if (finished) {
          await closeImportRun(id, "completed").catch(() => {});
          runIdRef.current = null;
        }
      }
    }
  }

  async function handleStart() {
    // Rebuild so a file picked after the preview is still matched, but carry
    // each row's folder across: it is what Step 3 showed the operator, and
    // re-minting it would upload somewhere other than the reviewed destination.
    const built = buildJobs(jobs);
    setJobs(built);
    setStarted(true);

    // A row already finished in a resumed run is not re-uploaded.
    const queue = built.filter((j) => j.status !== "done" && j.status !== "skipped");

    if (!runIdRef.current) {
      const started = await startImportRun(
        csvLabel.current,
        built.map((j) => ({
          id: j.id, title: j.row.title, pdfName: j.row.pdf_file,
          folder: j.folder, status: j.status, error: j.error, slug: j.slug,
        })),
      );
      if ("runId" in started) runIdRef.current = started.runId;
      // No runId means progress will not survive a refresh; the import itself
      // is unaffected, so this is not worth blocking on.
    }

    await runJobs(queue, built);
  }

  function handleStop() {
    if (gateRef.current) gateRef.current.cancelled = true;
  }

  /** Adopt a persisted run: its outcomes, not its files. */
  function handleResume(run: ImportRun) {
    runIdRef.current = run.id;
    setResumedRows(new Map(run.rows.map((r) => [r.id, r])));
    setResumable(null);
    setJobs([]);
    setStarted(false);
  }

  async function handleDiscardRun(run: ImportRun) {
    setResumable(null);
    await closeImportRun(run.id, "abandoned").catch(() => {});
  }

  // ── Derived stats ──────────────────────────────────────────────

  const total   = jobs.length;
  const done    = jobs.filter((j) => j.status === "done").length;
  const errors  = jobs.filter((j) => j.status === "error").length;
  const skipped = jobs.filter((j) => j.status === "skipped").length;
  const missing = jobs.filter((j) => j.status === "pending" && !j.pdfFile).length;
  // Pre-flight: every folder is clamped by bookFolder(), so this should stay
  // empty — it is here because a row that storage will refuse must be visible
  // in Step 3 rather than discovered one failed upload at a time.
  // Rows left after a stop or a partial run — the queue was interrupted, not
  // failed, so they need their own way back in.
  const remaining = started
    ? jobs.filter((j) => j.status === "pending" && j.pdfFile).length
    : 0;
  const preSkipped = jobs.filter((j) => j.status === "skipped" && j.alreadyImported).length;
  // Flagged, but the operator said import it anyway. Counted separately so the
  // strip never claims a row will be skipped that is queued to upload.
  const overridden = jobs.filter(
    (j) => j.alreadyImported && duplicateOverrides.has(j.id) && !j.error,
  ).length;
  const overridable = jobs.filter(
    (j) => j.status === "skipped" && j.alreadyImported && !j.error,
  ).length;
  /* Row-level import report (§27): the three outcomes an operator acts on
     differently — refused, almost certainly already here, and worth a look. */
  const dupBlocked = jobs.filter((j) => j.alreadyImported?.blocked).length;
  const dupStrong = jobs.filter(
    (j) => j.alreadyImported && !j.alreadyImported.blocked && j.alreadyImported.confidence === "high",
  ).length;
  const dupPossible = jobs.filter(
    (j) => j.alreadyImported && !j.alreadyImported.blocked && j.alreadyImported.confidence !== "high",
  ).length;
  const badFolders = jobs.filter((j) => describeStoragePathError(j.folder) !== null).length;
  const truncated  = jobs.filter((j) => j.folderNote === "truncated").length;
  // Not a problem, but the answer to "why is there a folder called book-d4rwjf?"
  const fallbacks  = jobs.filter((j) => j.folderNote === "fallback").length;

  const csvReady   = csvRows.length > 0;
  const pdfReady   = pdfIndex.size > 0;
  const canPreview = csvReady && pdfReady;
  const canStart   = canPreview && jobs.length > 0 && !running;

  // ─── Render ──────────────────────────────────────────────────────────────────

  const pauseSecondsLeft = pausedUntil ? Math.max(0, Math.ceil((pausedUntil - now) / 1000)) : 0;
  const pauseClock = `${Math.floor(pauseSecondsLeft / 60)}:${String(pauseSecondsLeft % 60).padStart(2, "0")}`;

  /* Shown before the batch runs, because "14 of the first 36 rows failed" is a
     discovery an operator should never make one upload at a time. Worst first. */
  const notes: QueueNote[] = started
    ? []
    : [
        { tone: "bad", count: dupBlocked, text: t("duplicate.blockedCount", { count: dupBlocked }) },
        { tone: "bad", count: badFolders, text: t("folderInvalid", { count: badFolders }) },
        { tone: "wait", count: missing, text: t("missingSkipped", { count: missing }) },
        { tone: "wait", count: dupStrong, text: t("duplicate.strongCount", { count: dupStrong }) },
        { tone: "wait", count: overridden, text: t("duplicate.overriddenCount", { count: overridden }) },
        { tone: "plain", count: dupPossible, text: t("duplicate.possibleCount", { count: dupPossible }) },
        { tone: "plain", count: preSkipped, text: t("alreadyImportedCount", { count: preSkipped }) },
        {
          /* The way out of a wrong verdict. The pre-flight scores metadata, so
             it can be wrong, and being wrong must not be terminal. */
          tone: "plain",
          count: running ? 0 : overridable,
          text: t("duplicate.overrideHint"),
          action: {
            label: t("duplicate.overrideAll", { count: overridable }),
            run: () =>
              overrideDuplicates(
                jobs
                  .filter((j) => j.status === "skipped" && j.alreadyImported && !j.error)
                  .map((j) => j.id),
              ),
          },
        },
        { tone: "plain", count: truncated, text: t("folderTruncated", { count: truncated }) },
        { tone: "plain", count: fallbacks, text: t("folderFallback", { count: fallbacks }) },
      ];

  const settled = done + errors + skipped;
  const ready = jobs.filter((j) => j.pdfFile).length;

  return (
    <div className="af-main">
      {/* Zima's hourly quota means a large import is paused for tens of minutes
          at a time; without this, a refresh during that wait threw away the
          record of which rows had already landed. */}
      {resumable && (
        <div className="af-note mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <p className="af-note-title">
              {t("resumeTitle", {
                label: resumable.label ?? "import.csv",
                done: resumable.rows.filter((r) => r.status === "done" || r.status === "skipped").length,
                total: resumable.total,
              })}
            </p>
            <p>{t("resumeHint")}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void handleDiscardRun(resumable)} className={BTN_QUIET}>
              {t("resumeDiscard")}
            </button>
            <button type="button" onClick={() => handleResume(resumable)} className={BTN_SECONDARY}>
              {t("resumeAction")}
            </button>
          </div>
        </div>
      )}

      <FormSection
        title={t("step1")}
        description={t.rich("step1Sub", { code: (c) => <code>{c}</code> })}
      >
        <CsvExample />
      </FormSection>

      <FormSection title={t("step2")} description={t("step2Sub")}>
        <FilePicks
          rows={csvRows.length}
          pdfs={pdfIndex.size}
          covers={coverIndex.size}
          disabled={running}
          onCsv={handleCsvChange}
          onPdfs={(e) => handleFolderChange(e, setPdfIndex, [".pdf"])}
          onCovers={(e) => handleFolderChange(e, setCoverIndex, [".jpg", ".jpeg", ".png", ".webp", ".avif"])}
        />
        {parseError && <p role="alert" className="af-note af-note--bad">{parseError}</p>}
        {canPreview && !started && (
          <button type="button" onClick={handlePreview} className={jobs.length ? BTN_SECONDARY : BTN_PRIMARY}>
            {t("preview")}
          </button>
        )}
      </FormSection>

      {jobs.length > 0 && (
        <>
          <section className="pt-7">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-4">
              <div className="min-w-0">
                <h2 className="af-h">{t("step3")}</h2>
                <p className="adm-meta">
                  {t("summary", { total, done, errors })}
                  {missing > 0 && <span className="adm-word--wait"> · {t("pdfMissing", { count: missing })}</span>}
                </p>
              </div>
              {/* Determinate, unlike a single upload: the queue knows how many
                  rows have finished. */}
              {started && (
                <div
                  className="flex items-center gap-3"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={settled}
                  aria-label={t("step3")}
                >
                  <span className="bkf-meter">
                    <i style={{ width: `${(settled / total) * 100}%` }} />
                  </span>
                  <span className="adm-title tabular-nums">{Math.round((settled / total) * 100)}%</span>
                </div>
              )}
            </div>

            <QueueNotes notes={notes} />

            {/* The quota is measured in an HOUR, so this is not a spinner with a
                long tail — it is a real wait the operator must be able to see,
                leave, and come back to. */}
            {pausedUntil !== null && (
              <p role="status" aria-live="polite" className="af-note af-note--wait mb-4">
                <b>{t("rateLimited", { clock: pauseClock })}</b> {t("rateLimitedHint")}
              </p>
            )}

            {/* WHICH PATH THIS RUN USED, shown either way. The question is "am I
                really getting 120/hour?", and silence cannot answer it. */}
            {transport !== null && (
              <p role="status" className={`af-note mb-4 ${transport === "legacy" ? "af-note--wait" : ""}`}>
                {transport === "v1"
                  ? t("transportBatched")
                  : transport === "chunked"
                    ? t("transportChunked")
                    : t("legacyUploadPath")}
              </p>
            )}

            <JobsTable
              jobs={jobs}
              overrides={duplicateOverrides}
              locked={running}
              onOverride={(id) => overrideDuplicates([id])}
              onRestore={restoreDuplicateSkip}
            />
          </section>

          <StickyActionBar
            status={
              running ? (
                <span role="status" aria-live="polite" className="inline-flex items-center gap-2">
                  {pausedUntil !== null ? (
                    t("rateLimited", { clock: pauseClock })
                  ) : (
                    <ButtonBusy label={t("uploadingParallel", { count: concurrency })} />
                  )}
                </span>
              ) : started ? (
                <span role="status" aria-live="polite" className="font-bold">
                  {t("completed", { done })}
                  {errors > 0 ? t("completedFailed", { errors }) : ""}
                  {skipped > 0 ? t("completedSkipped", { skipped }) : ""}
                </span>
              ) : (
                <span className="font-bold">{t("summary", { total, done, errors })}</span>
              )
            }
          >
            {!started ? (
              <button type="button" onClick={handleStart} disabled={!canStart} className={BTN_PRIMARY}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                {t("startUpload", { count: ready })}
              </button>
            ) : running ? (
              /* An hour-long automatic wait has to be escapable. Stopping leaves
                 finished rows finished and the run resumable. */
              <button type="button" onClick={handleStop} className={BTN_SECONDARY}>
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                {t("stop")}
              </button>
            ) : (
              <>
                {errors > 0 && (
                  <button
                    type="button"
                    onClick={() => void runJobs(jobs.filter((j) => j.status === "error"), jobs)}
                    className={BTN_SECONDARY}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    {t("retryFailed", { errors })}
                  </button>
                )}
                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => void runJobs(jobs.filter((j) => j.status === "pending" && j.pdfFile), jobs)}
                    className={BTN_SECONDARY}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {t("continueRemaining", { count: remaining })}
                  </button>
                )}
                {/* A finished batch otherwise has nowhere to go. */}
                {done > 0 && (
                  <Link href={EBOOKS_BASE_PATH} className={BTN_PRIMARY}>
                    {t("viewCollection")}
                  </Link>
                )}
              </>
            )}
          </StickyActionBar>
        </>
      )}
    </div>
  );
}

/** The columns the importer reads, and one row filled in. The names are the
 *  file's own, so they are not translated. */
function CsvExample() {
  const t = useTranslations("adminUpload.bulk");
  const example: [string, string][] = [
    ["title*", "រឿងព្រេង"],
    ["author*", "សុខ ដារា"],
    ["category*", "Literature"],
    ["department*", "Khmer Studies"],
    ["language*", "Khmer"],
    ["pdf_file*", "book-001.pdf"],
    ["cover_file", "book-001.jpg"],
    ["keywords", "legend, folk"],
    ["isbn", "—"],
    ["year", "2022"],
    ["pages", "120"],
    ["summary", "…"],
  ];
  return (
    <div>
      <div className="bkf-csv" tabIndex={0} role="region" aria-label={t("step1")}>
        <table>
          <thead>
            <tr>
              {example.map(([column]) => (
                <th key={column} scope="col">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {example.map(([column, value]) => (
                <td key={column}>{value}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="af-hint">
        {t.rich("requiredNote", {
          star: (c) => <span className="text-danger">{c}</span>,
          code: (c) => <code>{c}</code>,
        })}
      </p>
    </div>
  );
}
