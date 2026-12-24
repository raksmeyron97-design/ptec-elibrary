import { getTranslations, getLocale } from "next-intl/server";
import { dateTimeFormat } from "./formatters";
import { RefreshButton } from "./DashboardNav";

/**
 * The foot of every view: when the numbers were read, a way to read them
 * again, and what they leave out.
 *
 * Dashboard data is queried per request with no cache, so freshness equals
 * render time. If a section did fail, its own boundary reports it; this line
 * never claims stale data is live.
 */
export default async function DataFreshnessBar({ generatedAt, notes = [] }: { generatedAt: string; notes?: string[] }) {
  const [t, locale] = await Promise.all([getTranslations("adminDashboard.states"), getLocale()]);
  const time = dateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(generatedAt));

  return (
    <footer className="dash-foot">
      <span>{t("freshness", { time })}</span>
      <RefreshButton />
      {notes.map((note) => (
        <span key={note}>{note}</span>
      ))}
    </footer>
  );
}
