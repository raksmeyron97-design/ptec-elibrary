"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { actOnSearchTerm } from "@/app/actions/search-insights";
import { ebookUploadUrl } from "@/lib/admin/ebooks-url";
import { numberFormat } from "./formatters";

export type OpportunityItem = {
  kind: "zeroResult" | "lowCoverage";
  term: string;
  count: number;
};

/**
 * What readers searched for and the library could not give them, with the fix
 * attached: "Add resource" opens the upload flow filled in with the term,
 * "Dismiss" records an `ignored` search_term_action (the same governance trail
 * as /admin/search-insights) and drops the row. Dismissal is reversible there;
 * nothing is deleted from raw analytics.
 */
export default function OpportunityList({ items: initial }: { items: OpportunityItem[] }) {
  const t = useTranslations("adminDashboard.searchAi");
  const nf = numberFormat(useLocale());
  const [items, setItems] = useState(initial);
  const [busyTerm, setBusyTerm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const dismiss = (term: string) => {
    setBusyTerm(term);
    setError(null);
    startTransition(async () => {
      try {
        const res = await actOnSearchTerm(term, "ignored", "dismissed from dashboard");
        if ("error" in res) {
          setError(res.error);
        } else {
          setItems((prev) => prev.filter((i) => i.term !== term));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t("dismissFailed"));
      } finally {
        setBusyTerm(null);
      }
    });
  };

  if (items.length === 0) return <p className="dash-none">{t("noOpportunities")}</p>;

  return (
    <>
      <ul className="dash-list">
        {items.map((o) => (
          <li
            key={`${o.kind}-${o.term}`}
            className={`dash-task ${o.kind === "zeroResult" ? "dash-status--warn" : "dash-status--info"}`}
          >
            <span className="dash-count" aria-hidden="true">
              {nf.format(o.count)}
            </span>
            <div className="min-w-0">
              <p className="dash-item-title" dir="auto">
                {o.term}
              </p>
              <p className="dash-small">
                {t(`opportunityKind.${o.kind}`)}
                <span className="sr-only">, {t("searchedTimes", { count: o.count })}</span>
              </p>
              <p className="flex gap-5">
                <Link href={ebookUploadUrl(o.term)} aria-label={t("addBookFor", { term: o.term })} className="dash-link">
                  {t("addResource")}
                </Link>
                <button
                  type="button"
                  disabled={busyTerm !== null}
                  onClick={() => dismiss(o.term)}
                  aria-label={t("dismissTerm", { term: o.term })}
                  className="dash-link"
                >
                  {t("dismiss")}
                </button>
              </p>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="dash-down">
          {error}
        </p>
      )}
      <p className="dash-small mt-2">{t("countNote")}</p>
    </>
  );
}
