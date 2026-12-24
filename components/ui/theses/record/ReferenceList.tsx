"use client";

import { Fragment, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { referenceDoiHref, referenceParts, referenceScholarHref } from "@/lib/theses/reference-links";
import { scriptOf } from "@/lib/theses/script";
import { localizeCount, localizeDigits } from "./display";

/** How many references show before "Show all". A long list is the tail of
 *  the page; ten tells a reader what kind of sources it drew on. */
const INITIAL = 10;

const LINK = "focus-field rounded-sm py-0.5 text-brand hover:underline";

function ReferenceRow({ index, reference }: { index: number; reference: string }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const doiHref = referenceDoiHref(reference);
  const scholarHref = referenceScholarHref(reference);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked — non-fatal */
    }
  };

  return (
    <li className="group grid grid-cols-[26px_minmax(0,1fr)_auto] items-start gap-x-2 border-b border-divider py-3 text-[15px] leading-[1.65] last:border-b-0 lg:grid-cols-[40px_minmax(0,1fr)_auto] lg:gap-x-3">
      <span aria-hidden="true" className="font-semibold tabular-nums text-text-muted">
        {localizeDigits(String(index + 1), locale)}
      </span>
      <div className="min-w-0">
        <p lang={scriptOf(reference)} className="text-text-body [overflow-wrap:anywhere] [&:lang(km)]:leading-[1.8]">
          {referenceParts(reference).map((part, i) =>
            part.href ? (
              <a
                key={i}
                href={part.href}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-field rounded-sm text-brand underline decoration-brand/30 underline-offset-2 transition-colors hover:decoration-brand"
              >
                {part.text}
              </a>
            ) : (
              <Fragment key={i}>{part.text}</Fragment>
            ),
          )}
        </p>
        {(doiHref || scholarHref) && (
          <p className="mt-0.5 flex flex-wrap gap-x-5 text-[14px]">
            {doiHref && (
              <a href={doiHref} target="_blank" rel="noopener noreferrer" className={`${LINK} [overflow-wrap:anywhere]`}>
                {doiHref}
              </a>
            )}
            {scholarHref && (
              <a href={scholarHref} target="_blank" rel="noopener noreferrer" className={LINK}>
                Google Scholar
              </a>
            )}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t("referenceCopied") : t("copyReference")}
        className="focus-field shrink-0 cursor-pointer rounded-md p-1.5 text-text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:text-brand focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </li>
  );
}

/**
 * The thesis's numbered reference list. Long lists show the first ten with a
 * "Show all" control. The rest are in the HTML from the start (hidden, not
 * fetched later), so the page's markup always carries the whole list.
 */
export default function ReferenceList({ references }: { references: string[] }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const collapsible = references.length > INITIAL;

  return (
    <>
      <ol className="mt-2">
        {references.map((ref, i) => (
          <Fragment key={i}>
            {collapsible && !expanded && i >= INITIAL ? (
              <li hidden>{ref}</li>
            ) : (
              <ReferenceRow index={i} reference={ref} />
            )}
          </Fragment>
        ))}
      </ol>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="focus-field mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm text-[14px] font-semibold text-brand hover:underline"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
          {expanded ? t("referencesShowFewer") : t("referencesShowAll", { count: localizeCount(references.length, locale) })}
        </button>
      )}
    </>
  );
}
