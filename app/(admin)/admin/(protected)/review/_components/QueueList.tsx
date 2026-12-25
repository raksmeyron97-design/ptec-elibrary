"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { ReviewItem } from "@/app/actions/review";
import type { CanonicalStatus } from "@/lib/content-status";
import { isPendingView } from "@/lib/review/queues";
import { SearchField } from "@/components/admin/kit";
import DashCover from "@/components/admin/dashboard/DashCover";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import QueuePager from "./QueuePager";
import { hasAuthor, itemKey, statusWord, useMissingFields } from "./record-info";
import { queueHref } from "./queue-url";
import type { QueueView } from "./ReviewQueueClient";

export default function QueueList({
  rows,
  openKey,
  query,
  onQuery,
  onPick,
  view,
  statusCounts,
  viewerId,
}: {
  rows: ReviewItem[];
  openKey?: string;
  query: string;
  onQuery: (value: string) => void;
  onPick: (item: ReviewItem) => void;
  view: QueueView;
  statusCounts: { value: CanonicalStatus | "all"; count: number }[];
  viewerId: string;
}) {
  const t = useTranslations("adminReview");
  const nf = numberFormat(useLocale());
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const go = (href: string) => startLoading(() => router.push(href, { scroll: false }));

  return (
    <section className="adm-pane rev-pane" aria-label={t("tabs.label")} aria-busy={loading}>
      <div className="adm-tools rev-tools">
        <SearchField value={query} onChange={onQuery} placeholder={t("find")} />
        {isPendingView(view.tab) && (
          <div className="rev-pick">
            <SearchableSelect
              name="status"
              chevron="down"
              value={view.status}
              onChange={(status) => go(queueHref({ tab: view.tab, status, size: view.size }))}
              options={statusCounts.map(({ value, count }) => ({
                value,
                label:
                  value === "all"
                    ? t("filters.allStatuses")
                    : t("filters.option", { status: t(`status.${value}`), count: nf.format(count) }),
              }))}
              ariaLabel={`${t("filters.label")}: ${view.status === "all" ? t("filters.allStatuses") : t(`status.${view.status}`)}`}
              searchLabel={t("filters.search")}
              searchPlaceholder={t("menuSearch")}
              noResultsText={t("menuNoResults")}
              menuClassName="rev-menu"
            />
          </div>
        )}
      </div>

      {rows.length > 0 ? (
        <ul className="rev-list">
          {rows.map((item) => (
            <Row
              key={itemKey(item)}
              item={item}
              current={itemKey(item) === openKey}
              live={!isPendingView(view.tab)}
              viewerId={viewerId}
              onPick={() => onPick(item)}
            />
          ))}
        </ul>
      ) : (
        <div data-empty="" tabIndex={-1} role="status" className="rev-none">
          <p className="adm-title">{t("noMatch.title")}</p>
          <p className="adm-meta">{t("noMatch.description")}</p>
          <button type="button" className="adm-link" onClick={() => onQuery("")}>
            {t("noMatch.clear")}
          </button>
        </div>
      )}

      <QueuePager view={view} go={go} />
    </section>
  );
}

function Row({
  item,
  current,
  live,
  viewerId,
  onPick,
}: {
  item: ReviewItem;
  current: boolean;
  /** Already published: the status is the same on every row, so the type and date say more. */
  live: boolean;
  viewerId: string;
  onPick: () => void;
}) {
  const t = useTranslations("adminReview");
  const locale = useLocale();
  const missing = useMissingFields(item);
  const reviewer = item.assignedReviewer;
  const infoId = `rev-info-${itemKey(item)}`;

  return (
    <li className="adm-pane-row rev-row">
      <DashCover coverUrl={item.coverUrl} seed={item.id} category={item.facts.category} />
      <div className="rev-row-text">
        {/* The button covers the whole row (its ::after), so the row is one target. */}
        <button type="button" className="adm-title" aria-current={current} aria-describedby={infoId} onClick={onPick}>
          {item.title}
        </button>
        <div id={infoId}>
          <p className="adm-meta">{hasAuthor(item) ? item.author : t("record.unknownAuthor")}</p>
          <p className="rev-row-facts">
            {live ? (
              <>
                <span>{item.type === "book" ? t("typeBook") : t("typeThesis")}</span>
                <span>
                  {dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(item.createdAt))}
                </span>
              </>
            ) : (
              <span className={statusWord(item.status)}>{t(`status.${item.status}`)}</span>
            )}
            {(!live || reviewer) && (
              <span>
                {!reviewer
                  ? t("details.unassigned")
                  : reviewer.id === viewerId
                    ? t("assignedToYou")
                    : t("assignedTo", { name: reviewer.name })}
              </span>
            )}
            <span>{item.quality.score}%</span>
          </p>
          {missing && <p className="rev-bad">{t("missing", { fields: missing })}</p>}
        </div>
      </div>
    </li>
  );
}
