// components/ui/books/listing/PhysicalCard.tsx
//
// A Physical Library record in the /catalogs grid: the shared listing card
// (ListingCard, variant "physical") filled with what a reader needs before
// walking to the shelves — whether a copy is in, how many, and the full call
// number. Server-rendered from plain data (lib/catalogs/card-data.ts); only
// the cover is a client island (SmartBookCover, which swaps to the generated
// cover if an image fails).
//
// Availability colours are the status tokens, never a palette colour; the
// call-number box tints on hover in catalogs.css (.cat-callno).

import { BookOpen } from "lucide-react";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { khmerLang, type PhysicalCardData } from "@/lib/catalogs/card-data";
import { listingNumber } from "@/lib/books/listing";
import ListingCard from "./ListingCard";

export type PhysicalCardLabels = {
  available: string;
  askAtDesk: string;
  copies: string;
  callNo: string;
  shelf: string;
  details: string;
  noAuthor: string;
  collection: string;
};

export default function PhysicalCard({
  record,
  locale,
  labels,
  priority = false,
}: {
  record: PhysicalCardData;
  locale: string;
  labels: PhysicalCardLabels;
  priority?: boolean;
}) {
  const available = record.availability === "available";
  const authorLang = khmerLang(record.author);
  const kmUi = locale === "km";
  return (
    <ListingCard
      href={`/catalogs/${record.slug}`}
      variant="physical"
      title={record.title}
      titleLang={khmerLang(record.title)}
      action={labels.details}
      cover={
        <SmartBookCover
          coverUrl={record.coverUrl}
          title={record.title}
          author={record.author}
          seed={record.seed}
          variant="catalog"
          // The slot: half a phone, a third of a tablet, then the 150–220px
          // column of the desktop grid.
          sizes="(max-width:640px) 46vw, (max-width:1024px) 30vw, 220px"
          priority={priority}
          unoptimized
          imgClassName="eb-cover-media"
        />
      }
      overlays={
        <>
          {record.collection && (
            <span className="absolute right-1.5 top-1.5 z-[4] max-w-[48%] truncate rounded-[6px] bg-white px-2 py-0.5 text-[10.5px] font-bold tracking-[0.03em] text-plate shadow-sm sm:right-2 sm:top-2">
              <span className="sr-only">{labels.collection}: </span>
              {record.collection}
            </span>
          )}
          {record.subject && (
            <span
              lang={khmerLang(record.subject)}
              className="absolute bottom-1.5 left-1.5 z-[4] max-w-[calc(100%-0.75rem)] truncate rounded-[6px] bg-plate/75 px-2 font-kh text-[11.5px] font-medium leading-[1.9] text-white sm:bottom-2 sm:left-2"
            >
              {record.subject}
            </span>
          )}
        </>
      }
    >
      <p
        lang={authorLang}
        className={`mt-0.5 truncate text-[13px] ${record.author ? "text-text-muted" : "italic text-text-muted"} ${
          authorLang || (!record.author && kmUi) ? "font-kh leading-[1.75]" : "leading-relaxed"
        }`}
      >
        {record.author ?? labels.noAuthor}
        {record.year ? <span className="not-italic"> · {record.year}</span> : null}
      </p>

      <div className="mt-auto pt-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex h-[22px] min-w-0 items-center gap-[5px] rounded-full pl-[7px] pr-2 text-[11.5px] font-semibold ${
              available ? "bg-success-soft text-success-text" : "bg-warning-soft text-warning-text"
            } ${kmUi ? "font-kh" : ""}`}
          >
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${available ? "bg-success" : "bg-warning"}`} />
            <span className="truncate">{available ? labels.available : labels.askAtDesk}</span>
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold tabular-nums text-text-muted">
            <BookOpen aria-hidden className="size-3.5" />
            {listingNumber(record.copies.available, locale)}/{listingNumber(record.copies.total, locale)}
            <span className="sr-only"> {labels.copies}</span>
          </span>
        </div>

        {record.callNumber && (
          <p className="cat-callno mt-2 rounded-lg px-2.5 py-1.5">
            <span className={`block text-[10px] font-semibold text-text-muted ${kmUi ? "font-kh leading-[1.75]" : "uppercase tracking-[0.08em]"}`}>
              {record.callNumberKind === "callNo" ? labels.callNo : labels.shelf}
            </span>
            <span
              lang={khmerLang(record.callNumber)}
              className="block text-[13px] font-bold leading-snug text-brand [overflow-wrap:anywhere]"
            >
              {record.callNumber}
            </span>
          </p>
        )}
      </div>
    </ListingCard>
  );
}
