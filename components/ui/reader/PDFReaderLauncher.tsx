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
    <div className="flex min-h-[240px] flex-col items-center justify-center rounded-lg border border-divider bg-bg-surface px-6 py-10 text-center">
      <h3 className="text-[16px] font-semibold text-text-heading">
        {gated ? t("signInToRead") : t("readOnline")}
      </h3>
      <p className="mx-auto mt-2 max-w-[400px] text-[14px] leading-relaxed text-text-muted">
        {gated
          ? t("signInToReadHint")
          : initialProgressPct > 0
            ? `${initialProgressPct}% ${bookT("complete")}`
            : t("readerLoadHint")}
      </p>
      {gated ? (
        <a
          href={`/auth/login?callbackUrl=${encodeURIComponent(pathname)}`}
          className="focus-field mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-[14px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover"
        >
          {t("signInToRead")}
        </a>
      ) : (
        <button
          type="button"
          onClick={openReader}
          disabled={!pdfUrl}
          className="focus-field mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-[14px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pdfUrl ? <BookOpen className="h-4 w-4" aria-hidden="true" /> : <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {t("openReader")}
        </button>
      )}
    </div>
  );
}
