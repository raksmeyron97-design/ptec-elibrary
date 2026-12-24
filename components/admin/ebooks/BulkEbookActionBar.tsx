"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, CheckCircle2, Download, FolderCog, Tag, Trash2, X, XCircle } from "lucide-react";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import type { EbookOption } from "@/lib/admin/ebooks-shared";

/**
 * What can be done with the ticked books. It takes the place of the "Showing"
 * line, so the rows do not move when the first box is ticked, and it sticks
 * under the tabs while the list scrolls.
 */
export default function BulkEbookActionBar({
  count,
  busy,
  departments,
  onPublish,
  onUnpublish,
  onChangeDepartment,
  onAddTag,
  onArchive,
  onDelete,
  onExportCsv,
  onClear,
}: {
  count: number;
  busy: boolean;
  departments: EbookOption[];
  onPublish: () => void;
  onUnpublish: () => void;
  onChangeDepartment: (departmentId: string) => void;
  onAddTag: (tag: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  onExportCsv: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminEbooks.bulk");
  const tFilters = useTranslations("adminEbooks.filters");
  const id = useId();
  const [picker, setPicker] = useState<"department" | "tag" | null>(null);
  const [department, setDepartment] = useState("");
  const [tag, setTag] = useState("");
  const pickerRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (picker) pickerRef.current?.querySelector<HTMLElement>("input:not([type=hidden]), button")?.focus();
  }, [picker]);

  const ready = picker === "department" ? department : tag.trim();

  function apply(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    if (picker === "department") onChangeDepartment(department);
    else onAddTag(tag.trim());
    setPicker(null);
    setDepartment("");
    setTag("");
  }

  const toggle = (next: "department" | "tag") => setPicker((now) => (now === next ? null : next));

  return (
    <div className="ebk-bulk" role="region" aria-label={t("toolbarLabel")}>
      <div className="ebk-bulk-row">
        <strong role="status">{t("selected", { count })}</strong>
        <button type="button" className="adm-link" disabled={busy} onClick={onPublish}>
          <CheckCircle2 aria-hidden="true" /> {t("publish")}
        </button>
        <button type="button" className="adm-link" disabled={busy} onClick={onUnpublish}>
          <XCircle aria-hidden="true" /> {t("unpublish")}
        </button>
        <button type="button" className="adm-link" disabled={busy} aria-expanded={picker === "department"} onClick={() => toggle("department")}>
          <FolderCog aria-hidden="true" /> {t("changeDept")}
        </button>
        <button type="button" className="adm-link" disabled={busy} aria-expanded={picker === "tag"} onClick={() => toggle("tag")}>
          <Tag aria-hidden="true" /> {t("addTag")}
        </button>
        <button type="button" className="adm-link" disabled={busy} onClick={onExportCsv}>
          <Download aria-hidden="true" /> {t("exportCsv")}
        </button>
        <button type="button" className="adm-link" disabled={busy} onClick={onArchive}>
          <Archive aria-hidden="true" /> {t("archive")}
        </button>
        <button type="button" className="adm-link ebk-red" disabled={busy} onClick={onDelete}>
          <Trash2 aria-hidden="true" /> {t("delete")}
        </button>
        <button type="button" className="adm-link ebk-clear" onClick={onClear}>
          <X aria-hidden="true" /> {t("clearSelection")}
        </button>
      </div>
      {picker && (
        <form
          key={picker}
          ref={pickerRef}
          className="ebk-bulk-pick"
          onSubmit={apply}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.defaultPrevented) setPicker(null);
          }}
        >
          {picker === "department" ? (
            <>
              <span>{t("newDept")}</span>
              <div className="ebk-pick ebk-pick--wide">
                <SearchableSelect
                  name="bulk-department"
                  ariaLabel={t("newDept")}
                  chevron="down"
                  menuClassName="ebk-pick-menu"
                  placeholder={t("choose")}
                  searchPlaceholder={tFilters("findOption")}
                  searchLabel={tFilters("findOption")}
                  noResultsText={tFilters("noOption")}
                  value={department}
                  onChange={setDepartment}
                  options={departments}
                />
              </div>
            </>
          ) : (
            <>
              <label htmlFor={`${id}-tag`}>{t("tag")}</label>
              <input
                id={`${id}-tag`}
                type="text"
                className="ebk-input"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder={t("tagPlaceholder")}
              />
            </>
          )}
          <button type="submit" className="adm-btn adm-btn--main" disabled={busy || !ready}>
            {t("applyTo", { count })}
          </button>
        </form>
      )}
    </div>
  );
}
