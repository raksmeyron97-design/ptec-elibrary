"use client";

import { useEffect, useState } from "react";

/**
 * Keeps something on screen long enough to animate out.
 *
 * React removes an element the moment its condition turns false, so a menu or
 * dialog can fade in but never fade out. `mounted` stays true for `exitMs`
 * after `open` turns false; put `state` on the element as `data-state` and let
 * CSS play the way out on `[data-state="closed"]`.
 *
 * Under reduced motion the CSS hides a closed element at once
 * (app/admin-shell.css), so the delay is never visible.
 */
export function usePresence(open: boolean, exitMs = 160) {
  const [lingering, setLingering] = useState(open);

  // Adjusted while rendering, so opening never costs an extra effect pass.
  if (open && !lingering) setLingering(true);

  useEffect(() => {
    if (open || !lingering) return;
    const timer = window.setTimeout(() => setLingering(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [open, lingering, exitMs]);

  return { mounted: open || lingering, state: open ? "open" : "closed" } as const;
}
