"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { History, RotateCcw } from "lucide-react";
import type { ReviewItem } from "@/app/actions/review";
import { getContentVersions, restoreContentVersion, type ContentVersion } from "@/app/actions/content-versions";
import { canonicalize } from "@/lib/content-status";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";

/** Loaded on request: it is a query per record, and most reviews never need it. */
export default function VersionHistory({ item, canRestore }: { item: ReviewItem; canRestore: boolean }) {
  const t = useTranslations("adminReview.versions");
  const tReview = useTranslations("adminReview");
  const locale = useLocale();
  const toast = useToast();
  const [versions, setVersions] = useState<ContentVersion[] | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const time = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  function load() {
    startTransition(async () => {
      try {
        setVersions(await getContentVersions(item.type === "book" ? "books" : "research_reports", item.id));
      } catch {
        toast.error(t("loadFailed"));
      }
    });
  }

  function restore(versionId: number) {
    startTransition(async () => {
      const res = await restoreContentVersion(versionId);
      if ("error" in res) toast.error(res.error);
      else {
        toast.success(tReview("toasts.restored"));
        load();
      }
      setTarget(null);
    });
  }

  return (
    <section className="rev-part">
      <h3>{tReview("details.history")}</h3>
      {versions === null ? (
        <button type="button" className="adm-link" onClick={load} disabled={pending}>
          <History aria-hidden="true" />
          {pending ? t("loading") : t("load")}
        </button>
      ) : versions.length === 0 ? (
        <p className="adm-meta">{t("none")}</p>
      ) : (
        <ul className="rev-history">
          {versions.map((v) => (
            <li key={v.id}>
              <span className="adm-meta">{time.format(new Date(v.changedAt))}</span>
              <div>
                <p>{v.changedBy?.name ?? t("system")}</p>
                {v.statusFrom && v.statusTo && v.statusFrom !== v.statusTo && (
                  <p className="adm-meta">
                    {tReview(`status.${canonicalize(v.statusFrom)}`)} → {tReview(`status.${canonicalize(v.statusTo)}`)}
                  </p>
                )}
              </div>
              {canRestore && (
                <button type="button" className="adm-link" onClick={() => setTarget(v.id)} disabled={pending}>
                  <RotateCcw aria-hidden="true" />
                  {t("restore")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={target !== null}
        title={t("restoreTitle")}
        description={t("restoreDescription")}
        tone="brand"
        confirmLabel={t("restoreConfirm")}
        busyLabel={t("restoreBusy")}
        busy={pending}
        onCancel={() => setTarget(null)}
        onConfirm={() => target !== null && restore(target)}
      />
    </section>
  );
}
