"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BookOpen, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import PDFViewer from "@/components/ui/reader/PDFViewerClient";
import { recordReaderOpen } from "@/app/actions/reader-events";
import { landingEntryClass } from "@/lib/analytics/entry-class";
import type { ReaderCitationSource } from "@/components/ui/reader/ReaderCitation";

type PDFReaderLauncherProps = {
  title: string;
  pdfUrl?: string | null;
  bookId: string;
  totalPages?: number;
  initialProgressPct?: number;
  initialMaxProgressPct?: number;
  initialProgressAt?: string | null;
  allowDownload?: boolean;
  isLoggedIn?: boolean;
  /** Forwarded to the viewer, which stamps this device's saved position with
   *  it. See PDFViewer's `accountId`. */
  accountId?: string | null;
  fullReaderHref?: string;
  /** Published support address for the broken-file report link. */
  reportEmail?: string | null;
  /** When true, an anonymous reader is prompted to sign in instead of opening
   *  the viewer — the file API for this resource requires authentication. */
  requireAuthToView?: boolean;
  /** Bibliographic metadata for the in-reader "Cite this book"; null when the
   *  record cannot support a citation. */
  citation?: ReaderCitationSource | null;
};

export default function PDFReaderLauncher({
  title,
  pdfUrl,
  bookId,
  totalPages = 0,
  initialProgressPct = 0,
  initialMaxProgressPct = 0,
  initialProgressAt = null,
  allowDownload = true,
  isLoggedIn = false,
  accountId = null,
  fullReaderHref,
  reportEmail,
  requireAuthToView = false,
  citation = null,
}: PDFReaderLauncherProps) {
  const t = useTranslations("reader");
  const bookT = useTranslations("bookDetail");
  const locale = useLocale();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const gated = requireAuthToView && !isLoggedIn;

  // Funnel analytics: one "reader opened" event per book per tab session.
  const openReader = () => {
    setOpen(true);
    const key = `ptec.readeropen.book.${bookId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode — ping anyway.
    }
    recordReaderOpen("book", bookId, landingEntryClass()).catch(() => {});
  };

  if (open) {
    return (
      <PDFViewer
        title={title}
        pdfUrl={pdfUrl}
        bookId={bookId}
        totalPages={totalPages}
        initialProgressPct={initialProgressPct}
        initialMaxProgressPct={initialMaxProgressPct}
        initialProgressAt={initialProgressAt}
        allowDownload={allowDownload}
        isLoggedIn={isLoggedIn}
        accountId={accountId}
        reportEmail={reportEmail}
        onClose={() => setOpen(false)}
        fullReaderHref={fullReaderHref ? (locale === "km" ? `/km${fullReaderHref}` : fullReaderHref) : undefined}
        citation={citation}
      />
    );
  }

  // The book page's section header carries "Open full-screen reader", so the
  // panel holds one action: open the reader here, or sign in to.
  return (
    <div className="bkp-launcher">
      <h3>
        {gated ? t("signInToRead") : t("readOnline")}
      </h3>
      <p>
        {gated
          ? t("signInToReadHint")
          : initialProgressPct > 0
            ? `${initialProgressPct}% ${bookT("complete")}`
            : t("readerLoadHint")}
      </p>
      {gated ? (
        <a
          href={`/auth/login?callbackUrl=${encodeURIComponent(pathname)}`}
          className="bkp-primary"
        >
          {t("signInToRead")}
        </a>
      ) : (
        <button
          type="button"
          onClick={openReader}
          disabled={!pdfUrl}
          className="bkp-primary"
        >
          {pdfUrl ? <BookOpen aria-hidden="true" /> : <Loader2 className="animate-spin" aria-hidden="true" />}
          {t("openReader")}
        </button>
      )}
    </div>
  );
}
