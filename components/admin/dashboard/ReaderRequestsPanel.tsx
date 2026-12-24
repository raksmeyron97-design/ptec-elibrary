import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { CollectionPulse, ReaderRequestStatus } from "@/lib/admin/collection-pulse";
import DashPanel from "./DashPanel";
import { relativeFromNow } from "./formatters";

const STATUS_CLASS: Record<ReaderRequestStatus, string> = {
  pending: "dash-status--warn",
  approved: "dash-status--info",
  added: "dash-status--ok",
  rejected: "dash-status--neutral",
};

/**
 * "Reader requests": what readers asked the library to find (or offered to
 * deposit), newest first, with the number waiting.
 *
 * It shows WHAT was asked, never WHO asked: a glance panel on the most-visited
 * admin page is the wrong place to put readers' names, and the queue itself
 * (/admin/book-requests) is where a librarian acts on a request.
 *
 * `data === null` is "could not be read", which is said as such — it must not
 * collapse into the empty state, because "no reader has asked for anything"
 * and "the database did not answer" are opposite claims.
 */
export default function ReaderRequestsPanel({
  data,
  href,
  generatedAt,
}: {
  data: CollectionPulse["requests"];
  href: string;
  generatedAt: string;
}) {
  const t = useTranslations("adminDashboard.library.requests");
  const locale = useLocale();
  const now = new Date(generatedAt).getTime();

  return (
    <DashPanel
      id="requests"
      title={t("title")}
      note={data ? t("subtitle", { count: data.pending }) : undefined}
      inTab
      action={
        <Link href={href} className="dash-link">
          {t("open")}
        </Link>
      }
    >
      {data === null ? (
        <p className="dash-none">{t("unavailable")}</p>
      ) : data.latest.length === 0 ? (
        <p className="dash-none">{t("empty")}</p>
      ) : (
        <ul className="dash-list">
          {data.latest.map((r) => (
            <li key={r.id} className="dash-item">
              <span className="dash-item-main">
                <span className="dash-item-title dash-clamp" dir="auto">
                  {r.title}
                </span>
                <span className="dash-small">
                  <span>{t(`kind.${r.kind}`)}</span>
                  {r.author && (
                    <>
                      {" · "}
                      <span dir="auto">{t("by", { author: r.author })}</span>
                    </>
                  )}
                </span>
              </span>
              <span className={`dash-item-side ${STATUS_CLASS[r.status]}`}>
                <span className="dash-state block">{t(`status.${r.status}`)}</span>
                <time dateTime={r.createdAt} className="dash-small">
                  {relativeFromNow(locale, r.createdAt, now)}
                </time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </DashPanel>
  );
}
