"use client";

// The "Full text" section of the record page: the in-page reader, closed until
// somebody asks for it.
//
// A thesis PDF is tens of megabytes, so the viewer mounts only on an explicit
// request — this section's button, or "Read online" in the reading action or
// the phone dock, which reach it over lib/theses/reader-bus.ts. It mounts only
// when the viewer's access says `canRead` (lib/theses/access.ts), which is the
// file route's own inline rule, so a reader is never opened onto a 401 or 403.
//
// The whole section exists only for a reader who can open the file: everyone
// else is told what they can do once, by the reading action, and is not met
// here by a second sign-in prompt or a second "not available". While the
// viewer's access is still being checked it draws nothing.
//
// Analytics: `recordReaderOpen` is called with "research_report", the content
// type this table actually is.

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpen } from "lucide-react";
import PDFViewer from "@/components/ui/reader/PDFViewerClient";
import { recordReaderOpen } from "@/app/actions/reader-events";
import { landingEntryClass } from "@/lib/analytics/entry-class";
import { onThesisReaderOpen } from "@/lib/theses/reader-bus";
import type { ThesisAccess } from "@/lib/theses/access";
import { useThesisAccess } from "./useThesisAccess";
import { BUTTON_SECONDARY, SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";

export default function FullTextPreview({
  reportId,
  title,
  recordAccess,
  reportEmail,
}: {
  reportId: string;
  title: string;
  recordAccess: ThesisAccess;
  reportEmail?: string | null;
}) {
  const t = useTranslations("thesisDetail");
  const tReader = useTranslations("reader");
  const { access } = useThesisAccess(reportId, recordAccess);
  const [open, setOpen] = useState(false);
  const canRead = access.canRead;

  const openReader = useCallback(() => {
    if (!canRead) return;
    setOpen(true);
    // One "reader opened" event per thesis per tab session, matching the
    // funnel the books reader records.
    const key = `ptec.readeropen.thesis.${reportId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode — ping anyway.
    }
    recordReaderOpen("research_report", reportId, landingEntryClass()).catch(() => {});
  }, [reportId, canRead]);

  useEffect(() => onThesisReaderOpen(openReader), [openReader]);

  if (!canRead && !open) return null;

  return (
    <section id="full-text" aria-labelledby="full-text-heading" className={SECTION}>
      <h2 id="full-text-heading" className={SECTION_HEADING_LATIN_FIRST}>
        {t("sectionFullText")}
      </h2>
      {open ? (
        <div className="mt-4 overflow-hidden rounded-lg border border-divider">
          <PDFViewer
            title={title}
            pdfUrl={`/api/theses/${reportId}/file`}
            bookId={reportId}
            totalPages={100}
            initialProgressPct={0}
            initialMaxProgressPct={0}
            // The viewer's own download would fetch the file route and bypass
            // the download gate; the reading action's Download PDF is the only
            // save path.
            allowDownload={false}
            reportEmail={reportEmail}
          />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <p className="text-[15px] leading-[1.7] text-text-body">{t("readerLoadHint")}</p>
          <button type="button" onClick={openReader} className={`${BUTTON_SECONDARY} shrink-0`}>
            <BookOpen aria-hidden="true" />
            {tReader("openReader")}
          </button>
        </div>
      )}
    </section>
  );
}
