import "@/app/admin-ebooks.css";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ShieldCheck, SearchX, AlertTriangle } from "lucide-react";
import { duplicateGroupFingerprint } from "@/lib/admin/duplicate-dismissal";

import { loadDismissals, loadDuplicateBooks } from "@/lib/admin/duplicate-scan";
import { findDuplicateGroups } from "@/lib/admin/duplicates";
import {
  DUPLICATE_CONFIDENCES,
  compareDuplicateGroup,
  filterDuplicateGroups,
  orderSignals,
  parseConfidence,
  parseSignal,
  parseSort,
  sortDuplicateGroups,
  summarizeDuplicateGroups,
} from "@/lib/admin/duplicate-review";
import { PageHeader, EmptyState } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import BooksBreadcrumb from "@/components/admin/ebooks/BooksBreadcrumb";
import BooksWorkspaceNav from "@/components/admin/ebooks/BooksWorkspaceNav";
import { bookDate } from "@/components/admin/ebooks/dates";
import ViewLinks from "@/components/admin/ebooks/ViewLinks";
import { EBOOKS_DUPLICATES_PATH } from "@/lib/admin/ebooks-url";
import DuplicateFilters from "./_components/DuplicateFilters";
import DuplicateGroupCard, { type UIGroup } from "./_components/DuplicateGroupCard";
import RefreshButton from "./_components/RefreshButton";
import DismissedGroups, { type UIDismissal } from "./_components/DismissedGroups";
import { requireRouteAccess } from "@/lib/admin/route-guard";

// Duplicate review workspace. Detection is read-only and happens here; the
// retire action (app/actions/duplicates.ts) is the only thing that writes, and
// it archives + 301s rather than deleting or merging.
export const dynamic = "force-dynamic";

const BASE_PATH = EBOOKS_DUPLICATES_PATH;
const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZES = [10, 25, 50];
type SP = {
  view?: string;
  q?: string;
  confidence?: string;
  signal?: string;
  sort?: string;
  page?: string;
  size?: string;
};

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireRouteAccess("books.duplicates");

  const [sp, t, locale, { books, covers, incomplete }, dismissals] = await Promise.all([
    searchParams,
    getTranslations("adminDuplicates"),
    getLocale(),
    loadDuplicateBooks(),
    loadDismissals(),
  ]);

  // Detection runs over the whole collection first; dismissal is applied AFTER,
  // so the fingerprint is always computed from the group the detector actually
  // produced and a dismissed group can be listed back with its real membership.
  const detected = findDuplicateGroups(books).map((group) => ({
    group,
    fingerprint: duplicateGroupFingerprint(group.books.map((book) => book.id)),
  }));
  const dismissedFingerprints = new Set(dismissals.rows.map((row) => row.fingerprint));
  const live = detected.filter((entry) => !dismissedFingerprints.has(entry.fingerprint));

  const view = sp.view === "dismissed" ? "dismissed" : "queue";
  const allGroups = live.map((entry) => entry.group);
  const fingerprintOf = new Map(live.map((entry) => [entry.group.key, entry.fingerprint]));
  const summary = summarizeDuplicateGroups(allGroups);

  // ── URL state ───────────────────────────────────────────────────────────
  const search = (sp.q ?? "").slice(0, 120);
  const confidence = parseConfidence(sp.confidence);
  const signal = parseSignal(sp.signal);
  const sort = parseSort(sp.sort);
  const pageSize = PAGE_SIZES.includes(Number(sp.size)) ? Number(sp.size) : DEFAULT_PAGE_SIZE;

  const filtered = sortDuplicateGroups(
    filterDuplicateGroups(allGroups, { search, confidence, signal }),
    sort,
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Clamp rather than 404: narrowing a filter can shrink the set under the
  // page number already in the URL, and an empty page there looks like the
  // queue was cleared.
  const page = Math.min(Math.max(1, Number(sp.page ?? "1") || 1), totalPages);
  const pageGroups = filtered.slice((page - 1) * pageSize, page * pageSize);

  const uiGroups: UIGroup[] = pageGroups.map((group) => ({
    key: group.key,
    fingerprint: fingerprintOf.get(group.key) ?? "",
    confidence: group.confidence,
    signals: orderSignals(group.signals),
    // Computed once per group on the server: the client is handed the verdict
    // of the comparison, never the raw rows to re-derive it from.
    comparison: compareDuplicateGroup(group.books),
    books: group.books.map((book) => ({
      id: book.id,
      slug: book.slug,
      title: book.title,
      isbn: book.isbn,
      year: book.year,
      author: book.author,
      pages: book.pages,
      fileSizeKb: book.fileSizeKb,
      coverUrl: covers.get(book.id) ?? null,
      hasHash: Boolean(book.contentHash),
      createdLabel: bookDate(book.createdAt, locale),
    })),
  }));

  // The restore list names the books by the titles they had when the group was
  // dismissed — or says the record is gone, which is itself the answer to "why
  // is this not in my queue any more".
  const titleById = new Map(books.map((book) => [book.id, book.title]));
  const uiDismissals: UIDismissal[] = dismissals.rows.map((row) => ({
    fingerprint: row.fingerprint,
    dismissedLabel: bookDate(row.dismissed_at, locale),
    note: row.note,
    books: (row.book_ids ?? []).map((id) => ({ id, title: titleById.get(id) ?? null, coverUrl: covers.get(id) ?? null })),
  }));

  const searchParamsRecord = sp as Record<string, string | undefined>;

  /** The queue narrowed to one confidence, keeping the other filters. */
  const confidenceHref = (value: "all" | (typeof DUPLICATE_CONFIDENCES)[number]) => {
    const params = new URLSearchParams();
    for (const [key, current] of Object.entries(searchParamsRecord)) {
      if (current && !["page", "confidence", "view"].includes(key)) params.set(key, current);
    }
    if (value !== "all") params.set("confidence", value);
    return params.size > 0 ? `${BASE_PATH}?${params}` : BASE_PATH;
  };

  return (
    <div className="adm-page ebk">
      <PageHeader
        breadcrumb={<BooksBreadcrumb current={t("title")} />}
        title={t("title")}
        description={t("description")}
        actions={<RefreshButton />}
      />
      <BooksWorkspaceNav current="duplicates" duplicateCount={summary.groups} />
      <ViewLinks
        label={t("summary.aria")}
        locale={locale}
        links={[
          {
            key: "all",
            label: t("summary.groups"),
            count: summary.groups,
            href: confidenceHref("all"),
            active: view === "queue" && confidence === "all",
          },
          ...DUPLICATE_CONFIDENCES.map((level) => ({
            key: level,
            label: t(`confidence.${level}`),
            count: summary[level],
            href: confidenceHref(level),
            active: view === "queue" && confidence === level,
          })),
          // Not a filter of the queue: a dismissed group is not in it. Shown at
          // zero too, or nobody would know a dismissal can be undone.
          {
            key: "dismissed",
            label: t("views.dismissed"),
            count: uiDismissals.length,
            href: `${BASE_PATH}?view=dismissed`,
            active: view === "dismissed",
            apart: true,
          },
        ]}
      />

      {/* A partial scan may not claim a clean library: any group shown is
          real, but the absence of one says nothing. */}
      {incomplete && (
        <p role="status" className="ebk-line ebk-warn">
          {t("incomplete")}
        </p>
      )}
      {/* A failed read of the dismissals brings every dismissed group back.
          That is the safe direction, but it has to be said. */}
      {dismissals.unavailable && (
        <p role="status" className="ebk-line ebk-warn">
          {t("dismissals.unavailable")}
        </p>
      )}

      {view === "dismissed" ? (
        <DismissedGroups dismissals={uiDismissals} unavailable={dismissals.unavailable} />
      ) : summary.groups === 0 ? (
        <EmptyState
          icon={incomplete ? <AlertTriangle /> : <ShieldCheck />}
          title={incomplete ? t("scanFailed.title") : t("empty.title")}
          description={incomplete ? t("scanFailed.description") : t("empty.description")}
        />
      ) : (
        <>
          <DuplicateFilters
            basePath={BASE_PATH}
            search={search}
            confidence={confidence}
            signal={signal}
            sort={sort}
            shown={filtered.length}
            total={summary.groups}
            booksAffected={summary.booksAffected}
          />

          {filtered.length === 0 ? (
            <EmptyState
              icon={<SearchX />}
              title={t("noResults.title")}
              description={t("noResults.description", { total: summary.groups })}
              action={
                <Link href={BASE_PATH} className="adm-btn">
                  {t("noResults.action")}
                </Link>
              }
            />
          ) : (
            <div className="ebk-groups">
              {uiGroups.map((group, index) => (
                <DuplicateGroupCard key={group.key} group={group} defaultOpen={index === 0} />
              ))}
            </div>
          )}

          {/* It carries the rows-per-page choice, so it shows for one page
              too, but not over nothing ("Showing 1–0 of 0"). */}
          {filtered.length > 0 && (
            <div className="ebk-pages">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={filtered.length}
                pageSize={pageSize}
                searchParams={searchParamsRecord}
                basePath={BASE_PATH}
                pageSizeOptions={PAGE_SIZES}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
