"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ButtonBusy } from "@/components/admin/kit/form";
import { describeStoragePathError } from "@/lib/storage/folder-name";
import type { BookJob, RowStatus } from "./engine";

const STATUS_WORD: Record<RowStatus, string> = {
  pending: "adm-word--plain",
  "uploading-pdf": "adm-word--go",
  "uploading-cover": "adm-word--go",
  saving: "adm-word--go",
  done: "adm-word--ok",
  // A row already in the library is an outcome, not a failure, so a re-run of a
  // partly failed CSV does not look like sixty errors.
  skipped: "adm-word--plain",
  error: "adm-word--bad",
};

/** Every row of the CSV: what it will become, which files it found, and how far
 *  it got. */
export default function JobsTable({
  jobs,
  overrides,
  locked,
  onOverride,
  onRestore,
}: {
  jobs: BookJob[];
  /** Rows whose duplicate verdict the operator has overruled. */
  overrides: ReadonlySet<string>;
  /** While the queue runs, verdicts cannot be changed. */
  locked: boolean;
  onOverride: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const t = useTranslations("adminUpload.bulk");
  return (
    <table className="bkf-jobs">
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">{t("col.title")}</th>
          <th scope="col">{t("col.files")}</th>
          <th scope="col">{t("col.status")}</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job, i) => {
          const working = ["uploading-pdf", "uploading-cover", "saving"].includes(job.status);
          const folderProblem = describeStoragePathError(job.folder);
          return (
            <tr key={job.id}>
              <td className="bkf-num tabular-nums text-text-muted">{i + 1}</td>
              <td>
                <div className="bkf-job">
                  <JobCover file={job.coverFile} />
                  <div>
                    <p className="adm-title">{job.row.title}</p>
                    <p className="adm-meta">
                      {[job.row.author, job.row.category, job.row.department].filter(Boolean).join(" · ")}
                    </p>
                    <DuplicateLine job={job} />
                    {job.alreadyImported && !job.error && !locked && (
                      <button
                        type="button"
                        onClick={() => (overrides.has(job.id) ? onRestore(job.id) : onOverride(job.id))}
                        className="adm-link"
                      >
                        {overrides.has(job.id) ? t("duplicate.overrideUndo") : t("duplicate.overrideRow")}
                      </button>
                    )}
                    {folderProblem ? (
                      <p className="adm-meta adm-word--bad">{folderProblem}</p>
                    ) : (
                      job.folderNote !== "exact" && (
                        <p className="adm-meta bkf-name">{t("folderIs", { folder: job.folder })}</p>
                      )
                    )}
                  </div>
                </div>
              </td>
              <td className="bkf-name">
                <FileLine name={job.row.pdf_file} found={job.pdfFile !== null} tone="adm-word--bad" />
                {job.row.cover_file && (
                  <FileLine name={job.row.cover_file} found={job.coverFile !== null} tone="adm-word--wait" />
                )}
              </td>
              <td>
                <span className={`adm-word inline-flex items-center gap-2 ${STATUS_WORD[job.status]}`}>
                  {working ? <ButtonBusy label={t(`rowStatus.${job.status}`)} /> : t(`rowStatus.${job.status}`)}
                </span>
                {job.error && <p className="adm-word--bad max-w-[320px]">{job.error}</p>}
                {job.warning && <p className="adm-word--wait max-w-[320px]">{job.warning}</p>}
                {job.slug && (
                  <p>
                    <a href={`/books/${job.slug}`} target="_blank" rel="noopener noreferrer" className="adm-link">
                      {t("viewBook")}
                    </a>
                  </p>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function FileLine({ name, found, tone }: { name: string; found: boolean; tone: string }) {
  const t = useTranslations("adminUpload.bulk");
  return (
    <p className={found ? undefined : tone}>
      {found ? name : t("notFound", { name })}
    </p>
  );
}

function DuplicateLine({ job }: { job: BookJob }) {
  const t = useTranslations("adminUpload.bulk");
  const hit = job.alreadyImported;
  if (!hit) return null;
  const { title, score } = hit;
  return (
    <p
      className={`adm-meta ${hit.blocked ? "adm-word--bad" : hit.confidence === "high" ? "adm-word--wait" : ""}`}
    >
      {hit.source === "batch"
        ? t("duplicate.rowBatch", { row: Number(hit.matchRowId ?? 0) + 1, score })
        : hit.blocked
          ? t("duplicate.rowBlocked", { title })
          : hit.confidence === "high"
            ? t("duplicate.rowStrong", { title, score })
            : t("duplicate.rowPossible", { title, score })}{" "}
      {hit.bookId && (
        <a href={`/admin/edit/${hit.bookId}`} target="_blank" rel="noopener noreferrer" className="adm-link">
          {t("viewExisting")}
        </a>
      )}
    </p>
  );
}

/** The cover file this row found, shown from the operator's own disk. */
function JobCover({ file }: { file: File | null }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // The address only exists in the browser, so it cannot be made in render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <span className="bkf-cover" aria-hidden="true">
      {file && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        "—"
      )}
    </span>
  );
}
