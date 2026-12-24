"use client";

import { useEffect, useRef } from "react";

/** Put inside a row of links that scrolls sideways: brings the link of this
 *  page into sight, which on a phone may start outside the screen. */
export default function RevealCurrent() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const current = ref.current?.parentElement?.querySelector<HTMLElement>("[aria-current]");
    const row = current?.closest<HTMLElement>("ul, nav");
    if (!current || !row) return;
    // Moved by hand: scrollIntoView would also move the page.
    const box = current.getBoundingClientRect();
    const view = row.getBoundingClientRect();
    if (box.right > view.right - 16) row.scrollLeft += box.right - view.right + 40;
  }, []);
  return <span ref={ref} hidden />;
}
