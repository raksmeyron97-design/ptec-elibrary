"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { searchStepResources } from "@/app/actions/learning-paths";
import type { StepResourceType } from "@/app/actions/learning-paths";
import { SearchField } from "@/components/admin/kit";
import StepCover from "./StepCover";

export type ResourceHit = { id: string; title: string; coverUrl: string | null; published: boolean };

/** Finds a book, thesis, article or copy by its title, with its cover. */
export default function ResourceFinder({
  type,
  addedIds,
  actionLabel,
  onPick,
}: {
  type: Exclude<StepResourceType, "external">;
  /** Already chosen: named as such, and not offered again. */
  addedIds: string[];
  actionLabel: string;
  onPick: (hit: ResourceHit) => void;
}) {
  const t = useTranslations("adminPaths.builder");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; hits: ResourceHit[] } | null>(null);
  const asked = useRef("");
  const words = query.trim();

  useEffect(() => {
    asked.current = words;
    if (!words) return;
    const timer = setTimeout(async () => {
      const hits = await searchStepResources(type, words);
      // An answer to older words must not replace a newer one.
      if (asked.current === words) setFound({ query: words, hits });
    }, 250);
    return () => clearTimeout(timer);
  }, [words, type]);

  return (
    <div className="ct-finder">
      <SearchField value={query} onChange={setQuery} placeholder={t(`searchPlaceholder.${type}`)} />
      <div aria-live="polite">
        {words && found?.query !== words && <p className="adm-meta py-4">{t("searching")}</p>}
        {words && found?.query === words && found.hits.length === 0 && <p className="adm-meta py-4">{t("noMatches")}</p>}
      </div>
      {words && found && found.hits.length > 0 && (
        <ul>
          {found.hits.map((hit) => (
            <li key={hit.id} className="ct-step">
              <StepCover url={hit.coverUrl} type={type} />
              <div>
                <p className="adm-title" dir="auto">{hit.title}</p>
                {!hit.published && <p className="ct-warn">{t("unpublishedTag")}</p>}
              </div>
              {addedIds.includes(hit.id) ? (
                <span className="adm-word adm-word--ok">{t("added")}</span>
              ) : (
                <button type="button" className="adm-btn" aria-label={`${actionLabel}: ${hit.title}`} onClick={() => onPick(hit)}>
                  {actionLabel}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
