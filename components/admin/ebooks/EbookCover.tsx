"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpen, ImageOff } from "lucide-react";

const COVERS = process.env.NEXT_PUBLIC_R2_COVERS_URL ?? "";

/** Zima covers are full URLs, a site file starts with "/", and legacy R2 rows
 *  store a bare object key. */
function resolveCoverSrc(raw: string): string {
  return /^(https?:|\/)/.test(raw) ? raw : `${COVERS}/${raw}`;
}

/**
 * A cover in a box that keeps its size whether or not the picture loads. A
 * book without one shows a dashed box; one that fails to load shows a red
 * mark, a live sign beside the stored file check.
 */
export default function EbookCover({
  coverUrl,
  title,
  size = "row",
  className,
}: {
  coverUrl: string | null;
  title: string;
  size?: "row" | "small" | "large" | "shelf";
  /** Replaces `size`. */
  className?: string;
}) {
  const t = useTranslations("adminEbooks.coverAlt");
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // The forms give their own size and do not load these pages' stylesheet.
  const box = className
    ? `${className} inline-flex shrink-0 items-center justify-center border border-divider bg-paper object-cover text-text-muted`
    : `ebk-cover ebk-cover--${size}`;

  if (!coverUrl) {
    return (
      <span className={`${box} ebk-cover--none`} role="img" aria-label={t("noCover", { title })}>
        <BookOpen aria-hidden="true" />
      </span>
    );
  }
  if (failedUrl === coverUrl) {
    return (
      <span className={`${box} ebk-cover--broken`} role="img" aria-label={t("brokenCover", { title })} title={t("failedToLoad")}>
        <ImageOff aria-hidden="true" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // A picture that failed before the page was interactive fires no event.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailedUrl(coverUrl);
      }}
      src={resolveCoverSrc(coverUrl)}
      alt={t("cover", { title })}
      loading="lazy"
      onError={() => setFailedUrl(coverUrl)}
      className={box}
    />
  );
}
