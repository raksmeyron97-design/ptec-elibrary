"use client";
// The review workspace: the ordinary record editor, with the queue around it
// (docs/CATALOG-REVIEW.md). This component owns the review STATE of one record
// — who holds it, whether it is verified or blocked — and the move to the next
// record. The record's fields are the editor's, saved by the editor.
//
// Nothing here moves on before the server said yes: a refused claim, a stale
// version or a failed verification keeps the librarian on this record with the
// reason in front of them.

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Lock, RotateCcw, ShieldCheck, TriangleAlert, Unlock } from "lucide-react";
import type { ReviewTask, ReviewTaskId } from "@/lib/catalogs/review-tasks";
import EditBookWizard from "../../../edit/[id]/_components/EditBookWizard";
import type { CatalogEditorData } from "../../../edit/[id]/load-record";
import { ConfirmDialog } from "@/components/admin/kit";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import CatalogDialog from "../../../_components/CatalogDialog";
import { REVIEW_WORD } from "../../../_components/words";
import RecordSources, { type SourceView } from "./RecordSources";
import RecordTasks from "./RecordTasks";
import {
  BLOCK_NOTE_MAX,
  BLOCK_REASONS,
  reviewListHref,
  type BlockReason,
  type ClaimState,
  type ReviewQuery,
  type ReviewQueue,
  type ReviewStatus,
} from "@/lib/catalogs/review";
import {
  blockCatalogReview,
  claimCatalogReview,
  releaseCatalogReview,
  reopenCatalogReview,
  takeOverCatalogReview,
  unblockCatalogReview,
  unwaiveCatalogTask,
  waiveCatalogTask,
  verifyCatalogReview,
  type ReviewActionResult,
} from "../../actions";

export type ReviewSnapshot = {
  status: ReviewStatus;
  version: number;
  claim: ClaimState;
  holderName: string | null;
  claimedAt: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  blockedReason: BlockReason | null;
  blockedNote: string | null;
  waivedTasks: string[];
  changedSinceVerified: boolean;
};

// Set just before moving to the next record, read by the record that arrives:
// focus goes to its "Record N of M" heading, so a keyboard or screen reader
// user lands on where they are rather than on <body>. A callback ref, not an
// effect: FormShell renders the context panel inline first and moves it to the
// sidebar in a layout effect on wide screens, which REPLACES the heading node —
// so the flag stays up briefly and whichever node is attached last takes focus.
let focusOnArrival = false;
let arrivalTimer: ReturnType<typeof setTimeout> | null = null;

const UNHELD = { claim: "none" as const, holderName: null, claimedAt: null };

export default function ReviewWorkspace({
  editor,
  query,
  recordQueue,
  position,
  prevHref,
  nextHref,
  initial,
  kohaBiblioId,
  itemType,
  stateUnavailable,
  tasks: initialTasks,
  duplicates,
  provenance,
}: {
  editor: CatalogEditorData;
  query: ReviewQuery;
  /** The queue the record's own language puts it in (may differ from the URL's after an edit). */
  recordQueue: ReviewQueue | null;
  position: { position: number | null; total: number } | null;
  prevHref: string | null;
  nextHref: string | null;
  initial: ReviewSnapshot;
  kohaBiblioId: number | null;
  /** BK / BKEN, decided on the server by lib/koha/item-types.ts. */
  itemType: string;
  /** The review table could not be read: the record can still be edited, not reviewed. */
  stateUnavailable: boolean;
  /** The record's tasks as last saved (lib/catalogs/review-tasks.ts). */
  tasks: ReviewTask[];
  /** Other records sharing this one's ISBN, or its title and author. */
  duplicates: { id: string; title: string; author: string | null; isbn: string | null }[];
  /** Where each value came from (lib/catalogs/provenance.ts); null when it could not be read. */
  provenance: SourceView[] | null;
}) {
  const t = useTranslations("adminCatalog.review");
  const router = useRouter();
  const locale = useLocale();
  const day = (iso: string | null) =>
    iso ? dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "";
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [stale, setStale] = useState(false);
  const [state, setState] = useState(initial);
  // The server's answer moves on when the page is refreshed (Reload after a
  // stale press, or a re-render after a save). Adopt it when ITS version
  // changes — during render, not in an effect, and without remounting, so
  // unsaved edits in the editor survive. Local answers to this page's own
  // presses arrive through setState and are not overwritten by an older prop.
  const [seenVersion, setSeenVersion] = useState(initial.version);
  if (initial.version !== seenVersion) {
    setSeenVersion(initial.version);
    setState(initial);
    setStale(false);
    setMessage(null);
  }
  const [confirmTakeover, setConfirmTakeover] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockReason, setBlockReason] = useState<BlockReason>("book_not_found");
  const [blockNote, setBlockNote] = useState("");
  const [pending, startTransition] = useTransition();
  const headingRef = useCallback((el: HTMLHeadingElement | null) => {
    if (!el || !focusOnArrival) return;
    el.focus();
    arrivalTimer ??= setTimeout(() => {
      focusOnArrival = false;
      arrivalTimer = null;
    }, 1000);
  }, []);

  const listHref = reviewListHref(query);
  const queueLabel = query.language ? t(`queue.${query.language}`) : t("queue.none");
  const positionText = position?.position
    ? t("positionOf", { position: position.position, total: position.total })
    : position
      ? t("notInList", { total: position.total })
      : t("noQueue");

  function describe(result: Extract<ReviewActionResult, { ok: false }>): string {
    if (result.error === "stale") setStale(true);
    if (result.error === "open_tasks") {
      return t("error.open_tasks", { tasks: (result.tasks ?? []).map((id) => t(`task.${id}`)).join(", ") });
    }
    if (result.error === "held_by_other") {
      return t("error.held_by_other", { name: state.holderName ?? t("someoneElse") });
    }
    return t(`error.${result.error}`);
  }

  /** Run one transition; update local state from the server's answer only. */
  async function run(
    call: () => Promise<ReviewActionResult>,
    onOk: (r: Extract<ReviewActionResult, { ok: true }>) => Partial<ReviewSnapshot>,
    okText?: string,
  ): Promise<string | null> {
    let result: ReviewActionResult;
    try {
      result = await call();
    } catch {
      result = { ok: false, error: "failed" };
    }
    if (!result.ok) {
      const text = describe(result);
      setMessage({ tone: "error", text });
      return text;
    }
    const ok = result;
    setState((s) => ({ ...s, ...onOk(ok), status: ok.status, version: ok.version }));
    setMessage(okText ? { tone: "ok", text: okText } : null);
    return null;
  }

  const mine = { claim: "mine" as const, holderName: t("you"), claimedAt: new Date().toISOString() };

  function take() {
    startTransition(async () => {
      await run(
        () => (state.claim === "other" || state.claim === "stale"
          ? takeOverCatalogReview(editor.book.id, state.version)
          : claimCatalogReview(editor.book.id, state.version)),
        () => mine,
        t("claimed"),
      );
    });
  }

  function release() {
    startTransition(async () => {
      await run(() => releaseCatalogReview(editor.book.id, state.version), () => UNHELD, t("released"));
    });
  }

  function block() {
    startTransition(async () => {
      const refused = await run(
        () => blockCatalogReview(editor.book.id, state.version, blockReason, blockNote),
        () => ({ ...UNHELD, blockedReason: blockReason, blockedNote: blockNote.trim() || null }),
        t("blocked"),
      );
      if (!refused) setBlockOpen(false);
    });
  }

  const closeBlock = useCallback(() => setBlockOpen(false), []);

  function unblock() {
    startTransition(async () => {
      await run(() => unblockCatalogReview(editor.book.id, state.version), () => ({ blockedReason: null, blockedNote: null }), t("unblocked"));
    });
  }

  function reopen() {
    startTransition(async () => {
      await run(() => reopenCatalogReview(editor.book.id, state.version), () => ({ changedSinceVerified: false }), t("reopened"));
    });
  }

  function goNext() {
    focusOnArrival = true;
    router.push(nextHref ?? `${listHref}${listHref.includes("?") ? "&" : "?"}done=1`);
  }

  /** The editor calls this after a successful save (or at once when nothing changed). */
  async function after(intent: "next" | "verify", versionAfterSave?: number): Promise<string | null> {
    // The save may have written provenance to the review row; its version is the one to press with.
    const version = versionAfterSave ?? state.version;
    if (intent === "verify") {
      const refused = await run(() => verifyCatalogReview(editor.book.id, version), () => UNHELD);
      if (refused) return refused;
    } else if (state.claim === "mine") {
      // Moving on without verifying hands the record back to the queue.
      const refused = await run(() => releaseCatalogReview(editor.book.id, version), () => UNHELD);
      if (refused) return refused;
    }
    goNext();
    return null;
  }

  const holdNotice = state.claim === "other" ? t("heldNotice", { name: state.holderName ?? t("someoneElse") }) : null;
  const canVerify = !stateUnavailable && state.status !== "verified" && state.status !== "blocked";

  // Waivers change only a waivable task between open and waived; done stays done.
  const tasks = initialTasks.map((task) =>
    task.state === "done" || !task.waivable
      ? task
      : { ...task, state: state.waivedTasks.includes(task.id) ? ("waived" as const) : ("open" as const) },
  );

  function setWaiver(task: ReviewTaskId, waive: boolean) {
    startTransition(async () => {
      await run(
        () => (waive ? waiveCatalogTask : unwaiveCatalogTask)(editor.book.id, state.version, task),
        (r) => ({ waivedTasks: r.waivedTasks ?? state.waivedTasks }),
        waive ? t("waived", { task: t(`task.${task}`) }) : t("unwaived", { task: t(`task.${task}`) }),
      );
    });
  }
  const disabled = pending || stateUnavailable;

  const undecided = state.status === "needs_review" || state.status === "in_review";
  const holder = state.holderName ?? t("someoneElse");

  const panel = (
    <section aria-labelledby="review-record-heading" className="cat-side">
      <p className="cat-side-queue">{queueLabel}</p>
      <h2 id="review-record-heading" ref={headingRef} tabIndex={-1} className="af-h">
        {positionText}
      </h2>

      {stateUnavailable && <p role="alert" className="cat-side-bad">{t("stateUnavailable")}</p>}
      {recordQueue && query.language && recordQueue !== query.language && (
        <p className="cat-side-wait">{t("languageMoved", { queue: t(`queue.${recordQueue}`) })}</p>
      )}

      <dl className="cat-side-facts">
        <div>
          <dt>{t("statusLabel")}</dt>
          <dd className={`adm-word ${REVIEW_WORD[state.status]}`}>{t(`status.${state.status}`)}</dd>
        </div>
        <div>
          <dt>{t("kohaLabel")}</dt>
          <dd>{kohaBiblioId !== null ? t("kohaRecord", { id: kohaBiblioId }) : t("kohaNotLinked")}</dd>
        </div>
        <div>
          <dt>{t("itemTypeLabel")}</dt>
          <dd>{t("itemTypeCode", { name: t(itemType === "BK" ? "itemType.BK" : "itemType.BKEN"), code: itemType })}</dd>
        </div>
      </dl>

      {state.status === "in_review" && state.claim !== "none" && (
        <p>
          {state.claim === "mine" ? t("heldByYou") : t(state.claim === "stale" ? "heldStale" : "heldBy", { name: holder })}
        </p>
      )}
      {state.status === "verified" && (
        <p>{t("verifiedBy", { name: state.reviewerName ?? t("someoneElse"), date: day(state.reviewedAt) })}</p>
      )}
      {state.changedSinceVerified && state.status === "verified" && <p className="cat-side-wait">{t("changedSinceVerified")}</p>}
      {state.status === "blocked" && (
        <p>
          {t("blockedBecause", { reason: t(`blockReason.${state.blockedReason ?? "other"}`) })}
          {state.blockedNote && <span className="cat-side-note">{state.blockedNote}</span>}
        </p>
      )}

      <div className="cat-side-acts">
        {undecided && state.claim !== "mine" && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => (state.claim === "other" ? setConfirmTakeover(true) : take())}
            className="adm-link"
          >
            <Lock aria-hidden="true" />
            {state.claim === "other" || state.claim === "stale" ? t("takeOver") : t("take")}
          </button>
        )}
        {state.claim === "mine" && state.status === "in_review" && (
          <button type="button" disabled={disabled} onClick={release} className="adm-link">
            <Unlock aria-hidden="true" />
            {t("release")}
          </button>
        )}
        {state.status === "verified" && (
          <button type="button" disabled={disabled} onClick={reopen} className="adm-link">
            <RotateCcw aria-hidden="true" />
            {t("reopen")}
          </button>
        )}
        {state.status === "blocked" && (
          <button type="button" disabled={disabled} onClick={unblock} className="adm-link">
            <ShieldCheck aria-hidden="true" />
            {t("unblock")}
          </button>
        )}
        {undecided && state.claim !== "other" && (
          <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => setBlockOpen(true)} className="adm-link">
            <TriangleAlert aria-hidden="true" />
            {t("block")}
          </button>
        )}
      </div>

      {/* Results of the panel's own buttons; the editor's save bar reports its own. */}
      <div role="status" aria-live="polite">
        {message && !blockOpen && (
          <p className={message.tone === "error" ? "cat-side-bad" : "cat-side-ok"}>
            {message.text}{" "}
            {stale && (
              <button type="button" onClick={() => router.refresh()} className="adm-link">
                {t("reload")}
              </button>
            )}
          </p>
        )}
      </div>

      <RecordTasks tasks={tasks} duplicates={duplicates} canWaive={state.claim !== "other"} disabled={disabled} onWaive={setWaiver} />
      <RecordSources views={provenance} day={day} />
    </section>
  );

  return (
    <>
      <ConfirmDialog
        open={confirmTakeover}
        title={t("takeOverTitle")}
        description={t("takeOverBody", { name: state.holderName ?? t("someoneElse") })}
        confirmLabel={t("takeOver")}
        onCancel={() => setConfirmTakeover(false)}
        onConfirm={() => {
          setConfirmTakeover(false);
          take();
        }}
      />
      {/* Outside the editor, so choosing a reason is not an edit of the record. */}
      <CatalogDialog
        open={blockOpen}
        onClose={closeBlock}
        size="sm"
        title={t("blockReasonLabel")}
        note={<p className="adm-meta">{t("blockHint")}</p>}
        foot={
          <>
            <button type="button" disabled={pending} onClick={closeBlock} className="adm-link">{t("cancel")}</button>
            <button type="button" disabled={disabled || (blockReason === "other" && !blockNote.trim())} onClick={block} className="adm-btn adm-btn--main">
              {t("blockConfirm")}
            </button>
          </>
        }
      >
        <fieldset className="cat-reasons">
          <legend className="sr-only">{t("blockReasonLabel")}</legend>
          {BLOCK_REASONS.map((r) => (
            <label key={r} className="cat-check">
              <input type="radio" name="block-reason" checked={blockReason === r} onChange={() => setBlockReason(r)} />
              {t(`blockReason.${r}`)}
            </label>
          ))}
        </fieldset>
        <div className="cat-field">
          <label htmlFor="review-block-note">{blockReason === "other" ? t("blockNoteRequired") : t("blockNote")}</label>
          <textarea
            id="review-block-note"
            className="cat-input"
            value={blockNote}
            maxLength={BLOCK_NOTE_MAX}
            onChange={(e) => setBlockNote(e.target.value)}
            rows={3}
          />
        </div>
        {message?.tone === "error" && <p role="alert" className="cat-message adm-word adm-word--bad">{message.text}</p>}
      </CatalogDialog>
      <EditBookWizard
        book={editor.book}
        coverSource={editor.coverSource}
        categories={editor.categories}
        initialCopies={editor.initialCopies}
        koha={editor.koha}
        review={{
          backHref: listHref,
          backLabel: t("backToQueue", { queue: queueLabel }),
          // Under the title, so the queue and place in it are at the top on a
          // phone too, where the panel itself sits below the fields.
          subtitle: `${queueLabel} · ${positionText}`,
          panel,
          prevHref,
          nextHref,
          holdNotice,
          canVerify,
          after,
          queue: query.language,
          onVersion: (version) => setState((s) => ({ ...s, version })),
        }}
      />
    </>
  );
}
