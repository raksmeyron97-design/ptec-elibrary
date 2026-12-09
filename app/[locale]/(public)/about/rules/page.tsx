import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Ban, Check, Phone } from "lucide-react";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { toAboutLocale, formatDate, formatNumber, localized } from "@/lib/about/format";
import {
  ABOUT_CONTENT_REVIEWED_AT,
  BORROWING_ALLOWANCES,
  CONDUCT_RULES,
  PENALTIES,
  RULES_POLICY_VERSION,
  RULE_CATEGORIES,
} from "@/lib/about/content";
import type { BorrowingAllowance } from "@/lib/about/types";
import AboutPageShell from "@/components/about/AboutPageShell";
import PrintPageAction from "@/components/about/PrintPageAction";
import {
  ActionRow,
  AboutArrowLink,
  AboutExternalAction,
  AboutLinkAction,
} from "@/components/about/actions";
import {
  AboutSection,
  ContentLastUpdated,
  Note,
  SubHeading,
  accent,
  GOLD,
  tableClass,
} from "@/components/about/primitives";
import { siteNameFor } from "@/lib/seo/brand";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.rules" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/rules", locale);
  // The document <title> gets the brand from the site's titleTemplate
  // ("%s · PTEC Library"), so `title` must NOT repeat it. An Open Graph title
  // travels alone into a social card, so that one is branded explicitly.
  const title = t("metaTitle");
  const description = t("metaDescription");
  const socialTitle = `${title} · ${siteNameFor(org, locale)}`;

  // One builder, so this block cannot drift from its four identical siblings
  // again: all five hand-wrote siteName + locale and none of them carried
  // og:locale:alternate or an og:image:alt, verified absent on production
  // 2026-09-20.
  const openGraph = buildOpenGraph({
    locale,
    org,
    title: socialTitle,
    description,
    type: "website" as const,
    url: alternates.canonical,
  });

  return {
    title,
    description,
    alternates,
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: openGraph.images,
    }),
  };
}

/** One audience's loan period for one language column, with its renewal
 *  note. `default` (staff) answers for both columns. */
function loanFor(allowance: BorrowingAllowance | undefined, key: "khmer" | "english") {
  return (
    allowance?.loanDays.find((loan) => loan.key === key) ??
    allowance?.loanDays.find((loan) => loan.key === "default") ??
    null
  );
}

export default async function LibraryRulesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);
  const otherLocale = locale === "km" ? "en" : "km";

  const [t, tr, trOther, tt, cfg] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.rules"),
    getTranslations({ locale: otherLocale, namespace: "about.rules" }),
    getTranslations("about.timings"),
    getSiteConfig(),
  ]);

  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);
  const reviewedLabel = reviewedDate ? t("meta.reviewed", { date: reviewedDate }) : null;
  const versionLabel = t("meta.policyVersion", { version: RULES_POLICY_VERSION });
  const students = BORROWING_ALLOWANCES.find((a) => a.audience === "students");
  const staff = BORROWING_ALLOWANCES.find((a) => a.audience === "staff");

  // The borrowing table's rows. Online users have no physical allowance; the
  // row states what they DO get rather than leaving cells blank.
  const days = (count: number) => tr("quick.days", { count: formatNumber(count, locale) ?? count });
  const loanCell = (allowance: BorrowingAllowance | undefined, key: "khmer" | "english") => {
    const loan = loanFor(allowance, key);
    if (!loan) return { value: "—", sub: null };
    return { value: days(loan.days), sub: localized(loan.renewal, locale) };
  };
  const borrowingRows = [
    {
      id: "students",
      label: tr("quick.forStudents"),
      sub: null as string | null,
      items: students ? (formatNumber(students.maxItems, locale) ?? "") : "—",
      khmer: loanCell(students, "khmer"),
      english: loanCell(students, "english"),
    },
    {
      id: "staff",
      label: tr("quick.forStaff"),
      sub: null,
      items: staff ? (formatNumber(staff.maxItems, locale) ?? "") : "—",
      khmer: loanCell(staff, "khmer"),
      english: loanCell(staff, "english"),
    },
    {
      id: "online",
      label: tr("audience.online"),
      sub: tt("digital.heading"),
      items: tr("quick.noLimit"),
      khmer: { value: tt("digital.alwaysOpen"), sub: null },
      english: { value: tt("digital.alwaysOpen"), sub: null },
    },
  ];
  const columns = [
    { key: "items", label: tr("quick.maxItems") },
    { key: "khmer", label: tr("quick.khmerBooks") },
    { key: "english", label: tr("quick.englishBooks") },
  ] as const;

  const dos = CONDUCT_RULES.filter((rule) => rule.kind === "do");
  const donts = CONDUCT_RULES.filter((rule) => rule.kind === "dont");

  const sections = [
    { id: "borrowing", label: tr("quick.heading") },
    { id: "rules", label: tr("categories.heading") },
    { id: "conduct", label: tr("conduct.heading") },
    { id: "penalties", label: tr("penalties.heading") },
    { id: "online", label: tr("online.heading") },
    { id: "questions", label: tr("official.questions") },
  ];

  return (
    <AboutPageShell
      page="rules"
      locale={locale}
      sections={sections}
      hero={{
        category: tr("category"),
        title: tr.rich("titleRich", { accent }),
        secondaryTitle: trOther("title"),
        secondaryLang: otherLocale,
        intro: tr("intro"),
        action: (
          <>
            <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone}>
              {t("actions.askLibrarian")}
            </AboutExternalAction>
            <PrintPageAction label={t("meta.print")} hint={t("meta.printHint")} />
          </>
        ),
        meta: <ContentLastUpdated reviewedLabel={reviewedLabel} versionLabel={versionLabel} />,
      }}
    >
      {/* ── Borrowing at a glance ────────────────────────────────────────
          One table answers the three questions people arrive with. On a
          phone it becomes one definition block per audience, because a
          four-column table there is a horizontal scroll. Both are rendered
          from the same rows; only one is shown at a time. */}
      <AboutSection id="borrowing" title={tr("quick.heading")} description={tr("quick.intro")}>
        <div className={`${tableClass.wrap} hidden sm:block`}>
          <table className={tableClass.table}>
            <caption className="sr-only">{tr("quick.heading")}</caption>
            <colgroup>
              <col className="w-[32%]" />
              <col className="w-[20%]" />
              <col className="w-[24%]" />
              <col className="w-[24%]" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={tableClass.thCol}>
                  <span className="sr-only">{tr("quick.reader")}</span>
                </th>
                {columns.map((col) => (
                  <th key={col.key} scope="col" className={tableClass.thCol}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {borrowingRows.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className={tableClass.thRow}>
                    <span className="about-wrap">{row.label}</span>
                    {row.sub && <span className={tableClass.sub}>{row.sub}</span>}
                  </th>
                  <td className={tableClass.td}>{row.items}</td>
                  {([["km", row.khmer], ["en", row.english]] as const).map(([lang, cell]) => (
                    <td key={lang} className={tableClass.td}>
                      {cell.value}
                      {cell.sub && (
                        <span lang={cell.sub.lang} className={tableClass.sub}>
                          {cell.sub.text}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-divider sm:hidden">
          {borrowingRows.map((row) => (
            <div key={row.id} className="border-b border-divider/60 py-4">
              <p className="about-wrap mb-2 text-[15px] font-semibold text-text-heading">
                {row.label}
                {row.sub && <span className="font-normal text-text-muted"> · {row.sub}</span>}
              </p>
              <dl>
                {columns.map((col) => {
                  const cell =
                    col.key === "items"
                      ? { value: row.items, sub: null }
                      : col.key === "khmer"
                        ? row.khmer
                        : row.english;
                  return (
                    <div key={col.key} className="flex justify-between gap-3 py-1 text-[14px]">
                      <dt className="about-wrap text-text-muted">{col.label}</dt>
                      <dd className="about-wrap text-right text-text-heading">
                        {cell.value}
                        {cell.sub && (
                          <span lang={cell.sub.lang} className={tableClass.sub}>
                            {cell.sub.text}
                          </span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
        <Note>
          {tr("audience.visitors")}: {tr("audience.noBorrowingBody")}
        </Note>
      </AboutSection>

      {/* ── The rules in full ────────────────────────────────────────────
          A plain numbered list, server-rendered and open: findable with the
          browser's find-in-page, indexable, and present in a printed copy
          without any JavaScript. */}
      <AboutSection id="rules" title={tr("categories.heading")} description={tr("official.body")}>
        <ol className="border-t border-divider">
          {RULE_CATEGORIES.map((category, index) => {
            const title = localized(category.title, locale);
            if (!title) return null;
            return (
              <li
                key={category.id}
                id={`rule-${category.id}`}
                className="grid scroll-mt-28 grid-cols-[28px_minmax(0,1fr)] border-b border-divider/60 py-5 lg:scroll-mt-6 lg:grid-cols-[44px_minmax(0,1fr)]"
              >
                <span
                  aria-hidden="true"
                  className={`text-[14px] font-semibold leading-[1.6] tabular-nums lg:text-[15px] ${GOLD}`}
                >
                  {formatNumber(index + 1, locale)}.
                </span>
                <div className="min-w-0">
                  <SubHeading lang={title.lang}>{title.text}</SubHeading>
                  <ul className="about-measure mt-2 flex flex-col gap-1.5">
                    {category.clauses.map((clause) => {
                      const text = localized(clause, locale);
                      if (!text) return null;
                      return (
                        // Keyed by the Khmer original, the clause's stable
                        // identity — an index would shift if one were inserted.
                        <li
                          key={clause.km || clause.en}
                          lang={text.lang}
                          className="about-copy relative pl-4 text-[14px] text-text-body lg:text-[15px]"
                        >
                          <span aria-hidden="true" className="absolute left-0 top-0 text-text-muted">
                            –
                          </span>
                          {text.text}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            );
          })}
        </ol>
      </AboutSection>

      {/* ── In the library ───────────────────────────────────────────────
          Two lists. "Please do" vs "Not permitted" is carried by the list
          heading and the icon shape (check / no-symbol), so colour is never
          the only signal. */}
      <AboutSection id="conduct" title={tr("conduct.heading")} description={tr("conduct.intro")}>
        <div className="grid gap-8 sm:grid-cols-2 sm:gap-10">
          {[
            { key: "do", heading: tr("conduct.do"), rules: dos, Icon: Check, color: "text-success" },
            { key: "dont", heading: tr("conduct.dont"), rules: donts, Icon: Ban, color: "text-danger" },
          ].map((list) => (
            <div key={list.key}>
              <h3 className="about-title mb-1 text-[14px] font-semibold text-text-heading">
                {list.heading}
              </h3>
              <ul className="border-t border-divider">
                {list.rules.map((rule) => {
                  const text = localized(rule.text, locale);
                  if (!text) return null;
                  return (
                    <li
                      key={rule.id}
                      className="flex items-start gap-3 border-b border-divider/60 py-[11px] text-[15px] leading-[1.6] text-text-heading"
                    >
                      <list.Icon className={`mt-[3px] size-4 shrink-0 ${list.color}`} aria-hidden="true" />
                      <span lang={text.lang} className="about-wrap">
                        {text.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </AboutSection>

      {/* ── Penalties ────────────────────────────────────────────────────
          A plain table. A serious breach is marked in words, in red text
          under the situation — never a coloured box. */}
      <AboutSection id="penalties" title={tr("penalties.heading")} description={tr("penalties.intro")}>
        <div className={tableClass.wrap}>
          <table className={tableClass.table}>
            <caption className="sr-only">{tr("penalties.heading")}</caption>
            <colgroup>
              <col className="w-[40%]" />
              <col className="w-[60%]" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={tableClass.thCol}>
                  {tr("penalties.trigger")}
                </th>
                <th scope="col" className={tableClass.thCol}>
                  {tr("penalties.consequence")}
                </th>
              </tr>
            </thead>
            <tbody>
              {PENALTIES.map((penalty) => {
                const trigger = localized(penalty.trigger, locale);
                const consequence = localized(penalty.consequence, locale);
                if (!trigger || !consequence) return null;
                return (
                  <tr key={penalty.id}>
                    <th scope="row" className={tableClass.thRow}>
                      <span lang={trigger.lang} className="about-wrap">
                        {trigger.text}
                      </span>
                      {penalty.tone === "prohibited" && (
                        <span className="mt-1 block text-[12px] font-semibold text-danger">
                          {tr("penalties.prohibitedLabel")}
                        </span>
                      )}
                    </th>
                    <td lang={consequence.lang} className={`${tableClass.td} about-wrap text-text-body`}>
                      {consequence.text}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </AboutSection>

      {/* ── Online access ────────────────────────────────────────────── */}
      <AboutSection id="online" title={tr("online.heading")}>
        <p className="about-copy about-measure text-[15px] text-text-body lg:text-[16px]">
          {tr("audience.onlineBody")}
        </p>
        <div className="mt-2" data-about-print="hide">
          <AboutArrowLink href="/books">{t("actions.browseELibrary")}</AboutArrowLink>
        </div>
      </AboutSection>

      {/* ── Questions ────────────────────────────────────────────────────
          No "download the PDF" action: the library has not supplied an
          official policy document, and linking a generated file would present
          it as the authoritative text. Print instead. */}
      <AboutSection id="questions" title={tr("official.questions")}>
        <p className="about-copy about-measure text-[15px] text-text-body lg:text-[16px]">
          {tr("official.questionsBody")}
        </p>
        <ContentLastUpdated
          reviewedLabel={reviewedLabel}
          versionLabel={versionLabel}
          className="mt-3"
        />
        <ActionRow className="mt-5">
          <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone} variant="primary">
            {t("actions.callLibrary")}
          </AboutExternalAction>
          <AboutLinkAction href="/contact">{t("actions.contactLibrary")}</AboutLinkAction>
          <PrintPageAction label={t("meta.print")} hint={t("meta.printHint")} />
        </ActionRow>
      </AboutSection>
    </AboutPageShell>
  );
}
