"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  actOnSearchTerm,
  addCuratedSearchResult,
  addSearchSynonym,
  createAcquisitionRequest,
  searchRecordsToPin,
  type PinnableRecord,
  type TermActionKind,
} from "@/app/actions/search-insights";
import DashCover from "@/components/admin/dashboard/DashCover";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { SearchField, useToast } from "@/components/admin/kit";
import { HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import StorageDialogShell from "@/components/admin/storage/StorageDialogShell";
import { ARTICLES_BASE_PATH, LEGACY_PUBLICATIONS_PATH } from "@/lib/journals/urls";

export type FixTarget = {
  term: string;
  /** The key answers are saved under; the term itself when not known. */
  normalizedTerm?: string;
  count: number;
  /** A spelling from the catalogue that is close to the term. */
  suggestion?: string;
};

const WAYS = ["curated", "synonym", "acquisition"] as const;

function typeOf(url: string) {
  if (url.startsWith("/books/")) return "book" as const;
  if (url.startsWith("/theses/")) return "thesis" as const;
  // An article URL is /journals/articles/<slug> since 0148; a curated URL
  // pasted in the retired shape 301s there.
  if (url.startsWith(`${ARTICLES_BASE_PATH}/`) || url.startsWith(`${LEGACY_PUBLICATIONS_PATH}/`)) return "publication" as const;
  return "page" as const;
}

/** Settles one search that found nothing: show a record for it, search for
 *  another word instead, or ask to buy the book. */
export default function FixDialog({
  target,
  open,
  onClose,
  onDone,
}: {
  target: FixTarget;
  open: boolean;
  onClose: () => void;
  onDone?: (kind: TermActionKind, note: string | null) => void;
}) {
  const t = useTranslations("adminSearchInsights.zero");
  const locale = useLocale();
  const toast = useToast();
  const key = target.normalizedTerm ?? target.term;
  const [busy, setBusy] = useState(false);
  const [way, setWay] = useState<(typeof WAYS)[number]>("curated");
  const [needle, setNeedle] = useState(target.suggestion ?? target.term);
  const [records, setRecords] = useState<PinnableRecord[] | null>(null);
  const [pick, setPick] = useState({ url: "", title: "" });
  const [synonyms, setSynonyms] = useState(target.suggestion ?? "");

  useEffect(() => {
    if (!open || way !== "curated") return;
    let stale = false;
    const timer = setTimeout(async () => {
      const found = await searchRecordsToPin(needle).catch(() => []);
      if (!stale) setRecords(found);
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, way, needle]);

  async function run(work: () => Promise<{ success: true } | { error: string }>, kind: TermActionKind, note: string | null = null) {
    setBusy(true);
    try {
      const result = await work();
      if ("error" in result) {
        toast.error(result.error || t("toasts.failed"));
        return;
      }
      toast.success(t(`toasts.${kind === "redirect" ? "reviewed" : kind}`));
      onDone?.(kind, note);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  const url = pick.url.trim();
  const ready = way === "curated" ? url !== "" && pick.title.trim() !== "" : way === "synonym" ? synonyms.trim() !== "" : true;
  const save = () => {
    if (way === "curated") void run(() => addCuratedSearchResult(key, { type: typeOf(url), url, title: pick.title }), "curated", `→ ${url}`);
    else if (way === "synonym") void run(() => addSearchSynonym(key, synonyms.split(",")), "synonym", `→ ${synonyms}`);
    else void run(() => createAcquisitionRequest(target.term, key), "acquisition", "Book request created");
  };

  return (
    <StorageDialogShell
      open={open}
      size="l"
      busy={busy}
      title={target.term}
      note={t("fixNote", { count: numberFormat(locale).format(target.count) })}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="adm-link" disabled={busy} onClick={() => run(() => actOnSearchTerm(key, "reviewed"), "reviewed")}>
            {t("actions.reviewed")}
          </button>
          <button type="button" className="adm-link" disabled={busy} onClick={() => run(() => actOnSearchTerm(key, "ignored", "spam/bot"), "ignored", "spam/bot")}>
            {t("actions.spam")}
          </button>
          <button type="submit" form="ains-fix" className="adm-btn adm-btn--main" disabled={busy || !ready}>
            {t(`way.${way}Save`)}
          </button>
        </>
      }
    >
      <form
        id="ains-fix"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) save();
        }}
      >
        <div className="ains-ways" role="group" aria-label={t("way.label")}>
          {WAYS.map((value) => (
            <button key={value} type="button" aria-pressed={way === value} onClick={() => setWay(value)}>
              {t(`way.${value}`)}
            </button>
          ))}
        </div>
        <div className="ains-way">
          {way === "curated" && (
            <>
              <SearchField value={needle} onChange={setNeedle} placeholder={t("way.search")} />
              {records?.length === 0 ? (
                <p className="ains-none">{t("way.none")}</p>
              ) : (
                <ul className="ains-picks" aria-busy={records === null}>
                  {records?.map((record) => (
                    <li key={record.url}>
                      <label>
                        <input
                          type="radio"
                          name="record"
                          checked={pick.url === record.url}
                          onChange={() => setPick({ url: record.url, title: record.title })}
                        />
                        <DashCover coverUrl={record.coverUrl} seed={record.url} />
                        <span className="min-w-0 font-bold" dir="auto">
                          {record.title}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <details className="ains-other">
                <summary>{t("way.other")}</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={LABEL_CLASS}>{t("curatedPanel.titlePlaceholder")}</span>
                    <input className={INPUT_CLASS} dir="auto" value={pick.title} onChange={(e) => setPick({ ...pick, title: e.target.value })} />
                  </label>
                  <label className="block">
                    <span className={LABEL_CLASS}>{t("way.address")}</span>
                    <input
                      className={INPUT_CLASS}
                      value={pick.url}
                      placeholder={t("curatedPanel.urlPlaceholder")}
                      onChange={(e) => setPick({ ...pick, url: e.target.value })}
                    />
                  </label>
                </div>
              </details>
            </>
          )}
          {way === "synonym" && (
            <label className="block">
              <span className={LABEL_CLASS}>{t("way.instead")}</span>
              <input
                className={INPUT_CLASS}
                dir="auto"
                value={synonyms}
                onChange={(e) => setSynonyms(e.target.value)}
                placeholder={t("synonymPanel.placeholder")}
              />
              <span className={`${HINT_CLASS} block`}>{t("synonymPanel.note", { term: target.term })}</span>
            </label>
          )}
          {way === "acquisition" && <p>{t("way.buyNote", { term: target.term })}</p>}
        </div>
      </form>
    </StorageDialogShell>
  );
}
