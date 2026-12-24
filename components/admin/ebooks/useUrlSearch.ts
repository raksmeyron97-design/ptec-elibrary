"use client";

import { useEffect, useState } from "react";

/**
 * A search box whose text lives in the address. `go` is called 350ms after the
 * last key. `applied` is what the address says now: when it changes without
 * the box (a link, "Clear filters", Back) the box follows it.
 */
export function useUrlSearch(applied: string, go: (query: string) => void) {
  const [query, setQuery] = useState(applied);
  const [lastApplied, setLastApplied] = useState(applied);

  if (applied !== lastApplied) {
    setLastApplied(applied);
    if (query.trim() !== applied) setQuery(applied);
  }

  useEffect(() => {
    const next = query.trim();
    if (next === applied) return;
    const timer = setTimeout(() => {
      setLastApplied(next);
      go(next);
    }, 350);
    return () => clearTimeout(timer);
    // Only typing starts the timer: `applied` and `go` change on every page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return [query, setQuery] as const;
}
