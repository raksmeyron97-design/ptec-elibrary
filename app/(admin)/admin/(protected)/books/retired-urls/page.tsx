import "@/app/admin-ebooks.css";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRightLeft, CheckCircle2, ListChecks } from "lucide-react";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { pagedScan } from "@/lib/db/paged-scan";
import { PageHeader, EmptyState } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import BooksBreadcrumb from "@/components/admin/ebooks/BooksBreadcrumb";
import BooksWorkspaceNav from "@/components/admin/ebooks/BooksWorkspaceNav";
import { bookDate } from "@/components/admin/ebooks/dates";
import ViewLinks from "@/components/admin/ebooks/ViewLinks";
import { EBOOKS_RETIRED_URLS_PATH } from "@/lib/admin/ebooks-url";
import { parseQueueTab, suggestSuccessors, type Candidate, type QueueRow } from "@/lib/url-redirects/queue";
import { resolvedElsewhere } from "@/lib/url-redirects/resolved";
import PendingRow, { type UIPendingRow } from "./_components/PendingRow";
import IgnoreResolvedButton from "./_components/IgnoreResolvedButton";
import AddRedirectForm from "./_components/AddRedirectForm";
import RedirectsTable, { type UIRedirect } from "./_components/RedirectsTable";

// The retired-URL queue (migration 0170, SEO audit 2026-10 WI-1).
//
// A public URL that stopped existing — its record deleted or unpublished, or
// one of the 43 seeded dead URLs — waits here for a librarian. Nothing on this
// page changes a URL by itself: suggestions are readings, and every decision
// is a Server Action that re-checks the database (app/actions/retired-urls.ts).
export const dynamic = "force-dynamic";

const BASE_PATH = EBOOKS_RETIRED_URLS_PATH;
const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_PAGE_SIZE = 25;
const SCAN_CAP = 20_000;

type SP = { tab?: string; page?: string; size?: string };

type LiveRow = { slug: string | null; title: string | null; cover_url: string | null };

type RedirectRow = {
  old_path: string;
  target_path: string | null;
  status: number;
  reason: string;
  created_at: string;
  created_by: string | null;
};

export default async function RetiredUrlsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase, can } = await requireRouteAccess("books.retiredUrls");
  const [sp, t, locale] = await Promise.all([searchParams, getTranslations("adminRetiredUrls"), getLocale()]);
  const canResolve = can("books.retiredUrls.resolve");
  const canViewRedirects = can("books.retiredUrls.viewRedirects");
  const canDeleteRedirect = can("books.retiredUrls.deleteRedirect");

  let tab = parseQueueTab(sp.tab);
  if (tab === "redirects" && !canViewRedirects) tab = "pending";

  // The queue is small (one row per URL that ever left the site), so it is
  // read whole and split here; pagedScan because db-max-rows clips silently.
  const queue = await pagedScan<QueueRow>(
    (from, to) =>
      supabase
        .from("retired_url_queue")
        .select("path, record_type, title, cause, suggested_path, note, retired_at, resolution")
        .order("retired_at", { ascending: false })
        .order("path", { ascending: true })
        .range(from, to),
    SCAN_CAP,
  );
  const pending = queue.data.filter((r) => r.resolution === "pending");
  const resolved = queue.data.filter((r) => r.resolution !== "pending");

  const elsewhere = await resolvedElsewhere(supabase, pending.map((r) => r.path));

  const redirects = canViewRedirects
    ? await pagedScan<RedirectRow>(
        (from, to) =>
          supabase
            .from("url_redirects")
            .select("old_path, target_path, status, reason, created_at, created_by")
            .order("created_at", { ascending: false })
            .order("old_path", { ascending: true })
            .range(from, to),
        SCAN_CAP,
      )
    : { data: [] as RedirectRow[], error: null };

  const pageSize = PAGE_SIZE_OPTIONS.includes(Number(sp.size)) ? Number(sp.size) : DEFAULT_PAGE_SIZE;
  const list = tab === "pending" ? pending : tab === "resolved" ? resolved : redirects.data;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(Math.max(1, Number(sp.page ?? "1") || 1), totalPages);
  const start = (page - 1) * pageSize;

  // Suggestions only for the rows on screen, against every live book and
  // thesis title. A failed candidate read shows no suggestions and says so —
  // never a confident "nothing similar".
  let uiPending: UIPendingRow[] = [];
  let candidatesFailed = false;
  if (tab === "pending" && pending.length > 0) {
    const [books, theses] = await Promise.all([
      pagedScan<LiveRow>(
        (from, to) => supabase.from("books").select("slug, title, cover_url").eq("is_published", true).order("id").range(from, to),
        SCAN_CAP,
      ),
      pagedScan<LiveRow>(
        (from, to) =>
          supabase.from("research_reports").select("slug, title, cover_url").eq("is_published", true).order("id").range(from, to),
        SCAN_CAP,
      ),
    ]);
    candidatesFailed = Boolean(books.error || theses.error);
    const live = new Map(
      [
        ...books.data.map((r) => ({ ...r, path: `/books/${r.slug}` })),
        ...theses.data.map((r) => ({ ...r, path: `/theses/${r.slug}` })),
      ]
        .filter((r) => r.slug && r.title)
        .map((r) => [r.path, { title: r.title as string, coverUrl: r.cover_url }]),
    );
    const candidates: Candidate[] = [...live].map(([path, { title }]) => ({ path, title }));
    uiPending = pending.slice(start, start + pageSize).map((row) => ({
      path: row.path,
      recordType: row.record_type,
      title: row.title,
      cause: row.cause,
      note: row.note,
      suggested: row.suggested_path
        ? { path: row.suggested_path, title: live.get(row.suggested_path)?.title ?? null, coverUrl: live.get(row.suggested_path)?.coverUrl ?? null }
        : null,
      retiredLabel: bookDate(row.retired_at, locale),
      resolvedElsewhere: elsewhere?.has(row.path) ?? false,
      suggestions: candidatesFailed
        ? []
        : suggestSuccessors(row, candidates).map((s) => ({ ...s, coverUrl: live.get(s.path)?.coverUrl ?? null })),
    }));
  }

  const uiRedirects: UIRedirect[] = redirects.data.slice(start, start + pageSize).map((r) => ({
    oldPath: r.old_path,
    targetPath: r.target_path,
    status: r.status,
    reason: r.reason,
    createdLabel: bookDate(r.created_at, locale),
    byPerson: Boolean(r.created_by),
  }));

  const resolvedElsewhereCount = elsewhere ? pending.filter((r) => elsewhere.has(r.path)).length : 0;
  const searchParamsRecord = sp as Record<string, string | undefined>;
  const readFailed = Boolean(queue.error) || (tab === "redirects" && Boolean(redirects.error));

  return (
    <div className="adm-page ebk">
      <PageHeader
        breadcrumb={<BooksBreadcrumb current={t("title")} />}
        title={t("title")}
        description={t("description")}
      />
      <BooksWorkspaceNav current="retiredUrls" retiredUrlCount={pending.length} />
      <ViewLinks
        label={t("tabs.aria")}
        locale={locale}
        links={[
          { key: "pending", label: t("tabs.pending"), count: pending.length, href: BASE_PATH, active: tab === "pending", waiting: true },
          { key: "resolved", label: t("tabs.resolved"), count: resolved.length, href: `${BASE_PATH}?tab=resolved`, active: tab === "resolved" },
          // Its rows carry a private reason, so only an admin gets this one.
          ...(canViewRedirects
            ? [{ key: "redirects", label: t("tabs.redirects"), count: redirects.data.length, href: `${BASE_PATH}?tab=redirects`, active: tab === "redirects" }]
            : []),
        ]}
      />

      {readFailed && (
        <p role="status" className="ebk-line ebk-warn">
          {t("readFailed")}
        </p>
      )}

      {tab === "pending" && (
        <>
          {elsewhere === null && (
            <p role="status" className="ebk-line ebk-warn">
              {t("elsewhereUnavailable")}
            </p>
          )}
          {candidatesFailed && (
            <p role="status" className="ebk-line ebk-warn">
              {t("suggestionsUnavailable")}
            </p>
          )}
          {canResolve && resolvedElsewhereCount > 0 && (
            <div className="ebk-line">
              <p>{t("elsewhereSummary", { count: resolvedElsewhereCount })}</p>
              <IgnoreResolvedButton count={resolvedElsewhereCount} />
            </div>
          )}
          {pending.length === 0 && !queue.error ? (
            <EmptyState icon={<CheckCircle2 />} title={t("empty.title")} description={t("empty.description")} />
          ) : (
            <ul className="ebk-retired">
              {uiPending.map((row) => (
                <PendingRow key={row.path} row={row} canResolve={canResolve} />
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "resolved" &&
        (resolved.length === 0 ? (
          <EmptyState icon={<ListChecks />} title={t("resolvedEmpty.title")} description={t("resolvedEmpty.description")} />
        ) : (
          <table className="adm-table ebk-urls">
            <caption className="sr-only">{t("tabs.resolved")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("columns.path")}</th>
                <th scope="col">{t("columns.title")}</th>
                <th scope="col">{t("columns.resolution")}</th>
                <th scope="col">{t("columns.retired")}</th>
              </tr>
            </thead>
            <tbody>
              {resolved.slice(start, start + pageSize).map((row) => (
                <tr key={row.path}>
                  <td className="ebk-path" dir="auto">{row.path}</td>
                  <td data-label={t("columns.title")} dir="auto">{row.title ?? "–"}</td>
                  <td data-label={t("columns.resolution")}>
                    <span className={`adm-word ${row.resolution === "redirected" ? "adm-word--go" : "ebk-quiet"}`}>
                      {t(`resolution.${row.resolution}`)}
                    </span>
                  </td>
                  <td data-label={t("columns.retired")} className="ebk-soft ebk-date">{bookDate(row.retired_at, locale) ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}

      {/* The form is there without any redirect too: the first one can be
          added by hand. */}
      {tab === "redirects" && (
        <>
          <AddRedirectForm />
          {redirects.data.length === 0 ? (
            <EmptyState icon={<ArrowRightLeft />} title={t("redirectsEmpty.title")} description={t("redirectsEmpty.description")} />
          ) : (
            <RedirectsTable rows={uiRedirects} canDelete={canDeleteRedirect} />
          )}
        </>
      )}

      {list.length > 0 && (
        <div className="ebk-pages">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={list.length}
            pageSize={pageSize}
            searchParams={searchParamsRecord}
            basePath={BASE_PATH}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
          />
        </div>
      )}
    </div>
  );
}
