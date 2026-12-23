import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink, Plus } from "lucide-react";

import { getJournalMappingReport, listJournalsForAdmin, type AdminJournalRow, type MappingReportRow } from "@/app/actions/journals";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { groupMappingProblems, missingFacts } from "@/lib/journals/admin-list";
import { journalIssns } from "@/lib/journals/issn";
import { journalReadiness, type JournalReadiness } from "@/lib/journals/readiness";
import { journalPath } from "@/lib/journals/urls";
import { normalizeIssn } from "@/lib/seo/identifiers";
import AliasAssign from "./_components/AliasAssign";
import JournalFilters from "./_components/JournalFilters";
import { JournalPageHeader, LinkTabs, StatusDot } from "./_components/PageParts";
import { LINK, MUTED, PANEL, PRIMARY, RECORD_TITLE, SECONDARY, SECTION_TITLE } from "./_components/styles";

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
    <div className="journal-page w-full space-y-5">
      <JournalPageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          canCreate ? (
            <Link href="/admin/journals/new" aria-label={t("newJournal")} className={PRIMARY}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:hidden">{t("newJournal")}</span>
              <span className="sm:hidden">{t("newShort")}</span>
            </Link>
          ) : null
        }
      />

      <LinkTabs
        label={t("title")}
        tabs={[
          { href: "/admin/journals", label: t("tabJournals"), count: error ? undefined : journals.length, current: tab === "journals" },
          {
            href: "/admin/journals?tab=unmatched",
            label: t("tabUnmatched"),
            count: mapping.error ? undefined : mapping.problems.length,
            current: tab === "unmatched",
          },
        ]}
      />

      {tab === "journals" ? (
        error ? (
          <LoadError t={t} />
        ) : (
          <JournalList t={t} locale={locale} rows={rows} shown={shown} q={q} status={status} canEdit={canEdit} />
        )
      ) : mapping.error ? (
        <LoadError t={t} />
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

function LoadError({ t }: { t: T }) {
  return (
    <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-text">
      {t("errorLoad")}
    </p>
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
  if (rows.length === 0) return <p className={`${PANEL} p-6 ${MUTED}`}>{t("empty")}</p>;

  const dateFmt = new Intl.DateTimeFormat(locale === "km" ? "km-KH-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const showLabel = { all: "showAll", published: "showPublished", draft: "showDraft", attention: "showAttention" } as const;
  const options = STATUS_FILTERS.map((s) => ({ value: s, label: t(showLabel[s], { count: rows.filter(inStatus[s]).length }) }));

  const publicPage = (r: JournalReadiness) => {
    const { named, more } = missingFacts(r);
    const list = named.map((id) => t(`missing.${id}`)).join(locale === "km" ? " " : ", ");
    return (
      <>
        {named.length === 0 ? t("complete") : more > 0 ? t("missingListMore", { list, count: more }) : t("missingList", { list })}
        {r.invalidIssns.map((issn) => (
          <span key={issn} className="block text-warning-text">
            {t("invalidIssn", { issn })}
          </span>
        ))}
      </>
    );
  };
  const line = (j: AdminJournalRow) => {
    const issn = journalIssns(j)[0]?.value;
    return [locale === "km" ? (j.publisher_name_km ?? j.publisher_name) : j.publisher_name, issn && `ISSN ${issn}`]
      .filter(Boolean)
      .join(" · ");
  };
  const title = (j: AdminJournalRow) =>
    canEdit ? (
      <Link href={`/admin/journals/${j.id}`} className={`focus-field rounded-sm hover:text-admin-accent-text ${RECORD_TITLE}`}>
        {j.title}
      </Link>
    ) : (
      <span className={RECORD_TITLE}>{j.title}</span>
    );
  const viewLink = (j: AdminJournalRow) =>
    j.is_published && (
      <a href={journalPath(j.slug)} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-11 items-center gap-1.5 text-sm`}>
        {t("view")}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only">
          {j.title}, {t("newTab")}
        </span>
      </a>
    );
  const th = "px-4 py-3 font-semibold";
  const td = "px-4 py-3.5 align-top";

  return (
    <div className={`${PANEL} @container`}>
      <JournalFilters key={`${q}|${status}`} q={q} status={status} options={options} />
      {shown.length === 0 ? (
        <p className={`border-t border-divider px-4 py-10 text-center ${MUTED}`}>
          {t("noMatches")}{" "}
          <Link href="/admin/journals" className={LINK}>
            {t("clearSearch")}
          </Link>
        </p>
      ) : (
        <>
          <table className="hidden w-full text-sm @4xl:table">
            <thead className="border-y border-divider bg-paper text-left text-[13px] text-text-body">
              <tr>
                <th scope="col" className={th}>{t("colTitle")}</th>
                <th scope="col" className={`${th} text-right`}>{t("colArticles")}</th>
                <th scope="col" className={`${th} text-right`}>{t("colIssues")}</th>
                <th scope="col" className={th}>{t("colPublicPage")}</th>
                <th scope="col" className={th}>{t("colStatus")}</th>
                <th scope="col" className={th}>{t("colUpdated")}</th>
                <th scope="col" className={`${th} text-right`}>{t("colActions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {shown.map(({ j, r }) => (
                <tr key={j.id}>
                  <th scope="row" className={`${td} max-w-[380px] text-left font-normal`}>
                    {title(j)}
                    {line(j) && <span className="mt-0.5 block text-[13px] leading-5 text-text-muted [&:lang(km)]:leading-[1.75]">{line(j)}</span>}
                  </th>
                  <td className={`${td} text-right tabular-nums`}>{j.articleCount}</td>
                  <td className={`${td} text-right tabular-nums`}>{j.issueCount}</td>
                  <td className={`${td} w-56 leading-[1.5] text-text-body [&:lang(km)]:leading-[1.75]`}>{publicPage(r)}</td>
                  <td className={td}>
                    <StatusDot on={j.is_published} label={j.is_published ? t("published") : t("draft")} />
                  </td>
                  <td className={`${td} whitespace-nowrap text-text-body`}>{j.updated_at ? dateFmt.format(new Date(j.updated_at)) : "—"}</td>
                  <td className="px-4 py-1 align-top">
                    <span className="flex justify-end gap-4">
                      {viewLink(j)}
                      {canEdit && (
                        <Link href={`/admin/journals/${j.id}`} className={`${LINK} inline-flex min-h-11 items-center`}>
                          {t("editArticle")}
                          <span className="sr-only">: {j.title}</span>
                        </Link>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-divider border-t border-divider @4xl:hidden">
            {shown.map(({ j, r }) => (
              <li key={j.id} className="px-4 py-3.5 text-sm">
                {title(j)}
                {line(j) && <p className="mt-0.5 text-text-muted">{line(j)}</p>}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <p className="text-text-body">
                    {t("articleCount", { count: j.articleCount })} · {t("issueCount", { count: j.issueCount })}
                  </p>
                  <StatusDot on={j.is_published} label={j.is_published ? t("published") : t("draft")} />
                </div>
                <p className="mt-1.5 leading-[1.5] text-text-body [&:lang(km)]:leading-[1.75]">{publicPage(r)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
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
  if (names.length === 0 && articles.length === 0) return <p className={`${PANEL} p-6 ${MUTED}`}>{t("unmatchedNone")}</p>;

  /** "Vol. 5, No. 2": the article's own words, never tidied, because they are what has to be corrected. */
  const numbering = (r: MappingReportRow, glue: string) =>
    [r.volume && t("volumeShort", { volume: r.volume }), r.issue_no && t("numberShort", { number: r.issue_no })].filter(Boolean).join(glue);

  return (
    <div className="space-y-5">
      {names.length > 0 && (
        <section aria-labelledby="names-heading" className={PANEL}>
          <div className="px-5 py-4">
            <h2 id="names-heading" className={SECTION_TITLE}>{t("namesHeading")}</h2>
            <p className={`mt-1 ${MUTED}`}>{t("namesHint", { count: problems.length - articles.length })}</p>
          </div>
          <ul className="divide-y divide-divider border-t border-divider">
            {names.map(({ name, ambiguous, articles: rows }) => (
              <li key={name} className="grid gap-x-8 gap-y-4 px-5 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
                <div className="min-w-0">
                  <h3 className={RECORD_TITLE}>{name}</h3>
                  <ul className="mt-1.5 space-y-1 text-sm leading-6">
                    {rows.map((r) => (
                      <li key={r.id}>
                        <Link href={`/admin/publications/edit/${r.id}`} className={LINK}>
                          {r.title}
                        </Link>
                        {numbering(r, ", ") && <span className="text-text-muted"> · {numbering(r, ", ")}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  {ambiguous ? (
                    <p className="text-sm leading-6 text-warning-text">{t("nameAmbiguous")}</p>
                  ) : (
                    <>
                      {canEdit && journals.length > 0 && <AliasAssign name={name} journals={journals} />}
                      {canCreate && (
                        <p className={MUTED}>
                          {canEdit && journals.length > 0 && <>{t("notInList")} </>}
                          <Link href={`/admin/journals/new?title=${encodeURIComponent(name)}`} className={LINK}>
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
        <section aria-labelledby="articles-heading" className={PANEL}>
          <div className="px-5 py-4">
            <h2 id="articles-heading" className={SECTION_TITLE}>{t("articlesHeading")}</h2>
            <p className={`mt-1 ${MUTED}`}>{t("articlesHint")}</p>
          </div>
          <ul className="divide-y divide-divider border-t border-divider">
            {articles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <h3 className={RECORD_TITLE}>{r.title}</h3>
                  <p className={`mt-0.5 ${MUTED}`}>
                    {r.journal_title ?? r.journal_name} ·{" "}
                    {r.mapping_status === "invalid"
                      ? t("nameDiffers", { name: r.journal_name ?? "" })
                      : t("writtenAs", { text: numbering(r, ", ") })}
                  </p>
                </div>
                <Link href={`/admin/publications/edit/${r.id}`} className={SECONDARY}>
                  {t("editArticleButton")}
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
