"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Archive, CalendarClock, CheckCircle2, Copy, Download, ExternalLink, Eye, GraduationCap, Link2, Pencil, Plus, SearchX, Star, StarOff, Trash2, XCircle } from "lucide-react";
import {
  setPathStatus, setPathFeatured, archivePath, duplicatePath, deletePath, bulkSetPathStatus,
} from "@/app/actions/learning-paths";
import type { AdminPathRow, LearningPathStatus } from "@/app/actions/learning-paths";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import ActionMenu from "@/components/admin/content/ActionMenu";
import BulkBar from "@/components/admin/content/BulkBar";
import Pick from "@/components/admin/content/Pick";
import Popup from "@/components/admin/content/Popup";
import Thumb from "@/components/admin/content/Thumb";
import { day, dayTime, fromTimeInput, toTimeInput } from "@/components/admin/content/dates";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { ConfirmDialog, EmptyState, LongTitle, PageTabs, SearchField, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, Field } from "@/components/admin/kit/form";
import Pagination from "@/components/ui/core/Pagination";
import { inLocale } from "@/lib/i18n/script";
import PathPreview from "./PathPreview";
import { usePathWords } from "./usePathWords";

const STATUS_TABS: (LearningPathStatus | "all")[] = ["all", "published", "draft", "scheduled", "archived"];
const STATUS_WORD: Record<LearningPathStatus, string> = {
  published: "adm-word adm-word--ok",
  draft: "adm-word",
  scheduled: "adm-word adm-word--go",
  archived: "adm-word adm-word--plain",
};
const PAGE_SIZE = 10;
const SORTS = ["updated", "title", "steps", "status"] as const;
type SortKey = (typeof SORTS)[number];

export default function PathsAdminClient({ paths: initial, canCreate }: { paths: AdminPathRow[]; canCreate: boolean }) {
  const t = useTranslations("adminPaths");
  const toast = useToast();
  const words = usePathWords();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const [rows, setRows] = useState(initial);
  // Re-sync when the server sends fresh rows (after router.refresh) — React's
  // documented "adjust state while rendering" pattern via a previous-value state.
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) { setPrevInitial(initial); setRows(initial); }

  const locale = useLocale();
  const [ticked, setSelected] = useState<Set<string>>(new Set());
  const [previewed, setPreviewed] = useState<AdminPathRow | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminPathRow | null>(null);
  const canWrite = useCan("paths.edit");
  const [deleteTarget, setDeleteTarget] = useState<AdminPathRow | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<AdminPathRow | null>(null);

  // ── URL-persisted filter state ──
  const tab = (searchParams.get("status") as LearningPathStatus | "all") ?? "all";
  const q = searchParams.get("q") ?? "";
  const audience = searchParams.get("audience") ?? "";
  const subject = searchParams.get("subject") ?? "";
  const language = searchParams.get("language") ?? "";
  const sort = (searchParams.get("sort") as SortKey) ?? "updated";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);

  function setParams(patch: Record<string, string>, resetPage = true) {
    const p = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (resetPage) p.delete("page");
    const qs = p.toString();
    router.replace(qs ? `?${qs}` : "?", { scroll: false });
  }

  const [query, setQuery] = useUrlSearch(q, (next) => setParams({ q: next }));

  const audiences = useMemo(() => uniq(rows.map((r) => r.audience)), [rows]);
  const subjects = useMemo(() => uniq(rows.map((r) => r.subject)), [rows]);
  const languages = useMemo(() => uniq(rows.map((r) => r.language)), [rows]);

  const statusCounts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (tab !== "all" && r.status !== tab) return false;
      if (audience && r.audience !== audience) return false;
      if (subject && r.subject !== subject) return false;
      if (language && r.language !== language) return false;
      if (needle) {
        const hay = [r.title, r.title_km, r.slug, r.audience, r.subject].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    list = [...list];
    switch (sort) {
      case "title": list.sort((a, b) => a.title.localeCompare(b.title)); break;
      case "steps": list.sort((a, b) => b.stepCount - a.stepCount); break;
      case "status": list.sort((a, b) => a.status.localeCompare(b.status)); break;
      default: list.sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""));
    }
    return list;
  }, [rows, tab, q, audience, subject, language, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((clampedPage - 1) * PAGE_SIZE, clampedPage * PAGE_SIZE);

  const hasFilters = !!(q || audience || subject || language || tab !== "all" || sort !== "updated");
  const pageIds = pageRows.map((r) => r.id);
  // Only what the filters still show: nothing may happen to a path nobody can see.
  const selected = new Set(filtered.filter((r) => ticked.has(r.id)).map((r) => r.id));
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  function toggleSelectAll() {
    setSelected(() => {
      const next = new Set(selected);
      if (allPageSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  }
  function toggleSelect(id: string) {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  // ── Row action helpers ──
  function runAction(id: string, fn: () => Promise<{ error: string } | { success: true } | { success: true; count: number } | { success: true; id: string; slug: string }>, successMsg: string, onOk?: (res: unknown) => void) {
    setBusyId(id);
    startTransition(async () => {
      const res = await fn();
      setBusyId(null);
      if ("error" in res) { toast.error(res.error || t("toasts.error")); return; }
      toast.success(successMsg);
      onOk?.(res);
      router.refresh();
    });
  }

  function changeStatus(row: AdminPathRow, status: LearningPathStatus) {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status, is_published: status === "published" } : r)));
    runAction(row.id, () => setPathStatus(row.id, status), t(`toasts.status.${status}`));
  }
  function toggleFeatured(row: AdminPathRow) {
    const next = !row.featured;
    setRows((prev) => prev.map((r) => ({ ...r, featured: r.id === row.id ? next : next ? false : r.featured })));
    runAction(row.id, () => setPathFeatured(row.id, next), next ? t("toasts.featured") : t("toasts.unfeatured"));
  }
  function doDuplicate(row: AdminPathRow) {
    runAction(row.id, () => duplicatePath(row.id), t("toasts.duplicated"));
  }
  function doArchive(row: AdminPathRow) {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "archived", is_published: false } : r)));
    runAction(row.id, () => archivePath(row.id), t("toasts.archived"));
    setArchiveTarget(null);
  }
  function doDelete(row: AdminPathRow) {
    setRows((prev) => prev.filter((r) => r.id !== row.id));
    setSelected((prev) => { const n = new Set(prev); n.delete(row.id); return n; });
    runAction(row.id, () => deletePath(row.id), t("toasts.deleted"));
    setDeleteTarget(null);
  }
  function copyLink(row: AdminPathRow) {
    const url = `${window.location.origin}/paths/${row.slug}`;
    navigator.clipboard?.writeText(url).then(() => toast.success(t("toasts.linkCopied")), () => toast.error(t("toasts.error")));
  }

  // ── Bulk ──
  function bulk(status: LearningPathStatus, msg: string) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setRows((prev) => prev.map((r) => (selected.has(r.id) ? { ...r, status, is_published: status === "published" } : r)));
    startTransition(async () => {
      const res = await bulkSetPathStatus(ids, status);
      if ("error" in res) { toast.error(res.error || t("toasts.error")); return; }
      toast.success(msg);
      setSelected(new Set());
      router.refresh();
    });
  }
  const [bulkArchiveOpen, setBulkArchiveOpen] = useState(false);
  useReturnFocus(archiveTarget !== null || deleteTarget !== null || bulkArchiveOpen);
  const archiveShown = useLastTarget(archiveTarget);
  const deleteShown = useLastTarget(deleteTarget);
  function exportSelected() {
    const chosen = rows.filter((r) => selected.has(r.id));
    const header = ["title", "slug", "status", "audience", "subject", "language", "modules", "steps", "duration_min", "updated_at"];
    const csv = [
      header.join(","),
      ...chosen.map((r) => [r.title, r.slug, r.status, r.audience ?? "", r.subject ?? "", r.language ?? "", r.moduleCount, r.stepCount, r.durationMinutes ?? "", r.updated_at ?? ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `learning-paths-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <PageTabs
        label={t("statusTabsLabel")}
        active={tab}
        onSelect={(key) => setParams({ status: key === "all" ? "" : key })}
        tabs={STATUS_TABS.map((key) => ({ key, label: t(`tabs.${key}`), count: statusCounts[key] ?? 0 }))}
      />

      <div className="adm-tools ct-tools">
        <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaceholder")} />
        <Pick name="audience" label={t("filters.audience")} value={audience} onChange={(v) => setParams({ audience: v })}
          options={[{ value: "", label: t("filters.allAudiences") }, ...audiences.map((a) => ({ value: a, label: inLocale(a, locale) ?? a }))]} />
        <Pick name="subject" label={t("filters.subject")} value={subject} onChange={(v) => setParams({ subject: v })}
          options={[{ value: "", label: t("filters.allSubjects") }, ...subjects.map((a) => ({ value: a, label: inLocale(a, locale) ?? a }))]} />
        <Pick name="language" label={t("filters.language")} value={language} onChange={(v) => setParams({ language: v })}
          options={[{ value: "", label: t("filters.allLanguages") }, ...languages.map((l) => ({ value: l, label: t(`language.${l}`) }))]} />
        <Pick name="sort" label={t("sortLabel")} value={sort} onChange={(v) => setParams({ sort: v === "updated" ? "" : v })}
          options={SORTS.map((key) => ({ value: key, label: t(`sort.${key}`) }))} />
      </div>

      {canWrite && selected.size > 0 ? (
        <BulkBar label={t("bulk.label")} selected={t("bulk.selected", { count: selected.size })} clearLabel={t("bulk.clear")} onClear={() => setSelected(new Set())}>
          <button type="button" className="adm-link" onClick={() => bulk("published", t("toasts.bulkPublished"))}><CheckCircle2 aria-hidden="true" /> {t("bulk.publish")}</button>
          <button type="button" className="adm-link" onClick={() => bulk("draft", t("toasts.bulkUnpublished"))}><XCircle aria-hidden="true" /> {t("bulk.unpublish")}</button>
          <button type="button" className="adm-link" onClick={() => setBulkArchiveOpen(true)}><Archive aria-hidden="true" /> {t("bulk.archive")}</button>
          <button type="button" className="adm-link" onClick={exportSelected}><Download aria-hidden="true" /> {t("bulk.export")}</button>
        </BulkBar>
      ) : (
        <div className="ct-count">
          <span role="status">{t("count", { count: filtered.length })}</span>
          {hasFilters && (
            <button type="button" className="adm-link" onClick={() => setParams({ q: "", audience: "", subject: "", language: "", status: "", sort: "" })}>
              {t("resetFilters")}
            </button>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<GraduationCap />}
          title={t("empty.title")}
          description={t("empty.description")}
          action={canCreate && <Link href="/admin/paths/create" className="adm-btn adm-btn--main"><Plus aria-hidden="true" /> {t("newPath")}</Link>}
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<SearchX />} title={t("noResults.title")} description={t("noResults.hint")} />
      ) : (
        <div className="ct-list">
          <table className="adm-table ct-table">
            <caption className="sr-only">{t("title")}</caption>
            <thead>
              <tr>
                {canWrite && (
                  <th scope="col" className="ct-col-check">
                    <label className="ct-check">
                      <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAll} />
                      <span className="sr-only">{t("selectAll")}</span>
                    </label>
                  </th>
                )}
                <th scope="col">{t("columns.path")}</th>
                <th scope="col" style={{ width: 146 }}>{t("columns.status")}</th>
                <th scope="col" style={{ width: 190 }}>{t("columns.audience")}</th>
                <th scope="col" style={{ width: 182 }}>{t("columns.structure")}</th>
                <th scope="col" style={{ width: 116 }}>{t("columns.updated")}</th>
                <th scope="col" style={{ width: canWrite ? 116 : 44 }}><span className="sr-only">{t("columns.actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const busy = busyId === row.id;
                const audienceName = inLocale(row.audience, locale);
                const about = [inLocale(row.subject, locale), row.difficulty && t(`difficultyOpt.${row.difficulty}`)].filter(Boolean).join(", ");
                const time = words.time(row.durationMinutes);
                return (
                  <tr key={row.id} data-selected={selected.has(row.id) || undefined} aria-busy={busy || undefined}>
                    {canWrite && (
                      <td className="ct-c-check">
                        <label className="ct-check">
                          <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleSelect(row.id)} />
                          <span className="sr-only">{t("selectRow", { title: row.title })}</span>
                        </label>
                      </td>
                    )}
                    <td className="ct-c-main">
                      <div className="ct-item">
                        <Thumb url={row.cover_url} />
                        <div>
                          <LongTitle title={row.title}>
                            <button type="button" className="adm-title" dir="auto" onClick={() => { setPreviewed(row); setPreviewOpen(true); }}>
                              <span className="adm-clamp">{row.title}</span>
                            </button>
                          </LongTitle>
                          {about && <div className="adm-meta">{about}</div>}
                          {row.featured && <div className="ct-gold ct-soft">{t("featuredLabel")}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="ct-c-line">
                      <span className={`ct-stack ${STATUS_WORD[row.status]}`}>{t(`tabs.${row.status}`)}</span>
                      {row.status === "scheduled" && row.scheduled_at && <span className="ct-stack adm-meta">{dayTime(row.scheduled_at, locale)}</span>}
                    </td>
                    <td className="ct-c-line ct-soft">
                      <span className="line-clamp-2" title={audienceName ?? undefined}>{audienceName ?? "–"}</span>
                    </td>
                    <td className="ct-c-line ct-soft">
                      <span className="ct-stack">{words.shape(row.moduleCount, row.stepCount)}</span>
                      {time && <span className="ct-stack adm-meta">{time}</span>}
                      {row.stepCovers.length > 0 && (
                        <span className="ct-covers" aria-hidden="true">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {row.stepCovers.map((url) => <img key={url} src={url} alt="" loading="lazy" />)}
                        </span>
                      )}
                    </td>
                    <td className="ct-c-line ct-soft">
                      <span className="ct-label">{t("columns.updated")} </span>
                      {day(row.updated_at, locale)}
                    </td>
                    <td className="ct-c-acts">
                      <div className="ct-acts">
                        {canWrite ? (
                          <>
                            <Link href={`/admin/paths/edit/${row.id}`} className="adm-act ct-wide" aria-label={t("actions.editFor", { title: row.title })} title={t("actions.edit")}>
                              <Pencil aria-hidden="true" />
                            </Link>
                            <button type="button" className="adm-act adm-act--danger ct-wide" disabled={busy} aria-label={t("actions.deleteFor", { title: row.title })} title={t("actions.delete")} onClick={() => setDeleteTarget(row)}>
                              <Trash2 aria-hidden="true" />
                            </button>
                            <ActionMenu
                              label={t("actions.menuFor", { title: row.title })}
                              busy={busy}
                              groups={[
                                [
                                  { key: "edit", label: t("actions.edit"), icon: Pencil, href: `/admin/paths/edit/${row.id}` },
                                  { key: "preview", label: t("actions.preview"), icon: Eye, run: () => { setPreviewed(row); setPreviewOpen(true); } },
                                  row.status === "published" && { key: "view", label: t("viewPublic"), icon: ExternalLink, href: `/paths/${row.slug}`, newTab: true },
                                  { key: "copy", label: t("actions.copyLink"), icon: Link2, run: () => copyLink(row) },
                                  { key: "duplicate", label: t("actions.duplicate"), icon: Copy, run: () => doDuplicate(row) },
                                ],
                                [
                                  row.status === "published"
                                    ? { key: "publish", label: t("actions.unpublish"), icon: XCircle, run: () => changeStatus(row, "draft") }
                                    : { key: "publish", label: t("actions.publish"), icon: CheckCircle2, run: () => changeStatus(row, "published") },
                                  { key: "schedule", label: t("actions.schedule"), icon: CalendarClock, run: () => setScheduleTarget(row) },
                                  row.featured
                                    ? { key: "feature", label: t("actions.unfeature"), icon: StarOff, run: () => toggleFeatured(row) }
                                    : { key: "feature", label: t("actions.feature"), icon: Star, run: () => toggleFeatured(row) },
                                  row.status !== "archived" && { key: "archive", label: t("actions.archive"), icon: Archive, run: () => setArchiveTarget(row) },
                                ],
                                [{ key: "delete", label: t("actions.delete"), icon: Trash2, danger: true, run: () => setDeleteTarget(row) }],
                              ]}
                            />
                          </>
                        ) : (
                          <button type="button" className="adm-act" aria-label={t("actions.previewFor", { title: row.title })} title={t("actions.preview")} onClick={() => { setPreviewed(row); setPreviewOpen(true); }}>
                            <Eye aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="ct-pages">
        <Pagination
          currentPage={clampedPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          searchParams={Object.fromEntries(searchParams)}
          basePath="/admin/paths"
        />
      </div>

      <PathPreview row={previewed} open={previewOpen} canEdit={canWrite} onClose={() => setPreviewOpen(false)} />

      <ConfirmDialog
        open={archiveTarget !== null}
        tone="brand"
        title={t("archiveDialog.title")}
        description={archiveShown ? t("archiveDialog.description", { title: archiveShown.title }) : undefined}
        confirmLabel={t("archiveDialog.confirm")}
        busyLabel={t("archiveDialog.busy")}
        busy={archiveTarget !== null && busyId === archiveTarget.id}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && doArchive(archiveTarget)}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("deleteDialog.title")}
        description={deleteShown ? t("deleteDialog.description", { title: deleteShown.title }) : undefined}
        confirmLabel={t("deleteDialog.confirm")}
        busyLabel={t("deleteDialog.busy")}
        busy={deleteTarget !== null && busyId === deleteTarget.id}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && doDelete(deleteTarget)}
      />
      <ConfirmDialog
        open={bulkArchiveOpen}
        tone="brand"
        title={t("bulkArchiveDialog.title")}
        description={t("bulkArchiveDialog.description", { count: selected.size })}
        confirmLabel={t("bulkArchiveDialog.confirm")}
        busyLabel={t("archiveDialog.busy")}
        onCancel={() => setBulkArchiveOpen(false)}
        onConfirm={() => { setBulkArchiveOpen(false); bulk("archived", t("toasts.bulkArchived")); }}
      />
      <ScheduleDialog
        row={scheduleTarget}
        onCancel={() => setScheduleTarget(null)}
        onConfirm={(row, iso) => {
          setScheduleTarget(null);
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "scheduled", scheduled_at: iso, is_published: false } : r)));
          runAction(row.id, () => setPathStatus(row.id, "scheduled", iso), t("toasts.scheduled"));
        }}
      />
    </>
  );
}

function ScheduleDialog({ row, onCancel, onConfirm }: { row: AdminPathRow | null; onCancel: () => void; onConfirm: (row: AdminPathRow, iso: string) => void }) {
  const t = useTranslations("adminPaths");
  const shown = useLastTarget(row);
  return (
    <Popup
      open={row !== null}
      onClose={onCancel}
      title={t("scheduleDialog.title")}
      size="s"
      foot={
        <>
          <button type="button" onClick={onCancel} className={BTN_QUIET}>{t("scheduleDialog.cancel")}</button>
          <button type="submit" form="schedule-path" className={BTN_PRIMARY}>{t("scheduleDialog.confirm")}</button>
        </>
      }
    >
      <form
        id="schedule-path"
        className="af-fields"
        onSubmit={(e) => {
          e.preventDefault();
          const at = fromTimeInput(String(new FormData(e.currentTarget).get("at") ?? ""));
          if (row && at) onConfirm(row, at);
        }}
      >
        <p>{shown && t("scheduleDialog.description", { title: shown.title })}</p>
        <Field label={t("scheduleDialog.label")} required>
          {(p) => <input {...p} type="datetime-local" name="at" defaultValue={toTimeInput(shown?.scheduled_at)} data-autofocus />}
        </Field>
      </form>
    </Popup>
  );
}

function uniq(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v && v.trim().length > 0))].sort((a, b) => a.localeCompare(b));
}
