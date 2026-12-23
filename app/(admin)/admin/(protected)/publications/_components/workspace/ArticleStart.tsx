"use client";

// The first page of a new article. The library indexes articles that already
// exist (decision 2026-10-02), so their facts are in the publisher's Crossref
// record: the librarian checks them rather than retyping them.
//
// Look up is read-only (lookupArticleDoi). "Use these details" is the consent:
// it creates the author and institution records listed as new
// (prepareDoiAuthorships) and fills the form. The ARTICLE is saved by the
// form's own Save.

import { useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";

import {
  lookupArticleDoi,
  prepareDoiAuthorships,
  type ArticleDoiLookup,
  type DoiAuthorPreview,
  type PreparedAuthorship,
} from "@/app/actions/article-doi";
import { ButtonBusy, Field } from "@/components/admin/kit/form";
import type { ArticleFromDoi } from "@/lib/publications/doi-article";
import { shortDate } from "@/lib/short-date";
import { JournalPageHeader } from "../../../journals/_components/PageParts";
import { SPINNER, SteadyLabel } from "../../../journals/_components/motion";
import { LINK, MUTED, PANEL, PRIMARY, SECONDARY, SECTION_TITLE } from "../../../journals/_components/styles";

export const DOI_FIELD_ID = "article-doi";

export type DoiApplyPayload = {
  article: ArticleFromDoi;
  /** The canonical title of the matched journal record, else the deposited name. */
  journalName: string | null;
  authorships: PreparedAuthorship[];
};

type Found = Extract<ArticleDoiLookup, { status: "ok" }>;
type Problem = "required" | Exclude<ArticleDoiLookup["status"], "ok">;

export default function ArticleStart({
  draftNotice,
  onApply,
  onSkip,
}: {
  draftNotice: React.ReactNode;
  onApply: (payload: DoiApplyPayload) => void;
  /** The article has no DOI: go to the empty form. */
  onSkip: () => void;
}) {
  const t = useTranslations("adminArticles.start");
  const fieldRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<"lookup" | "apply" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  // New authors to record in family-then-given order. Publishers swap East
  // Asian names (ACS deposited "Tomita Shinpei"); an author who already has a
  // record keeps the name on it.
  const [swapped, setSwapped] = useState<ReadonlySet<number>>(new Set());

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFound(null);
    setApplyError(null);
    setSwapped(new Set());
    if (!value.trim()) {
      setProblem("required");
      return;
    }
    setBusy("lookup");
    setProblem(null);
    const res = await lookupArticleDoi(value).catch((): ArticleDoiLookup => ({ status: "unavailable" }));
    setBusy(null);
    if (res.status !== "ok") {
      setProblem(res.status);
      requestAnimationFrame(() => fieldRef.current?.focus());
      return;
    }
    setFound(res);
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  const nameOf = (a: DoiAuthorPreview, i: number) =>
    a.match?.fullName ?? (swapped.has(i) && a.reversedName ? a.reversedName : a.fullName);

  async function apply() {
    if (!found || busy) return;
    setBusy("apply");
    setApplyError(null);
    const res = await prepareDoiAuthorships(
      found.authors.map((a, i) => ({
        fullName: nameOf(a, i),
        orcid: a.orcid,
        matchId: a.match?.id ?? null,
        affiliations: a.affiliationMatches,
      })),
    ).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : String(err) }));
    setBusy(null);
    if (!res.ok) {
      setApplyError(res.error);
      return;
    }
    onApply({
      article: found.article,
      journalName: found.journal?.title ?? found.article.journalTitle,
      authorships: res.rows,
    });
  }

  function cancel() {
    setFound(null);
    setApplyError(null);
    fieldRef.current?.focus();
  }

  return (
    <div className="journal-page w-full space-y-5">
      <JournalPageHeader back={t("back")} backHref="/admin/publications" title={t("title")} description={t("subtitle")} />

      {draftNotice}

      <form onSubmit={lookUp} noValidate className={`${PANEL} p-5 sm:p-6`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field label="DOI" htmlFor={DOI_FIELD_ID} error={problem ? t(`error.${problem}`) : undefined} className="flex-1">
            {(p) => (
              <input
                {...p}
                ref={fieldRef}
                className={`${p.className} max-sm:text-base`}
                value={value}
                autoComplete="off"
                spellCheck={false}
                maxLength={300}
                readOnly={busy !== null}
                onChange={(e) => {
                  setValue(e.target.value);
                  setProblem(null);
                }}
              />
            )}
          </Field>
          {/* One main button at a time: once an article is found, that is "Use these details". */}
          <button type="submit" className={`${found ? SECONDARY : PRIMARY} sm:mt-[26px]`} disabled={busy !== null}>
            <SteadyLabel
              show={busy === "lookup" ? "busy" : "idle"}
              faces={{
                idle: { icon: <Search className="h-4 w-4" aria-hidden="true" />, text: t("lookup") },
                busy: { icon: SPINNER, text: t("lookupBusy") },
              }}
            />
          </button>
        </div>
        <p className={`mt-3 ${MUTED}`}>
          {t("hint")}{" "}
          <button type="button" className={LINK} onClick={onSkip} disabled={busy !== null}>
            {t("noDoi")}
          </button>
        </p>
      </form>

      {found && (
        <section aria-labelledby="article-found" className={PANEL}>
          <div className="px-5 py-4">
            <h2 id="article-found" ref={headingRef} tabIndex={-1} className={`${SECTION_TITLE} outline-none`}>
              {found.duplicate ? t("duplicate") : t("found")}
            </h2>
            <p className={`mt-1 ${MUTED}`}>{found.duplicate ? t("duplicateHint") : t("foundHint")}</p>
          </div>

          <Facts found={found} nameOf={nameOf} swapped={swapped} onSwap={(i) => setSwapped((prev) => toggled(prev, i))} busy={busy !== null} />

          {applyError && (
            <p role="alert" className="border-t border-divider px-5 py-3.5 text-sm leading-6 text-danger-text [&:lang(km)]:leading-[1.75]">
              {t("errorPeople", { reason: applyError })}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-divider px-5 py-4">
            <p className={`min-w-0 flex-1 basis-64 ${MUTED}`}>{!found.duplicate && <Consequence found={found} />}</p>
            <div className="ml-auto flex flex-wrap gap-2.5">
              <button type="button" className={SECONDARY} onClick={cancel} disabled={busy !== null}>
                {t("cancel")}
              </button>
              {found.duplicate ? (
                <Link href={`/admin/publications/edit/${found.duplicate.id}`} className={PRIMARY}>
                  {t("openExisting")}
                </Link>
              ) : (
                <button type="button" className={PRIMARY} onClick={apply} disabled={busy !== null}>
                  {busy === "apply" ? <ButtonBusy label={t("using")} /> : t("use")}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Consequence({ found: { authors } }: { found: Found }) {
  const people = authors.filter((a) => !a.match).length;
  const t = useTranslations("adminArticles.start");
  const institutions = new Set(authors.flatMap((a) => a.affiliationMatches.filter((m) => !m.id).map((m) => m.name))).size;
  return (
    <>
      {people > 0 && <>{t("createsAuthors", { count: people })} </>}
      {institutions > 0 && <>{t("createsInstitutions", { count: institutions })} </>}
      {t("notSaved")}
    </>
  );
}

/** What the publisher registered, one row for each fact, and what it did not. */
function Facts({
  found: { article, journal, authors, duplicate },
  nameOf,
  swapped,
  onSwap,
  busy,
}: {
  found: Found;
  nameOf: (a: DoiAuthorPreview, i: number) => string;
  swapped: ReadonlySet<number>;
  onSwap: (i: number) => void;
  busy: boolean;
}) {
  const t = useTranslations("adminArticles.start");
  const tj = useTranslations("adminJournals");
  const locale = useLocale();
  const km = locale === "km";
  const numbers = [article.volume && tj("volumeShort", { volume: article.volume }), article.issue && tj("numberShort", { number: article.issue })]
    .filter(Boolean)
    .join(km ? " " : ", ");
  const issue = [numbers, article.year && (numbers ? `(${article.year})` : article.year)].filter(Boolean).join(" ");
  const pages = [article.pageStart, article.pageEnd].filter(Boolean).join("–");
  const date = article.publicationDate && shortDate(new Date(`${article.publicationDate}T00:00:00Z`), locale, true);
  const also = [article.abstract && t("abstract"), article.references.length > 0 && t("references", { count: article.references.length })].filter(Boolean);
  const missing = (
    [
      ["title", article.title],
      ["journal", article.journalTitle],
      ["issue", numbers],
      ["pages", pages || article.articleNo],
      ["date", date],
      ["authors", authors.length > 0],
      ["abstract", article.abstract],
      ["licence", article.license],
    ] as const
  )
    .filter(([, value]) => !value)
    .map(([key]) => t(`missing.${key}`))
    .join(km ? " " : ", ");
  const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <dl className="adm-facts divide-y divide-divider border-t border-divider text-sm leading-6 [&:lang(km)]:leading-[1.75]">
      {article.title && <Row label={t("rowTitle")}>{article.title}</Row>}
      {article.journalTitle && (
        <Row label={t("rowJournal")}>
          {journal?.title ?? article.journalTitle}
          {journal ? (
            <span className="block text-[13px] text-success-text">{t("journalLinked")}</span>
          ) : (
            <span className="block text-[13px] text-text-muted">
              {t("journalNew")}{" "}
              {!duplicate && (
                <a href={`/admin/journals/new?title=${encodeURIComponent(article.journalTitle)}`} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {t("journalCreate")}
                  <span className="sr-only"> ({tj("newTab")})</span>
                </a>
              )}
            </span>
          )}
        </Row>
      )}
      {issue && <Row label={t("rowIssue")}>{issue}</Row>}
      {pages && <Row label={t("rowPages")}>{pages}</Row>}
      {!pages && article.articleNo && <Row label={t("rowArticleNo")}>{article.articleNo}</Row>}
      {date && <Row label={t("rowDate")}>{date}</Row>}
      {authors.length > 0 && (
        <Row label={t("rowAuthors")}>
          <ol className="space-y-1.5">
            {authors.map((a, i) => (
              <li key={`${a.fullName}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-6">
                <span>
                  {nameOf(a, i)}
                  {!a.match && !duplicate && a.reversedName && (
                    <button type="button" className={`${LINK} ml-3 text-[13px]`} disabled={busy} aria-pressed={swapped.has(i)} onClick={() => onSwap(i)}>
                      {t("swap")}
                      <span className="sr-only">: {nameOf(a, i)}</span>
                    </button>
                  )}
                </span>
                <span className={`text-[13px] ${a.match ? "text-success-text" : a.ambiguous ? "text-warning-text" : "text-text-muted"}`}>
                  {a.match
                    ? t(a.match.by === "orcid" ? "authorOrcid" : a.match.by === "reversed-name" ? "authorReversed" : "authorExisting")
                    : a.ambiguous
                      ? t("authorAmbiguous")
                      : t("authorNew")}
                </span>
              </li>
            ))}
          </ol>
        </Row>
      )}
      {article.license && <Row label={t("rowLicence")}>{article.license}</Row>}
      {also.length > 0 && <Row label={t("rowAlso")}>{sentence(also.join(km ? " " : ", "))}</Row>}
      {missing && (
        <Row label={t("rowMissing")}>
          {sentence(missing)}
          <span className="block text-[13px] text-text-muted">{t("missingHint")}</span>
        </Row>
      )}
    </dl>
  );
}

function toggled(set: ReadonlySet<number>, i: number) {
  const next = new Set(set);
  if (!next.delete(i)) next.add(i);
  return next;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-0.5 px-5 py-3 sm:grid-cols-[142px_minmax(0,1fr)]">
      <dt className="font-medium text-text-heading">{label}</dt>
      <dd className="min-w-0 break-words text-text-heading">{children}</dd>
    </div>
  );
}
