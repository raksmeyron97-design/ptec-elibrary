"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, Inbox, Pencil, Undo2 } from "lucide-react";
import { restoreDuplicateGroup } from "@/app/actions/duplicates";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { EmptyState, useToast } from "@/components/admin/kit";

export type UIDismissal = {
  fingerprint: string;
  dismissedLabel: string | null;
  note: string | null;
  /** `title: null` means the record has since been deleted. The row is kept —
   *  "one of these books is gone" is the honest answer to why the group has
   *  not come back, and it is the reviewer's cue to restore and re-check. */
  books: { id: string; title: string | null; coverUrl: string | null }[];
};

/**
 * Groups somebody has judged NOT to be duplicates, and the way back.
 *
 * Restore is deliberately not behind a confirm dialog: it is the undo, it
 * destroys nothing, and its only effect is to make a group visible again.
 * Putting a confirmation in front of the safe direction is how the unsafe one
 * starts to feel equally routine.
 */
export default function DismissedGroups({
  dismissals,
  unavailable,
}: {
  dismissals: UIDismissal[];
  unavailable: boolean;
}) {
  const t = useTranslations("adminDuplicates");
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (unavailable) {
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title={t("dismissals.unavailableTitle")}
        description={t("dismissals.unavailable")}
      />
    );
  }

  if (dismissals.length === 0) {
    return (
      <EmptyState
        icon={<Inbox />}
        title={t("dismissals.emptyTitle")}
        description={t("dismissals.emptyDescription")}
      />
    );
  }

  const restore = (fingerprint: string) => {
    setBusy(fingerprint);
    startTransition(async () => {
      const result = await restoreDuplicateGroup({ fingerprint });
      if (result.success) {
        toast.success(t("dismissals.restored"));
        router.refresh();
      } else {
        toast.error(result.error || t("toasts.failed"));
      }
      setBusy(null);
    });
  };

  return (
    <>
      <p className="ebk-line">{t("dismissals.lead")}</p>
      <ul className="ebk-dismissed">
        {dismissals.map((entry) => (
          <li key={entry.fingerprint}>
            <div className="adm-meta">
              {t("records", { count: entry.books.length })}
              {entry.dismissedLabel ? ` · ${t("dismissals.on", { date: entry.dismissedLabel })}` : ""}
            </div>
            <ul className="ebk-dismissed-books">
              {entry.books.map((book) => (
                <li key={book.id} className="ebk-doc">
                  {book.title ? (
                    <>
                      <EbookCover coverUrl={book.coverUrl} title={book.title} size="small" />
                      <div>
                        <div className="adm-title" dir="auto">
                          {book.title}
                        </div>
                        <Link href={`/admin/edit/${book.id}`} className="adm-link">
                          <Pencil aria-hidden="true" />
                          {t("edit")}
                        </Link>
                      </div>
                    </>
                  ) : (
                    <span className="ebk-quiet">{t("dismissals.recordGone")}</span>
                  )}
                </li>
              ))}
            </ul>
            {entry.note && (
              <p dir="auto" className="ebk-note">
                {entry.note}
              </p>
            )}
            <button type="button" className="adm-link" onClick={() => restore(entry.fingerprint)} disabled={pending}>
              <Undo2 aria-hidden="true" />
              {pending && busy === entry.fingerprint ? t("dismissals.restoring") : t("dismissals.restore")}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
