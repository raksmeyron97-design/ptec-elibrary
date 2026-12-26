"use client";

// "Found inside": passages from the pages of the library's own PDFs. The
// server has already dropped what cannot be read (lib/search/snippet.ts).

import { useLocale, useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import type { PageHit } from "@/app/api/search/native/route";
import { Marked } from "./result-display";

export default function InsideDocuments({
  hits,
  query,
  lead,
}: {
  hits: PageHit[];
  query: string;
  /** Nothing matched by title, author or subject, but the words are in the
   *  documents: the one case full-text search exists for, so it says so. */
  lead: boolean;
}) {
  const t = useTranslations("search");
  const locale = useLocale();
  return (
    <section className="sr-inside" aria-labelledby="inside-heading">
      <h2 id="inside-heading" className="font-record">{lead ? t("onlyInsideTitle", { query }) : t("tabInside")}</h2>
      <p>{lead ? t("onlyInsideBody") : t("insideBody")}</p>
      <ul className="sr-list">
        {hits.map((hit) => (
          <li key={`${hit.recordType}-${hit.recordId}`}>
            <Link href={hit.url}>
              <h3 lang={langFor(hit.title, locale) ?? undefined}>{hit.title}</h3>
              <p lang={langFor(hit.snippet, locale) ?? undefined}><Marked text={hit.snippet} query={query} /></p>
              <span className="sr-text">
                {t("onPage", { page: hit.pageNo })}
                {hit.matchType === "semantic" && ` · ${t("relatedPassage")}`}
                <ArrowRight aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
