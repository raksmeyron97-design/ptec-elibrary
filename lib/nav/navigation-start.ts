// lib/nav/navigation-start.ts
// "A navigation has begun" — the half of a navigation React cannot report.
//
// usePathname() changes when the next page is READY. Until then nothing in the
// app knows a link was tapped, which is how the progress line came to run
// after the wait instead of during it. Next calls onRouterTransitionStart the
// moment any client navigation begins — a Link, router.push, Back — and
// instrumentation-client.ts passes it on here as a DOM event, because that
// file runs outside React and may not share module state with the app.
//
// Listeners must do their work in a timer or straight on the DOM: Next can
// fire this INSIDE the navigation's own React transition, where a setState
// would be held back until the navigation it is meant to announce is over.

export const NAVIGATION_START_EVENT = "ptec:navigation-start";

/** Give up announcing a navigation that never lands — a redirect straight back
 *  to the page it left, say. Nothing may be covered for longer than this. */
export const NAVIGATION_GIVE_UP_MS = 20_000;

export function announceNavigationStart(url: string) {
  window.dispatchEvent(new CustomEvent<string>(NAVIGATION_START_EVENT, { detail: url }));
}

export function onNavigationStart(listener: (target: URL) => void): () => void {
  const handle = (event: Event) => {
    const target = new URL((event as CustomEvent<string>).detail, window.location.href);
    if (target.origin === window.location.origin) listener(target);
  };
  window.addEventListener(NAVIGATION_START_EVENT, handle);
  return () => window.removeEventListener(NAVIGATION_START_EVENT, handle);
}
