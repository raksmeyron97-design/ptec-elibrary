"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import { exportReviewQueue } from "../actions";

/** The list on screen, as a CSV file: the same queue and the same filters. */
export default function ExportListButton({ queryString }: { queryString: string }) {
  const t = useTranslations("adminCatalog.review");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  function exportCsv() {
    startTransition(async () => {
      const result = await exportReviewQueue(queryString).catch(() => null);
      if (!result?.ok) {
        toast.error(t("exportFailed"));
        return;
      }
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("exported"));
    });
  }

  return (
    <button type="button" className="adm-btn border-divider" disabled={pending} onClick={exportCsv}>
      <Download aria-hidden="true" />
      {t("exportList")}
    </button>
  );
}
