"use client";

import { useLocale, useTranslations } from "next-intl";

import { shortDate } from "@/lib/short-date";
import { SECONDARY } from "../../../journals/_components/styles";

/** Work that was typed but never saved, found when the page opened. */
export default function DraftNotice({
  updatedAt,
  stale,
  onRestore,
  onDiscard,
}: {
  updatedAt: string;
  /** The article was saved after this copy was kept. */
  stale: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations("adminArticles.draft");
  const locale = useLocale();
  const kept = new Date(updatedAt);
  const time = kept.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const date = `${shortDate(kept, locale)}, ${time}`;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-info-line bg-info-soft px-4 py-3 text-sm leading-6 text-info-text [&:lang(km)]:leading-[1.75]"
    >
      <p className="min-w-0 flex-1 basis-64">{t(stale ? "foundStale" : "found", { date })}</p>
      <div className="flex gap-2.5">
        <button type="button" className={SECONDARY} onClick={onDiscard}>
          {t("discard")}
        </button>
        <button type="button" className={SECONDARY} onClick={onRestore}>
          {t("restore")}
        </button>
      </div>
    </div>
  );
}
