"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FolderPlus, Upload } from "lucide-react";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Figures, Nothing, SectionHead } from "@/components/admin/insights/parts";
import { getStorageSummaryAction } from "@/app/actions/storage";
import StorageBreadcrumbs from "@/components/admin/storage/StorageBreadcrumbs";
import StorageBulkBar from "@/components/admin/storage/StorageBulkBar";
import StorageFolders from "@/components/admin/storage/StorageFolders";
import StorageGrid from "@/components/admin/storage/StorageGrid";
import StorageSpace from "@/components/admin/storage/StorageSpace";
import StorageTable from "@/components/admin/storage/StorageTable";
import StorageToolbar, { ViewSwitch } from "@/components/admin/storage/StorageToolbar";
import TrashView from "@/components/admin/storage/TrashView";
import { adminStorageDownloadHref, formatBytes } from "@/lib/admin/storage-shared";
import type { StorageSummary } from "@/lib/types/storage";
import StorageDialogs from "./StorageDialogs";
import { useStorageActions } from "./useStorageActions";
import { useStorageFiles } from "./useStorageFiles";
import { useStorageTrash } from "./useStorageTrash";

type View = "files" | "space" | "trash";

const NO_CATEGORIES: StorageSummary["categories"] = [];

function Waiting({ label }: { label: string }) {
  return (
    <div role="status" className="asys-wait">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="dash-wait h-11 rounded" aria-hidden="true" />
      ))}
    </div>
  );
}

export default function StorageClient({
  initialSummary,
  canWrite,
  canPurge,
}: {
  initialSummary: StorageSummary | null;
  canWrite: boolean;
  canPurge: boolean;
}) {
  const t = useTranslations("adminStorage");
  const nf = numberFormat(useLocale());
  const [view, setView] = useState<View>("files");
  const [mode, setMode] = useState<"list" | "grid">("list");

  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // The numbers above the files change with the files.
  const [summary, setSummary] = useState(initialSummary);
  const refreshSummary = useCallback(async () => {
    const res = await getStorageSummaryAction();
    if (res.ok) setSummary(res.data);
  }, []);

  const files = useStorageFiles(view === "files", summary?.categories ?? NO_CATEGORIES);
  const trash = useStorageTrash(view === "trash", refreshSummary);
  const actions = useStorageActions({
    folder: files.folder,
    onRemoved: files.unselect,
    onChanged: (totals) => {
      void files.refresh();
      if (totals) void refreshSummary();
    },
  });

  const total = summary?.diskTotalBytes ?? null;
  const used = total && summary?.diskFreeBytes != null ? total - summary.diskFreeBytes : null;
  const percent = total && used != null ? Math.round((used / total) * 100) : null;
  const retentionDays = summary?.trashRetentionDays ?? 30;
  const uploaders = Object.entries(files.uploaderNames)
    .filter(([, name]) => name)
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const openFolder = (folder: string) => {
    files.openFolder(folder);
    setView("files");
  };
  const list = {
    files: files.files,
    selected: files.selected,
    onToggleSelect: files.toggleSelect,
    onOpenDetails: (file: (typeof files.files)[number]) => actions.show("details", file),
    onItemIntent: actions.handle,
    canWrite,
    busyKeys: actions.busyKeys,
  };

  function filesBody() {
    if (!online) return <Nothing title={t("states.offline")} />;
    if (files.loadError) {
      const again = files.loadError === "unavailable" || files.loadError === "error";
      return (
        <Nothing title={t(`states.${files.loadError}`)}>
          {again && (
            <button
              type="button"
              className="adm-btn mt-4"
              onClick={() => {
                void files.retry();
                void refreshSummary();
              }}
            >
              {t("states.retry")}
            </button>
          )}
        </Nothing>
      );
    }
    if (files.loading) return <Waiting label={t("states.loading")} />;

    // A filter looks for files, so the folders step aside at the top.
    const showFolders = files.folders.length > 0 && !(files.everywhere && files.filtered);
    const empty = files.files.length === 0;
    return (
      <>
        {showFolders && <StorageFolders folders={files.folders} categories={summary?.categories ?? []} onOpen={openFolder} />}
        {empty && !showFolders && <Nothing title={t(files.filtered ? "states.noResults" : "states.empty")} />}
        {!empty && (
          <section aria-labelledby="storage-files">
            {files.everywhere && (
              <div className={showFolders ? "pt-8 pb-2" : "pb-2"}>
                <SectionHead id="storage-files" title={t(files.filtered ? "browse.results" : "browse.allFiles")}>
                  <span className="ains-count">{t("overview.filesCount", { count: nf.format(files.pagination?.total ?? 0), n: files.pagination?.total ?? 0 })}</span>
                </SectionHead>
              </div>
            )}
            {!files.everywhere && (
              <h2 id="storage-files" className="sr-only">
                {t("tabs.files")}
              </h2>
            )}
            <StorageBulkBar
              count={files.selectedFiles.length}
              busy={actions.busy}
              canWrite={canWrite}
              // Separate tabs: the proxy serves one file per request.
              onDownload={() => files.selectedFiles.forEach((f) => window.open(adminStorageDownloadHref(f.storageKey, "download"), "_blank", "noopener"))}
              onTrash={() => actions.show("bulkTrash")}
              onClear={() => files.unselect([...files.selected])}
            />
            {mode === "grid" ? (
              <StorageGrid {...list} />
            ) : (
              <StorageTable
                {...list}
                onToggleSelectAll={files.toggleSelectAll}
                uploaderNames={files.uploaderNames}
                showFolder={files.everywhere}
                sortBy={files.filters.sortBy}
                order={files.filters.order}
                onSort={(sortBy, order) => files.changeFilters({ sortBy, order })}
              />
            )}
          </section>
        )}
        {files.partial && <p className="adm-meta pt-4">{t("toolbar.filterScopeHint")}</p>}
        {files.pagination?.nextCursor != null && (
          <button type="button" className="adm-btn asys-more" disabled={files.loadingMore} onClick={files.loadMore}>
            {files.loadingMore ? t("states.loadingMore") : t("states.loadMoreOf", { shown: nf.format(files.loadedCount), total: nf.format(files.pagination.total) })}
          </button>
        )}
      </>
    );
  }

  return (
    <div className="adm-page ains">
      <PageHeader
        title={<em>{t("title")}</em>}
        description={t("description")}
        actions={
          canWrite && (
            <>
              <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 font-bold" onClick={() => actions.show("upload")}>
                <Upload aria-hidden="true" className="h-[18px] w-[18px]" />
                {t("toolbar.upload")}
              </button>
              <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-divider px-4 font-bold" onClick={() => actions.show("folder")}>
                <FolderPlus aria-hidden="true" className="h-[18px] w-[18px]" />
                {t("toolbar.newFolder")}
              </button>
            </>
          )
        }
      />
      {summary && (
        <Figures
          label={t("figures.label")}
          items={[
            {
              key: "disk",
              number: percent === null ? "–" : `${percent}%`,
              label: t("figures.disk"),
              note: percent === null ? t("overview.capacityUnknown") : t("overview.usedOf", { used: formatBytes(used), total: formatBytes(total) }),
              tone: percent !== null && percent >= 90 ? "bad" : undefined,
            },
            { key: "files", number: nf.format(summary.totals.files), label: t("figures.files"), note: t("figures.filesNote", { size: formatBytes(summary.totals.bytes) }) },
            { key: "month", number: nf.format(summary.uploadsThisMonth), label: t("figures.month"), note: t("figures.monthNote") },
            { key: "trash", number: nf.format(summary.trashItems), label: t("figures.trash"), note: t("figures.trashNote", { days: retentionDays }) },
          ]}
        />
      )}
      <PageTabs
        label={t("tabs.label")}
        active={view}
        onSelect={(key) => setView(key as View)}
        format={(n) => nf.format(n)}
        tabs={[
          { key: "files", label: t("tabs.files"), count: summary?.totals.files },
          { key: "space", label: t("tabs.space") },
          { key: "trash", label: t("tabs.trash"), count: summary?.trashItems },
        ]}
      />

      {view === "files" && (
        <div className="adm-swap">
          <StorageToolbar filters={files.filters} uploaders={uploaders} onChange={files.changeFilters} />
          <div className="asys-place">
            {files.filters.q.trim() ? (
              <button type="button" className="adm-link" onClick={() => files.changeFilters({ q: "" })}>
                {t("toolbar.clearSearch")}
              </button>
            ) : (
              <StorageBreadcrumbs folder={files.folder} onNavigate={files.openFolder} />
            )}
            <ViewSwitch
              mode={mode}
              onMode={setMode}
              refreshing={files.refreshing}
              onRefresh={() => {
                void files.refresh();
                void refreshSummary();
              }}
            />
          </div>
          {filesBody()}
        </div>
      )}
      {view === "space" && (summary ? <StorageSpace summary={summary} onOpenFolder={openFolder} /> : <Nothing title={t("states.unavailable")} />)}
      {view === "trash" &&
        (trash.loading ? (
          <Waiting label={t("states.loading")} />
        ) : trash.failed ? (
          <Nothing title={t("states.unavailable")}>
            <button type="button" className="adm-btn mt-4" onClick={() => trash.load()}>
              {t("states.retry")}
            </button>
          </Nothing>
        ) : (
          <TrashView
            items={trash.items}
            trashRetentionDays={retentionDays}
            canWrite={canWrite}
            canPurge={canPurge}
            busyIds={trash.busyIds}
            onRestore={trash.restore}
            onPurge={trash.ask}
            hasMore={trash.hasMore}
            onLoadMore={trash.loadMore}
            loadingMore={trash.loadingMore}
          />
        ))}

      <StorageDialogs
        actions={actions}
        trash={trash}
        folder={files.folder}
        selectedFiles={files.selectedFiles}
        uploaderNames={files.uploaderNames}
        retentionDays={retentionDays}
        canWrite={canWrite}
        onUploaded={() => {
          void files.refresh();
          void refreshSummary();
        }}
      />
    </div>
  );
}
