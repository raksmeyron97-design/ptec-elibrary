import { isUnder } from "@/lib/admin/nav-active";
import type { Crumb, NavNode, NavT } from "./types";

/** URL words that open an empty form, whichever section they belong to. */
const CREATE_WORDS = new Set(["new", "create", "add", "upload"]);
const ID = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27,})$/i;

/**
 * The top bar's trail: group, section, and what is being done there.
 *
 * Only names the shell already knows are shown. A record's own title belongs
 * to the page's heading, and an id in the address never becomes a label.
 */
export function buildCrumbs(
  pathname: string,
  tree: NavNode[],
  isActive: (href: string) => boolean,
  t: NavT,
): Crumb[] {
  for (const node of tree) {
    if (node.type === "link") {
      if (isActive(node.href)) return leaf(pathname, node.href, [{ label: node.name }], t);
      continue;
    }
    const child = node.children.find((c) => isActive(c.href));
    if (child) return leaf(pathname, child.href, [{ label: node.name }, { label: child.name }], t);
  }

  // Pages with no sidebar entry.
  if (isUnder(pathname, "/admin/profile")) return [{ label: t("myProfile") }];
  if (isUnder(pathname, "/admin/edit")) {
    for (const node of tree) {
      const books = node.type === "group" && node.children.find((c) => c.href === "/admin/books");
      if (books) return [{ label: node.name }, { label: books.name, href: books.href }, { label: t("crumbEdit") }];
    }
    return [{ label: t("crumbEdit") }];
  }
  const word = pathname.split("/").filter((part) => part && !ID.test(part)).pop() ?? "admin";
  const plain = word.replace(/-/g, " ");
  return [{ label: plain.charAt(0).toUpperCase() + plain.slice(1) }];
}

/** Below a section, the section becomes a link and a known action follows it. */
function leaf(pathname: string, href: string, crumbs: Crumb[], t: NavT): Crumb[] {
  if (pathname === href) return crumbs;
  const rest = pathname.slice(href.length).split("/").filter(Boolean);
  const section = { ...crumbs[crumbs.length - 1], href };
  const trail = [...crumbs.slice(0, -1), section];
  if (rest.some((part) => CREATE_WORDS.has(part))) return [...trail, { label: t("crumbNew") }];
  if (rest.includes("edit")) return [...trail, { label: t("crumbEdit") }];
  if (rest.at(-1) === "analytics") return [...trail, { label: t("crumbAnalytics") }];
  return trail;
}
