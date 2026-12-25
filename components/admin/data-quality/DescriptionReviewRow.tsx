"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import DashCover from "@/components/admin/dashboard/DashCover";
import { LABEL_CLASS, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import {
  approveBookDescription,
  discardBookDescriptionDraft,
  saveBookDescriptionDraft,
  type DescriptionReviewResult,
} from "@/app/actions/description-review";

const ERROR_KEY = {
  forbidden: "errorForbidden",
  rate_limited: "errorRateLimited",
  no_draft: "errorNoDraft",
  needs_review: "errorNeedsReview",
  not_found: "errorNotFound",
  failed: "errorFailed",
} as const;

/**
 * One book in the description review queue (SEO Phase 5.2): its current
 * description, how many books share it, and the drafts. Saving, approving and
 * discarding are offered only to someone the registry allows
 * (`books.description.review`); others see the queue read-only.
 */
export default function DescriptionReviewRow({
  bookId,
  slug,
  title,
  coverUrl,
  views,
  sameTemplate,
  description,
  status,
  draftEn,
  draftKm,
  draftSource,
}: {
  bookId: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  views: number;
  sameTemplate: number;
  description: string | null;
  status: "none" | "draft" | "approved";
  draftEn: string;
  draftKm: string;
  /** Who wrote the stored draft: 'extracted' is rule-built from the book's
   *  contents page (scripts/seo-draft-book-descriptions.ts). */
  draftSource: string | null;
}) {
  const t = useTranslations("adminDataQuality.descriptions");
  const canReview = useCan("books.description.review");
  const router = useRouter();
  const [en, setEn] = useState(draftEn);
  const [km, setKm] = useState(draftKm);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (
    action: () => Promise<DescriptionReviewResult>,
    okKey: "saved" | "approved" | "discarded",
    onSuccess?: () => void,
  ) => {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (result.success) {
        onSuccess?.();
        setMessage({ ok: true, text: t(okKey) });
        router.refresh();
      } else {
        setMessage({ ok: false, text: t(ERROR_KEY[result.code]) });
      }
    });
  };

  const statusLabel = t(status === "approved" ? "statusApproved" : status === "draft" ? "statusDraft" : "statusNone");


  return (
    <>
      <DashCover coverUrl={coverUrl} seed={bookId} />
      <div className="min-w-0">
        <h2 className="adm-title" dir="auto">
          {title}
        </h2>
        <p className="ains-facts">
          <b className={`adm-word adm-word--${status === "approved" ? "ok" : status === "draft" ? "wait" : "plain"}`}>{statusLabel}</b>
          <span>{t("views", { count: views })}</span>
          {/* An empty description has no template to share; the body says so. */}
          {description?.trim() && <span>{t("template", { count: sameTemplate })}</span>}
          <a href={`/books/${slug}`} target="_blank" rel="noreferrer" className="adm-link">
            {t("openBook")}
            <ExternalLink aria-hidden="true" />
          </a>
        </p>
        <p className={`${LABEL_CLASS} mt-3`}>{t("current")}</p>
        <p className="ains-prose whitespace-pre-line" dir="auto">
          {description?.trim() || <span className="adm-meta">{t("emptyDescription")}</span>}
        </p>
        {(draftSource === "extracted" || draftSource === "claude_cowork") && (
          <p className="ains-note">{t(draftSource === "extracted" ? "sourceExtracted" : "sourceClaude")}</p>
        )}
        <div className="ains-form" style={{ "--ains-cols": "1fr 1fr" } as React.CSSProperties}>
          <label className="block">
            <span className={LABEL_CLASS}>{t("draftEn")}</span>
            <textarea className={TEXTAREA_CLASS} rows={5} lang="en" value={en} disabled={!canReview || pending} onChange={(e) => setEn(e.target.value)} />
          </label>
          <label className="block">
            <span className={LABEL_CLASS}>{t("draftKm")}</span>
            <textarea className={TEXTAREA_CLASS} rows={5} lang="km" value={km} disabled={!canReview || pending} onChange={(e) => setKm(e.target.value)} />
          </label>
        </div>
      {canReview && (
        <div className="ains-actions">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => saveBookDescriptionDraft(bookId, { en, km }), "saved")}
            className="adm-btn"
          >
            {t("save")}
          </button>
          <button
            type="button"
            disabled={pending || status !== "draft"}
            onClick={() => run(() => approveBookDescription(bookId), "approved")}
            className="adm-btn adm-btn--main"
          >
            {t("approve")}
          </button>
          {(draftEn || draftKm) && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => discardBookDescriptionDraft(bookId), "discarded", () => {
                  // The fields are seeded from the stored draft once; a
                  // discard must empty them, or the text it removed stays.
                  setEn("");
                  setKm("");
                })
              }
              className="adm-link text-danger-text"
            >
              {t("discard")}
            </button>
          )}
          {/* Always mounted: a live region inserted together with its text is
              often not announced. */}
          <span role="status" className={`${message?.ok ? "text-success-text" : "text-danger-text"}`}>
            {message?.text}
          </span>
        </div>
      )}
      </div>
    </>
  );
}
