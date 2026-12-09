// components/about/primitives.tsx
//
// The small, shared building blocks of the About pages. Every one is a SERVER
// component — none holds state, so none costs a hydration bundle. The
// interactive pieces live in their own "use client" files (OnThisPage,
// LibraryOpenStatus, PrintPageAction).
//
// The visual language these encode, so the seven pages cannot drift apart:
//
//   • ONE background. Sections are separated by hairlines (`border-divider`),
//     never by cards, tinted panels or shadows.
//   • Navy for titles, section headings and item names; gold
//     (`GOLD`: `text-accent-text`, which passes on white, switched to the
//     brighter `--ptec-accent` in dark mode, where `accent-text` is a pale
//     cream that no longer reads as gold) for the key word of a page title,
//     item numbers and small role labels. The 24×2px gold rule
//     before an eyebrow is the only decorative shape.
//   • Bilingual titles are STACKED, never concatenated on one line. Each run
//     carries its own `lang`, so Khmer gets Hanuman and Khmer leading.
//   • No `uppercase tracking-*` labels anywhere: uppercase does nothing for
//     Khmer and the tracking breaks its clusters.

import type { ReactNode } from "react";
import type { AboutLocale } from "@/lib/about/format";
import { localized } from "@/lib/about/format";
import type { LocalizedText } from "@/lib/about/types";

/* ────────────────────────────────────────────────────────────────────────────
   Bilingual text
   ──────────────────────────────────────────────────────────────────────────── */

/**
 * Renders a source string in the active locale, with the correct `lang`
 * attribute for whichever language it actually resolved to. Returns null
 * (renders nothing) when the source has neither language — the caller's
 * empty state takes over instead of an empty element.
 */
export function LanguageAwareText({
  value,
  locale,
  as: Tag = "span",
  className,
}: {
  value: LocalizedText | null | undefined;
  locale: AboutLocale;
  as?: "span" | "p" | "div" | "li" | "dd" | "dt" | "h3";
  className?: string;
}) {
  const resolved = localized(value, locale);
  if (!resolved) return null;
  return (
    <Tag lang={resolved.lang} className={className}>
      {resolved.text}
    </Tag>
  );
}

/**
 * The OTHER language's copy of a bilingual value, for the quiet second line
 * under a name or title. Null when the source has no text in that language or
 * when it is identical to the lead (a Latin name with no Khmer spelling).
 */
export function secondaryText(
  value: LocalizedText,
  locale: AboutLocale,
): { text: string; lang: AboutLocale } | null {
  const lead = localized(value, locale);
  if (!lead) return null;
  const otherLang: AboutLocale = lead.lang === "km" ? "en" : "km";
  const raw = (otherLang === "km" ? value.km : value.en)?.trim() ?? "";
  return raw && raw !== lead.text ? { text: raw, lang: otherLang } : null;
}

/**
 * Gold TEXT. Light mode needs `accent-text` (the raw accent is ~2:1 on
 * white); dark mode's `accent-text` is near-white cream, so the gold would
 * vanish beside the light-blue brand — there the raw accent is ≥ 10:1.
 */
export const GOLD = "text-accent-text dark:text-accent";

/**
 * The gold key word of a title. Pages build titles with
 * `t.rich("titleRich", { accent })`, so WHICH word is gold is decided by the
 * message catalogue in each language — never by slicing a string.
 */
export function Accent({ children }: { children: ReactNode }) {
  return <span className={GOLD}>{children}</span>;
}

/**
 * A sentence with one phrase in gold, for statements stored as DATA (a goal,
 * the vision) rather than as a message with an `<accent>` tag. A phrase that
 * no longer occurs in the text highlights nothing, never a wrong word.
 */
export function EmphasisedText({ text, emphasis }: { text: string; emphasis?: string | null }) {
  const at = emphasis ? text.indexOf(emphasis) : -1;
  if (!emphasis || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <Accent>{emphasis}</Accent>
      {text.slice(at + emphasis.length)}
    </>
  );
}

/** The `accent` tag handler for `t.rich(...)`. */
export const accent = (chunks: ReactNode) => <Accent>{chunks}</Accent>;

/* ────────────────────────────────────────────────────────────────────────────
   Eyebrow
   ──────────────────────────────────────────────────────────────────────────── */

/** The 24×2px gold rule plus a short brand label. */
export function Eyebrow({
  children,
  className = "",
  tone = "brand",
  as: Tag = "p",
  id,
}: {
  children: ReactNode;
  className?: string;
  /** `onDark` for the navy Press band on /about. */
  tone?: "brand" | "onDark";
  /** A heading where the label IS the heading (/about's "Our vision"). */
  as?: "p" | "h2" | "h3";
  id?: string;
}) {
  return (
    <Tag
      id={id}
      className={`about-wrap flex items-center gap-2.5 text-[13px] font-semibold ${
        tone === "onDark" ? "text-white" : "text-brand"
      } ${className}`}
    >
      <span aria-hidden="true" className="h-0.5 w-5 shrink-0 bg-accent lg:w-6" />
      {children}
    </Tag>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Sections
   ──────────────────────────────────────────────────────────────────────────── */

/**
 * A titled region of a sub-page. Always a real <section> named by its <h2>, so
 * a screen-reader user gets a list of the page's regions. Consecutive sections
 * are divided by a hairline — the first one in a page's content column is not,
 * because the shell already draws the rule above it.
 *
 * `id` is also the "On this page" anchor, so the rail and the section cannot
 * disagree about where a link goes.
 */
export function AboutSection({
  id,
  title,
  description,
  children,
  className = "",
  action,
  ...data
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** A small control beside the heading (a print link, a count). */
  action?: ReactNode;
  /** `data-*` hooks for tests and print rules. */
  [dataAttribute: `data-${string}`]: string | undefined;
}) {
  const headingId = `${id}-heading`;
  return (
    <section
      {...data}
      id={id}
      aria-labelledby={headingId}
      className={`about-section scroll-mt-28 lg:scroll-mt-6 ${className}`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2
          id={headingId}
          className="about-title about-wrap min-w-0 font-record text-[23px] font-semibold leading-[1.25] text-brand lg:text-[28px]"
        >
          {title}
        </h2>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {description ? (
        <p className="about-copy about-measure mt-1.5 text-[14px] text-text-muted lg:text-[15px]">
          {description}
        </p>
      ) : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** A heading inside a section: item names, sub-groups. Navy, 16–17px. */
export function SubHeading({
  children,
  as: Tag = "h3",
  className = "",
  lang,
  id,
}: {
  children: ReactNode;
  as?: "h3" | "h4" | "p";
  className?: string;
  lang?: string;
  id?: string;
}) {
  return (
    <Tag
      id={id}
      lang={lang}
      className={`about-title about-wrap text-[16px] font-semibold leading-[1.5] text-brand lg:text-[17px] ${className}`}
    >
      {children}
    </Tag>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Figures
   ──────────────────────────────────────────────────────────────────────────── */

export type StatItem = {
  key: string;
  /** Null renders `fallback` (default "—"): the honest state for a figure the
   *  library has not supplied — never "0". */
  value: string | null;
  label: string;
  hint?: string | null;
};

/**
 * A row of serif navy figures separated by vertical hairlines. Two columns
 * below `sm`, one row from `lg`. The number is plain text — never an animated
 * count-up, which delays the real value and reads as a changing string.
 */
export function StatRow({
  items,
  fallback = "—",
  className = "",
  tone = "brand",
}: {
  items: StatItem[];
  fallback?: string;
  className?: string;
  tone?: "brand" | "onDark";
}) {
  const cols =
    items.length >= 4 ? "lg:grid-cols-4" : items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2";
  return (
    <dl className={`grid grid-cols-2 gap-y-6 ${cols} ${className}`}>
      {items.map((item, index) => {
        const hasValue = item.value !== null && item.value !== "";
        // Vertical hairlines between neighbours on the same row: the second
        // of each pair below `lg`, every item but the first from `lg`.
        const rule = [
          index % 2 === 1 ? "border-l pl-5" : "",
          index > 0 ? "lg:border-l lg:pl-7" : "",
        ].join(" ");
        return (
          <div
            key={item.key}
            className={`flex min-w-0 flex-col pr-3 ${tone === "onDark" ? "border-white/20" : "border-divider"} ${rule}`}
          >
            <dt
              className={`about-wrap order-2 mt-1.5 text-[14px] font-medium ${
                tone === "onDark" ? "text-white/85" : "text-text-body"
              }`}
            >
              {item.label}
            </dt>
            <dd
              className={`order-1 font-record text-[34px] font-semibold leading-none tabular-nums lg:text-[40px] ${
                hasValue ? (tone === "onDark" ? "text-accent" : "text-brand") : "text-text-muted"
              }`}
            >
              {hasValue ? item.value : fallback}
            </dd>
            {item.hint && (
              <dd
                className={`about-wrap order-3 mt-0.5 text-[13px] ${
                  tone === "onDark" ? "text-white/70" : "text-text-muted"
                }`}
              >
                {item.hint}
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Definition lists and tables
   ──────────────────────────────────────────────────────────────────────────── */

export type Fact = { key: string; label: string; value: ReactNode; lang?: string };

/**
 * Label / value rows between hairlines — address, phone, hours. One level of
 * <div> per pair, which is the only grouping a <dl> allows (axe
 * definition-list / dlitem).
 */
export function FactList({ facts, className = "" }: { facts: Fact[]; className?: string }) {
  if (facts.length === 0) return null;
  return (
    <dl className={`border-t border-divider ${className}`}>
      {facts.map((fact) => (
        <div
          key={fact.key}
          className="grid gap-x-6 gap-y-0.5 border-b border-divider/60 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]"
        >
          <dt className="about-wrap text-[13px] text-text-muted sm:pt-0.5">{fact.label}</dt>
          <dd lang={fact.lang} className="about-wrap text-[15px] text-text-heading">
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Shared class strings for the About pages' data tables. Real <table>s with
 *  <th scope>, hairline rows, muted 13px column heads. */
export const tableClass = {
  wrap: "overflow-x-auto",
  table: "w-full border-collapse text-left text-[15px] leading-[1.6] text-text-heading",
  thCol:
    "border-b border-divider pb-2.5 pr-4 text-left align-bottom text-[13px] font-medium text-text-muted last:pr-0",
  thRow: "border-b border-divider/60 py-3.5 pr-4 text-left align-top font-medium",
  td: "border-b border-divider/60 py-3.5 pr-4 align-top last:pr-0",
  sub: "about-wrap block text-[13px] font-normal text-text-muted",
} as const;

/* ────────────────────────────────────────────────────────────────────────────
   Quiet text states
   ──────────────────────────────────────────────────────────────────────────── */

/** A muted note under a table or figure row. */
export function Note({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`about-copy about-measure mt-3 text-[13px] text-text-muted ${className}`}>{children}</p>;
}

/**
 * The state for content the library has not supplied yet. Plain text: it says
 * what is missing and what to do instead, rather than showing a placeholder
 * or invented filler.
 */
export function EmptyContentState({
  title,
  body,
  action,
  className = "",
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" className={className}>
      <p className="about-wrap text-[16px] text-text-heading">{title}</p>
      {body && <p className="about-copy about-measure mt-1 text-[14px] text-text-muted">{body}</p>}
      {action && <div className="mt-4 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}

/**
 * "Last reviewed <date> · Policy version 1.0", plus an optional source note.
 * Public institutional information without a review date is hard to trust,
 * and this is the one place it is laid out so it cannot drift between pages.
 */
export function ContentLastUpdated({
  reviewedLabel,
  versionLabel,
  note,
  className = "",
}: {
  reviewedLabel: string | null;
  versionLabel?: string | null;
  note?: string | null;
  className?: string;
}) {
  if (!reviewedLabel && !versionLabel) return null;
  const line = [reviewedLabel, versionLabel].filter(Boolean).join(" · ");
  return (
    <p className={`about-copy text-[13px] text-text-muted ${className}`}>
      {line}
      {note ? `. ${note}` : ""}
    </p>
  );
}
