"use client";

import { useLocale, useTranslations } from "next-intl";
import { CalendarPlus, Copy, Plus, Trash2 } from "lucide-react";
import { ERROR_CLASS, INPUT_CLASS } from "@/components/admin/kit/form";
import { dayName } from "@/lib/system-settings/hours";
import type { HoursClosure, HoursInterval, HoursSettings } from "@/lib/system-settings/types";
import { Group, LocalizedFields, TextField, useErrorAt, type FormProps } from "../fields";

/** Monday first, the way the plan is told. */
const DAYS = [1, 2, 3, 4, 5, 6, 0];

export default function HoursForm({ doc, onChange, errors, disabled }: FormProps<HoursSettings>) {
  const t = useTranslations("adminSystemSettings");
  const locale = useLocale() === "km" ? "km" : "en";
  const errorAt = useErrorAt(errors);
  const hoursOf = (day: number) => doc.weekly[String(day)] ?? [];
  const setDays = (days: Record<string, HoursInterval[]>) => onChange({ ...doc, weekly: { ...doc.weekly, ...days } });
  const setClosure = (at: number, next: Partial<HoursClosure>) =>
    onChange({ ...doc, closures: doc.closures.map((c, i) => (i === at ? { ...c, ...next } : c)) });

  return (
    <>
      <Group
        title={t("groups.week")}
        action={
          <button
            type="button"
            className="adm-link"
            disabled={disabled || hoursOf(1).length === 0}
            onClick={() => setDays(Object.fromEntries([2, 3, 4, 5].map((day) => [day, hoursOf(1).map((h) => ({ ...h }))])))}
          >
            <Copy aria-hidden="true" />
            {t("hours.copyMonday")}
          </button>
        }
      >
        <ul className="asys-week">
          {DAYS.map((day) => {
            const name = dayName(locale, day);
            const hours = hoursOf(day);
            const change = (at: number, next: Partial<HoursInterval>) => setDays({ [day]: hours.map((h, i) => (i === at ? { ...h, ...next } : h)) });
            const problems = [errorAt(`weekly.${day}`), ...hours.flatMap((_, i) => [errorAt(`weekly.${day}.${i}.open`), errorAt(`weekly.${day}.${i}.close`)])].filter(Boolean);
            return (
              <li key={day}>
                <b>{name}</b>
                <div className="asys-day">
                  {hours.length === 0 && <span className="adm-meta">{t("hours.closed")}</span>}
                  {hours.map((h, i) => (
                    <div key={i} className="asys-times">
                      {(["open", "close"] as const).map((end) => (
                        <input
                          key={end}
                          type="time"
                          className={INPUT_CLASS}
                          value={h[end]}
                          disabled={disabled}
                          aria-label={t(end === "open" ? "hours.opens" : "hours.closes", { day: name })}
                          aria-invalid={errorAt(`weekly.${day}.${i}.${end}`) ? true : undefined}
                          onChange={(e) => change(i, { [end]: e.target.value })}
                        />
                      ))}
                      <button
                        type="button"
                        className="adm-act adm-act--danger"
                        disabled={disabled}
                        aria-label={t("hours.remove", { day: name })}
                        title={t("hours.remove", { day: name })}
                        onClick={() => setDays({ [day]: hours.filter((_, j) => j !== i) })}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {problems.map((text) => (
                    <p key={text} role="alert" className={ERROR_CLASS}>
                      {text}
                    </p>
                  ))}
                </div>
                <button
                  type="button"
                  className="adm-act"
                  disabled={disabled}
                  aria-label={t("hours.add", { day: name })}
                  title={t("hours.add", { day: name })}
                  onClick={() => setDays({ [day]: [...hours, { open: "07:00", close: "17:00" }] })}
                >
                  <Plus aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        {errorAt("weekly") && (
          <p role="alert" className={ERROR_CLASS}>
            {errorAt("weekly")}
          </p>
        )}
      </Group>

      <Group title={t("fields.closures")} hint={t("hints.closures")}>
        {doc.closures.length === 0 && <p className="adm-meta">{t("closures.none")}</p>}
        {doc.closures.map((closure, i) => (
          <fieldset key={i} className="asys-closure" disabled={disabled}>
            <legend className="sr-only">{t("closures.number", { n: i + 1 })}</legend>
            <TextField label={t("closures.from")} type="date" value={closure.from} onChange={(from) => setClosure(i, closure.to ? { from } : { from, to: from })} error={errorAt(`closures.${i}.from`)} required disabled={disabled} />
            <TextField label={t("closures.to")} type="date" value={closure.to} onChange={(to) => setClosure(i, { to })} error={errorAt(`closures.${i}.to`)} required disabled={disabled} />
            <button
              type="button"
              className="adm-act adm-act--danger"
              aria-label={t("closures.remove", { n: i + 1 })}
              title={t("closures.remove", { n: i + 1 })}
              onClick={() => onChange({ ...doc, closures: doc.closures.filter((_, j) => j !== i) })}
            >
              <Trash2 aria-hidden="true" />
            </button>
            <div className="asys-reason">
              <LocalizedFields label={t("closures.reason")} value={closure.reason} onChange={(reason) => setClosure(i, { reason })} errors={errors} path={`closures.${i}.reason`} disabled={disabled} maxLength={200} />
            </div>
          </fieldset>
        ))}
        {errorAt("closures") && (
          <p role="alert" className={ERROR_CLASS}>
            {errorAt("closures")}
          </p>
        )}
        <button
          type="button"
          className="adm-btn"
          disabled={disabled}
          onClick={() => onChange({ ...doc, closures: [...doc.closures, { from: "", to: "", reason: { en: "", km: "" } }] })}
        >
          <CalendarPlus aria-hidden="true" />
          {t("closures.add")}
        </button>
      </Group>
    </>
  );
}
