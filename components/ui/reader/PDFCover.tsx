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
    <div className="relative h-full w-full">
        <SmartBookCover
          coverUrl={coverUrl}
          title={title}
          author={author}
          category={label}
          alt={author ? `Book cover: ${title} by ${author}` : `Book cover: ${title}`}
          variant="detail"
          priority
          // The slot, not the viewport (SEO Phase 6, F15). Below `lg` the
          // cover floats beside the title in a 96px slot; from `lg` it fills
          // the 232px left column. A bare `NNvw` anywhere here would make
          // next/image drop every srcset width below deviceSizes[0] (640) and
          // fetch a 640w file for a 96px box, on the image that IS the page's
          // LCP. Pinned by pdf-cover-sizes.test.ts.
          sizes="(max-width: 1023px) 96px, 232px"
        />
    </div>
  );
}
