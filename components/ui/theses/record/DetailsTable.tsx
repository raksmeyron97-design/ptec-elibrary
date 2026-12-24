import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Fact, ThesisRecord } from "@/lib/theses/record";
import RecordDetails, { type DetailsRow } from "@/components/ui/record/DetailsTable";
import { SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { localizeCount } from "./display";

const LINK = "focus-field rounded-sm text-brand hover:underline";

/**
 * The thesis record's Details (components/ui/record/DetailsTable). It merges what used to be four surfaces (the facts
 * grid, the licence, the record-status card and the permanent link).
 *
 * The title and the authors are the Overview's and are not repeated; the
 * type, degree and faculty ARE, because this is where a reader looks a fact
 * up. A row is drawn only when the record holds its value, so the table never
 * prints an empty row or a "Not specified". Server-rendered from the record:
 * the Full text row states the ANONYMOUS reader's position, which is true for
 * everyone (a signed-in reader's own state is the reading action's job).
 */
export default function DetailsTable({ record }: { record: ThesisRecord }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const fact = (id: Fact["id"]) => record.facts.find((f) => f.id === id) ?? null;
  const { institution } = record;

  const verifiedOn = record.verifiedAt
    ? new Date(record.verifiedAt).toLocaleDateString(locale === "km" ? "km-KH" : "en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  const fullText =
    record.access.state === "protected"
      ? t("accessProtectedTitle")
      : record.access.state === "no_file" || record.access.state === "unavailable"
        ? t("noPdf")
        : t("fullTextSignedIn");

  const listLink = (text: string, href: string | null): ReactNode =>
    href ? (
      <Link href={href} className={LINK}>
        {text}
      </Link>
    ) : (
      text
    );

  const factValue = (f: Fact | null): ReactNode =>
    !f ? null : f.href ? (
      <a
        href={f.href}
        target="_blank"
        rel={f.id === "licence" ? "license noopener noreferrer" : "noopener noreferrer"}
        className={LINK}
      >
        {f.id === "doi" ? f.href : f.value}
      </a>
    ) : (
      f.value
    );

  const rows: Array<DetailsRow | null> = [
    { key: "type", label: t("factType"), value: record.typeLabel },
    record.degree
      ? { key: "degree", label: t("factDegree"), value: listLink(record.degree, institution.programHref) }
      : null,
    institution.faculty
      ? {
          key: "faculty",
          label: t("factFaculty"),
          value: listLink(institution.faculty, institution.facultyHref),
        }
      : null,
    fact("department") ? { key: "department", label: fact("department")!.label, value: factValue(fact("department")) } : null,
    institution.cohort ? { key: "cohort", label: t("factCohort"), value: institution.cohort } : null,
    institution.academicYear
      ? {
          key: "academic-year",
          label: t("factAcademicYear"),
          value: listLink(institution.academicYear, institution.academicYearHref),
        }
      : null,
    { key: "institution", label: t("factInstitution"), value: institution.name },
    ...(["published", "defended", "submitted", "language"] as const).map((id) =>
      fact(id) ? { key: id, label: fact(id)!.label, value: factValue(fact(id)) } : null,
    ),
    { key: "full-text", label: t("factFullText"), value: fullText },
    fact("licence") ? { key: "licence", label: fact("licence")!.label, value: factValue(fact("licence")) } : null,
    fact("doi") ? { key: "doi", label: fact("doi")!.label, value: factValue(fact("doi")), mono: true } : null,
    {
      key: "usage",
      label: t("factUsage"),
      value: (
        <span className="tabular-nums">
          {t("usageLine", {
            views: localizeCount(record.metrics.views, locale),
            downloads: localizeCount(record.metrics.downloads, locale),
          })}
        </span>
      ),
    },
    {
      key: "status",
      label: t("statusHeading"),
      value: (
        <>
          {verifiedOn ? t("statusVerifiedOn", { date: verifiedOn }) : t("statusUnverifiedLine")}{" "}
          {/* Inside a sentence, so colour alone may not mark it as a link. */}
          <a href={record.reportHref} className={`${LINK} underline underline-offset-2`}>
            {t("statusReport")}
          </a>
        </>
      ),
    },
    {
      key: "permalink",
      label: t("permalink"),
      value: (
        <a href={record.permalink} className={LINK}>
          {record.permalink}
        </a>
      ),
      mono: true,
    },
  ];

  return <RecordDetails heading={t("details")} rows={rows} headingClassName={SECTION_HEADING_LATIN_FIRST} />;
}
