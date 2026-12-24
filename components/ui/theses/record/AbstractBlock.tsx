"use client";

// The record's abstract and the keywords that search the collection.
//
// Body text only: the word count, the read time and the A−/A+ size control
// that used to sit over it are gone — they were a toolbar on a 250-word
// paragraph, and the browser's own zoom already does the last job.
//
// A thesis may also carry its abstract in Khmer (`abstract_km`, 0160). Then two
// text tabs offer both, each named in its own language, and a reader on /km
// starts on the Khmer one. The switch is offered only when the two are
// genuinely different languages: a Khmer abstract stored twice is one abstract.
//
// On a phone the abstract is clamped to about six lines with a "Read full
// abstract" button; the whole text is in the HTML either way.

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SECTION_HEADING_LATIN_FIRST, TEXT_LINK_BUTTON, TEXT_TAB, TEXT_TAB_OFF, TEXT_TAB_ON } from "@/components/ui/record/styles";
import { localizeCount } from "./display";

/** Keywords shown before "+N more". */
const KEYWORDS_SHOWN = 8;

// Split into paragraphs on blank lines only. Single newlines are almost always
// PDF hard-wrap artifacts in stored thesis abstracts, so they collapse to spaces
// and the text reflows naturally.
function toParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}

/** Decides the text's `lang` and line height; the page's font stack sets each script in its own face. */
function isKhmerDominant(text: string): boolean {
  const khmer = (text.match(/[ក-៿]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return khmer > latin;
}

export default function AbstractBlock({
  abstract,
  abstractKm,
  keywords,
  locale = "en",
}: {
  abstract: string;
  /** The Khmer abstract, when the record has one (0160). */
  abstractKm?: string | null;
  /** Each one searches the theses listing's own keyword facet. */
  keywords: string[];
  /** Page locale — a reader on /km starts on the Khmer abstract. */
  locale?: string;
}) {
  const t = useTranslations("abstractReader");
  const tDetail = useTranslations("thesisDetail");

  const primary = abstract.trim();
  const km = abstractKm?.trim() ?? "";
  const bilingual = Boolean(km) && km !== primary && !isKhmerDominant(primary) && isKhmerDominant(km);
  const [showKm, setShowKm] = useState(bilingual && locale === "km");
  const current = bilingual && showKm ? km : abstract;

  const paragraphs = toParagraphs(current);
  const khmer = current.trim() ? isKhmerDominant(current) : false;

  // The phone clamp. `clamps` is measured, so a short abstract gets no button.
  const [expanded, setExpanded] = useState(false);
  const [clamps, setClamps] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setClamps(el.scrollHeight > el.clientHeight + 1);
    // A ResizeObserver reports once as soon as it observes, so it is also
    // the first measurement; without one, measure once.
    if (typeof ResizeObserver !== "function") {
      measure();
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded, current]);

  const [allKeywords, setAllKeywords] = useState(false);
  const shownKeywords = allKeywords ? keywords : keywords.slice(0, KEYWORDS_SHOWN);
  const moreKeywords = keywords.length - KEYWORDS_SHOWN;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 id="abstract-heading" className={SECTION_HEADING_LATIN_FIRST}>
          {t("heading")}
        </h2>
        {bilingual && (
          <div role="group" aria-label={t("languageAria")} className="flex gap-5">
            {([
              [false, t("languageEn"), "en"],
              [true, t("languageKm"), "km"],
            ] as const).map(([isKm, label, lang]) => (
              <button
                key={lang}
                type="button"
                lang={lang}
                aria-pressed={showKm === isKm}
                onClick={() => {
                  setShowKm(isKm);
                  setExpanded(false);
                }}
                className={`${TEXT_TAB} min-h-11 text-[15px] lg:min-h-10 ${showKm === isKm ? TEXT_TAB_ON : TEXT_TAB_OFF}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={bodyRef}
        id="abstract-body"
        lang={khmer ? "km" : "en"}
        className={`mt-3.5 break-words text-[16px] text-text-body ${khmer ? "leading-[1.85]" : "leading-[1.75]"} ${
          expanded ? "" : "max-lg:line-clamp-6"
        }`}
      >
        {paragraphs.length > 0 ? (
          paragraphs.map((paragraph, index) => (
            <p key={index} className={index === 0 ? "" : "mt-[0.9em]"}>
              {paragraph}
            </p>
          ))
        ) : (
          <p className="text-text-muted">{t("none")}</p>
        )}
      </div>
      {(clamps || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="abstract-body"
          onClick={() => setExpanded((v) => !v)}
          className="focus-field mt-1.5 inline-flex min-h-10 cursor-pointer items-center rounded-sm text-[14px] font-semibold text-brand hover:underline lg:hidden"
        >
          {expanded ? tDetail("showFewer") : tDetail("readFullAbstract")}
        </button>
      )}

      {keywords.length > 0 && (
        <p className="mt-5 text-[15px] leading-[1.75] text-text-body">
          <span className="font-semibold text-text-heading">{t("keywordsHeading")} </span>
          {shownKeywords.map((kw, i) => (
            <span key={kw}>
              {i > 0 && ", "}
              <Link
                href={`/theses?keyword=${encodeURIComponent(kw)}`}
                lang={isKhmerDominant(kw) ? "km" : undefined}
                className="focus-field rounded-sm text-brand hover:underline"
              >
                {kw}
              </Link>
            </span>
          ))}
          {moreKeywords > 0 && (
            <>
              {" "}
              <button
                type="button"
                aria-expanded={allKeywords}
                onClick={() => setAllKeywords((v) => !v)}
                className={TEXT_LINK_BUTTON}
              >
                {allKeywords ? tDetail("showFewer") : tDetail("moreCount", { count: localizeCount(moreKeywords, locale) })}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
