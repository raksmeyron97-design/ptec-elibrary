"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { ContentsEntry } from "@/lib/theses/contents";
import { contentsKind, localizeCount, localizeDigits, splitContentsLabel } from "./display";
import { BUTTON_SECONDARY, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";

const KHMER_RE = /[ក-៿]/u;
/** Entries a phone shows before "Show all". */
const SHOWN_PHONE = 4;

/**
 * The thesis's own table of contents (0160 `table_of_contents`), as its
 * librarian confirmed it: chapters, and their sections indented beneath them;
 * or, in a collected volume, one report per row with its authors under it.
 *
 * Page numbers are the ones PRINTED in the thesis — a reader holding the copy,
 * or reading the PDF, sees the same numbers — so they are labelled as such
 * and are not links: a printed page is not a PDF page index, and a link that
 * opened the reader at the wrong page would be worse than none. They are set
 * in the page's own digits ("p. 3" on /theses, "p. ៣" on /km).
 *
 * Every entry is in the HTML; on a phone the ones past the fourth are hidden
 * until "Show all".
 */
export default function ContentsList({ entries }: { entries: ContentsEntry[] }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const reports = contentsKind(entries) === "reports";
  const count = localizeCount(entries.length, locale);
  const summary = t(reports ? "contentsCountReports" : "contentsCountEntries", { count });
  const digits = (s: string) => localizeDigits(s, locale);

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="contents-heading" className={SECTION_HEADING_LATIN_FIRST}>
          {t("sectionContents")}
        </h2>
        <p className="text-[14px] leading-[1.6] text-text-muted">
          {summary} · {t("contentsPrinted")}
        </p>
      </div>

      <ol id="contents-list" className="mt-2">
        {entries.map((entry, i) => {
          const { title, authors } = splitContentsLabel(entry.label);
          const page = entry.page ? t("contentsPage", { page: digits(entry.page) }) : null;
          const chapter = entry.level === 1;
          return (
            <li
              key={i}
              className={`grid grid-cols-[26px_minmax(0,1fr)_auto] gap-x-2 border-b border-divider py-[13px] last:border-b-0 lg:grid-cols-[40px_minmax(0,1fr)_auto] lg:gap-x-3 ${
                chapter ? "" : "pl-[34px] lg:pl-[52px]"
              } ${!expanded && i >= SHOWN_PHONE ? "max-lg:hidden" : ""}`}
            >
              <span className="text-[15px] font-semibold leading-[1.6] tabular-nums text-text-muted">
                {entry.number ? digits(entry.number) : ""}
              </span>
              <div className="min-w-0">
                <p
                  lang={KHMER_RE.test(title) ? "km" : undefined}
                  className={`break-words leading-[1.5] [&:lang(km)]:leading-[1.75] ${
                    chapter
                      ? "text-[16px] font-semibold text-text-heading"
                      : "text-[15px] text-text-body"
                  }`}
                >
                  {title}
                </p>
                {authors && <p className="mt-0.5 text-[14.5px] leading-[1.6] text-text-muted">{authors}</p>}
              </div>
              <span className="whitespace-nowrap text-right text-[14.5px] leading-[1.65] tabular-nums text-text-muted">{page}</span>
            </li>
          );
        })}
      </ol>

      {entries.length > SHOWN_PHONE && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="contents-list"
          onClick={() => setExpanded((v) => !v)}
          className={`${BUTTON_SECONDARY} mt-2 w-full lg:hidden`}
        >
          {expanded
            ? t("showFewer")
            : t(reports ? "contentsShowAllReports" : "contentsShowAllEntries", { count })}
        </button>
      )}
    </>
  );
}
