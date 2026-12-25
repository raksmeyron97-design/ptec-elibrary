import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Pencil } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Check, Finding } from "@/components/admin/insights/parts";
import { TITLE_TRUNCATION_LENGTH, type CatalogueTextReport } from "@/lib/admin/catalogue-text-report";

// Read-only check of catalogue text: how much of the library's prose is one
// sentence with the title swapped in, and which titles were cut by a process
// upstream of this codebase.
//
// There is deliberately no "fix" button. The grade number a cut title lost is
// on the book's title page and nowhere in this database, and a generated
// replacement description would be fluent prose about a book nothing here has
// read. Both are a librarian's work; this ranks it.

/** How many of each family to draw. The rest are counted, not listed. */
const TEMPLATES_SHOWN = 6;
const TITLES_SHOWN = 12;

export default async function CatalogueTextAudit({ data }: { data: CatalogueTextReport }) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality.catalogueText"), getLocale()]);
  const nf = numberFormat(locale);
  const { templates, truncatedTitles, counts } = data;
  const healthy = templates.length === 0 && truncatedTitles.length === 0;

  return (
    <Check
      title={t("title")}
      note={t("subtitle", { examined: nf.format(counts.examined) })}
      ok={healthy}
      result={
        healthy
          ? t("healthyTitle")
          : [
              counts.templated > 0 && t("templatedBadge", { percent: nf.format(Math.round(counts.templatedShare * 100)) }),
              counts.truncatedTitles > 0 && t("truncatedBadge", { count: counts.truncatedTitles }),
            ]
              .filter(Boolean)
              .join(", ")
      }
    >
      {healthy ? <p>{t("healthyBody")}</p> : <p>{t("note")}</p>}

      {templates.length > 0 && (
        <>
          <h3>{t("templatesTitle")}</h3>
          <p>{t("templatesLead", { templated: counts.templated, described: counts.described, groups: counts.templateGroups })}</p>
          <ul className="ains-list">
            {templates.slice(0, TEMPLATES_SHOWN).map((template) => (
              <li key={template.key}>
                <div className="min-w-0">
                  <p dir="auto">{template.sample}</p>
                  <p className="ains-facts">
                    {template.examples.map((example) => (
                      <Link key={example.id} href={example.editUrl} prefetch={false} className="adm-link" dir="auto">
                        {example.title}
                      </Link>
                    ))}
                  </p>
                </div>
                <b>{t("booksCount", { count: nf.format(template.count) })}</b>
              </li>
            ))}
          </ul>
          {templates.length > TEMPLATES_SHOWN && <p>{t("moreTemplates", { count: templates.length - TEMPLATES_SHOWN })}</p>}
        </>
      )}

      {truncatedTitles.length > 0 && (
        <>
          <h3>{t("truncatedTitle")}</h3>
          <p>
            {t("truncatedLead", {
              count: counts.truncatedTitles,
              length: TITLE_TRUNCATION_LENGTH,
              colliding: counts.truncatedAndColliding,
            })}
          </p>
          <ul className="ains-list">
            {truncatedTitles.slice(0, TITLES_SHOWN).map((finding) => (
              <Finding
                key={finding.id}
                title={finding.title}
                note={finding.sharedWith > 0 ? t("sharedWith", { count: finding.sharedWith }) : undefined}
              >
                <Link
                  href={finding.editUrl}
                  prefetch={false}
                  className="adm-act"
                  title={t("retitle")}
                  aria-label={t("retitleAria", { title: finding.title })}
                >
                  <Pencil aria-hidden="true" />
                </Link>
              </Finding>
            ))}
          </ul>
          {truncatedTitles.length > TITLES_SHOWN && <p>{t("moreTitles", { count: truncatedTitles.length - TITLES_SHOWN })}</p>}
        </>
      )}
    </Check>
  );
}
