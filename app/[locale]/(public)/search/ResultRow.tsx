"use client";

// One result. An <article> in one hairline list, not a card of its own: what
// it is, its title, who wrote it, two lines of why it matched, and ONE filled
// action — Cite and Save are icons, everything else is in the preview.
//
// A pointer click anywhere on the row shows the record in the preview, so a
// reader can look through a list without leaving it. The title is still a real
// link to the record: the keyboard, a screen reader, a modified click and a
// page without JavaScript all follow it, and so does a second click on the
// row already in the preview.

import { memo, type CSSProperties, type MouseEvent } from "react";
import { Quote } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import { MARKER } from "@/lib/motion/use-gliding-marker";
import type { SearchResult } from "@/app/api/search/native/route";
import SaveResult from "./SaveResult";
import {
  authorOf,
  availabilityOf,
  badgeOf,
  callNumberOf,
  citationOf,
  copiesOf,
  Cover,
  languageOf,
  mainActionOf,
  Marked,
  pathLengthOf,
  resultKey,
  trackSearchClick,
} from "./result-display";

export type PickResult = (result: SearchResult, options: { cite?: boolean; from?: HTMLElement | null }) => void;

function ResultRow({
  result,
  query,
  index,
  selected,
  opensOnClick,
  onPick,
}: {
  result: SearchResult;
  query: string;
  /** Place in the list, for the arrival stagger. */
  index: number;
  selected: boolean;
  /** Clicking the title of the row already in the preview opens the record. */
  opensOnClick: () => boolean;
  onPick: PickResult;
}) {
  const t = useTranslations("search");
  const locale = useLocale();
  const key = resultKey(result);
  const author = authorOf(result);
  const action = mainActionOf(result, t);
  const callNumber = callNumberOf(result);
  const copies = copiesOf(result, t);
  const pathLength = pathLengthOf(result, t);
  const matched = result.matchedFields
    ?.slice(0, 3)
    .map((field) => (t.has(`matchedFieldName.${field}`) ? t(`matchedFieldName.${field}`) : field));
  const lang = langFor(result.title, locale) ?? undefined;

  const pick = (e: MouseEvent<HTMLElement>, cite = false) =>
    onPick(result, { cite, from: e.currentTarget.closest("article")?.querySelector<HTMLElement>(".sr-cov") });

  const onRowClick = (e: MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || (e.target as Element).closest("a, button")) return;
    // Selecting a line of text to copy it is not a click on the row.
    if (window.getSelection()?.toString()) return;
    pick(e);
  };

  const onTitleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    trackSearchClick(result, query, "title");
    // detail 0 is the keyboard (or assistive technology): follow the link.
    if (e.detail === 0 || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (selected && opensOnClick()) return;
    e.preventDefault();
    pick(e);
  };

  return (
    <article
      className="sr-row"
      data-item={key}
      data-current={selected || undefined}
      style={{ "--sr-i": Math.min(index, 7) } as CSSProperties}
      onClick={onRowClick}
    >
      {selected && <i className="sr-hl" {...MARKER} />}
      <Cover result={result} />
      <div className="sr-row-body">
        <p className="sr-meta">
          {/* Joined here so a wrap never starts with a stray "·". */}
          <b>{badgeOf(result, t)}</b>
          {[result.language && languageOf(result.language, t), result.year].filter(Boolean).map((part) => ` · ${part}`)}
        </p>
        <h3 className="sr-title" lang={lang}>
          <Link href={result.url} onClick={onTitleClick}>
            <Marked text={result.title} query={query} />
          </Link>
        </h3>
        <p className="sr-by">{author ? <Marked text={author} query={query} /> : <i>{t("noAuthor")}</i>}</p>
        {result.excerpt && (
          <p className="sr-excerpt" lang={langFor(result.excerpt, locale) ?? undefined}>
            <Marked text={result.excerpt} query={query} />
          </p>
        )}
        <div className="sr-foot">
          <p className="sr-evidence">
            {[
              callNumber && <span key="call" className="sr-call">{t("callNumber", { code: callNumber })}</span>,
              result.availability && (
                <span key="have" className={result.availability === "metadata_only" ? undefined : "sr-have"}>
                  {availabilityOf(result.availability, t)}
                </span>
              ),
              result.shelfLocation && t("shelf", { location: result.shelfLocation }),
              copies,
              pathLength,
              matched?.length ? t("foundIn", { fields: matched.join(", ") }) : null,
            ]
              .filter(Boolean)
              .flatMap((part, i) => (i === 0 ? [part] : [" · ", part]))}
          </p>
          <div className="sr-acts">
            <Link href={action.href} onClick={() => trackSearchClick(result, query, action.key)} className="sr-line">
              <action.Icon aria-hidden="true" />
              {action.label}
            </Link>
            {citationOf(result) ? (
              <button
                type="button"
                className="sr-icon"
                aria-label={t("actionCite")}
                title={t("actionCite")}
                onClick={(e) => {
                  trackSearchClick(result, query, "cite");
                  pick(e, true);
                }}
              >
                <Quote aria-hidden="true" />
              </button>
            ) : result.actions?.cite ? (
              <Link
                href={result.actions.cite}
                className="sr-icon"
                aria-label={t("actionCite")}
                title={t("actionCite")}
                onClick={() => trackSearchClick(result, query, "cite")}
              >
                <Quote aria-hidden="true" />
              </Link>
            ) : null}
            <SaveResult result={result} className="sr-icon" onSave={() => trackSearchClick(result, query, "save")} />
          </div>
        </div>
      </div>
    </article>
  );
}

export default memo(ResultRow);
