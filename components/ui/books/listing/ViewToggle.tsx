"use client";

// components/ui/books/listing/ViewToggle.tsx
//
// Grid / list layout for the results. A display preference, not a filter: it
// is not in the URL (a second address for the same list would be one more
// noindex variant to crawl), it writes `data-view` on the results list and
// the cards restyle from CSS. React keeps this component's state across the
// listing's own navigations (it stays mounted while the URL changes), so the
// choice survives paging and filtering. Without JavaScript the list is the
// grid, which is the default either way.

import { useEffect, useState } from "react";
import { LayoutGrid, List } from "lucide-react";

export default function ViewToggle({
  target,
  label,
  gridLabel,
  listLabel,
}: {
  /** Id of the element whose `data-view` this controls. */
  target: string;
  label: string;
  gridLabel: string;
  listLabel: string;
}) {
  const [view, setView] = useState<"grid" | "list">("grid");

  useEffect(() => {
    document.getElementById(target)?.setAttribute("data-view", view);
  });

  const btn = (v: "grid" | "list", text: string, Icon: typeof List) => (
    <button
      type="button"
      aria-pressed={view === v}
      aria-label={text}
      title={text}
      onClick={() => setView(v)}
      className={`eb-press focus-field flex size-11 items-center justify-center rounded-[8px] lg:size-9 ${
        view === v ? "bg-bg-surface text-brand shadow-sm" : "text-text-muted hover:text-text-heading"
      }`}
    >
      <Icon aria-hidden className="size-[18px]" />
    </button>
  );

  return (
    <div role="group" aria-label={label} className="flex shrink-0 gap-0.5 rounded-[10px] bg-paper p-1">
      {btn("grid", gridLabel, LayoutGrid)}
      {btn("list", listLabel, List)}
    </div>
  );
}
