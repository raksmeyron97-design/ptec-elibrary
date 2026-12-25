import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ClipboardCheck } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import {
  DEFAULT_REVIEW_QUERY,
  REVIEW_QUEUES,
  reviewListHref,
  type ReviewCounts,
  type ReviewQueue,
} from "@/lib/catalogs/review";
import { REVIEW_TASK_IDS, type ReviewTaskId } from "@/lib/catalogs/review-tasks";
import OpenTasks from "./OpenTasks";

/** Librarian review at a glance: one line per queue. Unknown counts are said to be unknown, never 0. */
export default async function ReviewOverview({
  counts,
  tasks,
}: {
  counts: ReviewCounts | null;
  tasks: Record<ReviewQueue, Partial<Record<ReviewTaskId, number>>> | null;
}) {
  const t = await getTranslations("adminCatalog.list");
  const tr = await getTranslations("adminCatalog.review");
  const nf = numberFormat(await getLocale());
  const queueHref = (language: ReviewQueue) => reviewListHref({ ...DEFAULT_REVIEW_QUERY, language });

  return (
    <section className="cat-part" aria-labelledby="catalog-review-heading">
      <div className="cat-part-head">
        <h2 id="catalog-review-heading">{tr("overviewHeading")}</h2>
        {tasks && (
          <OpenTasks>
            <table className="adm-table cat-tasks">
              <caption className="sr-only">{t("work.open")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("workTask")}</th>
                  {REVIEW_QUEUES.map((queue) => (
                    <th key={queue} scope="col">{tr(`queue.${queue}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {REVIEW_TASK_IDS.filter((id) => REVIEW_QUEUES.some((queue) => tasks[queue][id])).map((id) => (
                  <tr key={id}>
                    <th scope="row">{tr(`task.${id}`)}</th>
                    {REVIEW_QUEUES.map((queue) => {
                      const n = tasks[queue][id] ?? 0;
                      return (
                        <td key={queue}>
                          {n ? (
                            <Link
                              className="adm-link"
                              href={reviewListHref({ ...DEFAULT_REVIEW_QUERY, language: queue, task: id })}
                              aria-label={t("workLinkAria", { count: nf.format(n), task: tr(`task.${id}`), queue: tr(`queue.${queue}`) })}
                            >
                              {nf.format(n)}
                            </Link>
                          ) : (
                            nf.format(0)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </OpenTasks>
        )}
      </div>

      {counts ? (
        <>
          <table className="cat-overview">
            <caption className="sr-only">{tr("overviewHeading")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("work.queue")}</th>
                <th scope="col">{t("work.records")}</th>
                <th scope="col">{tr("status.needs_review")}</th>
                <th scope="col">{tr("status.in_review")}</th>
                <th scope="col">{tr("status.verified")}</th>
                <th scope="col">{tr("status.blocked")}</th>
                <td />
              </tr>
            </thead>
            <tbody>
              {REVIEW_QUEUES.map((queue) => {
                const c = counts[queue];
                return (
                  <tr key={queue}>
                    <th scope="row">{tr(`queue.${queue}`)}</th>
                    <td data-label={t("work.records")}>{nf.format(c.total)}</td>
                    <td data-label={tr("status.needs_review")} className={c.needsReview ? "adm-word--wait" : undefined}>
                      {nf.format(c.needsReview)}
                    </td>
                    <td data-label={tr("status.in_review")}>{nf.format(c.inReview)}</td>
                    <td data-label={tr("status.verified")}>{nf.format(c.verified)}</td>
                    <td data-label={tr("status.blocked")}>{nf.format(c.blocked)}</td>
                    <td>
                      <Link href={queueHref(queue)} className="adm-link">
                        <ClipboardCheck aria-hidden="true" />
                        {tr(`continue.${queue}`)}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {counts.noLanguage > 0 && (
            <p className="cat-hint">
              {t("noLanguage", { count: counts.noLanguage, n: nf.format(counts.noLanguage) })}{" "}
              <Link href="/admin/catalogs?need=nolang" className="adm-link" scroll={false}>
                {t("showThem")}
              </Link>
            </p>
          )}
        </>
      ) : (
        <p className="cat-hint">
          {tr("countsUnavailable")}{" "}
          <Link href="/admin/catalogs/review" className="adm-link">{tr("overviewAll")}</Link>
        </p>
      )}
    </section>
  );
}
