import "server-only";

import { notFound, permanentRedirect } from "next/navigation";
import { articlePath, journalPath } from "@/lib/journals/urls";
import { serverSupabaseUrl } from "@/lib/supabase/origin";
import { gateUrlRedirect, redirectLocation, urlRedirectsEnabled } from "@/lib/url-redirect-gate";
import { publicMetricsEnabled } from "./public-flag";
import type { MetricsKind } from "./types";

const RECORD_PATH: Record<MetricsKind, (slug: string) => string> = {
  book: (slug) => `/books/${slug}`,
  thesis: (slug) => `/theses/${slug}`,
  article: articlePath,
  journal: journalPath,
};

/** The record's own page, without a language. */
export const recordPath = (kind: MetricsKind, slug: string) => RECORD_PATH[kind](slug);
/** Its public metrics page. */
export const metricsPath = (kind: MetricsKind, slug: string) => `${recordPath(kind, slug)}/metrics`;

/** For the quiet link on a record page: null while the switch is off. */
export const metricsLink = (kind: MetricsKind, slug: string) => (publicMetricsEnabled() ? metricsPath(kind, slug) : null);

/**
 * Ends a request for a record that is not there: a 308 when the record has a
 * new address (the middleware knows only the record's own page), else a 404.
 */
export async function metricsNotFound(kind: MetricsKind, slug: string, locale: string): Promise<never> {
  if (publicMetricsEnabled() && urlRedirectsEnabled()) {
    const verdict = await gateUrlRedirect(recordPath(kind, encodeURIComponent(slug)), {
      supabaseUrl: serverSupabaseUrl(),
      anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    });
    // Only to a record of the same kind: nothing else has this page.
    if (verdict?.kind === "redirect" && verdict.path.startsWith(recordPath(kind, ""))) {
      permanentRedirect(redirectLocation(locale === "km" ? "/km" : "", `${verdict.path}/metrics`, ""));
    }
  }
  notFound();
}
