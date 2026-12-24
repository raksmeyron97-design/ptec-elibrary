import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { RecentRecord } from "@/lib/admin/intelligence";
import DashPanel from "./DashPanel";
import DashCover from "./DashCover";
import { relativeFromNow } from "./formatters";

type StatusKey = "published" | "scheduled" | "draft" | "review" | "archived" | "unpublished";

const REVIEW_STATUSES = new Set(["needs_review", "pending_review", "in_review", "changes_requested"]);

/** The workflow word for a record, from the fields the catalog carries. */
export function recentStatus(r: Pick<RecentRecord, "published" | "status">): StatusKey {
  if (r.published) return "published";
  if (r.status === "scheduled") return "scheduled";
  if (r.status && REVIEW_STATUSES.has(r.status)) return "review";
  if (r.status === "archived") return "archived";
  if (r.status === "draft") return "draft";
  return "unpublished";
}

const STATUS_CLASS: Record<StatusKey, string> = {
  published: "dash-status--ok",
  scheduled: "dash-status--info",
  review: "dash-status--warn",
  draft: "dash-status--neutral",
  archived: "dash-status--neutral",
  unpublished: "dash-status--neutral",
};

/**
 * "Recently added": the newest records across the digital collection in any
 * workflow state, so a librarian sees the draft they just created next to what
 * went live. It comes from the catalog the Overview already loaded.
 *
 * A row links to its edit page only when the viewer may edit that type
 * (`editable`, from the route registry).
 */
export default function RecentlyAddedPanel({
  rows,
  editable,
  addHref,
  allHref,
  generatedAt,
}: {
  rows: RecentRecord[];
  editable: Partial<Record<RecentRecord["type"], boolean>>;
  /** Upload page, or null when the viewer cannot add books. */
  addHref: string | null;
  allHref: string | null;
  generatedAt: string;
}) {
  const t = useTranslations("adminDashboard.library.recent");
  const tType = useTranslations("adminDashboard.content.types");
  const locale = useLocale();
  const now = new Date(generatedAt).getTime();

  return (
    <DashPanel
      id="recent"
      title={t("title")}
      note={t("subtitle")}
      inTab
      action={
        <span className="flex gap-5">
          {allHref && (
            <Link href={allHref} className="dash-link">
              {t("all")}
            </Link>
          )}
          {addHref && (
            <Link href={addHref} className="dash-link">
              {t("add")}
            </Link>
          )}
        </span>
      }
    >
      {rows.length === 0 ? (
        <p className="dash-none">{t("empty")}</p>
      ) : (
        <ul className="dash-list">
          {rows.map((r) => {
            const status = recentStatus(r);
            const content = (
              <>
                <DashCover coverUrl={r.coverUrl} seed={r.id} category={r.department} />
                <span className="dash-item-main">
                  <span className="dash-item-title dash-clamp" dir="auto">
                    {r.title}
                  </span>
                  <span className="dash-small" dir="auto">
                    {[tType(r.type), r.department].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={`dash-item-side ${STATUS_CLASS[status]}`}>
                  <span className="dash-state block">{t(`status.${status}`)}</span>
                  <time dateTime={r.createdAt} className="dash-small">
                    {relativeFromNow(locale, r.createdAt, now)}
                  </time>
                </span>
              </>
            );
            return (
              <li key={`${r.type}:${r.id}`}>
                {editable[r.type] ? (
                  <Link href={r.editHref} className="dash-item">
                    {content}
                  </Link>
                ) : (
                  <div className="dash-item">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </DashPanel>
  );
}
