"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Check, Copy, Download } from "lucide-react";
import {
  buildBookCitation,
  bookCitationFile,
  type CiteFormat,
} from "@/lib/books/citation";
import type { Book } from "@/lib/book-utils";

const FORMATS: { id: CiteFormat; label: string }[] = [
  { id: "apa",    label: "APA" },
  { id: "bibtex", label: "BibTeX" },
  { id: "ris",    label: "RIS" },
];

export default function CiteBook({ book }: { book: Book }) {
  const t = useTranslations("cite");
  const [format, setFormat] = useState<CiteFormat>("apa");
  const [copied, setCopied] = useState(false);

  const text = buildBookCitation(format, book);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  const download = () => {
    const { name, mime } = bookCitationFile(format, book);
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const extension = bookCitationFile(format, book).name.split(".").pop();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-[18px] font-semibold text-text-heading">{t("citeBook")}</h2>
        {/* Format tabs — small, segmented, on the heading's line. */}
        <div className="flex items-center gap-1 text-[13px]">
          {FORMATS.map((f) => {
            const active = f.id === format;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                aria-pressed={active}
                className={`focus-field min-h-11 cursor-pointer rounded-md px-3 lg:min-h-8 lg:px-2.5 transition-colors ${
                  active
                    ? "bg-brand/8 font-semibold text-brand"
                    : "text-text-muted hover:text-text-heading"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Citation text. APA is prose; BibTeX and RIS are records, so they
          keep a monospaced face. */}
      <pre
        className={`mt-3 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-divider bg-bg-surface px-4 py-3.5 text-text-body ${
          format === "apa" ? "font-sans text-[14px] leading-[1.8]" : "font-mono text-[12px] leading-relaxed"
        }`}
      >
        {text}
      </pre>

      {/* Records a librarian hasn't verified may carry imported/placeholder
          metadata — warn instead of presenting the citation as authoritative. */}
      {!book.verifiedAt && (
        <p className="mt-2 text-[13px] leading-relaxed text-text-muted">{t("unverifiedNote")}</p>
      )}

      {/* Actions, as text links. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 text-[13px] font-medium">
        <button
          type="button"
          onClick={copy}
          className="focus-field inline-flex min-h-11 lg:min-h-9 cursor-pointer items-center gap-1.5 text-brand hover:underline"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? t("copied") : t("copy")}
        </button>
        <button
          type="button"
          onClick={download}
          className="focus-field inline-flex min-h-11 lg:min-h-9 cursor-pointer items-center gap-1.5 text-brand hover:underline"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t("download")} .{extension}
        </button>
        {/* Route readers who spot bad metadata to the contact form with the
            record pre-identified (the form clamps subject to its 200-char max). */}
        <Link
          href={{
            pathname: "/contact",
            query: { subject: `Incorrect record details: ${book.title}`.slice(0, 200), category: "other" },
          }}
          className="focus-field inline-flex min-h-11 lg:min-h-9 items-center text-text-muted hover:text-brand hover:underline"
        >
          {t("reportMetadata")}
        </Link>
      </div>
    </div>
  );
}
