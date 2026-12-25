"use client";

// Form fields of the System Settings workspace. All inputs are controlled;
// validation errors arrive as dot-paths from lib/system-settings/schemas.ts
// and show beside their field.

import { useTranslations } from "next-intl";
import { Field, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import type { FieldError } from "@/lib/system-settings/types";
import { sayingKey } from "./texts";

export type FormProps<D> = {
  doc: D;
  onChange: (doc: D) => void;
  errors: FieldError[];
  disabled: boolean;
};

/** The error at a path, in the reader's language. */
export function useErrorAt(errors: FieldError[]) {
  const t = useTranslations("adminSystemSettings.errors");
  return (path: string): string | undefined => {
    const message = errors.find((e) => e.path === path)?.message;
    const key = message && sayingKey(message);
    return key ? t(key as never) : message;
  };
}

/** One group of a section: a heading, a line about it, the fields. */
export function Group({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="asys-group">
      <div className="ains-head">
        <h3 className="ains-h">{title}</h3>
        {action}
        {hint && <p className="ains-sub">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  required = false,
  disabled,
  lang,
  placeholder,
  maxLength,
  type = "text",
  rows,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  /** What to type and where it shows on the site. */
  hint?: React.ReactNode;
  required?: boolean;
  disabled: boolean;
  lang?: "km" | "en";
  placeholder?: string;
  maxLength?: number;
  type?: "text" | "email" | "url" | "tel" | "date" | "time";
  /** More than one line. */
  rows?: number;
}) {
  const near = maxLength != null && value.length > maxLength * 0.8;
  return (
    <Field
      label={label}
      htmlFor={id}
      hint={hint}
      error={error}
      required={required}
      labelSuffix={
        near && (
          <span className="adm-meta tabular-nums">
            {value.length}/{maxLength}
          </span>
        )
      }
    >
      {(p) => {
        const common = { ...p, value, disabled, lang, placeholder, maxLength };
        return rows ? (
          <textarea {...common} rows={rows} className={`${p.className} ${TEXTAREA_CLASS}`} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input {...common} type={type} onChange={(e) => onChange(e.target.value)} />
        );
      }}
    </Field>
  );
}

/** The same text in English and Khmer, side by side once there is room. */
export function LocalizedFields({
  label,
  value,
  onChange,
  errors,
  path,
  requiredKm = true,
  disabled,
  maxLength,
  rows,
  hint,
}: {
  label: string;
  value: { en: string; km: string };
  onChange: (v: { en: string; km: string }) => void;
  errors: FieldError[];
  path: string;
  requiredKm?: boolean;
  disabled: boolean;
  maxLength?: number;
  rows?: number;
  hint?: React.ReactNode;
}) {
  const t = useTranslations("adminSystemSettings.lang");
  const errorAt = useErrorAt(errors);
  return (
    <div>
      <div className="af-pair">
        {(["en", "km"] as const).map((lang) => (
          <TextField
            key={lang}
            label={`${label} (${t(lang)})`}
            lang={lang}
            value={value[lang]}
            onChange={(text) => onChange({ ...value, [lang]: text })}
            error={errorAt(`${path}.${lang}`)}
            required={lang === "en" || requiredKm}
            disabled={disabled}
            maxLength={maxLength}
            rows={rows}
          />
        ))}
      </div>
      {hint && <p className="adm-meta mt-1">{hint}</p>}
    </div>
  );
}
