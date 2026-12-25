"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PDF_DOCUMENT_OPTIONS, PDF_WORKER_SRC } from "@/components/ui/reader/pdf-options";

pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;

type Pdf = Parameters<NonNullable<ComponentProps<typeof Document>["onLoadSuccess"]>>[0];

/** The drawn pages of LookInside. Each opens the reader at that page. A page
 *  is drawn when it comes into the row, so a big book costs what is looked at. */
export default function LookInsidePages({
  slug,
  fileSrc,
  pages,
  onFail,
}: {
  slug: string;
  fileSrc: string;
  pages: number[];
  onFail: () => void;
}) {
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const shown = pdf ? pages.filter((page) => page <= pdf.numPages) : pages;

  return (
    <>
      {/* Only opens the file: the pages are items of the row, which is no
          place for the wrapper <Document> draws. */}
      <li hidden>
        <Document file={fileSrc} options={PDF_DOCUMENT_OPTIONS} onLoadSuccess={setPdf} onLoadError={onFail} loading="" error="" />
      </li>
      {shown.map((page) => (
        <Sheet key={page} slug={slug} pdf={pdf} page={page} />
      ))}
    </>
  );
}

function Sheet({ slug, pdf, page }: { slug: string; pdf: Pdf | null; page: number }) {
  const t = useTranslations("bookDetail");
  const box = useRef<HTMLLIElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const item = box.current;
    if (!item) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setWidth(item.clientWidth);
      observer.disconnect();
    });
    observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <li ref={box}>
      <Link href={`/books/${slug}/read?page=${page}`} prefetch={false}>
        <span className="bkp-sheet">
          {pdf && width > 0 && (
            <Page
              pdf={pdf}
              pageNumber={page}
              width={width}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              loading=""
              error=""
            />
          )}
        </span>
        {t("pageLabel", { page })}
      </Link>
    </li>
  );
}
