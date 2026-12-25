"use client";

import { useTranslations } from "next-intl";
import type { PermLevel } from "@/lib/types/roles";
import { LEVEL_ORDER } from "@/lib/admin/roles-shared";
import { LEVEL_ICON } from "./icons";

const LEVEL_CLASS: Record<PermLevel, string> = {
  write: "adm-word adm-word--ok",
  read: "adm-word adm-word--go",
  none: "ppl-quiet",
};

/** A level as a coloured word. */
export function PermWord({ level }: { level: PermLevel }) {
  const t = useTranslations("adminRoles.levels");
  return (
    <span className={LEVEL_CLASS[level]} title={t(`${level}Description`)}>
      {t(`${level}Short`)}
    </span>
  );
}

/** The three columns of a row that is only shown: a mark under its level. */
export function PermMarks({ level }: { level: PermLevel }) {
  const t = useTranslations("adminRoles.levels");
  return (
    <span className="role-levels">
      <span className="sr-only">{t(level)}</span>
      {LEVEL_ORDER.map((column) => {
        const Icon = LEVEL_ICON[column];
        return (
          <span key={column} aria-hidden="true" data-level={column}>
            {column === level && <Icon />}
          </span>
        );
      })}
    </span>
  );
}

/**
 * The same three columns as a choice: None, Read, Full. A radiogroup, so the
 * keyboard and a screen reader can use it, with the arrow keys moving between
 * the levels.
 */
export function PermChoice({
  value,
  onChange,
  dirty,
  ariaLabel,
}: {
  value: PermLevel;
  onChange: (level: PermLevel) => void;
  dirty?: boolean;
  ariaLabel: string;
}) {
  const t = useTranslations("adminRoles.levels");

  function onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = (LEVEL_ORDER.indexOf(value) + step + LEVEL_ORDER.length) % LEVEL_ORDER.length;
    onChange(LEVEL_ORDER[at]);
    e.currentTarget.querySelectorAll<HTMLElement>("button")[at]?.focus();
  }

  return (
    <span
      role="radiogroup"
      aria-label={ariaLabel}
      className="role-levels"
      data-dirty={dirty || undefined}
      onKeyDown={onKeyDown}
    >
      {LEVEL_ORDER.map((level) => {
        const Icon = LEVEL_ICON[level];
        const selected = value === level;
        return (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            aria-label={t(level)}
            title={t(`${level}Description`)}
            data-level={level}
            onClick={() => onChange(level)}
          >
            {selected ? <Icon aria-hidden="true" /> : <i aria-hidden="true" />}
          </button>
        );
      })}
    </span>
  );
}
