"use client";

import SmartBookCover from "@/components/ui/books/SmartBookCover";

type PDFCoverProps = {
  title: string;
  coverUrl?: string | null;
  fallbackColor?: string;
  label?: string | null;
  author?: string | null;
  pdfUrl?: string | null;
};

export default function PDFCover({ title, coverUrl, label, author }: PDFCoverProps) {
  return (
    <div className="relative w-full overflow-hidden rounded-md shadow-[0_1px_2px_rgba(11,21,48,0.06),0_12px_32px_rgba(11,21,48,0.12)]">
      <div className="relative aspect-[3/4] w-full">
        <SmartBookCover
          coverUrl={coverUrl}
          title={title}
          author={author}
          category={label}
          alt={author ? `Book cover: ${title} by ${author}` : `Book cover: ${title}`}
          variant="detail"
          priority
          // The slot, not the viewport (SEO Phase 6, F15). Below `lg` the
          // book page centres the cover in a 168px slot; from `lg` it sits in
          // the 260px left column. A bare `NNvw` anywhere here would make
          // next/image drop every srcset width below deviceSizes[0] (640) and
          // fetch a 640w file for a 168px box, on the image that IS the page's
          // LCP. Pinned by pdf-cover-sizes.test.ts.
          sizes="(max-width: 1023px) 168px, 260px"
          imgClassName="rounded-md"
        />
      </div>
    </div>
  );
}
