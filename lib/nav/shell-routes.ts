// lib/nav/shell-routes.ts
// Which tab of the phone tab bar owns a route, and which routes hide the bar.
//
// Pure and locale-agnostic on purpose: the tab bar reads a locale-less path
// (next-intl's usePathname), the assistant reads a raw one (next/navigation,
// `/km/...`), and they must reach the same answer. Before this module the
// assistant carried its own reader-route regex and the tab bar had none, so
// the two could only agree by coincidence.

export type ShellTab = "home" | "explore" | "search" | "saved" | "more";

/**
 * The bar's tabs, left to right. Search is the CENTRE slot on purpose — the
 * raised, emphasised one, one tap from anywhere. The sliding indicator takes
 * its position from this order, so this array IS the layout: reorder it and
 * the indicator follows.
 */
export const SHELL_TABS = ["home", "explore", "search", "saved", "more"] as const satisfies readonly ShellTab[];

/** Below Tailwind's `lg` — where the tab bar, its sheets and the search
 *  overlay exist. The one media query every script in the phone shell uses. */
export const PHONE_SHELL_QUERY = "(max-width: 63.999rem)";

/** Everything a reader reaches through the Explore sheet. Learning Paths
 *  leads: it lost its own tab when Search took the centre, and it is the one
 *  thing this library has that a shelf does not. */
export const EXPLORE_ROUTES = [
  "/paths",
  "/books",
  "/theses",
  "/journals",
  "/catalogs",
  "/subjects",
  "/authors",
] as const;

/** What a reader has kept: the dashboard (continue reading, saved books,
 *  reading lists), one of their lists, and this device's downloads. */
export const SAVED_ROUTES = ["/dashboard", "/lists", "/offline-books", "/offline-reader"] as const;

/** Reached from the More sheet. Checked BEFORE Saved: settings live under
 *  /dashboard but belong to the account, which More carries. */
export const MORE_ROUTES = ["/dashboard/settings", "/about", "/contact", "/posts", "/policy", "/privacy"] as const;

export function shellTabIndex(tab: ShellTab): number {
  return SHELL_TABS.indexOf(tab);
}

/** `/km/books` → `/books`, `/en` → `/`. Anything else passes through. */
export function stripLocale(pathname: string): string {
  const stripped = pathname.replace(/^\/(?:km|en)(?=\/|$)/, "");
  return stripped === "" ? "/" : stripped;
}

function under(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/**
 * The dedicated reading route. It hides the tab bar: the reader has its own
 * top bar (with Back) and bottom bar, and two stacked bottom bars cost a
 * phone ~74 px of page for navigation the reader is not using mid-page.
 *
 * The offline reader is deliberately NOT here — offline, the tab bar's
 * links to the offline library are the way back out.
 */
export function isImmersiveReaderRoute(pathname: string): boolean {
  return /^\/books\/[^/]+\/read\/?$/.test(stripLocale(pathname));
}

/** The assistant's own full page. It fills the window, so the footer and the
 *  floating button that would open it again are not drawn there. */
export function isAssistantRoute(pathname: string): boolean {
  return under(stripLocale(pathname), "/assistant");
}

export function tabBarVisible(pathname: string): boolean {
  return !isImmersiveReaderRoute(pathname);
}

/**
 * Routes where the assistant's floating button steps aside entirely:
 *  - the reading routes, which own the bottom-right corner (their panel
 *    toggle sits exactly under the FAB on phones) and are a focused surface;
 *  - a learning-path detail page, which docks its own primary action
 *    ("Start learning") along the bottom edge on phones.
 * Moved here from a regex private to the assistant, so the tab bar and the
 * assistant read the same definition of "the reader".
 */
export function assistantFabHidden(pathname: string): boolean {
  const path = stripLocale(pathname);
  return isImmersiveReaderRoute(path) || under(path, "/offline-reader") || /^\/paths\/[^/]+\/?$/.test(path);
}

/**
 * Routes where the FAB steps aside on PHONES only, because the page docks its
 * own assistant entry point there: a book's detail page, whose read dock
 * carries "Ask about this book", a journal article, whose action dock carries
 * "Ask about this article", a catalogue record, whose dock carries the call
 * number, and a thesis record, whose dock carries "Ask about this thesis" (/theses/summary is a listing, not a record, and has no
 * dock). From `lg` the FAB is back — no dock.
 */
export function assistantFabHiddenOnPhone(pathname: string): boolean {
  const path = stripLocale(pathname);
  return (
    /^\/books\/[^/]+\/?$/.test(path) ||
    /^\/journals\/articles\/[^/]+\/?$/.test(path) ||
    /^\/theses\/(?!summary\/?$)[^/]+\/?$/.test(path) ||
    /^\/catalogs\/[^/]+\/?$/.test(path)
  );
}

/**
 * Where the phone top bar's Back goes when there is no in-app history to
 * return through — the reader arrived on a book from a search engine or a
 * shared Telegram link, and a history Back would take them off the site.
 *
 * A "pushed" screen is anything one or more levels below a collection:
 * /books/x → /books, /journals/articles/x → /journals, /about/team → /about.
 * The metrics of a record go up to the record. A list lives in Saved, so it goes up to the dashboard. Tab roots ("/",
 * "/books", "/search", "/offline-books" …) answer null — they show the brand,
 * not a Back — and so does the reading route, which carries its own Back.
 */
export function backTarget(pathname: string): string | null {
  const path = stripLocale(pathname).replace(/\/+$/, "") || "/";
  if (isImmersiveReaderRoute(path)) return null;
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  if (segments.length > 2 && segments.at(-1) === "metrics" && ["books", "theses", "journals"].includes(segments[0])) {
    // /journals/articles/metrics is an article called "metrics", not a page of figures.
    if (path !== "/journals/articles/metrics") return `/${segments.slice(0, -1).join("/")}`;
  }
  if (segments[0] === "lists") return "/dashboard";
  return `/${segments[0]}`;
}

/** The tab that should read as current, or null for a route no tab owns. */
export function activeTab(pathname: string): ShellTab | null {
  const path = stripLocale(pathname);
  if (path === "/") return "home";
  if (under(path, "/search")) return "search";
  if (MORE_ROUTES.some((base) => under(path, base))) return "more";
  if (EXPLORE_ROUTES.some((base) => under(path, base))) return "explore";
  if (SAVED_ROUTES.some((base) => under(path, base))) return "saved";
  return null;
}
