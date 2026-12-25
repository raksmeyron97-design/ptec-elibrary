"use client";

import { X } from "lucide-react";

/** What can be done with the ticked rows. It takes the place of the count
 *  above the list, so ticking the first box moves nothing. */
export default function BulkBar({
  label,
  selected,
  clearLabel,
  onClear,
  extra,
  children,
}: {
  label: string;
  selected: string;
  clearLabel: string;
  onClear: () => void;
  /** A second row, for an action that needs one more choice. */
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="ct-bulk" role="region" aria-label={label}>
      <div className="ct-bulk-row">
        <strong role="status">{selected}</strong>
        {children}
        <button type="button" className="adm-link ct-clear" onClick={onClear}>
          <X aria-hidden="true" /> {clearLabel}
        </button>
      </div>
      {extra}
    </div>
  );
}
