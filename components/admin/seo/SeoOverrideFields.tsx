"use client";

// Shared per-resource SEO override editor (migration 0112). Uncontrolled by
// design: the three inputs carry plain `name=` attributes (seo_title,
// seo_description, og_image) so any FormData-submitting admin form picks them up
// with zero extra wiring — the book editor (edit/[id]/EditForm) and the catalog
// wizard both submit via FormData. Internal state only drives the live char
// counters + Google/social preview; it is never lifted.
//
// A blank field means "no override" — the SEO builders fall back to the
// auto-generated title/description/cover, so leaving these empty is always safe.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FormSection } from "@/components/admin/kit/form";
import { INPUT_CLASS, LABEL_CLASS, TEXTAREA_CLASS } from "@/components/admin/kit/form/styles";
import { isSafeImageSrc } from "@/lib/safe-image-src";

export type SeoOverrideLabels = {
  heading: string;
  hint: string;
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  searchPreview: string;
  titlePlaceholder: string;
  descPlaceholder: string;
  ogPlaceholder: string;
};

export default function SeoOverrideFields({
  routePrefix,
  slug,
  siteUrl,
  defaultSeoTitle = "",
  defaultSeoDescription = "",
  defaultOgImage = "",
  fallbackTitle = "",
  fallbackDescription = "",
  fallbackImage = null,
  disabled,
  labels,
}: {
  /** e.g. "/books", "/catalogs", "/publications" — for the preview URL only. */
  routePrefix: string;
  slug?: string;
  siteUrl: string;
  defaultSeoTitle?: string | null;
  defaultSeoDescription?: string | null;
  defaultOgImage?: string | null;
  /** Auto-generated values shown as placeholders/preview when no override is set. */
  fallbackTitle?: string;
  fallbackDescription?: string;
  fallbackImage?: string | null;
  disabled?: boolean;
  /** Overrides single words of the shared ones (`adminForm.seo`). */
  labels?: Partial<SeoOverrideLabels>;
}) {
  const t = useTranslations("adminForm.seo");
  const l: SeoOverrideLabels = {
    heading: t("heading"),
    hint: t("hint"),
    seoTitle: t("seoTitle"),
    seoDescription: t("seoDescription"),
    ogImage: t("ogImage"),
    searchPreview: t("searchPreview"),
    titlePlaceholder: t("titlePlaceholder"),
    descPlaceholder: t("descPlaceholder"),
    ogPlaceholder: t("ogPlaceholder"),
    ...labels,
  };
  const [seoTitle, setSeoTitle] = useState(defaultSeoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(defaultSeoDescription ?? "");
  const [ogImage, setOgImage] = useState(defaultOgImage ?? "");

  const previewTitle = seoTitle.trim() || fallbackTitle || l.titlePlaceholder;
  const previewDescription = seoDescription.trim() || fallbackDescription || l.descPlaceholder;
  const rawPreviewImage = ogImage.trim() || fallbackImage;
  const previewImage = isSafeImageSrc(rawPreviewImage) ? rawPreviewImage : null;
  const displayUrl = siteUrl.replace(/^https?:\/\//, "");

  return (
    <FormSection title={l.heading} description={l.hint}>
      <label className="block">
        <span className={`${LABEL_CLASS} flex! items-baseline justify-between`}>
          {l.seoTitle}
          <span className="font-normal text-text-muted tabular-nums">{seoTitle.length}/60</span>
        </span>
        <input
          type="text"
          name="seo_title"
          value={seoTitle}
          onChange={(e) => setSeoTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          disabled={disabled}
          placeholder={fallbackTitle || l.titlePlaceholder}
          maxLength={70}
          className={INPUT_CLASS}
        />
      </label>

      <label className="block">
        <span className={`${LABEL_CLASS} flex! items-baseline justify-between`}>
          {l.seoDescription}
          <span className="font-normal text-text-muted tabular-nums">{seoDescription.length}/160</span>
        </span>
        <textarea
          name="seo_description"
          rows={2}
          value={seoDescription}
          onChange={(e) => setSeoDescription(e.target.value)}
          disabled={disabled}
          placeholder={fallbackDescription || l.descPlaceholder}
          maxLength={200}
          className={TEXTAREA_CLASS}
        />
      </label>

      <label className="block">
        <span className={LABEL_CLASS}>{l.ogImage}</span>
        <input
          type="url"
          name="og_image"
          value={ogImage}
          onChange={(e) => setOgImage(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          disabled={disabled}
          placeholder={l.ogPlaceholder}
          className={INPUT_CLASS}
        />
      </label>

      <div>
        <p className={LABEL_CLASS}>{l.searchPreview}</p>
        <div className="max-w-[640px] text-[15px] leading-relaxed">
          <p className="break-all text-success-text">
            {siteUrl}{routePrefix}/{slug || "…"}
          </p>
          <p className="text-[18px] text-info-text">{previewTitle}</p>
          <p className="line-clamp-2 text-text-body">{previewDescription}</p>
        </div>
      </div>

      {previewImage && (
        <div className="max-w-[420px] overflow-hidden rounded-lg border border-divider">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewImage} alt="" className="h-40 w-full object-cover" />
          <div className="p-3 text-[15px]">
            <p className="text-text-muted">{displayUrl}</p>
            <p className="font-bold text-text-heading">{previewTitle}</p>
            <p className="line-clamp-2 text-text-muted">{previewDescription}</p>
          </div>
        </div>
      )}
    </FormSection>
  );
}
