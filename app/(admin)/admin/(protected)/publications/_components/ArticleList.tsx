"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, Search } from "lucide-react";

import { publishPublicationValidated } from "@/app/actions/publication-workspace";
import { deletePublication, togglePublicationPublishStatus } from "@/app/actions/publications";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { ButtonBusy, INPUT_CLASS } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { articlePath } from "@/lib/journals/urls";
import type { PublicationReviewResult } from "@/lib/publications/review";
import { StatusDot } from "../../journals/_components/PageParts";
import { DANGER, LINK, MUTED, PANEL, RECORD_TITLE, SECONDARY } from "../../journals/_components/styles";

export type ArticleRow = {
  id: string;
  slug: string;
  title: string;
  articleType: string;
  journalId: string | null;
  journalName: string | null;
  issueLine: string;
  volume: string | null;
  issueNo: string | null;
  doi: string | null;
  authorNames: string | null;
  byline: string;
  isPublished: boolean;
  dateLine: string;
  publishedAt: string | null;
  createdAt: string;
  viewCount: number;
  downloadCount: number;
};

const TYPES = ["article", "review", "account", "editorial"] as const;
const CSV_TYPE: Record<string, string> = { article: "Article", review: "Review", account: "Account", editorial: "Editorial" };

const COLUMNS = ["journal", "type", "views", "downloads"] as const;
type Column = (typeof COLUMNS)[number];
const COLUMN_LABEL = { journal: "colJournal", type: "colType", views: "colViews", downloads: "colDownloads" } as const;
const HIDDEN_KEY = "ptec.admin.articles.hidden-columns";

type BulkAction = "publish" | "unpublish" | "delete";
const FAILED = { publish: "publishFailed", unpublish: "unpublishFailed", delete: "deleteFailed" } as const;
const DONE = { publish: "publishDone", unpublish: "unpublishDone", delete: "deleteDone" } as const;

const CHECKBOX = "focus-field h-[18px] w-[18px] cursor-pointer rounded border-divider accent-admin-accent";

/** The rows on this page as a spreadsheet, with every author. */
function exportCsv(rows: ArticleRow[]) {
  const header = ["Title", "Authors", "Type", "Journal", "Volume", "Issue", "DOI", "Status", "Views", "Downloads", "Published", "Created"];
  const cell = (v: string | number | null) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((p) =>
    [
      p.title, p.authorNames, CSV_TYPE[p.articleType] ?? p.articleType, p.journalName, p.volume, p.issueNo, p.doi,
      p.isPublished ? "Published" : "Draft", p.viewCount, p.downloadCount, p.publishedAt, p.createdAt,
    ]
      .map(cell)
      .join(","),
  );
  // The byte-order mark is what makes Excel read Khmer.
  const url = URL.createObjectURL(new Blob(["\uFEFF" + [header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `journal-articles-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** One page of journal articles: search, filters, the rows, and what can be done to the ticked ones. */
export default function ArticleList({
  rows,
  filters,
  sort,
  counts,
  paging,
}: {
  rows: ArticleRow[];
  filters: { q: string; status: string; type: string };
  sort: { column: string; dir: "asc" | "desc" };
  counts: { all: number; live: number };
  paging: { page: number; totalPages: number; totalItems: number; pageSize: number };
}) {
  const t = useTranslations("adminArticles");
  const tj = useTranslations("adminJournals");
  const router = useRouter();
  const toast = useToast();
  const canEdit = useCan("publications.edit");
  const canDelete = useCan("publications.delete");
  const canOpenJournal = useCan("journals.edit");
  const canSelect = canEdit || canDelete;

  const [text, setText] = useState(filters.q);
  // Back, forward and "Show every article" change the search from outside the field.
  const [searched, setSearched] = useState(filters.q);
  if (searched !== filters.q) {
    setSearched(filters.q);
    setText(filters.q);
  }
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<BulkAction | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Articles that were not published, each with the first thing to fix. */
  const [blocked, setBlocked] = useState<{ id: string; title: string; reason: string }[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<Column>>(new Set(["downloads"]));

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "null");
      if (Array.isArray(saved)) setHidden(new Set(COLUMNS.filter((c) => saved.includes(c))));
    } catch {
      // Unreadable or blocked storage: the default columns.
    }
  }, []);

  function toggleColumn(column: Column) {
    const next = new Set(hidden);
    if (!next.delete(column)) next.add(column);
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next]));
    } catch {
      // The choice still holds until the page is left.
    }
  }
  const shows = (column: Column) => !hidden.has(column);

  function href(change: { q?: string; status?: string; type?: string; sort?: string; dir?: string; page?: number }) {
    const next = {
      q: text.trim(),
      status: filters.status,
      type: filters.type,
      sort: sort.column === "created" ? "" : sort.column,
      dir: sort.dir === "asc" ? "asc" : "",
      page: 1,
      ...change,
    };
    const params = new URLSearchParams();
    for (const key of ["q", "status", "type", "sort", "dir"] as const) if (next[key]) params.set(key, next[key]);
    if (next.page > 1) params.set("page", String(next.page));
    const qs = params.toString();
    return qs ? `/admin/publications?${qs}` : "/admin/publications";
  }
  // Links lead to the list as it is, not to what is half-typed in the search field.
  const pageHref = (page: number) => href({ q: filters.q, page });
  const sortHref = (change: { sort: string; dir: string }) => href({ q: filters.q, ...change });

  const chosen = rows.filter((r) => ticked.has(r.id));
  const allTicked = rows.length > 0 && chosen.length === rows.length;
  const toPublish = chosen.filter((r) => !r.isPublished);
  const toUnpublish = chosen.filter((r) => r.isPublished);

  function tick(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  }

  async function run(action: BulkAction, targets: ArticleRow[]) {
    if (busy || targets.length === 0) return;
    setBusy(action);
    setBlocked([]);
    // Publishing goes through the same checks as the article's own page.
    const act = (id: string) =>
      action === "publish" ? publishPublicationValidated(id) : action === "delete" ? deletePublication(id) : togglePublicationPublishStatus(id, false);
    const results = await Promise.allSettled(targets.map((r) => act(r.id)));
    // The actions answer { success: false } rather than throwing, so both are failures.
    const failed = targets.filter((_, i) => {
      const r = results[i];
      return r.status === "rejected" || !r.value.success;
    });
    if (action === "publish") {
      setBlocked(
        failed.map((r) => {
          const res = results[targets.indexOf(r)];
          const review = res.status === "fulfilled" && "review" in res.value ? (res.value.review as PublicationReviewResult | undefined) : undefined;
          const first = review?.errors[0];
          return { id: r.id, title: r.title, reason: first ? t(`form.check.${first.code}`, first.values) : t("publishTryAgain") };
        }),
      );
    }
    const done = targets.length - failed.length;
    setBusy(null);
    setConfirming(false);
    // What could not be changed stays ticked, so it can be tried again.
    setTicked(new Set(failed.map((r) => r.id)));
    if (done > 0) toast.success(t(DONE[action], { count: done }));
    if (failed.length > 0) toast.error(t(FAILED[action], { count: failed.length }));
    router.refresh();
  }

  const statusOptions = [
    { value: "", label: t("statusAll", { count: counts.all }) },
    { value: "live", label: t("statusPublished", { count: counts.live }) },
    { value: "draft", label: t("statusDraft", { count: counts.all - counts.live }) },
  ];
  const typeOptions = [{ value: "", label: t("typeAll") }, ...TYPES.map((v) => ({ value: v as string, label: tj(`articleType.${v}`) }))];
  const typeLabel = (v: string) => (TYPES.some((x) => x === v) ? tj(`articleType.${v as (typeof TYPES)[number]}`) : v);
  const current = (options: { value: string; label: string }[], v: string) => options.find((o) => o.value === v)?.label ?? "";

  const title = (r: ArticleRow) =>
    canEdit ? (
      <Link href={`/admin/publications/edit/${r.id}`} className={`focus-field rounded-sm hover:text-admin-accent-text ${RECORD_TITLE}`}>
        {r.title}
      </Link>
    ) : (
      <span className={RECORD_TITLE}>{r.title}</span>
    );
  const journal = (r: ArticleRow) =>
    r.journalName === null ? (
      <span className="text-text-muted">{t("noJournal")}</span>
    ) : r.journalId && canOpenJournal ? (
      <Link href={`/admin/journals/${r.journalId}`} className={LINK}>
        {r.journalName}
      </Link>
    ) : (
      <span className="text-text-body">{r.journalName}</span>
    );
  const actions = (r: ArticleRow) => (
    <>
      {r.isPublished && (
        <a href={articlePath(r.slug)} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-11 items-center gap-1.5 text-sm`}>
          {tj("view")}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">
            : {r.title}, {tj("newTab")}
          </span>
        </a>
      )}
      {canEdit && (
        <Link href={`/admin/publications/edit/${r.id}`} className={`${LINK} inline-flex min-h-11 items-center text-sm`}>
          {tj("editArticle")}
          <span className="sr-only">: {r.title}</span>
        </Link>
      )}
    </>
  );
  const status = (r: ArticleRow) => <StatusDot on={r.isPublished} label={r.isPublished ? tj("published") : tj("draft")} />;
  const box = (r: ArticleRow) => (
    <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
      <input type="checkbox" className={CHECKBOX} checked={ticked.has(r.id)} disabled={busy !== null} onChange={() => tick(r.id)} aria-label={t("selectOne", { title: r.title })} />
    </label>
  );
  const boxAll = (
    <input
      type="checkbox"
      className={CHECKBOX}
      checked={allTicked}
      disabled={busy !== null}
      ref={(el) => {
        if (el) el.indeterminate = chosen.length > 0 && !allTicked;
      }}
      onChange={() => setTicked(allTicked ? new Set() : new Set(rows.map((r) => r.id)))}
      aria-label={t("selectAll")}
    />
  );

  const th = "px-3 py-3 font-semibold";
  const td = "px-3 py-3.5 align-top";
  const from = (paging.page - 1) * paging.pageSize + 1;

  return (
    <div>
      {blocked.length > 0 && (
        <section role="alert" className="mb-5 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm leading-6 text-warning-text [&:lang(km)]:leading-[1.75]">
          <h2 className="font-semibold">{t("publishBlockedTitle", { count: blocked.length })}</h2>
          <p>{t("publishBlockedHint")}</p>
          <ul className="mt-1">
            {blocked.map((b) => (
              <li key={b.id} className="break-words py-1.5">
                <Link href={`/admin/publications/edit/${b.id}`} className="focus-field rounded-sm font-medium underline underline-offset-2">
                  {b.title}
                </Link>
                : {b.reason}
              </li>
            ))}
          </ul>
          <button type="button" className={`${SECONDARY} mt-2`} onClick={() => setBlocked([])}>
            {t("closeList")}
          </button>
        </section>
      )}
      <div className={`${PANEL} @container`}>
        <div className="flex flex-col gap-3 p-4 @4xl:flex-row">
          <form
            method="get"
            action="/admin/publications"
            role="search"
            className="relative min-w-0 flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(href({}));
            }}
          >
            <button
              type="submit"
              aria-label={t("searchLabel")}
              className="focus-field absolute inset-y-0 left-0 flex w-11 items-center justify-center rounded-lg text-text-muted hover:text-text-heading"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              name="q"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              className={`${INPUT_CLASS} pl-11 max-sm:text-base`}
            />
          </form>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="min-w-0 sm:flex-1 @4xl:w-52 @4xl:flex-none">
              <SearchableSelect
                menuClassName="adm-menu"
                name="status"
                options={statusOptions}
                value={filters.status}
                onChange={(v) => router.push(href({ status: v }))}
                ariaLabel={`${tj("colStatus")}: ${current(statusOptions, filters.status)}`}
                chevron="down"
                placement="bottom"
                searchPlaceholder={tj("searchOptions")}
                searchLabel={tj("searchIn", { field: tj("colStatus") })}
                noResultsText={tj("noOptions")}
              />
            </div>
            <div className="min-w-0 sm:flex-1 @4xl:w-44 @4xl:flex-none">
              <SearchableSelect
                menuClassName="adm-menu"
                name="type"
                options={typeOptions}
                value={filters.type}
                onChange={(v) => router.push(href({ type: v }))}
                ariaLabel={`${t("colType")}: ${current(typeOptions, filters.type)}`}
                chevron="down"
                placement="bottom"
                searchPlaceholder={tj("searchOptions")}
                searchLabel={tj("searchIn", { field: t("colType") })}
                noResultsText={tj("noOptions")}
              />
            </div>
            <ColumnMenu label={t("columns")} columns={COLUMNS.map((c) => ({ key: c, label: t(COLUMN_LABEL[c]), on: shows(c) }))} onToggle={toggleColumn} />
            <button type="button" className={SECONDARY} disabled={rows.length === 0} onClick={() => exportCsv(rows)}>
              {t("exportCsv")}
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className={`border-t border-divider px-4 py-10 text-center ${MUTED}`}>
            {filters.q || filters.status || filters.type ? (
              <>
                {t("noMatches")}{" "}
                <Link href="/admin/publications" className={LINK}>
                  {t("showAll")}
                </Link>
              </>
            ) : (
              t("empty")
            )}
          </p>
        ) : (
          <>
            <table className="hidden w-full text-sm @4xl:table">
              <thead className="border-y border-divider bg-paper text-left text-[13px] text-text-body">
                <tr>
                  {canSelect && (
                    <th scope="col" className="w-11 pl-1">
                      <label className="flex h-11 w-11 cursor-pointer items-center justify-center">{boxAll}</label>
                    </th>
                  )}
                  <SortHeader column="title" label={t("colArticle")} sort={sort} href={sortHref} className={th} />
                  {shows("journal") && <th scope="col" className={th}>{t("colJournal")}</th>}
                  {shows("type") && <th scope="col" className={th}>{t("colType")}</th>}
                  {shows("views") && <SortHeader column="views" label={t("colViews")} sort={sort} href={sortHref} className={`${th} text-right`} />}
                  {shows("downloads") && <SortHeader column="downloads" label={t("colDownloads")} sort={sort} href={sortHref} className={`${th} text-right`} />}
                  <th scope="col" className={th}>{tj("colStatus")}</th>
                  <th scope="col" className={`${th} pr-4 text-right`}>{tj("colActions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-divider">
                {rows.map((r) => (
                  <tr key={r.id} className={ticked.has(r.id) ? "bg-paper" : undefined}>
                    {canSelect && <td className="py-1 pl-1 align-top">{box(r)}</td>}
                    <th scope="row" className={`${td} min-w-[260px] max-w-[440px] text-left font-normal`}>
                      {title(r)}
                      {r.byline && <span className="mt-0.5 block text-[13px] leading-5 text-text-muted [&:lang(km)]:leading-[1.75]">{r.byline}</span>}
                    </th>
                    {shows("journal") && (
                      <td className={`${td} max-w-[260px]`}>
                        {journal(r)}
                        {r.issueLine && <span className="mt-0.5 block text-[13px] leading-5 text-text-muted [&:lang(km)]:leading-[1.75]">{r.issueLine}</span>}
                      </td>
                    )}
                    {shows("type") && <td className={`${td} text-text-body`}>{typeLabel(r.articleType)}</td>}
                    {shows("views") && <td className={`${td} text-right tabular-nums`}>{r.viewCount}</td>}
                    {shows("downloads") && <td className={`${td} text-right tabular-nums`}>{r.downloadCount}</td>}
                    <td className={`${td} whitespace-nowrap`}>
                      {status(r)}
                      <span className="mt-0.5 block text-[13px] leading-5 text-text-muted">{r.dateLine}</span>
                    </td>
                    <td className="py-1 pl-3 pr-4 align-top">
                      <span className="flex justify-end gap-4">{actions(r)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-divider @4xl:hidden">
              {canSelect && (
                <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-divider bg-paper px-4 text-sm font-medium text-text-body">
                  {boxAll}
                  <span aria-hidden="true">{t("selectAll")}</span>
                </label>
              )}
              <ul className="divide-y divide-divider">
                {rows.map((r) => (
                  <li key={r.id} className={`flex pb-1.5 pr-4 text-sm ${canSelect ? "pl-0.5" : "pl-4"} ${ticked.has(r.id) ? "bg-paper" : ""}`}>
                    {canSelect && box(r)}
                    <div className="min-w-0 flex-1 pt-2.5">
                      {title(r)}
                      {r.byline && <p className="mt-0.5 text-text-muted">{r.byline}</p>}
                      <p className="mt-1.5">{journal(r)}</p>
                      <p className="mt-0.5 text-text-muted">{[r.issueLine, typeLabel(r.articleType)].filter(Boolean).join(" · ")}</p>
                      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-4">
                        <span className="flex flex-wrap items-center gap-x-3">
                          {status(r)}
                          <span className="text-text-muted">{r.dateLine}</span>
                        </span>
                        <span className="flex gap-5">{actions(r)}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <nav aria-label={t("pagesLabel")} className="flex flex-wrap items-center justify-between gap-3 border-t border-divider px-4 py-3">
              <p className="text-sm tabular-nums text-text-body">
                {t("range", { from, to: from + rows.length - 1, total: paging.totalItems })}
              </p>
              {paging.totalPages > 1 && (
                <div className="flex gap-2.5">
                  <PageLink href={paging.page > 1 ? pageHref(paging.page - 1) : null} rel="prev" label={t("previous")} />
                  <PageLink href={paging.page < paging.totalPages ? pageHref(paging.page + 1) : null} rel="next" label={t("next")} />
                </div>
              )}
            </nav>
          </>
        )}
      </div>

      {canSelect && rows.length > 0 && chosen.length === 0 && <p className={`mt-3 ${MUTED}`}>{t("bulkHint")}</p>}

      {chosen.length > 0 && (
        <div
          role="group"
          aria-label={t("bulkLabel")}
          className="sticky bottom-4 z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider bg-bg-surface px-4 py-3 shadow-lg"
        >
          <p className="text-sm font-medium text-text-heading">
            <span aria-live="polite">{t("selected", { count: chosen.length })}</span>
            <button type="button" className={`${LINK} ml-3 inline-flex min-h-11 items-center`} disabled={busy !== null} onClick={() => setTicked(new Set())}>
              {t("clearSelection")}
            </button>
          </p>
          <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1 max-sm:*:px-2">
            {canEdit && toPublish.length > 0 && (
              <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => run("publish", toPublish)}>
                {busy === "publish" ? <ButtonBusy label={t("working")} /> : t("publish")}
              </button>
            )}
            {canEdit && toUnpublish.length > 0 && (
              <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => run("unpublish", toUnpublish)}>
                {busy === "unpublish" ? <ButtonBusy label={t("working")} /> : t("unpublish")}
              </button>
            )}
            {canDelete && (
              <button type="button" className={DANGER} disabled={busy !== null} onClick={() => setConfirming(true)}>
                {t("delete")}
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title={t("deleteTitle", { count: chosen.length })}
        description={
          <>
            {t("deleteBody")}
            <span className="mt-2 block">{chosen.slice(0, 5).map((r) => r.title).join("; ")}{chosen.length > 5 ? "…" : ""}</span>
          </>
        }
        confirmLabel={t("delete")}
        busyLabel={t("deleting")}
        cancelLabel={tj("cancel")}
        busy={busy === "delete"}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void run("delete", chosen)}
      />
    </div>
  );
}

function PageLink({ href, rel, label }: { href: string | null; rel: "prev" | "next"; label: string }) {
  return href ? (
    <Link href={href} rel={rel} className={SECONDARY}>
      {label}
    </Link>
  ) : (
    <span aria-disabled="true" className={`${SECONDARY} pointer-events-none opacity-50`}>
      {label}
    </span>
  );
}

/** Largest first, then smallest first (A to Z first for the title), then back to the newest articles. */
function SortHeader({
  column,
  label,
  sort,
  href,
  className,
}: {
  column: string;
  label: string;
  sort: { column: string; dir: "asc" | "desc" };
  href: (change: { sort: string; dir: string }) => string;
  className: string;
}) {
  const active = sort.column === column;
  const firstDir = column === "title" ? "asc" : "desc";
  const next = !active
    ? { sort: column, dir: firstDir === "asc" ? "asc" : "" }
    : sort.dir === firstDir
      ? { sort: column, dir: firstDir === "asc" ? "" : "asc" }
      : { sort: "", dir: "" };
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={className}>
      <Link href={href(next)} className="focus-field -my-3 inline-flex min-h-11 items-center gap-1.5 rounded-sm hover:text-admin-accent-text">
        {label}
        <Icon className={`h-3.5 w-3.5 ${active ? "" : "text-text-muted"}`} aria-hidden="true" />
      </Link>
    </th>
  );
}

/** Which columns the table shows. Only drawn where the table is: a phone lists every fact. */
function ColumnMenu({
  label,
  columns,
  onToggle,
}: {
  label: string;
  columns: { key: Column; label: string; on: boolean }[];
  onToggle: (column: Column) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      ref={root}
      className="relative hidden @4xl:block"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" className={SECONDARY} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {open && (
        <fieldset className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-lg border border-divider bg-bg-surface p-1.5 shadow-lg">
          <legend className="sr-only">{label}</legend>
          {columns.map((c) => (
            <label key={c.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm text-text-heading hover:bg-paper">
              <input type="checkbox" className={CHECKBOX} checked={c.on} onChange={() => onToggle(c.key)} />
              {c.label}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
