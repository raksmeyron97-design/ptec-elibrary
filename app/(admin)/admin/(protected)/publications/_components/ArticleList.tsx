"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2, Download, Eye, Pencil, Trash2, XCircle } from "lucide-react";

import { publishPublicationValidated } from "@/app/actions/publication-workspace";
import { deletePublication, togglePublicationPublishStatus } from "@/app/actions/publications";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import ActionMenu from "@/components/admin/content/ActionMenu";
import BulkBar from "@/components/admin/content/BulkBar";
import Pick from "@/components/admin/content/Pick";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { ConfirmDialog, EmptyState, LongTitle, SearchField, useToast } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import { articlePath } from "@/lib/journals/urls";
import type { PublicationReviewResult } from "@/lib/publications/review";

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

/** The orders on offer. The first is the plain address. */
const ORDERS = ["created-desc", "created-asc", "title-asc", "title-desc", "views-desc", "views-asc", "downloads-desc", "downloads-asc"] as const;

type BulkAction = "publish" | "unpublish" | "delete";
const FAILED = { publish: "publishFailed", unpublish: "unpublishFailed", delete: "deleteFailed" } as const;
const DONE = { publish: "publishDone", unpublish: "unpublishDone", delete: "deleteDone" } as const;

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

  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<BulkAction | null>(null);
  const [deleting, setDeleting] = useState<ArticleRow[]>([]);
  const [confirming, setConfirming] = useState(false);
  /** Articles that were not published, each with the first thing to fix. */
  const [blocked, setBlocked] = useState<{ id: string; title: string; reason: string }[]>([]);

  const params = {
    q: filters.q || undefined,
    status: filters.status || undefined,
    type: filters.type || undefined,
    sort: sort.column === "created" ? undefined : sort.column,
    dir: sort.dir === "asc" ? "asc" : undefined,
  };
  function go(change: Partial<Record<keyof typeof params, string>>) {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, ...change })) if (value) next.set(key, value);
    const qs = next.toString();
    router.push(qs ? `/admin/publications?${qs}` : "/admin/publications", { scroll: false });
  }
  const [query, setQuery] = useUrlSearch(filters.q, (q) => go({ q }));

  const chosen = rows.filter((r) => ticked.has(r.id));
  const allTicked = rows.length > 0 && chosen.length === rows.length;
  const toPublish = chosen.filter((r) => !r.isPublished);
  const toUnpublish = chosen.filter((r) => r.isPublished);

  function tick(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  }

  function askDelete(targets: ArticleRow[]) {
    setDeleting(targets);
    setConfirming(true);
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
    // Only what was changed loses its tick: the rest can be tried again, and an
    // action from one row's menu leaves the other ticks alone.
    const changed = new Set(targets.filter((r) => !failed.includes(r)).map((r) => r.id));
    setTicked((prev) => new Set([...prev].filter((id) => !changed.has(id))));
    if (done > 0) toast.success(t(DONE[action], { count: done }));
    if (failed.length > 0) toast.error(t(FAILED[action], { count: failed.length }));
    router.refresh();
  }

  const typeLabel = (v: string) => (TYPES.some((x) => x === v) ? tj(`articleType.${v as (typeof TYPES)[number]}`) : v);
  const filtered = Boolean(filters.q || filters.status || filters.type);

  return (
    <>
      <div className="adm-tools ct-tools">
        <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaceholder")} />
        <Pick
          name="status"
          label={tj("colStatus")}
          value={filters.status || "all"}
          onChange={(v) => go({ status: v === "all" ? "" : v })}
          options={[
            { value: "all", label: t("statusAll", { count: counts.all }) },
            { value: "live", label: t("statusPublished", { count: counts.live }) },
            { value: "draft", label: t("statusDraft", { count: counts.all - counts.live }) },
          ]}
        />
        <Pick
          name="type"
          label={t("colType")}
          value={filters.type || "all"}
          onChange={(v) => go({ type: v === "all" ? "" : v })}
          options={[{ value: "all", label: t("typeAll") }, ...TYPES.map((v) => ({ value: v as string, label: typeLabel(v) }))]}
        />
        <Pick
          name="sort"
          label={t("order")}
          value={`${sort.column}-${sort.dir}`}
          onChange={(v) => {
            const [column, dir] = v.split("-");
            go({ sort: column === "created" ? "" : column, dir: dir === "asc" ? "asc" : "" });
          }}
          options={ORDERS.map((v) => ({ value: v, label: t(`orders.${v}`) }))}
        />
      </div>

      {blocked.length > 0 && (
        <section role="alert" className="ct-blocked">
          <h2>{t("publishBlockedTitle", { count: blocked.length })}</h2>
          <p>{t("publishBlockedHint")}</p>
          <ul>
            {blocked.map((b) => (
              <li key={b.id}>
                <Link href={`/admin/publications/edit/${b.id}`} className="adm-link">
                  {b.title}
                </Link>
                : {b.reason}
              </li>
            ))}
          </ul>
          <button type="button" className="adm-link" onClick={() => setBlocked([])}>
            {t("closeList")}
          </button>
        </section>
      )}

      {chosen.length > 0 ? (
        <BulkBar
          label={t("bulkLabel")}
          selected={t("selected", { count: chosen.length })}
          clearLabel={t("clearSelection")}
          onClear={() => setTicked(new Set())}
        >
          {canEdit && toPublish.length > 0 && (
            <button type="button" className="adm-link" disabled={busy !== null} onClick={() => run("publish", toPublish)}>
              <CheckCircle2 aria-hidden="true" /> {busy === "publish" ? t("working") : t("publish")}
            </button>
          )}
          {canEdit && toUnpublish.length > 0 && (
            <button type="button" className="adm-link" disabled={busy !== null} onClick={() => run("unpublish", toUnpublish)}>
              <XCircle aria-hidden="true" /> {busy === "unpublish" ? t("working") : t("unpublish")}
            </button>
          )}
          <button type="button" className="adm-link" onClick={() => exportCsv(chosen)}>
            <Download aria-hidden="true" /> {t("exportCsv")}
          </button>
          {canDelete && (
            <button type="button" className="adm-link ct-red" disabled={busy !== null} onClick={() => askDelete(chosen)}>
              <Trash2 aria-hidden="true" /> {t("delete")}
            </button>
          )}
        </BulkBar>
      ) : (
        <div className="ct-count">
          <span role="status">{t("found", { count: paging.totalItems })}</span>
          {filtered && (
            <Link href="/admin/publications" scroll={false} className="adm-link">
              {t("showAll")}
            </Link>
          )}
          {rows.length > 0 && (
            <button type="button" className="adm-link ct-count-end" onClick={() => exportCsv(rows)}>
              <Download aria-hidden="true" /> {t("exportCsv")}
            </button>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState title={filtered ? t("noMatches") : t("empty")} />
      ) : (
        <div className="ct-list">
          <table className="adm-table ct-table">
            <caption className="sr-only">{t("title")}</caption>
            <thead>
              <tr>
                {canSelect && (
                  <th scope="col" className="ct-col-check">
                    <label className="ct-check">
                      <input
                        type="checkbox"
                        checked={allTicked}
                        disabled={busy !== null}
                        onChange={() => setTicked(allTicked ? new Set() : new Set(rows.map((r) => r.id)))}
                      />
                      <span className="sr-only">{t("selectAll")}</span>
                    </label>
                  </th>
                )}
                <th scope="col">{t("colArticle")}</th>
                <th scope="col" style={{ width: 290 }}>{t("colJournal")}</th>
                <th scope="col" style={{ width: 150 }}>{tj("colStatus")}</th>
                <th scope="col" style={{ width: 128 }}>{t("colReaders")}</th>
                <th scope="col" style={{ width: canSelect ? 116 : 48 }}>
                  <span className="sr-only">{tj("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-selected={ticked.has(r.id) || undefined}>
                  {canSelect && (
                    <td className="ct-c-check">
                      <label className="ct-check">
                        <input type="checkbox" checked={ticked.has(r.id)} disabled={busy !== null} onChange={() => tick(r.id)} />
                        <span className="sr-only">{t("selectOne", { title: r.title })}</span>
                      </label>
                    </td>
                  )}
                  <td className="ct-c-main">
                    <LongTitle title={r.title}>
                      {canEdit ? (
                        <Link href={`/admin/publications/edit/${r.id}`} className="adm-title" dir="auto">
                          <span className="adm-clamp">{r.title}</span>
                        </Link>
                      ) : (
                        <span className="adm-title" dir="auto">
                          <span className="adm-clamp">{r.title}</span>
                        </span>
                      )}
                    </LongTitle>
                    {r.byline && (
                      <div className="ct-soft" dir="auto" title={r.authorNames ?? undefined}>
                        {r.byline}
                      </div>
                    )}
                    <div className="adm-meta">{typeLabel(r.articleType)}</div>
                  </td>
                  <td className="ct-c-line">
                    {r.journalName === null ? (
                      <span className="ct-stack ct-soft">{t("noJournal")}</span>
                    ) : r.journalId && canOpenJournal ? (
                      <span className="ct-stack">
                        <Link href={`/admin/journals/${r.journalId}`} className="adm-link" dir="auto">
                          {r.journalName}
                        </Link>
                      </span>
                    ) : (
                      <span className="ct-stack" dir="auto">{r.journalName}</span>
                    )}
                    {r.issueLine && <span className="ct-stack adm-meta">{r.issueLine}</span>}
                  </td>
                  <td className="ct-c-line">
                    <span className={`ct-stack adm-word${r.isPublished ? " adm-word--ok" : ""}`}>{r.isPublished ? tj("published") : tj("draft")}</span>
                    <span className="ct-stack adm-meta">{r.dateLine}</span>
                  </td>
                  <td className="ct-c-line ct-soft ct-num">
                    <span className="ct-stack">{t("views", { count: r.viewCount })}</span>
                    <span className="ct-stack">{t("downloads", { count: r.downloadCount })}</span>
                  </td>
                  <td className="ct-c-acts">
                    <div className="ct-acts">
                      {r.isPublished && (
                        <a
                          href={articlePath(r.slug)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`adm-act${canSelect ? " ct-wide" : ""}`}
                          aria-label={`${tj("view")}: ${r.title}, ${tj("newTab")}`}
                          title={tj("viewPage")}
                        >
                          <Eye aria-hidden="true" />
                        </a>
                      )}
                      {canEdit && (
                        <Link href={`/admin/publications/edit/${r.id}`} className="adm-act ct-wide" aria-label={`${tj("editArticle")}: ${r.title}`} title={tj("editArticle")}>
                          <Pencil aria-hidden="true" />
                        </Link>
                      )}
                      {canSelect && (
                        <ActionMenu
                          label={t("menuFor", { title: r.title })}
                          busy={busy !== null}
                          groups={[
                            [
                              r.isPublished && { key: "view", label: tj("viewPage"), icon: Eye, href: articlePath(r.slug), newTab: true },
                              canEdit && { key: "edit", label: tj("editArticle"), icon: Pencil, href: `/admin/publications/edit/${r.id}` },
                            ],
                            [
                              canEdit &&
                                (r.isPublished
                                  ? { key: "publish", label: t("unpublish"), icon: XCircle, run: () => void run("unpublish", [r]) }
                                  : { key: "publish", label: t("publish"), icon: CheckCircle2, run: () => void run("publish", [r]) }),
                            ],
                            [canDelete && { key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => askDelete([r]) }],
                          ]}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="ct-pages">
        <Pagination
          currentPage={paging.page}
          totalPages={paging.totalPages}
          totalItems={paging.totalItems}
          pageSize={paging.pageSize}
          searchParams={params}
          basePath="/admin/publications"
        />
      </div>

      <ConfirmDialog
        open={confirming}
        title={t("deleteTitle", { count: deleting.length })}
        description={
          <>
            {t("deleteBody")}
            <span className="mt-2 block">
              {deleting.slice(0, 5).map((r) => r.title).join("; ")}
              {deleting.length > 5 ? "…" : ""}
            </span>
          </>
        }
        confirmLabel={t("delete")}
        busyLabel={t("deleting")}
        cancelLabel={tj("cancel")}
        busy={busy === "delete"}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void run("delete", deleting)}
      />
    </>
  );
}
