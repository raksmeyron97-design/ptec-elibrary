"use client";
// Add a physical book: look it up by ISBN (the default path), or catalogue it
// by hand. Either way the record is created by the same AddBookWizard and its
// unchanged server action — Add by ISBN only decides the starting values.

import "@/app/admin-catalogform.css";
import { useState } from "react";
import { useTranslations } from "next-intl";
import AddBookWizard from "./AddBookWizard";
import AddByIsbnPanel from "./AddByIsbnPanel";
import { candidateToPrefill, type CatalogPrefill } from "@/lib/isbn/prefill";
import type { IsbnCandidate, IsbnProvider } from "@/lib/isbn/types";
import type { IsbnLookupResponse } from "../../isbn-actions";

type Chosen = { key: string; prefill: CatalogPrefill; provider: IsbnProvider | null };

const EMPTY: CatalogPrefill = {
  title: "", author: "", isbn: "", publisher: "", year: "", language: "km", keywords: [], description: "", coverImportUrl: null,
};

export default function AddCatalogRecord({ categories, followsKoha = false, writesToKoha = false, recent }: {
  categories: string[];
  /** The first Koha build has been applied: new physical books belong in Koha (docs/KOHA-SYNC.md). */
  followsKoha?: boolean;
  /** KOHA_INTEGRATION=write: saving here creates the record in Koha first (docs/KOHA-WRITES.md). */
  writesToKoha?: boolean;
  /** The newest records, for the first step. */
  recent?: React.ReactNode;
}) {
  const t = useTranslations("adminCatalog.isbn");
  const tk = useTranslations("adminCatalog.koha");
  const [view, setView] = useState<"isbn" | "form">("isbn");
  // Kept across the switch, so "Back to ISBN results" returns to the same list.
  const [input, setInput] = useState("");
  const [result, setResult] = useState<IsbnLookupResponse | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);

  const kohaNotice = followsKoha || writesToKoha ? (
    <p className="af-note af-note--wait">{writesToKoha ? tk("addNoticeWrite") : tk("addNotice")}</p>
  ) : null;

  if (view === "isbn") {
    return (
      <AddByIsbnPanel
        notice={kohaNotice}
        recent={recent}
        input={input}
        onInput={setInput}
        result={result}
        onResult={setResult}
        onUse={(c: IsbnCandidate) => {
          setChosen({ key: `${c.provider}:${c.providerRecordId}`, prefill: candidateToPrefill(c), provider: c.provider });
          setView("form");
        }}
        onManual={(isbn) => {
          setChosen(isbn ? { key: `manual:${isbn}`, prefill: { ...EMPTY, isbn }, provider: null } : null);
          setView("form");
        }}
      />
    );
  }

  return (
    <AddBookWizard
      // A new key remounts the form, so a different candidate's values apply.
      key={chosen?.key ?? "blank"}
      categories={categories}
      initial={chosen?.prefill}
      writesToKoha={writesToKoha}
      backToIsbn={{ label: result ? t("backToResults") : t("lookupByIsbn"), go: () => setView("isbn") }}
      onAnother={() => {
        setInput("");
        setResult(null);
        setChosen(null);
        setView("isbn");
      }}
      notice={
        <>
          {kohaNotice}
          {chosen?.provider && (
            <p className="af-note">
              {t("prefilledFrom", { provider: t(`provider.${chosen.provider}`), isbn: chosen.prefill.isbn })}
            </p>
          )}
        </>
      }
    />
  );
}
