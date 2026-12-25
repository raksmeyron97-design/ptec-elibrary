"use client";

import { useState, type ReactNode } from "react";

/** One row of books at a time. Every row is in the page, so its links are
 *  there for a crawler and for a reader whose script has not arrived. */
export default function RelatedTabs({ label, groups }: { label: string; groups: { key: string; label: string; books: ReactNode }[] }) {
  const [open, setOpen] = useState(groups[0].key);
  return (
    <>
      <div className="bkp-parts" role="group" aria-label={label}>
        {groups.map((group) => (
          <button key={group.key} type="button" aria-pressed={group.key === open} onClick={() => setOpen(group.key)}>
            {group.label}
          </button>
        ))}
      </div>
      {groups.map((group) => (
        <div key={group.key} hidden={group.key !== open}>
          {group.books}
        </div>
      ))}
    </>
  );
}
