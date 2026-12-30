"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  BookCopy,
  BookMarked,
  BookPlus,
  ChartColumn,
  ClipboardCheck,
  CloudUpload,
  Copy,
  ExternalLink,
  FileText,
  Gauge,
  GraduationCap,
  HardDrive,
  Images,
  Inbox,
  MessageSquareWarning,
  LayoutDashboard,
  Library,
  LibraryBig,
  Link2Off,
  Megaphone,
  Newspaper,
  Route,
  ScrollText,
  SearchX,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  UserCheck,
  UserCircle,
  Users,
} from "lucide-react";
import type { AppRole, PermLevel } from "@/lib/types/roles";
// Client-safe half only — lib/admin/sidebar-badges.ts is `server-only`.
import { EMPTY_SIDEBAR_BADGES, type SidebarBadges } from "@/lib/admin/sidebar-badges-shared";
import { EBOOKS_UPLOAD_PATH } from "@/lib/admin/ebooks-url";
import { BOOKS_NAV, canReachEntry, hrefFor, type BooksNavKey } from "@/lib/admin/books-nav";
import { canAccessRoute, type AdminViewer } from "@/lib/admin/access-policy";
import { makeIsActive } from "@/lib/admin/nav-active";
import AdminCommandPalette, {
  type AdminCommand,
  type AdminCommandPaletteHandle,
} from "@/components/admin/AdminCommandPalette";
import BrandMark from "@/components/admin/shell/BrandMark";
import NavDrawer from "@/components/admin/shell/NavDrawer";
import SidebarNav from "@/components/admin/shell/SidebarNav";
import Topbar from "@/components/admin/shell/Topbar";
import { buildCrumbs } from "@/components/admin/shell/breadcrumbs";
import type {
  BadgeInfo,
  CreateItem,
  NavChild,
  NavIcon,
  NavNode,
  NavT,
  ShellAccount,
} from "@/components/admin/shell/types";

/*
 * The admin shell: sidebar, top bar, phone drawer and command palette.
 *
 * This file decides WHAT the shell offers a viewer (every entry gated by its
 * destination's own route policy) and holds the open/closed state. How the
 * pieces look and move lives in components/admin/shell and app/admin-shell.css.
 */

/** Icons stay here rather than in the nav table: lib/admin/books-nav.ts is
 *  pure data so it can be read by a test without pulling in an icon set. */
const BOOKS_NAV_ICONS: Record<BooksNavKey, NavIcon> = {
  manage: BookCopy,
  review: ClipboardCheck,
  requests: BookPlus,
  duplicates: Copy,
  retiredUrls: Link2Off,
  catalog: Library,
};

/**
 * Parent → children navigation tree. A parent only renders when the user
 * can see at least one of its children (same permission gates as before).
 */
function getNavTree(
  role: AppRole,
  isSuperAdmin: boolean,
  userPermissions: Record<string, PermLevel>,
  badges: SidebarBadges = EMPTY_SIDEBAR_BADGES,
  t: NavT,
  institutionalAccess = false,
): NavNode[] {
  const viewer: AdminViewer = { role, isSuperAdmin, perms: userPermissions };

  /* Every gate below is the *destination's own* route policy, asked by id.
     There is no second permission model here any more: an entry is shown
     exactly when `requireRouteAccess(<id>)` on that route would let this viewer
     through — which is why an item that requires write (Upload, Duplicates)
     disappears for a read-only account while its read-level siblings stay, with
     nothing in this file deciding that. */
  const reach = (policyId: string) => canAccessRoute(viewer, policyId);

  // Only surface a badge when there is genuinely something to act on.
  const attn = (n: number): BadgeInfo | undefined => (n > 0 ? { count: n, severity: "attention" } : undefined);
  const crit = (n: number): BadgeInfo | undefined => (n > 0 ? { count: n, severity: "critical" } : undefined);

  /* Order, gates and destinations live in lib/admin/books-nav.ts, next to a
     test that checks each gate against the guard its route actually runs.
     Upload is deliberately absent — it is an action on the collection, reached
     from the Manage E-books workspace, not a sixth destination. */
  const books: NavChild[] = BOOKS_NAV.filter((entry) => canReachEntry(entry, viewer)).map(
    (entry) => ({
      name: t(entry.labelKey),
      href: hrefFor(entry),
      icon: BOOKS_NAV_ICONS[entry.key],
      badge: entry.badge ? attn(badges[entry.badge]) : undefined,
    }),
  );

  const content: NavChild[] = [];
  if (reach("posts.manage"))              content.push({ name: t("posts"),          href: "/admin/posts",           icon: Newspaper     });
  if (reach("theses.manage"))             content.push({ name: t("theses"),         href: "/admin/theses",          icon: GraduationCap });
  if (reach("publications.manage"))       content.push({ name: t("publications"),   href: "/admin/publications",    icon: ScrollText    });
  if (reach("journals.manage"))           content.push({ name: t("journals"),       href: "/admin/journals",        icon: BookMarked    });
  if (reach("paths.manage"))              content.push({ name: t("learningPaths"),  href: "/admin/paths",           icon: Route         });
  if (reach("announcements.manage"))      content.push({ name: t("announcements"),  href: "/admin/announcements",   icon: Megaphone     });
  if (reach("homepagePhotos.manage"))     content.push({ name: t("homepagePhotos"), href: "/admin/homepage-photos", icon: Images        });

  const insights: NavChild[] = [];
  if (reach("insights.search"))       insights.push({ name: t("searchInsights"), href: "/admin/search-insights", icon: SearchX });
  if (reach("insights.assistantReports")) insights.push({ name: t("assistantReports"), href: "/admin/assistant-reports", icon: MessageSquareWarning });
  if (reach("insights.dataQuality"))  insights.push({ name: t("dataQuality"),    href: "/admin/data-quality",    icon: Gauge, badge: crit(badges.dataQuality) });

  // Administration — the role-gated surfaces (security console, activity log)
  // live here too, and go through the same registry: their policies declare a
  // role list instead of a permission, which `canAccessRoute` handles.
  const administration: NavChild[] = [];
  if (reach("team.manage"))     administration.push({ name: t("libraryTeam"),    href: "/admin/team",            icon: UserCircle        });
  if (reach("users.manage"))    administration.push({ name: t("users"),          href: "/admin/users",           icon: Users             });
  // Behind INSTITUTIONAL_ACCESS as well as its policy: off, the page is a 404.
  if (institutionalAccess && reach("memberships.manage")) administration.push({ name: t("memberships"), href: "/admin/memberships", icon: UserCheck, badge: attn(badges.memberships) });
  if (reach("roles.manage"))    administration.push({ name: t("roles"),          href: "/admin/roles",           icon: ShieldCheck       });
  if (reach("settings.manage")) administration.push({ name: t("systemSettings"), href: "/admin/system-settings", icon: SlidersHorizontal });
  // Two security surfaces, deliberately separate (see lib/admin/security-console.ts):
  //   Security Console — what is attacking the library and what was done about it
  //   Security Logs    — who downloaded/viewed what, and which downloads were denied
  // Merging them would mean putting the highest-volume event class into a
  // read-model with a 5,000-row cap and pushing real activity out of it.
  if (reach("security.console")) administration.push({ name: t("securityConsole"), href: "/admin/security", icon: ShieldAlert, badge: crit(badges.securityIncidents) });
  if (reach("logs.activity"))    administration.push({ name: t("securityLogs"),    href: "/admin/logs",     icon: Shield      });

  const tree: NavNode[] = [
    { type: "link", name: t("dashboard"), href: "/admin", icon: LayoutDashboard },
  ];
  if (reach("inbox.manage")) tree.push({ type: "link", name: t("inbox"), href: "/admin/inbox", icon: Inbox, badge: attn(badges.inbox) });
  if (books.length)          tree.push({ section: "library", type: "group", key: "books",          name: t("groupBooks"),          icon: LibraryBig, children: books          });
  if (content.length)        tree.push({ section: "library", type: "group", key: "content",        name: t("groupContent"),        icon: FileText,  children: content        });
  if (insights.length)       tree.push({ section: "system", type: "group", key: "insights",       name: t("groupInsights"),       icon: ChartColumn, children: insights       });
  // Standalone link (not folded into a group) — used across every content
  // type, and its permission doesn't line up with either the content-editor
  // or administration audiences specifically. No badge: computing one would
  // mean every admin page load calls the separate storage service just to
  // render the sidebar, which is exactly the coupling CLAUDE.md's "handle
  // storage downtime without crashing the dashboard" rule warns against.
  if (reach("storage.browse")) tree.push({ section: "system", type: "link", name: t("storage"), href: "/admin/storage", icon: HardDrive });
  if (administration.length) tree.push({ section: "system", type: "group", key: "administration", name: t("groupAdministration"), icon: Settings2, children: administration });
  return tree;
}

function getRoleLabel(role: AppRole, isSuperAdmin: boolean, t: NavT): string {
  if (isSuperAdmin || role === "super_admin") return t("superAdmin");
  if (role === "admin") return t("admin");
  if (role === "librarian") return t("librarian");
  if (role === "staff") return t("staff");
  return role.charAt(0).toUpperCase() + role.slice(1);
}

const COLLAPSED_STORAGE_KEY = "admin-sidebar-collapsed";
const GROUPS_STORAGE_KEY = "admin-sidebar-groups";

export default function AdminSidebar({
  children,
  email,
  fullName = null,
  avatarUrl = null,
  role = "admin",
  isSuperAdmin = false,
  userPermissions = {},
  badges = EMPTY_SIDEBAR_BADGES,
  institutionalAccess = false,
}: {
  children: React.ReactNode;
  email: string | undefined;
  fullName?: string | null;
  avatarUrl?: string | null;
  role?: AppRole;
  isSuperAdmin?: boolean;
  userPermissions?: Record<string, PermLevel>;
  badges?: SidebarBadges;
  /** INSTITUTIONAL_ACCESS, resolved on the server (the flag is server-only). */
  institutionalAccess?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const tNav = useTranslations("adminShell.nav");
  const tTopbar = useTranslations("adminShell.topbar");
  const tCreate = useTranslations("adminShell.create");
  const tPalette = useTranslations("adminShell.palette");
  const tRoles = useTranslations("adminShell.roles");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const paletteRef = useRef<AdminCommandPaletteHandle>(null);

  const navTree = getNavTree(role, isSuperAdmin, userPermissions, badges, tNav, institutionalAccess);
  const account: ShellAccount = {
    email,
    fullName,
    avatarUrl,
    role,
    roleLabel: getRoleLabel(role, isSuperAdmin, tRoles),
  };

  const publicSiteUrl = process.env.NEXT_PUBLIC_ROOT_DOMAIN
    ? `https://${process.env.NEXT_PUBLIC_ROOT_DOMAIN}`
    : "https://library.ptec.edu.kh";

  // Command palette (⌘K) menu — built from the same permission-gated tree as
  // the sidebar plus the write-scoped create flows, so it can only ever offer
  // destinations this administrator is authorised to open.
  const commands = useMemo<AdminCommand[]>(() => {
    /* Same registry, same ids as the routes these shortcuts open — a palette
       entry the destination would refuse is a worse lie than a sidebar one,
       because ⌘K is how people reach pages they can't see. */
    const viewer: AdminViewer = { role, isSuperAdmin, perms: userPermissions };
    const reach = (policyId: string) => canAccessRoute(viewer, policyId);
    const list: AdminCommand[] = [];

    const actions = tPalette("actions");
    const goTo = tPalette("goTo");

    if (reach("books.upload")) list.push({ id: "act-upload", label: tPalette("addEbook"), group: actions, href: EBOOKS_UPLOAD_PATH, icon: Upload, keywords: "new create book pdf" });
    if (reach("theses.create")) list.push({ id: "act-thesis", label: tPalette("addThesis"), group: actions, href: "/admin/theses/create", icon: GraduationCap, keywords: "new create research report" });
    if (reach("publications.create")) list.push({ id: "act-pub", label: tPalette("addPublication"), group: actions, href: "/admin/publications/new", icon: ScrollText, keywords: "new create paper" });
    if (reach("posts.create")) list.push({ id: "act-post", label: tPalette("createPost"), group: actions, href: "/admin/posts/new", icon: Newspaper, keywords: "new news article announcement" });
    if (reach("users.manage")) list.push({ id: "act-users", label: tPalette("manageUsers"), group: actions, href: "/admin/users", icon: Users, keywords: "invite people accounts staff" });

    for (const node of navTree) {
      if (node.type === "link") {
        list.push({ id: `nav-${node.href}`, label: node.name, group: goTo, href: node.href, icon: node.icon });
      } else {
        for (const child of node.children) {
          list.push({ id: `nav-${child.href}`, label: child.name, group: goTo, href: child.href, icon: child.icon, keywords: node.name });
        }
      }
    }

    list.push({ id: "ext-site", label: tPalette("viewPublicSite"), group: goTo, href: publicSiteUrl, icon: ExternalLink, external: true, keywords: "open website live" });
    return list;
    // navTree is derived from these inputs; rebuild the list when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, isSuperAdmin, userPermissions, badges, publicSiteUrl, tPalette]);

  // The top bar's Create menu: each entry asks the policy of the form it opens.
  const createItems = useMemo<CreateItem[]>(() => {
    const viewer: AdminViewer = { role, isSuperAdmin, perms: userPermissions };
    const reach = (policyId: string) => canAccessRoute(viewer, policyId);
    const items: CreateItem[] = [];
    if (reach("catalog.create")) items.push({ key: "copy", label: tCreate("bookCopy"), href: "/admin/catalogs/add", icon: BookPlus });
    if (reach("books.upload")) items.push({ key: "ebook", label: tCreate("ebook"), href: EBOOKS_UPLOAD_PATH, icon: CloudUpload });
    if (reach("theses.create")) items.push({ key: "thesis", label: tCreate("thesis"), href: "/admin/theses/create", icon: GraduationCap });
    if (reach("publications.create")) items.push({ key: "article", label: tCreate("article"), href: "/admin/publications/new", icon: ScrollText });
    if (reach("posts.create")) items.push({ key: "post", label: tCreate("post"), href: "/admin/posts/new", icon: Newspaper });
    if (reach("announcements.create")) items.push({ key: "announcement", label: tCreate("announcement"), href: "/admin/announcements/new", icon: Megaphone });
    return items;
  }, [role, isSuperAdmin, userPermissions, tCreate]);

  // Longest-match over every href in the tree: /admin/books, /admin/books/upload
  // and /admin/books/duplicates are nested, so a plain prefix test would mark two
  // entries current at once. See lib/admin/nav-active.ts.
  const navHrefs = navTree.flatMap((node) =>
    node.type === "link" ? [node.href] : node.children.map((child) => child.href),
  );
  const isActive = makeIsActive(pathname, navHrefs, { exact: ["/admin"] });

  // Stable, locale-independent group key — the persisted open-state must not
  // change when the UI language does.
  const activeGroupKey =
    navTree.flatMap((node) =>
      node.type === "group" && node.children.some((c) => isActive(c.href)) ? [node.key] : [],
    )[0] ?? null;

  // Open the group holding the current page by default (deterministic for SSR).
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    activeGroupKey ? { [activeGroupKey]: true } : {},
  );

  useEffect(() => {
    if (localStorage.getItem(COLLAPSED_STORAGE_KEY) === "true") setCollapsed(true);
    try {
      const savedGroups = JSON.parse(localStorage.getItem(GROUPS_STORAGE_KEY) ?? "{}") as Record<string, boolean>;
      setOpenGroups((prev) => ({ ...savedGroups, ...prev }));
    } catch {
      /* corrupted state — keep defaults */
    }
  }, []);

  // Navigating into a section always reveals it, even if previously closed
  // (state adjustment during render — avoids an extra effect pass).
  const [revealedGroup, setRevealedGroup] = useState(activeGroupKey);
  if (activeGroupKey !== revealedGroup) {
    setRevealedGroup(activeGroupKey);
    if (activeGroupKey && !openGroups[activeGroupKey]) {
      setOpenGroups((prev) => ({ ...prev, [activeGroupKey]: true }));
    }
  }

  const toggleGroup = (key: string) => {
    const next = { ...openGroups, [key]: !openGroups[key] };
    setOpenGroups(next);
    localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
  };

  const toggleCollapsed = () => {
    setCollapsed(!collapsed);
    localStorage.setItem(COLLAPSED_STORAGE_KEY, String(!collapsed));
  };

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const list = { tree: navTree, isActive, openGroups, onToggleGroup: toggleGroup };

  return (
    <div className="adm-shell">
      <AdminCommandPalette ref={paletteRef} commands={commands} />

      <aside aria-label={tNav("ariaNavigation")} className="adm-side" data-rail={collapsed || undefined}>
        <div className="adm-side-head">
          <BrandMark rail={collapsed} />
        </div>
        <SidebarNav {...list} rail={collapsed} />
        <div className="adm-side-foot">
          <a
            href={publicSiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={collapsed ? tNav("viewPublicSite") : undefined}
            title={collapsed ? tNav("viewPublicSite") : undefined}
            className="adm-row focus-field"
          >
            <ExternalLink className="adm-row-ico" aria-hidden="true" />
            {!collapsed && <span className="adm-row-name">{tNav("viewPublicSite")}</span>}
          </a>
        </div>
      </aside>

      <NavDrawer open={drawerOpen} onClose={closeDrawer} account={account} publicSiteUrl={publicSiteUrl}>
        <SidebarNav {...list} rail={false} onNavigate={closeDrawer} />
      </NavDrawer>

      <div className="adm-column">
        <Topbar
          crumbs={buildCrumbs(pathname, navTree, isActive, tTopbar)}
          createItems={createItems}
          account={account}
          publicSiteUrl={publicSiteUrl}
          rail={collapsed}
          onToggleRail={toggleCollapsed}
          drawerOpen={drawerOpen}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenSearch={() => paletteRef.current?.open()}
        />

        {/* The page. Its padding is two variables on .adm-main, so a page that
            runs edge to edge (the dashboard, the page heading band) can undo
            them without knowing the numbers. The inner wrapper caps the
            measure; it creates no scroll container, so `position: sticky`
            inside a page still resolves against <main>. */}
        <main className="adm-main">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
