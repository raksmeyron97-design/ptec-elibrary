"use client";
// "Add by ISBN" — step one of adding a physical book. Looks an ISBN up and
// lets the librarian pick the edition in their hands; it saves nothing. The
// chosen candidate pre-fills the ordinary Add form, where the librarian
// reviews and saves.

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, ScanBarcode } from "lucide-react";
import { FormShell, ButtonBusy, BTN_PRIMARY, ERROR_CLASS } from "@/components/admin/kit/form";
import { lookupCatalogIsbn, type IsbnLookupResponse } from "../../isbn-actions";
import type { IsbnCandidate } from "@/lib/isbn/types";
import AddSteps from "./AddSteps";
import IsbnAnswer from "./IsbnAnswer";

export default function AddByIsbnPanel({
  input,
  onInput,
  result,
  onResult,
  onUse,
  onManual,
  notice,
  recent,
}: {
  input: string;
  onInput: (v: string) => void;
  result: IsbnLookupResponse | null;
  onResult: (r: IsbnLookupResponse | null) => void;
  onUse: (c: IsbnCandidate) => void;
  /** Leave for the blank form, optionally carrying the looked-up ISBN. */
  onManual: (isbn?: string) => void;
  /** Shown above the lookup, e.g. that new books now belong in Koha. */
  notice?: React.ReactNode;
  /** The newest records, shown until something is looked up. */
  recent?: React.ReactNode;
}) {
  const t = useTranslations("adminCatalog.isbn");
  const tf = useTranslations("adminCatalog.form");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function run(lookUpEvenIfCatalogued = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      onResult(await lookupCatalogIsbn(input, { lookUpEvenIfCatalogued }));
    } catch (e) {
      onResult({ status: "error", message: e instanceof Error ? e.message : "" });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const error =
    result?.status === "invalid" ? t(`err.${result.reason}`)
    : result?.status === "rate_limited" ? t("err.rate_limited")
    : result?.status === "error" ? t("err.failed", { message: result.message })
    : null;
  const ok = result?.status === "ok" ? result : null;

  return (
    <FormShell
      backHref="/admin/catalogs"
      backLabel={tf("backToCatalog")}
      title={tf("addBookTitle")}
      twoTone
      headerActions={<AddSteps at="isbn" />}
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <div className="ccf-find">
        {notice}
        <h2 className="ccf-find-h">
          <label htmlFor="isbn-lookup">{t("heading")}</label>
        </h2>
        <p id="isbn-lookup-hint" className="ccf-quiet">{t("lead")}</p>

        {/* A barcode scanner types the digits and presses Enter, so the form
            submit is the scan path — no scanner-specific code. */}
        <div className="ccf-scan" data-bad={error ? "" : undefined}>
          <ScanBarcode aria-hidden="true" />
          <input
            id="isbn-lookup"
            value={input}
            onChange={(e) => onInput(e.target.value)}
            inputMode="text"
            autoComplete="off"
            autoFocus
            maxLength={40}
            placeholder="978-0-13-468599-1"
            aria-invalid={result?.status === "invalid" || undefined}
            aria-describedby={error ? "isbn-lookup-error isbn-lookup-hint" : "isbn-lookup-hint"}
          />
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {busy ? <ButtonBusy label={t("finding")} /> : t("findShort")}
          </button>
        </div>
        {error && <p id="isbn-lookup-error" role="alert" className={ERROR_CLASS}>{error}</p>}

        <p className="ccf-manual">
          {t("noIsbn")}
          <button type="button" className="adm-link" onClick={() => onManual()}>
            <Pencil aria-hidden="true" />
            {t("manual")}
          </button>
        </p>

        <div aria-live="polite">
          {busy ? <p className="ccf-asking">{t("asking")}</p>
            : ok && <IsbnAnswer answer={ok} onUse={onUse} onManual={onManual} onLookUpAnyway={() => void run(true)} />}
        </div>

        {!ok && !busy && recent}
      </div>
    </FormShell>
  );
}
