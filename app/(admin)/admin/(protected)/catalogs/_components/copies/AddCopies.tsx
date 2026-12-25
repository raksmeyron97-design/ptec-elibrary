"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ListOrdered, Plus, X } from "lucide-react";
import { DEFAULT_HOLDING_LIBRARY, generateCopies, type CopyStatus, type GeneratedCopy } from "@/lib/catalog";
import { CopyField, ShelfField, StatusField } from "./fields";
import type { PendingRow, ShelfOption } from "./types";

const QUICK = [1, 3, 5, 10];

/** New copies are built up here as a batch and saved in one call. */
export default function AddCopies({
  pending,
  nextCopyNumber,
  statuses,
  locations,
  bookShelfLocation,
  busy,
  note,
  onQuickAdd,
  onAppend,
  onChange,
  onRemove,
  onDiscard,
  onSave,
}: {
  pending: PendingRow[];
  nextCopyNumber: number;
  statuses: readonly CopyStatus[];
  locations: ShelfOption[] | null;
  bookShelfLocation: string | null;
  busy: boolean;
  /** How the batch is saved: all together here, or one by one in Koha. */
  note: string;
  onQuickAdd: (count: number) => void;
  onAppend: (rows: GeneratedCopy[]) => void;
  onChange: (clientId: string, patch: Partial<GeneratedCopy>) => void;
  onRemove: (clientId: string) => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const t = useTranslations("adminCatalog.copies");
  const [series, setSeries] = useState(false);

  return (
    <section className="cat-part" aria-label={t("addCopies")}>
      <div className="cat-part-head">
        <h3>{t("addCopies")}</h3>
        <button type="button" className="adm-link" aria-expanded={series} onClick={() => setSeries(!series)}>
          <ListOrdered aria-hidden="true" />
          {series ? t("closeGenerator") : t("generateSequence")}
        </button>
      </div>
      <div className="cat-quick" role="group" aria-label={t("quickAdd")}>
        {QUICK.map((n) => (
          <button key={n} type="button" className="adm-btn" aria-label={t("quickAddN", { n })} onClick={() => onQuickAdd(n)}>
            <Plus aria-hidden="true" />
            {n}
          </button>
        ))}
      </div>

      {series && (
        <SeriesForm
          statuses={statuses}
          locations={locations}
          bookShelfLocation={bookShelfLocation}
          onAdd={(make) => {
            onAppend(make(nextCopyNumber));
            setSeries(false);
          }}
        />
      )}

      {pending.length > 0 && (
        <>
          <p className="cat-count">
            <span className="adm-word adm-word--wait">{t("pendingCount", { count: pending.length })}</span>
            <button type="button" className="adm-link" onClick={onDiscard}>{t("discard")}</button>
          </p>
          <ul className="cat-pending">
            {pending.map((row) => (
              <li key={row.clientId}>
                <div className="cat-pending-head">
                  <strong>{t("copyN", { n: String(row.copy_number) })}</strong>
                  <button
                    type="button"
                    className="adm-act adm-act--danger"
                    aria-label={t("removePending", { n: String(row.copy_number) })}
                    onClick={() => onRemove(row.clientId)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
                <div className="cat-fields">
                  <CopyField
                    label={t("field.barcode")}
                    value={row.barcode ?? ""}
                    placeholder={t("barcodePlaceholder")}
                    onChange={(v) => onChange(row.clientId, { barcode: v || null })}
                  />
                  <CopyField
                    label={t("field.accessionNo")}
                    value={row.accession_number ?? ""}
                    placeholder={t("accessionPlaceholder")}
                    onChange={(v) => onChange(row.clientId, { accession_number: v || null })}
                  />
                  <CopyField
                    label={t("field.callNumber")}
                    value={row.call_number ?? ""}
                    placeholder={t("callNumberPlaceholder")}
                    onChange={(v) => onChange(row.clientId, { call_number: v || null })}
                  />
                  <ShelfField
                    value={row.shelf_location ?? ""}
                    locations={locations}
                    placeholder={t("shelfPlaceholder")}
                    onChange={(v) => onChange(row.clientId, { shelf_location: v || null })}
                  />
                  <StatusField value={row.status} statuses={statuses} onChange={(v) => onChange(row.clientId, { status: v })} />
                  <CopyField
                    label={t("col.notes")}
                    value={row.notes ?? ""}
                    placeholder={t("optional")}
                    onChange={(v) => onChange(row.clientId, { notes: v || null })}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="cat-hint">{note}</p>
          <div className="cat-row-end">
            <button type="button" className="adm-btn" onClick={() => onQuickAdd(1)}>{t("addAnother")}</button>
            <button type="button" className="adm-btn adm-btn--main" disabled={busy} onClick={onSave}>
              {busy ? t("saving") : t("saveCount", { count: pending.length })}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Barcodes and accession numbers that follow one another. */
function SeriesForm({
  statuses,
  locations,
  bookShelfLocation,
  onAdd,
}: {
  statuses: readonly CopyStatus[];
  locations: ShelfOption[] | null;
  bookShelfLocation: string | null;
  onAdd: (make: (firstCopyNumber: number) => GeneratedCopy[]) => void;
}) {
  const t = useTranslations("adminCatalog.copies");
  const [gen, setGen] = useState({
    count: "3",
    barcodePrefix: "PTEC-",
    barcodeStart: "",
    accessionPrefix: "ACC-",
    accessionStart: "",
    callNumberBase: "",
    shelfLocation: locations ? "" : (bookShelfLocation ?? ""),
    status: "available" as CopyStatus,
    condition: "",
  });
  const set = (key: keyof typeof gen) => (value: string) => setGen({ ...gen, [key]: value });
  const start = (raw: string) => (raw.trim() === "" ? null : Number(raw));

  function add() {
    onAdd((copyNumberStart) =>
      generateCopies({
        count: Math.min(Math.max(1, Number(gen.count) || 1), 100),
        barcodePrefix: gen.barcodePrefix,
        barcodeStart: start(gen.barcodeStart),
        accessionPrefix: gen.accessionPrefix,
        accessionStart: start(gen.accessionStart),
        callNumberBase: gen.callNumberBase || null,
        shelfLocation: gen.shelfLocation || null,
        holdingLibrary: DEFAULT_HOLDING_LIBRARY,
        status: gen.status,
        condition: gen.condition || null,
        notes: null,
        copyNumberStart,
      }),
    );
  }

  return (
    <div className="cat-series adm-swap">
      <p className="cat-hint">{t("generatorHint")}</p>
      <div className="cat-fields">
        <CopyField label={t("gen.count")} type="number" min={1} max={100} value={gen.count} onChange={set("count")} />
        <CopyField label={t("gen.barcodePrefix")} value={gen.barcodePrefix} onChange={set("barcodePrefix")} placeholder={t("barcodePrefixPlaceholder")} />
        <CopyField label={t("gen.barcodeStart")} type="number" min={0} value={gen.barcodeStart} onChange={set("barcodeStart")} placeholder={t("blankNone")} />
        <CopyField label={t("gen.accessionPrefix")} value={gen.accessionPrefix} onChange={set("accessionPrefix")} placeholder={t("accessionPrefixPlaceholder")} />
        <CopyField label={t("gen.accessionStart")} type="number" min={0} value={gen.accessionStart} onChange={set("accessionStart")} placeholder={t("blankNone")} />
        <CopyField label={t("gen.baseCallNumber")} value={gen.callNumberBase} onChange={set("callNumberBase")} placeholder={t("callNumberPlaceholder")} />
        <ShelfField value={gen.shelfLocation} locations={locations} onChange={set("shelfLocation")} placeholder={bookShelfLocation ?? t("shelfPlaceholder")} />
        <StatusField value={gen.status} statuses={statuses} onChange={set("status")} />
        <CopyField label={t("field.condition")} value={gen.condition} onChange={set("condition")} placeholder={t("conditionPlaceholder")} />
      </div>
      <div className="cat-row-end">
        <button type="button" className="adm-btn" onClick={add}>{t("generatorAdd")}</button>
      </div>
    </div>
  );
}
