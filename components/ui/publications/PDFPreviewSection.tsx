"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpenText, ExternalLink } from "lucide-react";
import PDFViewer from "@/components/ui/reader/PDFViewerClient";
import { BUTTON_QUIET, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { onPublicationPreviewOpen } from "@/lib/publications/preview-bus";

/**
 * The full text, read on this page. Always mounted so the section menu can
 * target it; the PDF viewer itself (and its DOMMatrix-touching react-pdf
 * internals) mounts only once the reader asks for it.
 */
export default function PDFPreviewSection({
  title,
  fileHref,
  publicationId,
  canDownload,
  publisherHref,
  note,
  reportEmail,
}: {
  title: string;
  fileHref: string;
  publicationId: string;
  /** The page's one access decision: the viewer must not offer a refused download. */
  canDownload: boolean;
  /** The article at its publisher, when the record has a DOI or an address. */
  publisherHref: string | null;
  /** The text's language, and that the reader opens here. */
  note: string;
  /** Published support address for the broken-file report link. */
  reportEmail?: string | null;
}) {
  const t = useTranslations("publicationDetail");
  const [revealed, setRevealed] = useState(false);

  useEffect(() => onPublicationPreviewOpen(() => setRevealed(true)), []);

  if (revealed) {
    return (
      <div className="mt-2">
        <div className="flex justify-end">
          <a href={fileHref} target="_blank" rel="noopener noreferrer" className={`${BUTTON_QUIET} text-brand`}>
            <ExternalLink aria-hidden="true" />
            {t("openInNewTab")}
          </a>
        </div>
        <PDFViewer
          title={title}
          pdfUrl={fileHref}
          bookId={publicationId}
          totalPages={100}
          initialProgressPct={0}
          initialMaxProgressPct={0}
          allowDownload={canDownload}
          reportEmail={reportEmail}
        />
      </div>
    );
  }

  return (
    <>
      <p className="mt-3 text-[15px] leading-[1.7] text-text-body">{note}</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {/* A link to the file, so it still opens without JavaScript. */}
        <a
          href={fileHref}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            setRevealed(true);
          }}
          className={BUTTON_SECONDARY}
        >
          <BookOpenText aria-hidden="true" />
          {t("readArticle")}
        </a>
        {publisherHref && (
          <a href={publisherHref} target="_blank" rel="noopener noreferrer" className={BUTTON_SECONDARY}>
            <ExternalLink aria-hidden="true" />
            {t("viewAtPublisher")}
            <span className="sr-only"> ({t("opensPublisherNewTab")})</span>
          </a>
        )}
      </div>
    </>
  );
}
