"use client";

import Image from "next/image";
import { Maximize2 } from "lucide-react";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { MediaCaption, MediaCredit, useArticleMedia } from "./ArticleMedia";

/**
 * The article's figures. The full-size view is ArticleMedia's.
 *
 * The enlarge control is a real <button>, not a click handler on the image: an
 * image with an onClick is invisible to the keyboard and announces nothing.
 *
 * ALT TEXT: `alt_text` when the cataloguer supplied one. When they did not,
 * the image is marked decorative (alt="") and the caption carries the meaning,
 * which is better than reading the caption twice.
 */
export default function PublicationFigures() {
  const { figures, locale, labels, open } = useArticleMedia();
  return (
    <ol className="mt-5 space-y-10">
      {figures.map((item) => (
        <li key={item.id}>
          <figure data-media={item.id}>
            <figcaption className="text-[15px] leading-[1.6] text-text-heading [&:lang(km)]:leading-[1.75]">
              <MediaCaption item={item} locale={locale} />
            </figcaption>
            {/* A fixed-ratio frame with the image contained inside it. An
                uploaded figure's size is not recorded, so this reserves the
                space up front, and a tall or wide figure is letterboxed
                rather than cropped. White in both themes: a chart's axes
                are drawn for paper. */}
            <div className="relative mt-3 aspect-[16/10] w-full overflow-hidden rounded-lg border border-divider bg-white">
              <Image
                src={item.figure.image_url}
                alt={item.figure.alt_text?.trim() || ""}
                fill
                sizes="(max-width: 1023px) 100vw, 1060px"
                className="object-contain p-2"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-0 text-[13.5px] leading-[1.6] text-text-muted">
                <MediaCredit item={item} label={labels.credit} locale={locale} />
              </p>
              <button type="button" onClick={() => open(item.id)} className={BUTTON_SECONDARY}>
                <Maximize2 aria-hidden="true" />
                {labels.fullSize}
                <span className="sr-only">: {item.name}</span>
              </button>
            </div>
          </figure>
        </li>
      ))}
    </ol>
  );
}
