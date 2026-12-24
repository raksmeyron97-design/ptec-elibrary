// The Journals tab: every journal with a public article, A to Z, one line of
// facts each. A journal without one is left out — its page is an empty shell.
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import type { JournalSummary } from "@/lib/journals/data";
import { langFor } from "@/lib/i18n/script";
import { journalIssns } from "@/lib/journals/issn";
import { journalTitle } from "@/lib/journals/types";
import { journalPath, PTEC_PUBLICATIONS_URL } from "@/lib/journals/urls";
import { frequencyCode } from "@/lib/journals/vocab";
import { JOURNAL_LINK, LIST_TITLE_LINK } from "@/components/ui/journals/JournalLayout";

export default async function JournalIndex({
  journals,
  locale,
}: {
  /** Null when the list could not be read, which is not "there are none". */
  journals: readonly JournalSummary[] | null;
  locale: string;
}) {
  const [t, tHub] = await Promise.all([
    getTranslations({ locale, namespace: "journals" }),
    getTranslations({ locale, namespace: "journals.hub" }),
  ]);
  const listed = (journals ?? [])
    .map((journal) => ({ journal, title: journalTitle(journal, locale) }))
    .sort((a, b) => a.title.localeCompare(b.title, locale) || a.journal.id.localeCompare(b.journal.id));

  return (
    <section aria-labelledby="journal-index-heading" className="pt-2 lg:pt-3">
      <h2 id="journal-index-heading" className="sr-only">{tHub("journalsTab")}</h2>
      {listed.length === 0 ? (
        <p className="py-8 text-[16px] text-text-body">{tHub(journals ? "noJournals" : "journalsUnavailable")}</p>
      ) : (
        <ol>
          {listed.map(({ journal, title }) => {
            const publisher = (locale === "km" && journal.publisher_name_km) || journal.publisher_name;
            const code = frequencyCode(journal.frequency);
            const issn = journalIssns(journal)[0];
            const facts = [
              journal.access_model && t(`accessModel.${journal.access_model}`),
              code ? t(`frequencyValue.${code}`) : journal.frequency,
              journal.start_year && t("since", { year: String(journal.start_year) }),
              issn && `${t("issn")} ${issn.value}`,
            ].filter(Boolean);
            return (
              <li
                key={journal.id}
                className="flex flex-col gap-x-10 gap-y-2 border-t border-divider py-5 first:border-t-0 sm:flex-row sm:justify-between lg:py-6"
              >
                <div className="min-w-0">
                  <h3
                    lang={langFor(title, locale) ?? undefined}
                    className="break-words font-record text-[21px] font-semibold leading-[1.3] lg:text-[23px] [&:lang(km)]:leading-[1.6]"
                  >
                    <Link href={journalPath(journal.slug)} className={LIST_TITLE_LINK}>{title}</Link>
                  </h3>
                  {publisher && (
                    <p lang={langFor(publisher, locale) ?? undefined} className="mt-1 text-[15px] text-text-heading">{publisher}</p>
                  )}
                  {facts.length > 0 && <p className="mt-0.5 text-[14.5px] text-text-muted">{facts.join(" · ")}</p>}
                </div>
                <p className="shrink-0 text-[15px] text-text-muted sm:mt-1">
                  {t("articleCount", { count: journal.articleCount })}
                  {journal.issueCount > 0 && <> · {t("issueCount", { count: journal.issueCount })}</>}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      <p className="border-t border-divider py-5 text-[15px] text-text-muted">
        {tHub.rich("ownPublications", {
          link: (chunks) => (
            <a href={PTEC_PUBLICATIONS_URL} target="_blank" rel="noopener noreferrer" className={`${JOURNAL_LINK} underline`}>
              {chunks}
              <span className="sr-only"> ({t("opensNewTab")})</span>
            </a>
          ),
        })}
      </p>
    </section>
  );
}
