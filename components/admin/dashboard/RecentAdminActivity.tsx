import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import type { AdminActivityEntry } from "@/lib/admin/intelligence";
import DashPanel from "./DashPanel";
import { relativeFromNow } from "./formatters";

/** "user_password.reset_sent" → "User password reset sent" when unmapped. */
const humanise = (action: string) =>
  action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/**
 * The last few administrative actions, so an admin can see what colleagues
 * changed before wondering why a number moved. Rendered only for ADMIN_ROLES —
 * the audit trail names administrators and the records they touched, so the
 * caller gates it; actions touching personal data say so.
 *
 * Consecutive identical actions by one administrator are collapsed upstream
 * (`groupConsecutiveActivity`), so a bulk import is one line, not forty.
 */
export default async function RecentAdminActivity({
  entries,
  logsHref,
  generatedAt,
}: {
  entries: AdminActivityEntry[];
  logsHref: string;
  generatedAt: string;
}) {
  const [t, locale] = await Promise.all([getTranslations("adminDashboard.activity"), getLocale()]);
  const now = new Date(generatedAt).getTime();
  const relative = (iso: string) => relativeFromNow(locale, iso, now);

  return (
    <DashPanel
      id="activity"
      title={t("title")}
      note={t("subtitle")}
      inTab
      action={
        <Link href={logsHref} className="dash-link">
          {t("viewLog")}
        </Link>
      }
    >
      {entries.length === 0 ? (
        <p className="dash-none">{t("empty")}</p>
      ) : (
        <ol className="dash-list">
          {entries.map((e, i) => {
            const body = (
              <>
                <span className="dash-item-main">
                  <span className="dash-item-title">
                    {e.labelKey ? t(`action.${e.labelKey}`) : humanise(e.action)}
                    {e.repeats > 1 && ` ×${e.repeats}`}
                  </span>
                  <span className="dash-small">
                    {e.actor}
                    {e.sensitive && ` · ${t("sensitive")}`}
                  </span>
                </span>
                <time dateTime={e.createdAt} className="dash-small">
                  {relative(e.createdAt)}
                </time>
              </>
            );
            return (
              <li key={`${e.action}-${e.createdAt}-${i}`}>
                {e.href ? (
                  <Link href={e.href} className="dash-item">
                    {body}
                  </Link>
                ) : (
                  <div className="dash-item">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </DashPanel>
  );
}
