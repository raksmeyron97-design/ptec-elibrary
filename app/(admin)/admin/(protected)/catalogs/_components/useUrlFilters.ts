"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Filters that live in the address. `set` changes some of them and goes back to
 * page 1; `text` is the search box, which waits until typing pauses.
 */
export function useUrlFilters(textParam = "q") {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const inUrl = params.get(textParam) ?? "";
  const [text, setTextState] = useState(inUrl);
  const [seen, setSeen] = useState(inUrl);
  const timer = useRef<number | undefined>(undefined);

  // The address changed without the box: Back, or "Clear filters".
  if (seen !== inUrl) {
    setSeen(inUrl);
    if (text.trim() !== inUrl) setTextState(inUrl);
  }

  const go = useCallback(
    (updates: Record<string, string | null>) => {
      // Read from the window: a waiting search must not undo a filter set meanwhile.
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(updates)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      next.delete("page");
      const qs = next.toString();
      startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    },
    [pathname, router],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setText = (value: string) => {
    setTextState(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => go({ [textParam]: value.trim() || null }), 350);
  };

  const clear = (keep: string[] = []) => {
    window.clearTimeout(timer.current);
    setTextState("");
    const next = new URLSearchParams();
    for (const key of keep) {
      const value = params.get(key);
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  return { params, pending, text, setText, set: go, clear };
}
