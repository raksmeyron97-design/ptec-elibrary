"use client";

// Small pieces the tabs of the article editor share.

import { useId } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp } from "lucide-react";

import { Field, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import { TABLE_LIMITS, type TableProblem } from "@/lib/publications/tables";
import { MUTED, SECONDARY, SECTION_TITLE } from "../../../journals/_components/styles";

/** A square button that holds one icon. Always give it an aria-label. */
export const ICON_BUTTON = SECONDARY.replace("px-5", "w-12 shrink-0 px-0 sm:w-11");

/** Text a phone does not zoom into when it takes the focus. */
export const PHONE_TEXT = "max-sm:text-base";

/**
 * Keeps typing in here from marking the article as changed. For search
 * fields, and for editors that report their own changes.
 */
export function Quiet({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={className} onChange={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** A full-width part of a tab: its name and hint, its buttons on the right. */
export function PartHead({
  id,
  title,
  hint,
  children,
}: {
  /** Focus target for a link that sends the librarian here. */
  id?: string;
  title: string;
  hint: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <h2 id={id} tabIndex={id ? -1 : undefined} className={`${SECTION_TITLE} outline-none`}>
          {title}
        </h2>
        <p className={`mt-1 ${MUTED}`}>{hint}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2.5">{children}</div>}
    </div>
  );
}

/** Swap an item with its neighbour, or null when there is none. */
export function moved<T>(list: readonly T[], index: number, by: -1 | 1): T[] | null {
  const target = index + by;
  if (target < 0 || target >= list.length) return null;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Up and down buttons. Focus follows the item, to the other button once it reaches an end. */
export function MoveButtons({
  id,
  index,
  count,
  labels,
  disabled,
  onMove,
}: {
  id: string;
  index: number;
  count: number;
  labels: { up: string; down: string };
  disabled?: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const press = (by: -1 | 1) => {
    onMove(by);
    requestAnimationFrame(() => {
      const [same, other] = by === -1 ? ["up", "down"] : ["down", "up"];
      const button = document.getElementById(`${id}-${same}`) as HTMLButtonElement | null;
      (button?.disabled ? document.getElementById(`${id}-${other}`) : button)?.focus();
    });
  };
  return (
    <>
      <button type="button" id={`${id}-up`} className={ICON_BUTTON} aria-label={labels.up} disabled={disabled || index === 0} onClick={() => press(-1)}>
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </button>
      <button type="button" id={`${id}-down`} className={ICON_BUTTON} aria-label={labels.down} disabled={disabled || index === count - 1} onClick={() => press(1)}>
        <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </button>
    </>
  );
}

/** What `Field` needs to name one of an English and Khmer pair. */
export function useLanguageLabel() {
  const tj = useTranslations("adminJournals");
  return (lang: "en" | "km", label: string) => ({
    label: (
      <>
        {label}
        <span className="sr-only" lang={lang}>
          {" "}
          ({lang === "en" ? tj("english") : tj("khmer")})
        </span>
      </>
    ),
    labelSuffix: (
      <span className="text-[13px] text-text-muted" lang={lang} aria-hidden="true">
        {lang === "en" ? tj("english") : tj("khmer")}
      </span>
    ),
  });
}

/** One text field whose value the parent holds. */
export function TextField({
  label,
  value,
  onChange,
  id,
  lang,
  rows,
  hint,
  error,
  placeholder,
  maxLength,
  type = "text",
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** Marks the field as one of an English and Khmer pair. */
  lang?: "en" | "km";
  /** More than one line. */
  rows?: number;
  hint?: React.ReactNode;
  error?: string;
  placeholder?: string;
  maxLength?: number;
  type?: "text" | "url" | "email";
  disabled?: boolean;
  className?: string;
}) {
  const languageLabel = useLanguageLabel();
  return (
    <Field {...(lang ? languageLabel(lang, label) : { label })} htmlFor={id} hint={hint} error={error} className={className}>
      {(p) => {
        const shared = {
          ...p,
          lang,
          value,
          placeholder,
          maxLength,
          disabled,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
        };
        return rows ? (
          <textarea {...shared} rows={rows} className={`${TEXTAREA_CLASS} ${PHONE_TEXT} [&:lang(km)]:leading-[1.75]`} />
        ) : (
          <input
            {...shared}
            type={type}
            className={`${p.className} ${PHONE_TEXT}`}
            // Enter would save the whole article.
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        );
      }}
    </Field>
  );
}

/** A button that opens the file window. What was picked goes to `onFiles`; the form hears nothing of it. */
export function FileButton({
  id,
  accept,
  multiple,
  disabled,
  describedBy,
  onFiles,
  children,
}: {
  id?: string;
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  describedBy?: string;
  onFiles: (files: File[]) => void;
  children: React.ReactNode;
}) {
  const ownId = useId();
  const inputId = id ?? ownId;
  return (
    // The input is out of sight, so the shell shows where the keyboard is.
    <span className="focus-shell relative inline-flex rounded-lg">
      <label htmlFor={inputId} className={`${SECONDARY} cursor-pointer ${disabled ? "pointer-events-none opacity-60" : ""}`}>
        {children}
      </label>
      <input
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-describedby={describedBy}
        className="sr-only"
        onChange={(e) => {
          e.stopPropagation();
          const files = Array.from(e.target.files ?? []);
          // Emptied, so the same file can be picked again.
          e.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </span>
  );
}

/** Why a table cannot be saved, in words. */
export function useTableProblem() {
  const t = useTranslations("adminArticles.form.media.problem");
  return (problem: TableProblem) =>
    t(problem, {
      tables: TABLE_LIMITS.tables,
      columns: TABLE_LIMITS.columns,
      rows: TABLE_LIMITS.rows,
      cell: TABLE_LIMITS.cellChars,
      total: TABLE_LIMITS.totalChars,
    });
}
