"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/admin/kit/form";

/** The words and the picture for search engines and shared links. Folded away:
 *  empty fields use the post's own title, summary and main photo. */
export default function SeoSettings({
  seoTitle,
  seoDescription,
  ogImage,
  onSeoTitleChange,
  onSeoDescriptionChange,
  onOgImageChange,
  fallbackTitle,
  fallbackDescription,
  fallbackImage,
  siteUrl,
  slug,
  section = "posts",
  onOgImageFile,
  disabled,
}: {
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  onSeoTitleChange: (v: string) => void;
  onSeoDescriptionChange: (v: string) => void;
  onOgImageChange: (v: string) => void;
  fallbackTitle: string;
  fallbackDescription: string;
  fallbackImage: string | null;
  siteUrl: string;
  slug: string;
  /** The part of the public address before the slug. */
  section?: "posts" | "paths";
  /** Offers a file for the shared picture beside its address. */
  onOgImageFile?: (file: File | undefined) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("adminPostForm.seo");
  const title = seoTitle || fallbackTitle || t("untitled");
  const description = seoDescription || fallbackDescription || t("noDescription");
  const image = ogImage || fallbackImage;
  const host = siteUrl.replace(/^https?:\/\//, "");
  const noEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); };

  return (
    <details className="ct-fold ct-rule">
      <summary>
        <span>
          <span className="af-h">{t("heading")}</span>
          <span className="af-sub block">{t("hint")}</span>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="af-fields pt-5">
        <Field label={t("seoTitle")} labelSuffix={<Counter length={seoTitle.length} max={60} />}>
          {(p) => <input {...p} type="text" value={seoTitle} maxLength={70} disabled={disabled} placeholder={fallbackTitle} onKeyDown={noEnter} onChange={(e) => onSeoTitleChange(e.target.value)} />}
        </Field>
        <Field label={t("seoDescription")} labelSuffix={<Counter length={seoDescription.length} max={160} />}>
          {(p) => (
            <textarea {...p} rows={2} value={seoDescription} maxLength={200} disabled={disabled} placeholder={fallbackDescription || t("descPlaceholder")} onChange={(e) => onSeoDescriptionChange(e.target.value)} />
          )}
        </Field>
        <Field label={t("ogImage")} hint={t("ogPlaceholder")}>
          {(p) => <input {...p} type="text" value={ogImage} disabled={disabled} placeholder="https://" onKeyDown={noEnter} onChange={(e) => onOgImageChange(e.target.value)} />}
        </Field>
        {onOgImageFile && (
          <Field label={t("ogFile")}>
            {(p) => <input {...p} type="file" accept="image/*" className="ct-file" disabled={disabled} onChange={(e) => onOgImageFile(e.target.files?.[0])} />}
          </Field>
        )}
        <div>
          <p className="af-label">{t("searchPreview")}</p>
          <div className="ct-found">
            {image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="" />
            )}
            <div>
              <p className="adm-meta">{host} › {section} › {slug || "…"}</p>
              <p className="ct-found-title" dir="auto">{title}</p>
              <p className="ct-soft" dir="auto">{description}</p>
            </div>
          </div>
        </div>
      </div>
    </details>
  );
}

export function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span className="ct-counter" data-over={length > max || undefined}>
      {length} / {max}
    </span>
  );
}
