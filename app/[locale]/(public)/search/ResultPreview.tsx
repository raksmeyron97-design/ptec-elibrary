"use client";

// The record the reader is looking at, beside the list: a wide screen's third
// column, and the body of a bottom sheet everywhere else. Everything it shows
// came with the search answer; it fetches nothing.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Download, Quote } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import DrawnTick from "@/components/ui/core/DrawnTick";
import { langFor } from "@/lib/i18n/script";
import { isSubjectClass } from "@/lib/search/subject-class";
import type { SearchResult } from "@/app/api/search/native/route";
import SaveResult from "./SaveResult";
import {
  authorOf,
  availabilityOf,
  badgeOf,
  callNumberOf,
  citationOf,
  copiesOf,
  Cover,
  languageOf,
  programOf,
  mainActionOf,
  pathLengthOf,
  trackSearchClick,
} from "./result-display";

const COPIED_MS = 1800;

function Citation({ text }: { text: string }) {
  const t = useTranslations("search");
  const [copied, setCopied] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // No clipboard (a plain-http address, a refused permission): select the
      // reference, so one keystroke finishes the job.
      if (textRef.current) window.getSelection()?.selectAllChildren(textRef.current);
    }
  }

  return (
    <div className="sr-cite">
      <div>
        <span>APA</span>
        <button type="button" className="sr-text" onClick={copy}>
          {copied && <DrawnTick className="sr-tick" />}
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      <p ref={textRef}>{text}</p>
      <span role="status" className="sr-only">{copied ? t("copied") : ""}</span>
    </div>
  );
}

export default function ResultPreview({
  result,
  query,
  citing,
  onCite,
  headingId,
}: {
  result: SearchResult;
  query: string;
  citing: boolean;
  onCite: () => void;
  headingId?: string;
}) {
  const t = useTranslations("search");
  const locale = useLocale();
  const action = mainActionOf(result, t);
  const author = authorOf(result);
  const citation = citationOf(result);
  const programme = programOf(result.category, t);
  const track = (name: string) => () => trackSearchClick(result, query, name);

  const facts = ([
    [t("factCallNumber"), callNumberOf(result)],
    [t("factShelf"), result.shelfLocation],
    [t("factCopies"), copiesOf(result, t)],
    [t("factLength"), pathLengthOf(result, t)],
    [t("advFieldProgram"), programme],
    [
      t("advFieldSubject"),
      isSubjectClass(result.subjectClass) ? t(`subjectClass.${result.subjectClass}`) : programOf(result.subject, t) ? null : result.subject,
    ],
    [t("advFieldDepartment"), result.department],
    [t("advFieldPublisher"), result.publisher !== author ? result.publisher : null],
    [t("advFieldIsbn"), result.isbn],
    [t("advFieldRating"), result.rating ? `${Number(result.rating).toFixed(1)} / 5` : null],
    [t("factViewed"), result.views ? t("times", { count: result.views }) : null],
    [t("factDownloaded"), result.downloadCount ? t("times", { count: result.downloadCount }) : null],
  ] satisfies [string, ReactNode][]).filter(([, value]) => value);

  return (
    <>
      <div className="sr-pv-top">
        <Cover result={result} data-preview-cover="" />
        <div>
          <p className="sr-meta">
            <b>{badgeOf(result, t)}</b>
            {[result.language && languageOf(result.language, t), result.year].filter(Boolean).map((part) => ` · ${part}`)}
          </p>
          <h2 id={headingId} lang={langFor(result.title, locale) ?? undefined}>{result.title}</h2>
          <p className="sr-meta sr-pv-by">{author ?? <i>{t("noAuthor")}</i>}</p>
          {result.availability && (
            <p className="sr-meta">
              <span className={result.availability === "metadata_only" ? undefined : "sr-have"}>
                {availabilityOf(result.availability, t)}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="sr-pv-acts">
        <Link href={action.href} onClick={track(action.key)} className="sr-solid">
          <action.Icon aria-hidden="true" />
          {action.key === "read" ? t("actionReadOnline") : action.label}
        </Link>
        <div>
          {/* A file, not a page: a plain link, so it is never prefetched and never given a locale. */}
          {result.actions?.download && (
            <a href={result.actions.download} onClick={track("download")} className="sr-line">
              <Download aria-hidden="true" />
              {t("actionDownload")}
            </a>
          )}
          <SaveResult result={result} labelled className="sr-line" onSave={track("save")} />
          {citation ? (
            <button type="button" className="sr-line" aria-expanded={citing} onClick={onCite}>
              <Quote aria-hidden="true" />
              {t("actionCite")}
            </button>
          ) : result.actions?.cite ? (
            <Link href={result.actions.cite} onClick={track("cite")} className="sr-line">
              <Quote aria-hidden="true" />
              {t("actionCite")}
            </Link>
          ) : null}
        </div>
      </div>

      {citing && citation && <Citation key={citation} text={citation} />}

      {facts.length > 0 && (
        <dl className="sr-facts">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {!!result.keywords?.length && (
        <p className="sr-words">
          {result.keywords.slice(0, 6).map((word) => (
            <Link key={word} href={`/search?q=${encodeURIComponent(word)}`} prefetch={false} lang={langFor(word, locale) ?? undefined}>
              {word}
            </Link>
          ))}
        </p>
      )}

      <Link href={result.url} onClick={track("view")} className="sr-text sr-more-link">
        {t("fullDetails")}
        <ArrowRight aria-hidden="true" />
      </Link>
    </>
  );
}
