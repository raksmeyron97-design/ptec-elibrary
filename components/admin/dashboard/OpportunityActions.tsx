"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { actOnSearchTerm } from "@/app/actions/search-insights";
import type { SearchOpportunity } from "@/lib/admin/dashboard-shared";
import { ebookUploadUrl } from "@/lib/admin/ebooks-url";

/**
 * The fixes for one search opportunity, attached to the evidence that
 * justifies them: "Add resource" opens the upload flow pre-filled with the
 * term; "Dismiss" records an `ignored` search_term_action — the same
 * governance trail /admin/search-insights writes, reversible there, and never
 * a deletion from raw analytics.
 *
 * Server actions re-check permissions; failures surface inline with the
 * server's own message rather than silently dropping the row.
 */
export default function OpportunityActions({
  term,
  kind,
}: {
  term: string;
  kind: SearchOpportunity["kind"];
}) {
  const t = useTranslations("adminDashboard.opportunities");
  const [state, setState] = useState<"idle" | "busy" | "dismissed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const dismiss = () => {
    setState("busy");
    setError(null);
    startTransition(async () => {
      try {
        const res = await actOnSearchTerm(term, "ignored", "dismissed from dashboard");
        if ("error" in res) {
          setError(res.error);
          setState("idle");
        } else {
          setState("dismissed");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t("dismissFailed"));
        setState("idle");
      }
    });
  };

  if (state === "dismissed") {
    return (
      <p role="status" className="dash-status--ok dash-state flex items-center gap-1">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        {t("dismissed")}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-5">
      {error && (
        <span role="alert" className="dash-down">
          {error}
        </span>
      )}
      <Link href={ebookUploadUrl(term)} className="dash-link">
        {kind === "lowClickThrough" ? t("action.review") : t("action.add")}
        <span className="sr-only"> {term}</span>
      </Link>
      <button type="button" disabled={state === "busy"} onClick={dismiss} className="dash-link">
        {t("action.dismiss")}
        <span className="sr-only"> {term}</span>
      </button>
    </div>
  );
}
