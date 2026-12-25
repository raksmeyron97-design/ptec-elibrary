"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { dismissDuplicateGroup, retireDuplicateBook } from "@/app/actions/duplicates";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { useToast } from "@/components/admin/kit";
import type { DuplicateComparison } from "@/lib/admin/duplicate-review";
import type { DuplicateConfidence, DuplicateSignal } from "@/lib/admin/duplicates";
import DismissGroupDialog from "./DismissGroupDialog";
import RecordCompare from "./RecordCompare";
import RetireDialog from "./RetireDialog";

export type UIBook = {
  id: string;
  slug: string;
  title: string;
  isbn: string | null;
  year: number | null;
  author: string | null;
  pages: number | null;
  fileSizeKb: number | null;
  coverUrl: string | null;
  hasHash: boolean;
  createdLabel: string | null;
};

export type UIGroup = {
  key: string;
  /** Stable identity of this exact membership (0153), used to remember a
   *  dismissal. Computed on the server; the client only relays it. */
  fingerprint: string;
  confidence: DuplicateConfidence;
  /** Which fields agree, differ, or could not be compared, decided on the
   *  server from the full rows. */
  comparison: DuplicateComparison;
  /** Already ordered for reading by `orderSignals()`. */
  signals: DuplicateSignal[];
  books: UIBook[];
};

// How strong the evidence is, not how bad it is: no tier is an error.
const CONFIDENCE_WORD: Record<DuplicateConfidence, string> = {
  high: "adm-word--go",
  medium: "adm-word--wait",
  low: "ebk-quiet",
};

/**
 * One group of records that may be the same book. The head says what they have
 * in common; opened, it compares them and offers the two verdicts: retire a
 * duplicate onto the record to keep, or say they are different books.
 */
export default function DuplicateGroupCard({ group, defaultOpen = true }: { group: UIGroup; defaultOpen?: boolean }) {
  const t = useTranslations("adminDuplicates");
  const toast = useToast();
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  // The oldest record comes first and is only the suggestion: nothing happens
  // until someone confirms a retire against the record chosen here.
  const [chosenId, setChosenId] = useState(group.books[0]?.id ?? "");
  const [retireTarget, setRetireTarget] = useState<UIBook | null>(null);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissNote, setDismissNote] = useState("");
  const [pending, startTransition] = useTransition();

  // The chosen record can leave the group while the page is open.
  const kept = group.books.find((book) => book.id === chosenId) ?? group.books[0];

  function retire(retiredId: string) {
    startTransition(async () => {
      const result = await retireDuplicateBook({ retiredId, canonicalId: kept.id });
      if (result.success) {
        toast.success(t("toasts.retired", { from: result.redirectFrom, to: result.redirectTo }));
        router.refresh();
      } else {
        // The action's own message says what to do; it is shown as it is.
        toast.error(result.error || t("toasts.failed"));
      }
      setRetireTarget(null);
    });
  }

  function dismiss() {
    startTransition(async () => {
      const result = await dismissDuplicateGroup({
        bookIds: group.books.map((book) => book.id),
        note: dismissNote.trim() || undefined,
      });
      if (result.success) {
        toast.success(t("dismissDialog.done"));
        setDismissOpen(false);
        setDismissNote("");
        router.refresh();
      } else {
        toast.error(result.error || t("toasts.failed"));
      }
    });
  }

  return (
    <article className="ebk-group" data-open={open || undefined}>
      <div className="ebk-group-head">
        <div className="ebk-group-covers">
          {group.books.slice(0, 2).map((book) => (
            <EbookCover key={book.id} coverUrl={book.coverUrl} title={book.title} size="small" />
          ))}
        </div>
        <div className="ebk-group-text">
          <h2 className="adm-title" dir="auto">
            <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((v) => !v)}>
              {group.books[0]?.title}
            </button>
          </h2>
          <span className="sr-only">{t("evidence.title")}</span>
          <ul className="ebk-dots">
            {group.signals.map((signal) => (
              <li key={signal}>{t(`signals.${signal}`)}</li>
            ))}
          </ul>
        </div>
        <div className="ebk-group-grade">
          <span className={`adm-word ${CONFIDENCE_WORD[group.confidence]}`}>{t(`confidence.${group.confidence}`)}</span>
          <span className="adm-meta">{t("records", { count: group.books.length })}</span>
        </div>
        <ChevronDown className="ebk-group-chevron" aria-hidden="true" />
      </div>

      {open && (
        <div id={`${id}-panel`} className="ebk-group-panel adm-swap">
          {group.confidence === "low" && (
            <p className="ebk-group-note">
              <strong className="ebk-warn">{t("evidence.manualReview")}</strong> <span>{t("evidence.manualReviewHint")}</span>
            </p>
          )}
          <RecordCompare
            group={group}
            keptId={kept.id}
            pending={pending}
            retiringId={retireTarget?.id ?? null}
            onKeep={setChosenId}
            onRetire={setRetireTarget}
          />
          {/* After the records: it is what you conclude having read them. */}
          <div className="ebk-group-foot">
            <span>{t("dismissDialog.prompt")}</span>
            <button type="button" className="adm-link" onClick={() => setDismissOpen(true)} disabled={pending}>
              {t("dismissDialog.action")}
            </button>
          </div>
        </div>
      )}

      <DismissGroupDialog
        open={dismissOpen}
        recordCount={group.books.length}
        note={dismissNote}
        onNoteChange={setDismissNote}
        busy={pending}
        onCancel={() => setDismissOpen(false)}
        onConfirm={dismiss}
      />
      <RetireDialog target={retireTarget} kept={kept} busy={pending} onCancel={() => setRetireTarget(null)} onConfirm={retire} />
    </article>
  );
}
