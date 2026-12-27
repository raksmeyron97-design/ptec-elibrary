// "What's inside": a record's contents page, as chapters a reader can scan.
//
// Drawn only when lib/catalogs/contents.ts read the description as a contents
// page; every other description is shown as text by the page. Two shapes: a
// plain chapter list in two columns that read down, or chapters with their
// sections. On a phone a long list folds (Fold); the whole of it is always in
// the HTML.

import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import Fold from "./Fold";
import { HEADING, LEAD, SECTION, SUBHEADING } from "./styles";
import type { BookContents as Contents } from "@/lib/catalogs/contents";
import { khmerLang } from "@/lib/catalogs/card-data";
import { listingNumber } from "@/lib/books/listing";
import { localizeDigits } from "@/components/ui/theses/record/display";

/** How many chapters a phone shows before "Show all". */
const PHONE_CHAPTERS = 7;
const PHONE_CHAPTERS_WITH_SECTIONS = 3;

export default async function BookContents({ contents, summary, locale }: { contents: Contents; summary: string[]; locale: string }) {
  const t = await getTranslations("catalogs.record");
  const { intro, chapters, appendices } = contents;
  const nested = chapters.some((c) => c.sections.length > 0);
  const shown = nested ? PHONE_CHAPTERS_WITH_SECTIONS : PHONE_CHAPTERS;
  const count = { count: listingNumber(chapters.length, locale) };
  const chapterCount = t(intro ? "chapterCountIntro" : "chapterCount", { count: chapters.length });
  const countText = localizeDigits(chapterCount, locale);

  return (
    <section id="inside" aria-labelledby="inside-title" className={SECTION}>
      <h2 id="inside-title" className={HEADING}>{t("insideHeading")}</h2>
      {summary.map((p) => (
        <p key={p} lang={khmerLang(p)} className={`${LEAD} max-w-none!`}>{p}</p>
      ))}
      {summary.length > 0 ? <h3 className={`${SUBHEADING} mt-6`}>{countText}</h3> : <p className={LEAD}>{countText}</p>}

      {intro && (
        <p className="mt-5 text-[14px] font-semibold leading-[1.6] text-gold-700 dark:text-gold-300">
          <span lang={khmerLang(intro.label)}>{intro.label}</span>
          <span
            lang={khmerLang(intro.title)}
            className="mt-0.5 block font-record text-[18px] leading-[1.35] text-brand lg:text-[21px] [&:lang(km)]:leading-[1.75]"
          >
            {intro.title}
          </span>
        </p>
      )}

      <Fold active={chapters.length > shown} phoneOnly moreLabel={t("showAllChapters", count)} lessLabel={t("showFewer")}>
        <ol
          className={nested ? "mt-4 border-b border-divider lg:columns-2 lg:gap-12 lg:border-b-0" : "cr-chapters mt-5"}
          style={nested ? undefined : ({ "--cr-rows": Math.ceil(chapters.length / 2) } as CSSProperties)}
        >
          {chapters.map((chapter, i) => {
            const km = khmerLang(chapter.title);
            return (
              <li
                key={i}
                className={`flex gap-3.5 ${nested ? "break-inside-avoid border-t border-divider pb-4 pt-3.5" : "py-[11px]"} ${i >= shown ? "cr-extra" : ""}`}
              >
                <span className={`w-7 shrink-0 font-record font-bold text-gold-700 dark:text-gold-300 ${km ? "text-[17px] leading-[1.7]" : "text-[21px] leading-[1.2]"}`}>
                  {localizeDigits(String(i + 1), km ?? "en")}
                </span>
                <div className="min-w-0">
                  {nested ? (
                    <h4 lang={km} className="text-[16px] font-bold leading-[1.6] text-text-heading">{chapter.title}</h4>
                  ) : (
                    <span lang={km} className={`text-[15.5px] text-text-heading ${km ? "font-kh leading-[1.85]" : "leading-[1.6]"}`}>
                      {chapter.title}
                    </span>
                  )}
                  {chapter.sections.length > 0 && (
                    <ul className="mt-1.5 space-y-1 text-[15px] leading-[1.6] text-text-body">
                      {chapter.sections.map((s) => (
                        <li key={s.number} className="flex gap-2.5">
                          <span className="min-w-6 shrink-0 tabular-nums text-text-muted">{s.number}</span>
                          <span>
                            {s.title}
                            {s.children.map((child, j) => (
                              <span key={j} className="block text-text-muted">{child}</span>
                            ))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {appendices.length > 0 && (
          <div className={`mt-8 ${chapters.length > shown ? "cr-extra" : ""}`}>
            <h3 className={SUBHEADING}>{t("projectsHeading")}</h3>
            <ul className="mt-3 lg:grid lg:grid-cols-2 lg:gap-x-12">
              {appendices.map((a, i) => (
                <li key={i} className="border-t border-divider py-3 text-[15px] font-medium leading-[1.6] text-text-heading">
                  <span className="block text-[13.5px] font-semibold text-gold-700 dark:text-gold-300">{t("appendix", { label: a.label })}</span>
                  {a.title}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Fold>
    </section>
  );
}
