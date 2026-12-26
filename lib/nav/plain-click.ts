// lib/nav/plain-click.ts
// Is this click an ordinary "go there" — or one the browser should keep (open
// in a new tab or window, download, a click something else already handled)?
// Shell code that intercepts or anticipates a navigation must only do so for
// the first kind.

import type { MouseEvent } from "react";

export function isPlainClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
