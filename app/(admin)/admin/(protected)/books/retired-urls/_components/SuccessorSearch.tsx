"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Search } from "lucide-react";
import { searchRedirectTargets, type RedirectTargetOption } from "@/app/actions/retired-urls";
import { targetFromInput } from "@/lib/url-redirects/queue";
import Successor from "./Successor";

/** Find the successor by title, or paste its address. */
export default function SuccessorSearch({
  id,
  path,
  busy,
  onChoose,
}: {
  id: string;
  path: string;
  busy: boolean;
  onChoose: (target: string) => void;
}) {
  const t = useTranslations("adminRetiredUrls");
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<RedirectTargetOption[]>([]);

  const pasted = targetFromInput(query);
  const searching = !pasted && query.trim().length >= 2;
  // Derived, not cleared in the effect: a stale result list is hidden the
  // moment the query stops being a search.
  const visible = searching ? options : [];

  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found = await searchRedirectTargets(query);
      if (!cancelled) setOptions(found.filter((o) => o.path !== path));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searching, path]);

  return (
    <div id={id} className="ebk-seek adm-swap">
      <label htmlFor={inputId}>{t("search.label")}</label>
      <div className="adm-find">
        <Search aria-hidden="true" />
        <input
          id={inputId}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search.placeholder")}
          aria-describedby={`${inputId}-hint`}
          autoComplete="off"
          autoFocus
        />
      </div>
      <p id={`${inputId}-hint`} className="adm-meta">
        {t("search.hint")}
      </p>
      {pasted && pasted !== path && (
        <button type="button" className="adm-link ebk-use-path" disabled={busy} onClick={() => onChoose(pasted)}>
          <ArrowRight aria-hidden="true" />
          {t("search.usePath", { path: pasted })}
        </button>
      )}
      {visible.length > 0 && (
        <ul aria-label={t("search.results")}>
          {visible.map((o) => (
            <li key={o.path}>
              <Successor path={o.path} title={o.title} coverUrl={o.coverUrl} note={t(`recordType.${o.kind}`)}>
                <button type="button" className="adm-link" disabled={busy} onClick={() => onChoose(o.path)}>
                  <ArrowRight aria-hidden="true" />
                  {t("actions.redirectHere")}
                </button>
              </Successor>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
