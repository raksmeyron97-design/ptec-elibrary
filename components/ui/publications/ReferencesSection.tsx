"use client";

// Structured reference list for publication detail pages. Every reference is
// a citation target (#reference-<id>) and links back to each inline citation
// that cites it. All items stay in the DOM even while the list is collapsed,
// so fragment navigation from citations always has a real target — the list
// expands itself before scrolling when the target is in the hidden tail.

import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import type { PublicationReference } from "@/lib/publications";
import {
  getReferenceTargetId,
  type CitationOccurrence,
} from "@/lib/publications/citations";
import { scholarSearchUrl } from "@/lib/publications/reference-links";

const COLLAPSE_THRESHOLD = 10;

/** How long the entry a reader was taken to stays lit (`jr-lit` in journal-motion.css). */
const LIT_MS = 1600;

const LINK = "focus-field inline-flex min-h-7 items-center rounded-sm text-brand hover:underline";

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Turn bare URLs inside a reference string into anchors. */
function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return parts.map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all rounded-sm text-brand underline decoration-brand/30 underline-offset-2 transition-colors hover:decoration-brand"
      >
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function copyText(reference: PublicationReference): string {
  const link = reference.url ?? (reference.doi ? `https://doi.org/${reference.doi}` : null);
  return link && !reference.text.includes(link) ? `${reference.text} ${link}` : reference.text;
}

function ReferenceRow({
  reference,
  number,
  hidden,
  lit,
  backlinks,
}: {
  reference: PublicationReference;
  number: number;
  hidden: boolean;
  lit: boolean;
  backlinks: CitationOccurrence[];
}) {
  const t = useTranslations("publicationDetail");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText(reference));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked — non-fatal */
    }
  };

  return (
    <li
      id={getReferenceTargetId(reference.id)}
      tabIndex={-1}
      hidden={hidden}
      // A bibliography, not a stack of cards: a hanging number, the entry,
      // and its links on one quiet line under it. The :target tint is what a
      // reader lands on from an inline citation.
      className={`group flex scroll-mt-[calc(var(--ptec-sticky-top)+4rem)] items-start gap-2.5 py-3 text-[15px] leading-[1.65] text-text-body focus:outline-none [&:lang(km)]:leading-[1.9] ${
        lit ? "jr-lit" : "target:bg-brand/5"
      }`}
    >
      <span aria-hidden="true" className="w-7 shrink-0 text-right tabular-nums text-text-muted">
        {number}.
      </span>
      <div className="min-w-0 flex-1">
        <span className="sr-only">{t("citationReference", { number })}: </span>
        <span className="break-words">{linkify(reference.text)}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-5 text-[14px]">
          {reference.doi && (
            <a href={`https://doi.org/${reference.doi}`} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t("referenceOpenDoi")}
              <span className="sr-only"> ({t("opensNewTab")})</span>
            </a>
          )}
          {reference.url && !reference.text.includes(reference.url) && (
            <a href={reference.url} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t("referenceSource")}
              <span className="sr-only"> ({t("opensNewTab")})</span>
            </a>
          )}
          <a href={scholarSearchUrl(reference)} target="_blank" rel="noopener noreferrer" className={LINK}>
            {t("referenceScholar")}
            <span className="sr-only"> ({t("opensNewTab")})</span>
          </a>
          {/* Cited once: words. Cited again: the further places by number. */}
          {backlinks.map((occurrence, position) => (
            <a
              key={occurrence.citationId}
              href={`#${occurrence.citationId}`}
              aria-label={position === 0 ? undefined : t("referenceBackToText", { position: position + 1 })}
              className={`${LINK} ${position === 0 ? "" : "min-w-6 justify-center"}`}
            >
              {position === 0 ? t("referenceBackShort") : position + 1}
            </a>
          ))}
        </span>
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={t("referenceCopy")}
        title={t("referenceCopy")}
        // Visible on touch screens, where there is no hover to reveal it; on a
        // mouse it appears on hover or focus so forty copy icons do not line
        // the right edge of the list.
        className="-my-1 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-opacity duration-150 hover:text-brand [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
      >
        {copied ? <Check className="h-4 w-4 text-success" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      </button>
    </li>
  );
}

export default function ReferencesSection({
  references,
  occurrences,
}: {
  references: PublicationReference[];
  occurrences: CitationOccurrence[];
}) {
  const t = useTranslations("publicationDetail");
  const listRef = useRef<HTMLOListElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [litId, setLitId] = useState<string | null>(null);
  const shouldCollapse = references.length > COLLAPSE_THRESHOLD;

  // Citation links (#reference-…) must reveal a target hidden in the
  // collapsed tail before the browser can scroll to and focus it.
  useEffect(() => {
    let fade: ReturnType<typeof setTimeout> | undefined;
    const revealHashTarget = () => {
      const hash = window.location.hash.slice(1);
      if (!hash.startsWith("reference-")) return;
      const target = document.getElementById(hash);
      if (!target || !listRef.current?.contains(target)) return;
      if (target.hidden) setExpanded(true);
      setLitId(hash);
      clearTimeout(fade);
      fade = setTimeout(() => setLitId(null), LIT_MS);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          target.scrollIntoView({
            block: "center",
            behavior: prefersReducedMotion() ? "auto" : "smooth",
          });
          target.focus({ preventScroll: true });
        }),
      );
    };
    revealHashTarget();
    window.addEventListener("hashchange", revealHashTarget);
    return () => {
      clearTimeout(fade);
      window.removeEventListener("hashchange", revealHashTarget);
    };
  }, []);

  if (references.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-divider px-4 py-8 text-center text-[14px] text-text-muted">
        {t("referencesEmpty")}
      </p>
    );
  }

  return (
    <div>
      <ol ref={listRef} className="mt-3 divide-y divide-divider">
        {references.map((reference, index) => (
          <ReferenceRow
            key={reference.id}
            reference={reference}
            number={index + 1}
            lit={litId === getReferenceTargetId(reference.id)}
            hidden={shouldCollapse && !expanded && index >= COLLAPSE_THRESHOLD}
            backlinks={occurrences.filter((o) => o.reference.id === reference.id)}
          />
        ))}
      </ol>
      {shouldCollapse && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[14px] font-semibold text-brand transition-colors hover:bg-brand/5"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-4 w-4" aria-hidden="true" /> {t("showFewerReferences")}
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" aria-hidden="true" /> {t("showAllReferences", { count: references.length })}
            </>
          )}
        </button>
      )}
    </div>
  );
}
