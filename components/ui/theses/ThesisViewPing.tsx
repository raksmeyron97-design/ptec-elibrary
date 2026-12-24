"use client";

import { useEffect } from "react";
import { incrementThesisViewCount } from "@/app/actions/theses";
import { landingEntryClass } from "@/lib/analytics/entry-class";

export default function ThesisViewPing({ id }: { id: string }) {
  useEffect(() => {
    if (!id) return;
    // One event per resource per tab session — guards against StrictMode
    // double-invocation and soft-navigation re-mounts inflating analytics.
    const key = `ptec.viewped.thesis.${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode — ping anyway.
    }
    // How this tab's session began (WI-3): the class only, never a referrer.
    incrementThesisViewCount(id, landingEntryClass()).catch(() => {});
  }, [id]);
  return null;
}
