"use client";
// Step 2 — map CSV columns to catalog fields.
//
// Auto-mapping already ran when the source was parsed (exact names, known
// aliases, conservative fuzzy matches). This step shows every source column
// with sample values so low-confidence matches get human eyes before any
// validation happens. Two columns can never target the same destination —
// the reducer unmaps the previous holder.

import type { Dispatch } from "react";
import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { IMPORT_FIELDS, REQUIRED_FIELDS, missingRequiredFields, type BookImportField } from "@/lib/catalog-import";
import Picker from "../_components/Picker";
import type { WizardAction, WizardState } from "./wizard-state";

const required = (field: string) => (REQUIRED_FIELDS as string[]).includes(field);

export default function StepMapping({ state, dispatch }: { state: WizardState; dispatch: Dispatch<WizardAction> }) {
  const t = useTranslations("adminCatalog.import.mapping");
  const tf = useTranslations("adminCatalog.import.fields");
  const nf = numberFormat(useLocale());
  const missing = missingRequiredFields(state.mappings);
  const mapped = state.mappings.filter((m) => m.destination !== "ignore").length;
  const options = [
    { value: "ignore", label: t("ignoreColumn") },
    ...IMPORT_FIELDS.map((f) => ({ value: f, label: required(f) ? `${tf(f)} *` : tf(f) })),
  ];

  return (
    <>
      <p>{t.rich("mappedOf", { b: (c) => <b>{c}</b>, mapped: nf.format(mapped), total: nf.format(state.mappings.length) })}</p>
      <p role="status" className={`cat-message adm-word ${missing.length ? "adm-word--bad" : "adm-word--ok"}`}>
        {missing.length > 0 ? t("mapRequired", { fields: missing.map((f) => tf(f)).join(", ") }) : t("allMapped")}
      </p>
      {state.validationError && (
        <p role="alert" className="cat-message adm-word adm-word--bad">
          {t("validationFailed")}: {state.validationError}
        </p>
      )}

      <table className="adm-table cat-mapping">
        <caption className="sr-only">{t("caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("col.csvColumn")}</th>
            <th scope="col">{t("col.mapsTo")}</th>
            <th scope="col">{t("col.status")}</th>
          </tr>
        </thead>
        <tbody>
          {state.mappings.map((m) => {
            const status =
              m.destination === "ignore" ? "ignored" : m.manuallyChanged ? "manual" : m.confidence >= 0.9 ? "matched" : "checkMatch";
            return (
              <tr key={m.sourceIndex}>
                <td>
                  <b className="cat-code">{m.sourceHeader}</b>
                  <span className="adm-meta cat-block cat-code">{m.sampleValues.filter(Boolean).slice(0, 2).join(" / ") || t("empty")}</span>
                </td>
                <td>
                  <Picker
                    name={`map-${m.sourceIndex}`}
                    label={t("destinationAria", { column: m.sourceHeader })}
                    value={m.destination}
                    options={options}
                    onChange={(v) =>
                      dispatch({ type: "SET_MAPPING", sourceIndex: m.sourceIndex, destination: (v || "ignore") as BookImportField | "ignore" })
                    }
                  />
                </td>
                <td>
                  <span className={`adm-word ${status === "checkMatch" ? "adm-word--wait" : status === "ignored" ? "adm-meta" : "adm-word--ok"}`}>
                    {t(`statusLabel.${status}`)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="cat-hint">{t("footnote")}</p>
    </>
  );
}
