"use client";
// A long list that shows its beginning and a button for the rest. The whole
// list is always in the HTML: items marked `cr-extra` are hidden by CSS until
// the wrapper is open (record.css), and a reader without JavaScript gets all
// of it.

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";

export default function Fold({
  active,
  phoneOnly = false,
  moreLabel,
  lessLabel,
  children,
}: {
  /** False for a list short enough to show whole: no button. */
  active: boolean;
  /** Fold below `lg` only, where the list is one column. */
  phoneOnly?: boolean;
  moreLabel: string;
  lessLabel: string;
  children: ReactNode;
}) {
  const id = `fold-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [open, setOpen] = useState(false);
  if (!active) return <>{children}</>;
  return (
    <>
      <div id={id} className={`cr-fold ${phoneOnly ? "cr-fold--phone" : ""}`} data-open={open || undefined}>
        {children}
      </div>
      <noscript>
        <style>{`#${id} .cr-extra{display:revert-layer!important}[aria-controls="${id}"]{display:none!important}`}</style>
      </noscript>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`${BUTTON_SECONDARY} mt-4 w-full sm:w-auto print:hidden ${phoneOnly ? "lg:hidden" : ""}`}
      >
        {open ? lessLabel : moreLabel}
        <ChevronDown aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
    </>
  );
}
