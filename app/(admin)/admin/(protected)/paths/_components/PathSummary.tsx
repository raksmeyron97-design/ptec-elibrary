"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Link2, RefreshCw, Trash2 } from "lucide-react";
import { ContextPanel, Field } from "@/components/admin/kit/form";
import { minutesOf, type PathDraft, type PathIssue } from "./path-editor";
import { uploadCover } from "./upload-cover";
import { usePathWords } from "./usePathWords";

/** Beside the form: the cover, and the path as a reader would meet it. */
export default function PathSummary({
  draft,
  checks,
  onPatch,
  onUploading,
  onError,
}: {
  draft: PathDraft;
  checks: { errors: PathIssue[]; warnings: PathIssue[] };
  onPatch: (next: Partial<PathDraft>) => void;
  onUploading: (busy: boolean) => void;
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("adminPaths");
  const words = usePathWords();
  const [preview, setPreview] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const cover = preview ?? draft.coverUrl;
  const steps = draft.modules.reduce((n, m) => n + m.steps.length, 0);

  async function pick(file: File | undefined) {
    if (!file) return;
    // The picture shows at once, while the real one is on its way.
    const local = URL.createObjectURL(file);
    setPreview(local);
    onUploading(true);
    onError(null);
    try {
      onPatch({ coverUrl: await uploadCover(file) });
    } catch (err) {
      onError((err instanceof Error && err.message) || t("builder.coverUploadFailed"));
    } finally {
      setPreview(null);
      URL.revokeObjectURL(local);
      onUploading(false);
    }
  }

  const ready = [
    Boolean(draft.title.trim()),
    Boolean(draft.titleKm.trim()),
    Boolean(draft.description.trim()),
    draft.outcomes.length > 0,
    Boolean(draft.coverUrl),
    steps > 0,
    checks.errors.length === 0,
  ];
  const done = ready.filter(Boolean).length;

  return (
    <ContextPanel title={t("builder.previewTitle")}>
      <input
        type="file"
        id="path-cover-file"
        accept="image/*"
        className="af-file sr-only"
        aria-label={t("builder.fields.cover")}
        disabled={preview !== null}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt={t("builder.fields.coverPreviewAlt")} className="ct-path-cover ct-path-cover--edit" aria-busy={preview !== null} />
      ) : (
        <label
          htmlFor="path-cover-file"
          className="af-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          <ImagePlus aria-hidden="true" />
          <b>{t("builder.addCover")}</b>
          <span>{t("builder.addCoverHint")}</span>
        </label>
      )}
      {preview && <p role="status" className="af-hint">{t("builder.uploadingCover")}</p>}
      <div className="ct-photo-acts">
        {cover && (
          <>
            <label htmlFor="path-cover-file" className="adm-link">
              <RefreshCw aria-hidden="true" /> {t("builder.change")}
            </label>
            <button type="button" className="adm-link" disabled={preview !== null} onClick={() => onPatch({ coverUrl: "" })}>
              <Trash2 aria-hidden="true" /> {t("builder.remove")}
            </button>
          </>
        )}
        <button type="button" className="adm-link" aria-expanded={linking} onClick={() => setLinking((v) => !v)}>
          <Link2 aria-hidden="true" /> {t("builder.useLink")}
        </button>
      </div>
      {linking && (
        <Field label={t("builder.fields.coverUrl")} className="mt-2">
          {(p) => <input {...p} type="url" value={draft.coverUrl} placeholder="https://" onChange={(e) => onPatch({ coverUrl: e.target.value })} />}
        </Field>
      )}

      <p className="adm-title mt-4" dir="auto">{draft.title.trim() || t("builder.untitled")}</p>
      <p className="ct-soft" dir="auto">{draft.description.trim() || t("builder.noDescription")}</p>

      <dl className="ct-triple ct-rule">
        <div><dt>{t("builder.modulesLabel")}</dt><dd>{draft.modules.length}</dd></div>
        <div><dt>{t("builder.stepsLabel")}</dt><dd>{steps}</dd></div>
        <div><dt>{t("builder.timeLabel")}</dt><dd>{words.time(minutesOf(draft)) ?? "–"}</dd></div>
      </dl>
      <div className="ct-rule">
        <div className="ct-head-row">
          <span className="adm-title">{t("builder.complete")}</span>
          <span className="ct-counter">{t("builder.completeOf", { done, total: ready.length })}</span>
        </div>
        <div className="ct-meter" aria-hidden="true"><span style={{ transform: `scaleX(${done / ready.length})` }} /></div>
      </div>
    </ContextPanel>
  );
}
