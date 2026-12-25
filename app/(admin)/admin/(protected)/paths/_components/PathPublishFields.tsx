"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { LearningPathStatus } from "@/app/actions/learning-paths";
import SeoSettings from "@/components/admin/posts/SeoSettings";
import Segments from "@/components/admin/content/Segments";
import { Field, ReviewDashboard, type ReviewFinding } from "@/components/admin/kit/form";
import { SITE_URL } from "@/lib/seo/site";
import type { PathDraft, PathIssue, Stage } from "./path-editor";
import { uploadCover } from "./upload-cover";

const STATUSES: LearningPathStatus[] = ["draft", "published", "scheduled", "archived"];

/** The last step: is it ready, when does it go live, and how is it found. */
export default function PathPublishFields({
  draft: d,
  slug,
  checks,
  tried,
  message,
  onPatch,
  onGoTo,
  onUploading,
  onError,
}: {
  draft: PathDraft;
  slug: string;
  checks: { errors: PathIssue[]; warnings: PathIssue[] };
  tried: boolean;
  message: (issue: PathIssue) => string;
  onPatch: (next: Partial<PathDraft>) => void;
  onGoTo: (stage: Stage) => void;
  onUploading: (busy: boolean) => void;
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("adminPaths");
  const [busy, setBusy] = useState(false);
  // The missing time is asked for right here, so it is not one of the findings.
  const blocking = checks.errors.filter((issue) => issue.stage !== "publish");
  const finding = (issue: PathIssue, i: number): ReviewFinding => ({
    id: `${issue.key}${i}`,
    message: message(issue),
    onNavigate: () => onGoTo(issue.stage),
    navigateLabel: t(`builder.stages.${issue.stage}`),
  });

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    onUploading(true);
    onError(null);
    try {
      onPatch({ ogImageUrl: await uploadCover(file) });
    } catch (err) {
      onError((err instanceof Error && err.message) || t("builder.coverUploadFailed"));
    } finally {
      setBusy(false);
      onUploading(false);
    }
  }

  return (
    <>
      <ReviewDashboard
        findings={{ blocking: blocking.map(finding), warning: [], recommendation: checks.warnings.map(finding) }}
        verdictReady={blocking.length === 0}
        readyTitle={t("builder.verdictReadyTitle")}
        readyBody={t("builder.verdictReadyBody")}
        blockedTitle={t("builder.verdictBlockedTitle")}
      />

      <section className="ct-rule" aria-labelledby="path-when">
        <h2 id="path-when" className="af-h mb-4">{t("builder.publishTitle")}</h2>
        <div className="af-fields">
          <div className="max-w-xl">
            <Segments
              label={t("builder.publishTitle")}
              value={d.status}
              onChange={(status) => onPatch({ status })}
              options={STATUSES.map((value) => ({ value, label: t(`tabs.${value}`) }))}
            />
            <p className="af-hint">{t(`builder.statusHelp.${d.status}`)}</p>
          </div>
          {d.status === "scheduled" && (
            <Field label={t("builder.fields.scheduledAt")} required className="max-w-xs" error={tried && !d.scheduledAt ? t("builder.validation.noSchedule") : undefined}>
              {(p) => <input {...p} type="datetime-local" value={d.scheduledAt} onChange={(e) => onPatch({ scheduledAt: e.target.value })} />}
            </Field>
          )}
          <label className="af-choice">
            <input type="checkbox" checked={d.featured} onChange={(e) => onPatch({ featured: e.target.checked })} />
            <span>
              <b>{t("featuredLabel")}</b>
              <small>{t("builder.fields.featured")}</small>
            </span>
          </label>
        </div>
      </section>

      <SeoSettings
        section="paths"
        seoTitle={d.seoTitle}
        seoDescription={d.seoDescription}
        ogImage={d.ogImageUrl}
        onSeoTitleChange={(seoTitle) => onPatch({ seoTitle })}
        onSeoDescriptionChange={(seoDescription) => onPatch({ seoDescription })}
        onOgImageChange={(ogImageUrl) => onPatch({ ogImageUrl })}
        onOgImageFile={pick}
        disabled={busy}
        fallbackTitle={d.title}
        fallbackDescription={d.description}
        fallbackImage={d.coverUrl || null}
        siteUrl={SITE_URL}
        slug={slug}
      />
    </>
  );
}
