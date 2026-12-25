"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import UploadForm from "./UploadForm";
import BulkUploadForm from "./BulkUploadForm";
import ManageTaxonomyModal from "@/components/admin/ManageTaxonomyModal";
import type { RecentBook } from "./single/UploadAside";

type Mode = "single" | "bulk";

/**
 * Single vs bulk: the one decision that comes before any field.
 *
 * A real tablist, keyboard-operable per the WAI-ARIA pattern (arrows move
 * focus, Enter/Space activates). The panels are separate
 * because they are separate workflows, not two views of one record, so
 * switching deliberately does not preserve field values across them.
 */
export default function UploadPageClient({
  recentBooks = [],
  initialTitle = "",
}: {
  recentBooks?: RecentBook[];
  initialTitle?: string;
}) {
  const t = useTranslations("adminUpload");
  const [mode, setMode] = useState<Mode>("single");
  const idPrefix = useId().replace(/:/g, "");

  const modes: { key: Mode; label: string }[] = [
    { key: "single", label: t("tabSingle") },
    { key: "bulk", label: t("tabBulk") },
  ];

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, key: Mode) {
    const index = modes.findIndex((m) => m.key === key);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 1 : -1;
      const next = modes[(index + delta + modes.length) % modes.length].key;
      document.getElementById(`${idPrefix}-mode-${next}`)?.focus();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setMode(key);
    }
  }

  return (
    <>
      <div className="bkf-modes">
        <div role="tablist" aria-label={t("modeLabel")}>
          {modes.map(({ key, label }) => (
            <button
              key={key}
              id={`${idPrefix}-mode-${key}`}
              type="button"
              role="tab"
              aria-selected={mode === key}
              aria-controls={`${idPrefix}-panel-${key}`}
              tabIndex={mode === key ? 0 : -1}
              onClick={() => setMode(key)}
              onKeyDown={(e) => onKeyDown(e, key)}
              className="adm-tab"
            >
              {label}
            </button>
          ))}
        </div>

        {/* Needed *while* filling the form, when the right category does not
            exist yet, so it stays on the page. */}
        <div>
          <ManageTaxonomyModal kind="categories" />
          <ManageTaxonomyModal kind="departments" />
        </div>
      </div>

      {modes.map(({ key }) => (
        <div
          key={key}
          id={`${idPrefix}-panel-${key}`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-mode-${key}`}
          hidden={mode !== key}
        >
          {mode === key &&
            (key === "single" ? (
              <UploadForm recentBooks={recentBooks} initialTitle={initialTitle} />
            ) : (
              <BulkUploadForm />
            ))}
        </div>
      ))}
    </>
  );
}
