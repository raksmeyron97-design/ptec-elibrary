// lib/home/search-scopes.ts
//
// The homepage search's scope options. A plain module, not the client
// component: a value exported from a "use client" file reaches a server
// component as a client REFERENCE, not as the array, so HomeHero (server,
// which translates the labels) and HomeSearch (client, which renders them)
// both read it from here.

/**
 * Scope options. The ids are the values /search reads from `?type=` (its
 * TAB_IDS), so a scope picked here lands on the results page with that tab
 * active — no translation layer. "all" is sent as-is; /search treats it as
 * no filter. The Physical library is `type=catalog` (Phase 9.2), so the
 * chooser needs no second vocabulary. Labels are /search's own tab names.
 */
export const SCOPES = [
  { id: "all", labelKey: "tabAll" },
  { id: "book", labelKey: "tabBooks" },
  { id: "research", labelKey: "tabTheses" },
  { id: "publication", labelKey: "tabPublications" },
  { id: "catalog", labelKey: "tabCatalog" },
] as const;

export type ScopeId = (typeof SCOPES)[number]["id"];
