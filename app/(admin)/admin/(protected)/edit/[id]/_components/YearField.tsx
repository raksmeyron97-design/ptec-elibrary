"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/admin/kit/form";
import type { Initial } from "./types";

/**
 * The publication year, and whether it is real.
 *
 * A year equal to the one the record was created in is what an import wrote
 * for a blank year, so the book page hides it and cites "(n.d.)" until a
 * librarian confirms it (0196, lib/seo/dates.ts). Changing the year is itself
 * an answer, so it ticks the box; only an untouched stored year asks.
 */
export default function YearField({
  initial,
  disabled,
}: {
  initial: Pick<Initial, "year" | "yearConfirmed" | "createdYear">;
  disabled: boolean;
}) {
  const t = useTranslations("adminEbooks.edit.details");
  const stored = initial.year ? String(initial.year) : "";
  const [year, setYear] = useState(stored);
  const [confirmed, setConfirmed] = useState(initial.yearConfirmed);
  const asks = initial.createdYear !== null && year.trim() === String(initial.createdYear);

  return (
    <div>
      <Field label={t("year")} hint={year.trim() ? undefined : t("yearBlankHint")}>
        {(p) => (
          <input
            {...p}
            name="year"
            type="number"
            min="1900"
            max="2099"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setConfirmed(e.target.value.trim() === stored ? initial.yearConfirmed : true);
            }}
            disabled={disabled}
          />
        )}
      </Field>
      {asks ? (
        <>
          <label className="mt-2 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="yearConfirmed"
              value="1"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={disabled}
              className="mt-0.5 h-4 w-4 flex-none"
            />
            <span>{t("yearConfirm", { year })}</span>
          </label>
          {!confirmed && <p className="af-note af-note--wait mt-2">{t("yearUnconfirmed")}</p>}
        </>
      ) : (
        /* Any other year is trusted as it stands; keep what was answered. */
        confirmed && <input type="hidden" name="yearConfirmed" value="1" disabled={disabled} />
      )}
    </div>
  );
}
