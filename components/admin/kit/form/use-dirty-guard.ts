"use client";

import { useEffect } from "react";

/**
 * Ask the browser to confirm before the page is closed, reloaded or navigated
 * away from by a full page load while `active` is true.
 *
 * Pass the form's own idea of "there is work here that is not saved yet":
 * dirty fields, a file picked but not uploaded, an upload still in flight.
 * The browser shows its own generic prompt; the text cannot be customised.
 *
 * Client-side `<Link>` navigation does not fire `beforeunload`, so this does
 * not cover it. That is why forms open side pages with `target="_blank"`.
 */
export function useDirtyGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    function handler(e: BeforeUnloadEvent) {
      e.preventDefault();
      // Chrome < 119 and Safari still need returnValue set.
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [active]);
}
