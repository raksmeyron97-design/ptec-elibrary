"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { REVIEW_PAGE_SIZES } from "./page-sizes";
import { queueHref } from "./queue-url";
import type { QueueView } from "./ReviewQueueClient";

export default function QueuePager({ view, go }: { view: QueueView; go: (href: string) => void }) {
  const t = useTranslations("adminReview");
  const nf = numberFormat(useLocale());
  const { tab, status, size, page, totalPages, pageSize, total } = view;
  const n = (value: number) => nf.format(value);
  const href = (to: number) => queueHref({ tab, status, size, page: to });
  const menu = { searchPlaceholder: t("menuSearch"), noResultsText: t("menuNoResults"), menuClassName: "rev-menu" };

  return (
    <nav className="rev-pager" aria-label={t("pager.label")}>
      <p className="adm-meta">
        {t("pager.range", { from: n((page - 1) * pageSize + 1), to: n(Math.min(page * pageSize, total)), total: n(total) })}
      </p>
      <div className="rev-pick">
        <SearchableSelect
          name="size"
          chevron="down"
          value={String(pageSize)}
          onChange={(value) => go(queueHref({ tab, status, size: value }))}
          options={REVIEW_PAGE_SIZES.map((s) => ({ value: String(s), label: t("pager.perPage", { count: n(s) }) }))}
          ariaLabel={`${t("pager.perPageLabel")}: ${n(pageSize)}`}
          searchLabel={t("pager.perPageSearch")}
          {...menu}
        />
      </div>
      {totalPages > 1 && (
        <div className="rev-steps">
          {page > 1 ? (
            <Link href={href(page - 1)} rel="prev" scroll={false} className="adm-act" aria-label={t("pager.previous")}>
              <ChevronLeft aria-hidden="true" />
            </Link>
          ) : (
            <span className="adm-act rev-off" aria-hidden="true">
              <ChevronLeft />
            </span>
          )}
          <div className="rev-pick">
            <SearchableSelect
              name="page"
              chevron="down"
              value={String(page)}
              onChange={(value) => go(href(Number(value)))}
              options={Array.from({ length: totalPages }, (_, i) => ({
                value: String(i + 1),
                label: t("pager.page", { page: n(i + 1), total: n(totalPages) }),
              }))}
              ariaLabel={`${t("pager.pageLabel")}: ${t("pager.page", { page: n(page), total: n(totalPages) })}`}
              searchLabel={t("pager.pageSearch")}
              {...menu}
            />
          </div>
          {page < totalPages ? (
            <Link href={href(page + 1)} rel="next" scroll={false} className="adm-act" aria-label={t("pager.next")}>
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : (
            <span className="adm-act rev-off" aria-hidden="true">
              <ChevronRight />
            </span>
          )}
        </div>
      )}
    </nav>
  );
}
