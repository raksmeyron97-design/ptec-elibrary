import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Pencil } from "lucide-react";
import type { BrokenFile, FileHealthSummary } from "@/app/actions/data-quality";
import DashCover from "@/components/admin/dashboard/DashCover";
import { Nothing } from "@/components/admin/insights/parts";
import CopyCommand from "./CopyCommand";

/** Files readers cannot open, and how to look at every link again. */
export default async function BrokenFiles({
  files,
  health,
  lastSweep,
}: {
  files: BrokenFile[];
  health: FileHealthSummary;
  lastSweep: string;
}) {
  const t = await getTranslations("adminDataQuality");
  const checked = health.available && health.checkedAt;

  return (
    <section aria-label={t("files.title")} className="pt-4">
      {files.length === 0 ? (
        <Nothing title={checked ? t("files.noneTitle") : t("files.noBaselineTitle")}>
          {checked ? t("files.noneBody", { time: lastSweep }) : t("files.noBaselineBody")}
        </Nothing>
      ) : (
        <ul className="ains-list">
          {files.map((file) => (
            <li key={`${file.recordType}-${file.recordId}-${file.field}`}>
              <DashCover coverUrl={file.coverUrl} seed={file.recordId} />
              <div className="min-w-0">
                <p className="adm-title" dir="auto">
                  {file.title ?? t("files.deleted")}
                </p>
                <p>
                  {t(file.field === "file_url" ? "files.pdf" : "files.cover")}:{" "}
                  <span className="adm-word adm-word--bad">
                    {file.httpStatus === null ? t("files.unreachable") : t("files.status", { status: String(file.httpStatus) })}
                  </span>
                </p>
                <p className="adm-meta break-all">{file.url}</p>
              </div>
              <Link href={file.editUrl} className="adm-link" aria-label={t("gaps.editAria", { title: file.title ?? t("files.deleted") })}>
                <Pencil aria-hidden="true" />
                {t("files.repair")}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="py-7">
        <h2 className="ains-h">{t("files.refresh")}</h2>
        <p className="ains-sub">{t("files.refreshNote")}</p>
        <CopyCommand command="npx tsx scripts/check-file-health.ts" />
      </div>
    </section>
  );
}
