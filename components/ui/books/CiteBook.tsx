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
    <div className="bkp-cite">
      <h2>{t("citeBook")}</h2>
      <div className="bkp-seg" role="group" aria-label={t("cite")}>
        {FORMATS.map((f) => (
          <button key={f.id} type="button" onClick={() => setFormat(f.id)} aria-pressed={f.id === format}>
            {f.label}
          </button>
        ))}
      </div>

      {/* APA is prose; BibTeX and RIS are records, so they keep a monospaced
          face. */}
      <pre data-code={format === "apa" ? undefined : ""}>{text}</pre>

      {/* Records a librarian hasn't verified may carry imported/placeholder
          metadata — warn instead of presenting the citation as authoritative. */}
      {!book.verifiedAt && (
        <p className="bkp-small">{t("unverifiedNote")}</p>
      )}

      {/* Actions, as text links. */}
      <div className="bkp-cite-do">
        <button
          type="button"
          onClick={copy}
          className="bkp-link"
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? t("copied") : t("copy")}
        </button>
        <button
          type="button"
          onClick={download}
          className="bkp-link"
        >
          <Download aria-hidden="true" />
          {t("download")} .{extension}
        </button>
        {/* Route readers who spot bad metadata to the contact form with the
            record pre-identified (the form clamps subject to its 200-char max). */}
        <Link
          href={{
            pathname: "/contact",
            query: { subject: `Incorrect record details: ${book.title}`.slice(0, 200), category: "other" },
          }}
          className="bkp-link bkp-link--quiet"
        >
          {t("reportMetadata")}
        </Link>
      </div>
    </div>
  );
}
