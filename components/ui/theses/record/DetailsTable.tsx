import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Fact, ThesisRecord } from "@/lib/theses/record";
import { SECTION, SECTION_HEADING } from "./styles";

/**
 * Details: the record's reference table — one <dl>, label and value, a
 * hairline under each row. It merges what used to be four surfaces (the facts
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

  const cohortYear = [institution.cohort, institution.academicYear ? t("academicYear", { year: institution.academicYear }) : null]
    .filter(Boolean)
    .join(" · ");

  const factValue = (f: Fact | null): ReactNode =>
    !f ? null : f.href ? (
      <a
        href={f.href}
        target="_blank"
        rel={f.id === "licence" ? "license noopener noreferrer" : "noopener noreferrer"}
        className="focus-field rounded-sm text-brand hover:underline"
      >
        {f.value}
      </a>
    ) : (
      f.value
    );

  const rows: Array<{ key: string; label: string; value: ReactNode; mono?: boolean } | null> = [
    { key: "type", label: t("factType"), value: record.typeLabel },
    record.degree ? { key: "degree", label: t("factDegree"), value: record.degree } : null,
    institution.faculty
      ? {
          key: "faculty",
          label: t("factFaculty"),
          value: institution.facultyHref ? (
            <Link href={institution.facultyHref} className="focus-field rounded-sm text-brand hover:underline">
              {institution.faculty}
            </Link>
          ) : (
            institution.faculty
          ),
        }
      : null,
    fact("department") ? { key: "department", label: fact("department")!.label, value: factValue(fact("department")) } : null,
    cohortYear ? { key: "cohort", label: t("factCohort"), value: cohortYear } : null,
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
          {t("usageLine", { views: record.metrics.views, downloads: record.metrics.downloads })}
        </span>
      ),
    },
    {
      key: "status",
      label: t("statusHeading"),
      value: (
        <>
          {verifiedOn ? t("statusVerifiedOn", { date: verifiedOn }) : t("statusUnverifiedLine")}{" "}
          <a href={record.reportHref} className="focus-field rounded-sm font-semibold text-brand hover:underline">
            {t("statusReport")}
          </a>
        </>
      ),
    },
    {
      key: "permalink",
      label: t("permalink"),
      value: <span className="select-all font-mono text-[13px] text-text-body">{record.permalink}</span>,
      mono: true,
    },
  ];

  return (
    <section id="details" aria-labelledby="details-heading" className={SECTION}>
      <h2 id="details-heading" className={SECTION_HEADING}>
        {t("details")}
      </h2>
      <dl className="mt-3 text-[15px] leading-[1.6] lg:text-[14.5px]">
        {rows
          .filter((r): r is NonNullable<typeof r> => r != null)
          .map((row) => (
            <div
              key={row.key}
              className="border-b border-divider py-2.5 last:border-b-0 sm:grid sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-x-4 sm:py-[11px]"
            >
              <dt className="text-[13px] text-text-muted sm:text-[14.5px]">{row.label}</dt>
              <dd className={`min-w-0 text-text-heading ${row.mono ? "[overflow-wrap:anywhere]" : "break-words"}`}>{row.value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}
