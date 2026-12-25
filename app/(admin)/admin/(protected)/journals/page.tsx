import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Eye, Pencil, Plus } from "lucide-react";

import { getJournalMappingReport, listJournalsForAdmin, type AdminJournalRow, type MappingReportRow } from "@/app/actions/journals";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { groupMappingProblems, missingFacts } from "@/lib/journals/admin-list";
import { journalIssns } from "@/lib/journals/issn";
import { journalReadiness, type JournalReadiness } from "@/lib/journals/readiness";
import { journalPath } from "@/lib/journals/urls";
import { normalizeIssn } from "@/lib/seo/identifiers";
import { day } from "@/components/admin/content/dates";
import { ErrorRetry } from "@/components/admin/content/ErrorRetry";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { EmptyState, LongTitle, PageHeader, PageTabs } from "@/components/admin/kit";
import AliasAssign from "./_components/AliasAssign";
import JournalFilters from "./_components/JournalFilters";

type Tab = "journals" | "unmatched";
type StatusFilter = "all" | "published" | "draft" | "attention";
const STATUS_FILTERS: StatusFilter[] = ["all", "published", "draft", "attention"];

type T = Awaited<ReturnType<typeof getTranslations<"adminJournals">>>;
type Row = { j: AdminJournalRow; r: JournalReadiness };

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

function matches(j: AdminJournalRow, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  const issn = normalizeIssn(q);
  return (
    [j.title, j.title_km, j.short_title, j.publisher_name, j.publisher_name_km, j.slug, ...j.aliases].some((v) =>
      v?.toLowerCase().includes(needle),
    ) ||
    (!!issn && [j.issn, j.print_issn, j.e_issn, j.issn_l].some((v) => normalizeIssn(v) === issn))
  );
}

/** A fact is missing from the public page, or an ISSN is stored that cannot be published. */
const needsAttention = ({ r }: Row) => r.checks.some((c) => !c.ok) || r.invalidIssns.length > 0;

const inStatus: Record<StatusFilter, (row: Row) => boolean> = {
  all: () => true,
  published: ({ j }) => j.is_published,
  draft: ({ j }) => !j.is_published,
  attention: needsAttention,
};

/**
 * Journals (0148/0166): the shelf journal articles sit on. Two tabs, because
 * they are two jobs: the journals themselves, each saying which facts its
 * public page lacks, and the article journal names that resolve to no journal.
 */
export default async function AdminJournalsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[]; q?: string | string[]; status?: string | string[] }>;
}) {
  const { can } = await requireRouteAccess("journals.manage");
  const sp = await searchParams;
  const tab: Tab = first(sp.tab) === "unmatched" ? "unmatched" : "journals";
  const q = (first(sp.q) ?? "").trim().slice(0, 200);
  const statusRaw = first(sp.status) as StatusFilter | undefined;
  const status: StatusFilter = statusRaw && STATUS_FILTERS.includes(statusRaw) ? statusRaw : "all";

  const [t, locale, { data: journals, error }, mapping] = await Promise.all([
    getTranslations("adminJournals"),
    getLocale(),
    listJournalsForAdmin(),
    getJournalMappingReport(),
  ]);
  const canCreate = can("journals.create");
  const canEdit = can("journals.edit");

  const rows: Row[] = journals.map((j) => ({ j, r: journalReadiness(j) }));
  const shown = rows.filter((row) => matches(row.j, q) && inStatus[status](row));

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          canCreate ? (
            <Link href="/admin/journals/new" className="ct-add">
              <Plus aria-hidden="true" />
              {t("newJournal")}
            </Link>
          ) : null
        }
      />

      <PageTabs
        label={t("title")}
        active={tab}
        tabs={[
          { key: "journals", href: "/admin/journals", label: t("tabJournals"), count: error ? undefined : journals.length },
          { key: "unmatched", href: "/admin/journals?tab=unmatched", label: t("tabUnmatched"), count: mapping.error ? undefined : mapping.problems.length },
        ]}
      />

      {(tab === "journals" ? error : mapping.error) ? (
        <ErrorRetry title={t("errorLoad")} action={t("retry")} />
      ) : tab === "journals" ? (
        <JournalList t={t} locale={locale} rows={rows} shown={shown} q={q} status={status} canEdit={canEdit} />
      ) : (
        <NamesToMatch
          t={t}
          problems={mapping.problems}
          journals={journals.map((j) => ({ id: j.id, title: j.title }))}
          canCreate={canCreate}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

function JournalList({
  t,
  locale,
  rows,
  shown,
  q,
  status,
  canEdit,
}: {
  t: T;
  locale: string;
  rows: Row[];
  shown: Row[];
  q: string;
  status: StatusFilter;
  canEdit: boolean;
}) {
  if (rows.length === 0) return <EmptyState title={t("empty")} />;

  const showLabel = { all: "showAll", published: "showPublished", draft: "showDraft", attention: "showAttention" } as const;
  const options = STATUS_FILTERS.map((s) => ({ value: s, label: t(showLabel[s], { count: rows.filter(inStatus[s]).length }) }));

  const missing = (r: JournalReadiness) => {
    const { named, more } = missingFacts(r);
    const list = named.map((id) => t(`missing.${id}`)).join(locale === "km" ? " " : ", ");
    return named.length === 0 ? null : more > 0 ? t("missingListMore", { list, count: more }) : t("missingList", { list });
  };
  const line = (j: AdminJournalRow) => {
    const issn = journalIssns(j)[0]?.value;
    return [locale === "km" ? (j.publisher_name_km ?? j.publisher_name) : j.publisher_name, issn && `ISSN ${issn}`]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <>
      <JournalFilters q={q} status={status} options={options} />
      <div className="ct-count">
        <span role="status">{t("found", { count: shown.length })}</span>
        {(q || status !== "all") && (
          <Link href="/admin/journals" scroll={false} className="adm-link">
            {t("clearSearch")}
          </Link>
        )}
      </div>
      {shown.length === 0 ? (
        <EmptyState title={t("noMatches")} />
      ) : (
        <div className="ct-list">
          <table className="adm-table ct-table">
            <caption className="sr-only">{t("title")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("colTitle")}</th>
                <th scope="col" style={{ width: 130 }}>{t("colArticles")}</th>
                <th scope="col" style={{ width: 290 }}>{t("colPublicPage")}</th>
                <th scope="col" style={{ width: 176 }}>{t("colStatus")}</th>
                <th scope="col" style={{ width: 96 }}>
                  <span className="sr-only">{t("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ j, r }) => (
                <tr key={j.id}>
                  <td className="ct-c-main">
                    <div className="ct-item">
                      <EbookCover coverUrl={j.cover_url} title={j.title} className="ct-cover" />
                      <div>
                        <LongTitle title={j.title}>
                          {canEdit ? (
                            <Link href={`/admin/journals/${j.id}`} className="adm-title" dir="auto">
                              <span className="adm-clamp">{j.title}</span>
                            </Link>
                          ) : (
                            <span className="adm-title" dir="auto">
                              <span className="adm-clamp">{j.title}</span>
                            </span>
                          )}
                        </LongTitle>
                        {line(j) && <div className="ct-soft">{line(j)}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="ct-c-line ct-soft ct-num">
                    <span className="ct-stack">{t("articleCount", { count: j.articleCount })}</span>
                    <span className="ct-stack">{t("issueCount", { count: j.issueCount })}</span>
                  </td>
                  <td className="ct-c-line">
                    {missing(r) ? <span className="ct-stack ct-warn">{missing(r)}</span> : <span className="ct-stack ct-soft">{t("complete")}</span>}
                    {r.invalidIssns.map((issn) => (
                      <span key={issn} className="ct-stack ct-warn">
                        {t("invalidIssn", { issn })}
                      </span>
                    ))}
                  </td>
                  <td className="ct-c-line">
                    <span className={`ct-stack adm-word${j.is_published ? " adm-word--ok" : ""}`}>{j.is_published ? t("published") : t("draft")}</span>
                    {j.updated_at && <span className="ct-stack adm-meta">{t("updatedOn", { date: day(j.updated_at, locale) })}</span>}
                  </td>
                  <td className="ct-c-acts">
                    <div className="ct-acts">
                      {j.is_published && (
                        <a
                          href={journalPath(j.slug)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="adm-act"
                          aria-label={t("viewNamed", { title: j.title })}
                          title={t("viewPage")}
                        >
                          <Eye aria-hidden="true" />
                        </a>
                      )}
                      {canEdit && (
                        <Link href={`/admin/journals/${j.id}`} className="adm-act" aria-label={t("editNamed", { title: j.title })} title={t("editArticle")}>
                          <Pencil aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function NamesToMatch({
  t,
  problems,
  journals,
  canCreate,
  canEdit,
}: {
  t: T;
  problems: MappingReportRow[];
  journals: { id: string; title: string }[];
  canCreate: boolean;
  canEdit: boolean;
}) {
  const { names, articles } = groupMappingProblems(problems);
  if (names.length === 0 && articles.length === 0) return <EmptyState title={t("unmatchedNone")} className="ct-page" />;

  /** "Vol. 5, No. 2": the article's own words, never tidied, because they are what has to be corrected. */
  const numbering = (r: MappingReportRow, glue: string) =>
    [r.volume && t("volumeShort", { volume: r.volume }), r.issue_no && t("numberShort", { number: r.issue_no })].filter(Boolean).join(glue);

  return (
    <div className="ct-page ct-match">
      {names.length > 0 && (
        <section aria-labelledby="names-heading">
          <h2 id="names-heading">{t("namesHeading")}</h2>
          <p className="ct-soft">{t("namesHint", { count: problems.length - articles.length })}</p>
          <ul>
            {names.map(({ name, ambiguous, articles: rows }) => (
              <li key={name}>
                <div>
                  <h3 className="adm-title" dir="auto">{name}</h3>
                  <ul className="ct-soft">
                    {rows.map((r) => (
                      <li key={r.id}>
                        <Link href={`/admin/publications/edit/${r.id}`} className="adm-link" dir="auto">
                          {r.title}
                        </Link>
                        {numbering(r, ", ") && <span> · {numbering(r, ", ")}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  {ambiguous ? (
                    <p className="ct-warn">{t("nameAmbiguous")}</p>
                  ) : (
                    <>
                      {canEdit && journals.length > 0 && <AliasAssign name={name} journals={journals} />}
                      {canCreate && (
                        <p className="ct-soft mt-2">
                          {canEdit && journals.length > 0 && <>{t("notInList")} </>}
                          <Link href={`/admin/journals/new?title=${encodeURIComponent(name)}`} className="adm-link">
                            {t("createThis")}
                            <span className="sr-only">: {name}</span>
                          </Link>
                        </p>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {articles.length > 0 && (
        <section aria-labelledby="articles-heading">
          <h2 id="articles-heading">{t("articlesHeading")}</h2>
          <p className="ct-soft">{t("articlesHint")}</p>
          <ul>
            {articles.map((r) => (
              <li key={r.id}>
                <div>
                  <h3 className="adm-title" dir="auto">{r.title}</h3>
                  <p className="ct-soft">
                    {r.journal_title ?? r.journal_name} ·{" "}
                    {r.mapping_status === "invalid"
                      ? t("nameDiffers", { name: r.journal_name ?? "" })
                      : t("writtenAs", { text: numbering(r, ", ") })}
                  </p>
                </div>
                <Link href={`/admin/publications/edit/${r.id}`} className="adm-link ct-match-edit">
                  <Pencil aria-hidden="true" /> {t("editArticleButton")}
                  <span className="sr-only">: {r.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
