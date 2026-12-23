"use client";

import { Download, Maximize2 } from "lucide-react";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { MediaCaption, MediaCredit, useArticleMedia } from "./ArticleMedia";
import ArticleTable, { TableNotes } from "./ArticleTable";

/** The article's tables, each with a CSV download and the full-size view. */
export default function PublicationTables() {
  const { tables, locale, labels, open, downloadCsv } = useArticleMedia();
  return (
    <ol className="mt-5 space-y-10">
      {tables.map((item) => {
        const captionId = `caption-${item.id}`;
        return (
          <li key={item.id}>
            <figure data-media={item.id}>
              <figcaption
                id={captionId}
                className="text-[15px] leading-[1.6] text-text-heading [&:lang(km)]:leading-[1.75]"
              >
                <MediaCaption item={item} locale={locale} />
              </figcaption>
              <ArticleTable table={item.table} labelledBy={captionId} />
              {item.table.notes && <TableNotes notes={item.table.notes} />}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="min-w-0 text-[13.5px] leading-[1.6] text-text-muted">
                  <MediaCredit item={item} label={labels.credit} locale={locale} />
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button type="button" onClick={() => downloadCsv(item)} className={BUTTON_SECONDARY}>
                    <Download aria-hidden="true" />
                    {labels.downloadCsv}
                    <span className="sr-only">: {item.name}</span>
                  </button>
                  <button type="button" onClick={() => open(item.id)} className={BUTTON_SECONDARY}>
                    <Maximize2 aria-hidden="true" />
                    {labels.fullSize}
                    <span className="sr-only">: {item.name}</span>
                  </button>
                </div>
              </div>
            </figure>
          </li>
        );
      })}
    </ol>
  );
}
