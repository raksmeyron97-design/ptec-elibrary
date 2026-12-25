"use client";

import { useEffect, useState } from "react";

/** Gives focus back to what opened a dialog once the dialog closes. */
export function useReturnFocus(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open]);
}

/** The last thing a dialog was about, so its words stay while it fades out. */
export function useLastTarget<T>(target: T | null): T | null {
  const [last, setLast] = useState(target);
  if (target !== null && target !== last) setLast(target);
  return target ?? last;
}
