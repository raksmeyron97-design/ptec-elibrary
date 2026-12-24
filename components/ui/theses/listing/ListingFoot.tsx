import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getThesisProgramGroups, getThesisYearGroups, programName } from "@/lib/theses/browse.server";

const LINK = "focus-field rounded-sm font-semibold text-brand hover:underline max-lg:inline-flex max-lg:min-h-9 max-lg:items-center";

/**
 * The quiet lines after the list: how to add a thesis, the year and programme
 * pages (SEO Phase 3.5), and the one index of every thesis. Only year and
 * programme pages that exist are linked (lib/theses/browse.ts). A failed read
 * leaves those two lines out: the list already reaches every thesis.
 */
export default async function ListingFoot() {
  const locale = await getLocale();
  const [t, tList, years, programs] = await Promise.all([
    getTranslations("theses"),
    getTranslations("theses.list"),
    getThesisYearGroups().catch(() => []),
    getThesisProgramGroups().catch(() => []),
  ]);
  const programNames = await Promise.all(programs.map((p) => programName(p.key, locale)));
  const lines = [
    { label: t("browseByYear"), links: years.map((y) => ({ href: `/theses/year/${y.key}`, text: String(y.key), count: y.count })) },
    {
      label: t("browseByProgram"),
      links: programs.map((p, i) => ({ href: `/theses/program/${p.key}`, text: programNames[i], count: p.count })),
    },
  ].filter((line) => line.links.length > 0);

  return (
    <div className="mt-6 grid gap-2.5 border-t border-divider pt-6 text-[15px] leading-[1.6] text-text-body [&:lang(km)]:leading-[1.75]">
      <p>
        {tList("growing")} <strong className="font-semibold text-text-heading">{tList("depositLead")}</strong>{" "}
        <Link href="/?action=deposit#contribute" className={LINK}>
          {tList("depositLink")}
        </Link>
      </p>
      {lines.length > 0 && (
        <nav aria-label={tList("browse")} className="grid gap-2.5">
          {lines.map((line) => (
            <p key={line.label}>
              <span className="text-text-muted">{tList("browseLine", { label: line.label })}</span>{" "}
              {line.links.map((link, i) => (
                <span key={link.href}>
                  {i > 0 && " · "}
                  <Link href={link.href} className={LINK}>
                    {link.text}
                  </Link>{" "}
                  <span className="text-text-muted">({link.count})</span>
                </span>
              ))}
            </p>
          ))}
        </nav>
      )}
      <p>
        <Link href="/theses/summary" className={LINK}>
          {tList("summaryLink")}
        </Link>
      </p>
    </div>
  );
}
