"use client";
// The catalogue record's main action: put the call number on the clipboard, so
// a reader walks to the shelf with it. In the borrow card and in the phone's
// dock. A browser that refuses the clipboard leaves the label as it was — the
// number is in large type beside the button.

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { BUTTON_PRIMARY } from "@/components/ui/record/styles";

export default function CopyCallNumber({
  value,
  label,
  copiedLabel,
  className = "",
}: {
  value: string;
  label: string;
  copiedLabel: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button type="button" onClick={copy} className={`${BUTTON_PRIMARY} ${className}`}>
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}
