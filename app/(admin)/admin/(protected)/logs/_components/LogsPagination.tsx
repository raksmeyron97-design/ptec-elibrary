"use client";

// Server-side pagination, presented honestly: the range of rows on screen and
// the true total, so "Showing 1–20 of 428" tells a reader both where they are
// and how much work is left. Page changes go through the same URL writer as
// every other filter, so all active filters survive a page change.

import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";

/** Page numbers with ellipses: first, last, and a window around the current
 *  one. Returns numbers plus "gap" markers so the caller renders, not
 *  computes. Pages are 0-indexed, matching the server. */
export function pageWindow(page: number, totalPages: number): Array<number | "gap"> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i);
  const out: Array<number | "gap"> = [0];
  const from = Math.max(1, Math.min(page - 1, totalPages - 4));
  const to = Math.min(totalPages - 2, Math.max(page + 1, 3));
  if (from > 1) out.push("gap");
  for (let i = from; i <= to; i++) out.push(i);
  if (to < totalPages - 2) out.push("gap");
  out.push(totalPages - 1);
  return out;
}

export default function LogsPagination({
  page, pageSize, total, totalPages, onPage, pending,
}: {
  page: number; pageSize: number; total: number; totalPages: number;
  onPage: (page: number) => void; pending: boolean;
}) {
  const t = useTranslations("adminLogs.pagination");
  const nf = numberFormat(useLocale());

  if (totalPages <= 1) return <p className="slog-pages adm-meta">{t("totalOnly", { count: total })}</p>;

  const shown = { from: nf.format(page * pageSize + 1), to: nf.format(Math.min(total, (page + 1) * pageSize)), total: nf.format(total) };
  return (
    <nav className="slog-pages" aria-label={t("label")}>
      <p className="adm-meta" aria-live="polite">{t("showing", shown)}</p>
      <div>
        <button type="button" className="slog-page" disabled={page <= 0 || pending} onClick={() => onPage(page - 1)}>{t("prev")}</button>
        {/* On a phone the numbers would crowd out Previous and Next. */}
        {pageWindow(page, totalPages).map((entry, index) =>
          entry === "gap" ? (
            <span key={`gap-${index}`} className="slog-number" aria-hidden="true">…</span>
          ) : (
            <button
              key={entry}
              type="button"
              className="slog-page slog-number"
              onClick={() => onPage(entry)}
              disabled={pending}
              aria-current={entry === page ? "page" : undefined}
              aria-label={t("gotoPage", { page: entry + 1 })}
            >
              {nf.format(entry + 1)}
            </button>
          ),
        )}
        <span className="slog-short">{t("pageOf", { page: page + 1, pages: totalPages })}</span>
        <button type="button" className="slog-page" disabled={page + 1 >= totalPages || pending} onClick={() => onPage(page + 1)}>{t("next")}</button>
      </div>
    </nav>
  );
}
