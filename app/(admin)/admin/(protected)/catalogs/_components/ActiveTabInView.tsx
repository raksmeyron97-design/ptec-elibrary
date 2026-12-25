"use client";

import { useEffect, useRef } from "react";

/** On a phone the tabs scroll sideways: start with the current one visible. */
export default function ActiveTabInView({ active, children }: { active: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(".adm-tabs");
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !tab) return;
    const a = row.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    if (b.right > a.right || b.left < a.left) row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [active]);
  return <div ref={box} className="cat-tabs">{children}</div>;
}
