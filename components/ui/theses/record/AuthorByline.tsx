"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { scriptOf } from "@/lib/theses/script";
import { TEXT_LINK_BUTTON } from "@/components/ui/record/styles";
import { localizeCount } from "./display";

/** Names shown before "and N more": two on a phone, three from `lg`. */
const SHOWN_PHONE = 2;
const SHOWN_DESKTOP = 3;

/**
 * "by A, B, C and 17 more" — a collected volume can credit twenty people, and
 * the whole list pushed the reading action off a phone's first screen.
 *
 * Every name is in the HTML from the start (the rest are hidden, not
 * fetched), and the button expands the list inline. The count differs by
 * breakpoint, so the button carries both and CSS shows the one that matches
 * the names on screen; a `display: none` span is not part of its name.
 */
export default function AuthorByline({
  authors,
  links,
}: {
  authors: string[];
  links?: Record<string, string>;
}) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  if (authors.length === 0) return null;

  const collapsible = authors.length > SHOWN_PHONE;
  const hiddenClass = (i: number) =>
    expanded || i < SHOWN_PHONE ? "" : i < SHOWN_DESKTOP ? "hidden lg:inline" : "hidden";

  return (
    <p className="mt-4 text-[16px] leading-[1.7] text-text-heading [&:lang(km)]:leading-[1.8] lg:text-[17px]">
      <span className="text-text-muted">{t("byline")} </span>
      {authors.map((author, i) => (
        <span key={`${author}-${i}`} className={hiddenClass(i)}>
          {i > 0 && ", "}
          <Name text={author} href={links?.[author]} />
        </span>
      ))}
      {collapsible && (
        <>
          {" "}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className={`${TEXT_LINK_BUTTON} ${!expanded && authors.length <= SHOWN_DESKTOP ? "lg:hidden" : ""}`}
          >
            {expanded ? (
              t("showFewer")
            ) : (
              <>
                <span className="lg:hidden">{t("andMore", { count: localizeCount(authors.length - SHOWN_PHONE, locale) })}</span>
                {authors.length > SHOWN_DESKTOP && (
                  <span className="hidden lg:inline">{t("andMore", { count: localizeCount(authors.length - SHOWN_DESKTOP, locale) })}</span>
                )}
              </>
            )}
          </button>
        </>
      )}
    </p>
  );
}

/** A person's name, spoken and set in its own script. Khmer names are
 *  family-name first and are never re-ordered here. With `href`, a link to
 *  their author page (SEO Phase 3.2). */
export function Name({ text, href }: { text: string; href?: string }) {
  const lang = scriptOf(text);
  if (href) {
    return (
      <Link
        href={href}
        lang={lang}
        className="focus-field rounded-sm text-brand hover:underline"
      >
        {text}
      </Link>
    );
  }
  return (
    <span lang={lang} className="text-text-heading">
      {text}
    </span>
  );
}
