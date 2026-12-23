"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Download } from "lucide-react";
import DrawnTick from "@/components/ui/core/DrawnTick";
import { MARKER, useGlidingMarker } from "@/lib/motion/use-gliding-marker";
import type { CitationEntry } from "@/lib/theses/record";
import { BUTTON_QUIET, BUTTON_SECONDARY, SECTION, SECTION_HEADING, TEXT_TAB, TEXT_TAB_CURRENT, TEXT_TAB_MARKER, TEXT_TAB_OFF, TEXT_TAB_ON } from "@/components/ui/record/styles";

/**
 * Cite this work: six formats, one copy, one export.
 *
 * Every citation is rendered on the server and arrives
 * here as a string. The panel it replaces was handed the whole database row to
 * format in the browser, which put the row's `file_url` — a storage address
 * that answers without the Top-10 or sign-in gate — into every page's payload.
 *
 * The formats are a tablist of plain text tabs: arrow keys move between them,
 * one Tab reaches the text. Prose styles read as prose, in the record's serif;
 * BibTeX and RIS are code for a reference manager, with a line saying which.
 * No box around the text. The permanent link lives in Details.
 */
export default function CitePanel({
  id = "cite",
  citations,
  heading,
  headingClassName = SECTION_HEADING,
  fullWidth = false,
  motion = false,
}: {
  id?: string;
  citations: CitationEntry[];
  heading: string;
  headingClassName?: string;
  /** Let the citation fill its column instead of stopping at 72 characters. */
  fullWidth?: boolean;
  /** The journal pages' motion: the underline slides, the text fades in, the tick draws (journal-motion.css). */
  motion?: boolean;
}) {
  const t = useTranslations("thesisDetail");
  const tCite = useTranslations("cite");
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [chosen, setChosen] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const tablistRef = useRef<HTMLDivElement>(null);
  useGlidingMarker(tablistRef, citations[index]?.format ?? "", motion);
  const current = citations[index];
  if (!current) return null;

  const select = (next: number) => {
    const i = (next + citations.length) % citations.length;
    setIndex(i);
    setChosen(true);
    setCopied(false);
    tabs.current[i]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") select(index + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") select(index - 1);
    else if (event.key === "Home") select(0);
    else if (event.key === "End") select(citations.length - 1);
    else return;
    event.preventDefault();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current.text);
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), motion ? 1800 : 1600);
    } catch {
      /* clipboard blocked — the text can still be selected */
    }
  };

  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([current.text], { type: current.file.mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = current.file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const extension = current.file.name.split(".").pop()?.toLowerCase() ?? "txt";
  const hint = current.format === "bibtex" ? t("citeHintBibtex") : current.format === "ris" ? t("citeHintRis") : null;

  const fade = motion && chosen ? "jr-fade" : "";

  return (
    <section id={id} aria-labelledby="cite-heading" className={SECTION}>
      <h2 id="cite-heading" className={headingClassName}>
        {heading}
      </h2>

      <div
        ref={tablistRef}
        role="tablist"
        aria-label={t("citeFormats")}
        className="mt-3 flex gap-5 overflow-x-auto border-b border-divider [scrollbar-width:none] lg:gap-6 [&::-webkit-scrollbar]:hidden"
        onKeyDown={onKeyDown}
      >
        {citations.map((c, i) => (
          <button
            key={c.format}
            data-item={c.format}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`cite-tab-${c.format}`}
            aria-selected={i === index}
            aria-controls="cite-panel"
            tabIndex={i === index ? 0 : -1}
            onClick={() => select(i)}
            className={`${TEXT_TAB} min-h-11 lg:min-h-10 ${motion ? "relative" : ""} ${i !== index ? TEXT_TAB_OFF : motion ? TEXT_TAB_CURRENT : TEXT_TAB_ON}`}
          >
            {c.label}
            {motion && i === index && <span {...MARKER} className={TEXT_TAB_MARKER} />}
          </button>
        ))}
      </div>

      <div
        id="cite-panel"
        role="tabpanel"
        aria-labelledby={`cite-tab-${current.format}`}
        tabIndex={0}
        className="focus-field mt-4 rounded-sm lg:mt-5"
      >
        {current.code ? (
          <pre key={current.format} className={`${fade} whitespace-pre-wrap break-words font-mono text-[13px] leading-[1.6] text-text-heading`}>
            {current.text}
          </pre>
        ) : (
          <p key={current.format} className={`${fade} ${fullWidth ? "" : "max-w-[72ch] "}font-record text-[17px] leading-[1.6] text-text-heading [overflow-wrap:anywhere] lg:text-[18px]`}>
            {current.text}
          </p>
        )}
      </div>
      {hint && <p className="mt-2 text-[13px] leading-5 text-text-muted">{hint}</p>}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:mt-5">
        <button type="button" onClick={copy} className={`${BUTTON_SECONDARY} w-full sm:w-auto`}>
          {copied ? motion ? <DrawnTick className="jr-tick" /> : <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {motion ? (
            // Both labels share one cell, so the button is as wide as the longer one.
            <span className="grid text-center [&>*]:[grid-area:1/1]">
              <span className={copied ? "invisible" : ""}>{t("copyCitation")}</span>
              <span className={copied ? "" : "invisible"}>{tCite("copied")}</span>
            </span>
          ) : copied ? (
            tCite("copied")
          ) : (
            t("copyCitation")
          )}
        </button>
        <button type="button" onClick={exportFile} className={`${BUTTON_QUIET} px-3 text-brand`}>
          <Download aria-hidden="true" />
          {t("citeExport", { ext: extension })}
        </button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {copied ? tCite("copied") : ""}
      </p>
    </section>
  );
}
