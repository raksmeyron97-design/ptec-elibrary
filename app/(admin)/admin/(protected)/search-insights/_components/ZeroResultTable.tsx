"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, EyeOff, Wrench } from "lucide-react";
import { actOnSearchTerm, type TermActionKind, type ZeroResultEntry } from "@/app/actions/search-insights";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { numberFormat, relativeFromNow } from "@/components/admin/dashboard/formatters";
import { useToast } from "@/components/admin/kit";
import FixDialog from "./FixDialog";

/** The word always says the state; the colour only helps the eye. A term
 *  nobody looked at yet waits for an answer: it is not an error. */
const STATUS_WORD: Record<TermActionKind | "needsReview", string> = {
  needsReview: "wait",
  reviewed: "ok",
  curated: "ok",
  acquisition: "go",
  synonym: "ok",
  redirect: "ok",
  ignored: "plain",
};

function Row({
  entry,
  now,
  onUpdated,
}: {
  entry: ZeroResultEntry;
  now: number;
  onUpdated: (entry: ZeroResultEntry) => void;
}) {
  const t = useTranslations("adminSearchInsights.zero");
  const locale = useLocale();
  const toast = useToast();
  const canCurate = useCan("insights.searchCurate");
  const [busy, setBusy] = useState(false);
  const [fixing, setFixing] = useState(false);
  const status = entry.action?.kind ?? "needsReview";
  const about = [
    entry.variants.length > 1 ? t("spellings", { count: entry.variants.length }) : null,
    entry.withFilters ? t("filtersUsed") : null,
  ].filter(Boolean);

  const done = (kind: TermActionKind, note: string | null) =>
    onUpdated({ ...entry, action: { kind, note, actedAt: new Date().toISOString() } });

  async function quick(kind: "reviewed" | "ignored", note?: string) {
    setBusy(true);
    try {
      const result = await actOnSearchTerm(entry.normalizedTerm, kind, note);
      if ("error" in result) {
        toast.error(result.error || t("toasts.failed"));
        return;
      }
      toast.success(t(`toasts.${kind}`));
      done(kind, note ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr>
      <td>
        <p className="adm-title" dir="auto">
          {entry.term}
        </p>
        {about.length > 0 && <p className="adm-meta">{about.join(", ")}</p>}
      </td>
      <td className="ains-num font-bold" data-label={t("col.searches")}>
        {numberFormat(locale).format(entry.count)}
      </td>
      <td data-label={t("col.lastSearched")}>{relativeFromNow(locale, entry.lastSearchedAt, now) || "–"}</td>
      <td data-label={t("col.language")}>{t(`language.${entry.language}`)}</td>
      <td data-label={t("col.suggested")} dir="auto">
        {entry.suggestions.length > 0 ? entry.suggestions.join(", ") : <span className="adm-meta">{t("noSuggestion")}</span>}
      </td>
      <td data-label={t("col.status")}>
        <span className={`adm-word adm-word--${STATUS_WORD[status]}`}>
          {t(`status.${status === "redirect" ? "reviewed" : status}`)}
        </span>
        {/* The other notes are fixed words of the log, already said by the status. */}
        {entry.action?.note?.startsWith("→") && (
          <span className="adm-meta block" dir="auto">
            {entry.action.note}
          </span>
        )}
      </td>
      <td>
        {canCurate && (
          <div className="ains-rowacts">
            <button
              type="button"
              className="adm-link"
              disabled={busy}
              aria-haspopup="dialog"
              aria-label={t("fixFor", { term: entry.term })}
              onClick={() => setFixing(true)}
            >
              <Wrench aria-hidden="true" />
              {t("fix")}
            </button>
            {!entry.action && (
              <>
                <button
                  type="button"
                  className="adm-act"
                  disabled={busy}
                  title={t("actions.reviewed")}
                  aria-label={`${t("actions.reviewed")}: ${entry.term}`}
                  onClick={() => quick("reviewed")}
                >
                  <Check aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="adm-act"
                  disabled={busy}
                  title={t("actions.spam")}
                  aria-label={`${t("actions.spam")}: ${entry.term}`}
                  onClick={() => quick("ignored", "spam/bot")}
                >
                  <EyeOff aria-hidden="true" />
                </button>
              </>
            )}
            <FixDialog
              target={{ term: entry.term, normalizedTerm: entry.normalizedTerm, count: entry.count, suggestion: entry.suggestions[0] }}
              open={fixing}
              onClose={() => setFixing(false)}
              onDone={done}
            />
          </div>
        )}
      </td>
    </tr>
  );
}

const COLUMNS = ["query", "searches", "lastSearched", "language", "suggested", "status", "actions"] as const;

export default function ZeroResultTable({ entries: initial, now }: { entries: ZeroResultEntry[]; now: number }) {
  const t = useTranslations("adminSearchInsights.zero");
  const [entries, setEntries] = useState(initial);

  // The page is server-rendered per URL, so a new page/filter must replace
  // the optimistic local copy rather than leave the previous page on screen.
  const [previous, setPrevious] = useState(initial);
  if (initial !== previous) {
    setPrevious(initial);
    setEntries(initial);
  }

  return (
    <table className="adm-table ains-table">
      <caption className="sr-only">{t("caption")}</caption>
      <thead>
        <tr>
          {COLUMNS.map((column) => (
            <th key={column} scope="col" className={column === "searches" ? "ains-num" : undefined}>
              {column === "actions" ? <span className="sr-only">{t("col.actions")}</span> : t(`col.${column}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <Row
            key={entry.normalizedTerm}
            entry={entry}
            now={now}
            onUpdated={(updated) =>
              setEntries((list) => list.map((item) => (item.normalizedTerm === updated.normalizedTerm ? updated : item)))
            }
          />
        ))}
      </tbody>
    </table>
  );
}
