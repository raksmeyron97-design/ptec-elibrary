"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Upload,
  BookOpen,
  BookCopy,
  Copy,
  Link2Off,
  Library,
  FileText,
  Users,
  LogOut,
  ExternalLink,
  Menu,
  X,
  GraduationCap,
  ScrollText,
  BookMarked,
  Megaphone,
  Newspaper,
  BarChart3,
  Shield,
  ShieldAlert,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle,
  UserCheck,
  Search,
  ChevronDown,
  ChevronRight,
  Settings,
  BookPlus,
  ClipboardCheck,
  Route,
  SearchX,
  Gauge,
  Inbox,
  SlidersHorizontal,
  HardDrive,
  Images,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { AppRole, PermLevel } from "@/lib/types/roles";

// Client-safe half only — lib/admin/sidebar-badges.ts is `server-only`.
import { EMPTY_SIDEBAR_BADGES, type SidebarBadges } from "@/lib/admin/sidebar-badges-shared";
import { EBOOKS_UPLOAD_PATH } from "@/lib/admin/ebooks-url";
import { BOOKS_NAV, canReachEntry, hrefFor, type BooksNavKey } from "@/lib/admin/books-nav";
import { canAccessRoute, type AdminViewer } from "@/lib/admin/access-policy";
import { makeIsActive } from "@/lib/admin/nav-active";
import { useState, useEffect, useRef, useMemo } from "react";
import Image from "next/image";
import Avatar from "@/components/ui/Avatar";
import NotificationBell from "@/components/admin/NotificationBell";
import AdminLanguageSwitcher from "@/components/admin/AdminLanguageSwitcher";
import AdminCommandPalette, {
  type AdminCommand,
  type AdminCommandPaletteHandle,
} from "@/components/admin/AdminCommandPalette";

type NavIcon = React.ComponentType<{ className?: string; style?: React.CSSProperties }>;

/** An actionable count attached to a nav destination.
 *  "critical" → something is broken; "attention" → work is waiting. */
type BadgeInfo = { count: number; severity: "critical" | "attention" };

type NavChild = {
  name: string;
  href: string;
  icon: NavIcon;
  badge?: BadgeInfo;
};

type NavNode =
  | { type: "link"; name: string; href: string; icon: NavIcon; badge?: BadgeInfo }
  /** `key` is the stable, locale-independent id (open-state storage etc.);
   *  `name` is the translated label. */
  | { type: "group"; key: string; name: string; icon: NavIcon; children: NavChild[] };

/** Translator narrowed to what the nav needs (adminShell.nav namespace). */
type NavT = (key: string, values?: Record<string, string | number>) => string;


/** Sum of a group's child badges, so a collapsed / closed group still signals
 *  that something inside it needs attention. */
function groupBadgeOf(children: NavChild[]): BadgeInfo | undefined {
  const badges = children.map((c) => c.badge).filter((b): b is BadgeInfo => !!b);
  if (badges.length === 0) return undefined;
  return {
    count: badges.reduce((sum, b) => sum + b.count, 0),
    severity: badges.some((b) => b.severity === "critical") ? "critical" : "attention",
  };
}

/** Visible count pill. Gold = work waiting, rose = something broken; the number
 *  itself carries the meaning, so status is never conveyed by colour alone. */
function CountPill({ badge, className = "" }: { badge: BadgeInfo; className?: string }) {
  const t = useTranslations("adminShell.nav");
  const critical = badge.severity === "critical";
  return (
    <span
      className={`inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-[17px] tabular-nums ${className}`}
      style={{ background: critical ? "var(--ptec-rose)" : "var(--ptec-accent)", color: critical ? "#FFFFFF" : "var(--color-blue-950)" }}
    >
      <span aria-hidden="true">{badge.count > 99 ? "99+" : badge.count}</span>
      <span className="sr-only">
        {t(critical ? "badgeCritical" : "badgeAttention", { count: badge.count })}
      </span>
    </span>
  );
}

/** Small dot on a collapsed-mode icon (the count itself lives in the flyout). */
function CountDot({ severity }: { severity: BadgeInfo["severity"] }) {
  return (
    <span
      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full"
      style={{
        background: severity === "critical" ? "#F43F5E" : "var(--ptec-accent)",
        boxShadow: "0 0 0 2px rgba(13,24,54,0.95)",
      }}
      aria-hidden="true"
    />
  );
}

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
  if (reach("posts.manage"))              content.push({ name: t("posts"),          href: "/admin/posts",           icon: FileText      });
  if (reach("theses.manage"))             content.push({ name: t("theses"),         href: "/admin/theses",          icon: GraduationCap });
  if (reach("publications.manage"))       content.push({ name: t("publications"),   href: "/admin/publications",    icon: ScrollText    });
  if (reach("journals.manage"))           content.push({ name: t("journals"),       href: "/admin/journals",        icon: BookMarked    });
  if (reach("paths.manage"))              content.push({ name: t("learningPaths"),  href: "/admin/paths",           icon: Route         });
  if (reach("announcements.manage"))      content.push({ name: t("announcements"),  href: "/admin/announcements",   icon: Megaphone     });
  if (reach("homepagePhotos.manage"))     content.push({ name: t("homepagePhotos"), href: "/admin/homepage-photos", icon: Images        });

  const insights: NavChild[] = [];
  if (reach("insights.search"))       insights.push({ name: t("searchInsights"), href: "/admin/search-insights", icon: SearchX });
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
  if (books.length)          tree.push({ type: "group", key: "books",          name: t("groupBooks"),          icon: BookOpen,  children: books          });
  if (content.length)        tree.push({ type: "group", key: "content",        name: t("groupContent"),        icon: Newspaper, children: content        });
  if (insights.length)       tree.push({ type: "group", key: "insights",       name: t("groupInsights"),       icon: BarChart3, children: insights       });
  // Standalone link (not folded into a group) — used across every content
  // type, and its permission doesn't line up with either the content-editor
  // or administration audiences specifically. No badge: computing one would
  // mean every admin page load calls the separate storage service just to
  // render the sidebar, which is exactly the coupling CLAUDE.md's "handle
  // storage downtime without crashing the dashboard" rule warns against.
  if (reach("storage.browse")) tree.push({ type: "link", name: t("storage"), href: "/admin/storage", icon: HardDrive });
  if (administration.length) tree.push({ type: "group", key: "administration", name: t("groupAdministration"), icon: Settings,  children: administration });
  return tree;
}

/**
 * The nav is a scroll container (overflow-y-auto), which also clips
 * horizontal overflow — so collapsed-mode tooltips/flyouts must be
 * position:fixed (the aside's transform makes it their containing block,
 * escaping the nav's clip) with a measured top coordinate.
 */
function useFlyout(estimatedHeight: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);

  const show = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) setTop(Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 8)));
  };
  const hide = () => setTop(null);

  return [ref, top, show, hide] as const;
}

/** Top-level standalone link (Dashboard) — tooltip when collapsed. */
function TopLevelLink({
  link,
  active,
  collapsed,
  onClick,
}: {
  link: { name: string; href: string; icon: NavIcon; badge?: BadgeInfo };
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  const Icon = link.icon;
  const [flyRef, flyTop, showFly, hideFly] = useFlyout(40);

  return (
    <div
      ref={flyRef}
      className="relative group/nav-item"
      onMouseEnter={collapsed ? showFly : undefined}
      onMouseLeave={collapsed ? hideFly : undefined}
    >
      <Link
        href={link.href}
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? link.name : undefined}
        title={collapsed ? undefined : link.name}
        className="asb-top relative flex items-center gap-3 rounded-xl text-sm font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
        style={{
          padding: collapsed ? "10px" : "10px 12px",
          justifyContent: collapsed ? "center" : undefined,
        }}
      >
        {/* Gold active indicator bar */}
        {active && (
          <span
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 rounded-r-full"
            style={{ background: "var(--ptec-accent)" }}
          />
        )}
        <Icon
          className="asb-ico shrink-0 transition-transform duration-200 group-hover/nav-item:scale-110"
          style={{ width: "18px", height: "18px" }}
        />
        {!collapsed && <span className="flex-1 truncate">{link.name}</span>}
        {!collapsed && link.badge && <CountPill badge={link.badge} />}
        {collapsed && link.badge && <CountDot severity={link.badge.severity} />}
      </Link>

      {/* Tooltip — shown only in collapsed mode */}
      {collapsed && flyTop !== null && (
        <div className="pointer-events-none fixed z-50 pl-2" style={{ left: "64px", top: flyTop }}>
          <div
            className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-xl"
            style={{ background: "rgba(11,21,48,0.95)", backdropFilter: "blur(8px)" }}
          >
            {link.name}
          </div>
        </div>
      )}
    </div>
  );
}

/** Child link inside an expanded parent group. */
function ChildLink({
  link,
  active,
  onClick,
}: {
  link: NavChild;
  active: boolean;
  onClick: () => void;
}) {
  const Icon = link.icon;

  return (
    <Link
      href={link.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      title={link.name}
      className="asb-child relative flex items-center gap-2.5 rounded-lg text-[13px] font-medium leading-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      style={{ padding: "7px 10px" }}
    >
      {/* Gold tick on the guide line for the active child */}
      <span
        className="absolute -left-[13px] top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-full transition-all duration-150"
        style={{ background: active ? "var(--ptec-accent)" : "transparent" }}
      />
      <Icon
        className="asb-ico shrink-0"
        style={{ width: "15px", height: "15px" }}
      />
      <span className="flex-1 truncate">{link.name}</span>
      {link.badge && <CountPill badge={link.badge} />}
    </Link>
  );
}

/** Parent group: accordion when expanded, hover flyout menu when collapsed. */
function NavGroup({
  group,
  collapsed,
  open,
  onToggle,
  isActive,
  onNavigate,
}: {
  group: { name: string; icon: NavIcon; children: NavChild[] };
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  isActive: (href: string) => boolean;
  onNavigate: () => void;
}) {
  const Icon = group.icon;
  const childActive = group.children.some(c => isActive(c.href));
  const groupBadge = groupBadgeOf(group.children);
  // header (~34px) + rows (~36px each) + padding
  const [flyRef, flyTop, showFly, hideFly] = useFlyout(50 + group.children.length * 36);

  // ── Collapsed sidebar: icon + hover/focus flyout submenu ──
  if (collapsed) {
    const flyoutOpen = flyTop !== null;
    return (
      <div
        ref={flyRef}
        className="relative group/nav-item"
        onMouseEnter={showFly}
        onMouseLeave={hideFly}
        onFocus={showFly}
        onKeyDown={e => { if (e.key === "Escape") hideFly(); }}
      >
        <button
          type="button"
          aria-label={group.name}
          aria-haspopup="menu"
          aria-expanded={flyoutOpen}
          onClick={flyoutOpen ? hideFly : showFly}
          className={`asb-grouptrigger relative flex w-full items-center justify-center rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${childActive ? "is-active" : ""}`}
          style={{ padding: "10px" }}
        >
          {childActive && (
            <span
              className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 rounded-r-full"
              style={{ background: "var(--ptec-accent)" }}
            />
          )}
          <Icon className="asb-ico shrink-0" style={{ width: "18px", height: "18px" }} />
          {groupBadge && <CountDot severity={groupBadge.severity} />}
        </button>

        {/* Flyout submenu — hover or keyboard focus to open, links are clickable */}
        {flyoutOpen && (
        <div
          role="menu"
          aria-label={group.name}
          className="fixed z-50 pl-2"
          style={{ left: "64px", top: flyTop }}
        >
          <div
            className="w-56 rounded-xl py-2 shadow-2xl border border-white/10"
            style={{ background: "rgba(13,24,54,0.97)", backdropFilter: "blur(10px)" }}
          >
            <div
              className="px-3.5 pb-1.5 text-[10px] font-bold uppercase tracking-widest select-none"
              style={{ color: "rgba(255,255,255,0.35)" }}
            >
              {group.name}
            </div>
            <div className="px-2 space-y-0.5">
              {group.children.map(child => {
                const ChildIcon = child.icon;
                const active = isActive(child.href);
                return (
                  <Link
                    key={child.href}
                    href={child.href}
                    role="menuitem"
                    aria-current={active ? "page" : undefined}
                    title={child.name}
                    onClick={() => { hideFly(); onNavigate(); }}
                    className="asb-fly flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium leading-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                  >
                    <ChildIcon className="asb-ico shrink-0" style={{ width: "15px", height: "15px" }} />
                    <span className="flex-1 truncate">{child.name}</span>
                    {child.badge && <CountPill badge={child.badge} />}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
        )}
      </div>
    );
  }

  // ── Expanded sidebar: accordion parent row + indented children ──
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`asb-group w-full flex items-center gap-3 rounded-xl text-sm font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${childActive ? "is-active" : ""}`}
        style={{ padding: "10px 12px" }}
      >
        <Icon className="asb-ico shrink-0" style={{ width: "18px", height: "18px" }} />
        <span className="flex-1 text-left truncate leading-5" title={group.name}>{group.name}</span>
        {/* When closed, a count pill surfaces waiting work inside; fall back to
            a plain active dot only when the current page lives in the group. */}
        {!open && groupBadge ? (
          <CountPill badge={groupBadge} />
        ) : childActive && !open ? (
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "var(--ptec-accent)" }} />
        ) : null}
        <ChevronRight
          className={`shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`}
          style={{ width: "14px", height: "14px", color: "rgba(255,255,255,0.40)" }}
        />
      </button>

      {/* Animated expand/collapse via grid-rows */}
      <div
        className="grid transition-[grid-template-rows] duration-200 ease-in-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden min-h-0">
          <div
            className="ml-[21px] pl-3 py-1 space-y-0.5 border-l"
            style={{ borderColor: "rgba(255,255,255,0.12)" }}
          >
            {group.children.map(child => (
              <ChildLink
                key={child.href}
                link={child}
                active={isActive(child.href)}
                onClick={onNavigate}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function getRoleLabel(role: AppRole, isSuperAdmin: boolean, t: NavT): string {
  if (isSuperAdmin || role === "super_admin") return t("superAdmin");
  if (role === "admin") return t("admin");
  if (role === "librarian") return t("librarian");
  if (role === "staff") return t("staff");
  return role.charAt(0).toUpperCase() + role.slice(1);
}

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
  const router = useRouter();
  const tNav = useTranslations("adminShell.nav");
  const tBrand = useTranslations("adminShell.brand");
  const tTopbar = useTranslations("adminShell.topbar");
  const tPalette = useTranslations("adminShell.palette");
  const tRoles = useTranslations("adminShell.roles");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<AdminCommandPaletteHandle>(null);

  const navTree = getNavTree(role, isSuperAdmin, userPermissions, badges, tNav, institutionalAccess);
  const roleLabel = getRoleLabel(role, isSuperAdmin, tRoles);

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
    if (reach("posts.create")) list.push({ id: "act-post", label: tPalette("createPost"), group: actions, href: "/admin/posts/new", icon: FileText, keywords: "new news article announcement" });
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

  // Longest-match over every href in the tree. /admin/books, /admin/books/upload
  // and /admin/books/duplicates are nested, so the old `pathname.startsWith(href)`
  // marked two entries current at once on a child route. The parent group still
  // highlights, because a group asks whether ANY of its children is active.
  // See lib/admin/nav-active.ts.
  const navHrefs = useMemo(
    () =>
      navTree.flatMap((node) =>
        node.type === "link" ? [node.href] : node.children.map((child) => child.href),
      ),
    [navTree],
  );
  const isActive = makeIsActive(pathname, navHrefs, { exact: ["/admin"] });

  // Stable, locale-independent group key — the persisted open-state must not
  // change when the UI language does.
  const activeGroupKey = (() => {
    for (const node of navTree) {
      if (node.type === "group" && node.children.some(c => isActive(c.href))) return node.key;
    }
    return null;
  })();

  // Open the group holding the current page by default (deterministic for SSR).
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    activeGroupKey ? { [activeGroupKey]: true } : {},
  );

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem("admin-sidebar-collapsed");
    if (saved === "true") setCollapsed(true);
    try {
      const savedGroups = JSON.parse(localStorage.getItem(GROUPS_STORAGE_KEY) ?? "{}") as Record<string, boolean>;
      setOpenGroups(prev => ({ ...savedGroups, ...prev }));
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
      setOpenGroups(prev => ({ ...prev, [activeGroupKey]: true }));
    }
  }

  const toggleGroup = (key: string) => {
    setOpenGroups(prev => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close the mobile drawer on Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev;
      localStorage.setItem("admin-sidebar-collapsed", String(next));
      return next;
    });
  };

  const pageLabel = (() => {
    for (const node of navTree) {
      if (node.type === "link") {
        if (isActive(node.href)) return node.name;
      } else {
        for (const child of node.children) {
          if (isActive(child.href)) return child.name;
        }
      }
    }
    return pathname ? pathname.split("/").pop()?.replace(/-/g, " ") ?? "Admin" : "Admin";
  })();

  const sidebarWidth = mounted && collapsed ? "72px" : "256px";

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-bg-app text-text-heading font-body">

      {/* ── Command palette (⌘K) — permission-scoped actions + navigation ── */}
      <AdminCommandPalette ref={paletteRef} commands={commands} />

      {/* ── Mobile topbar ── */}
      <div
        className="lg:hidden fixed top-0 left-0 right-0 h-14 flex items-center px-4 justify-between z-20 shadow-lg"
        style={{ background: "linear-gradient(160deg, #1E3A8A 0%, #0F2160 100%)" }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center p-0.5"
            style={{ background: "rgba(255,255,255,0.15)" }}
          >
            <Image src="/logo_footer.webp" alt="PTEC" width={24} height={24} className="object-contain" />
          </div>
          <span className="font-bold text-white text-sm tracking-tight">{tBrand("mobileTitle")}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          style={{ color: "rgba(255,255,255,0.80)" }}
          aria-label={mobileOpen ? tNav("closeMenu") : tNav("openMenu")}
          aria-expanded={mobileOpen}
          aria-controls="admin-mobile-nav"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-30"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        id="admin-mobile-nav"
        aria-label={tNav("ariaNavigation")}
        role={mobileOpen ? "dialog" : undefined}
        aria-modal={mobileOpen ? true : undefined}
        className={`
          fixed inset-y-0 left-0 z-40 flex flex-col admin-sidebar
          transform transition-all duration-300 ease-in-out
          lg:relative lg:h-full lg:translate-x-0 lg:shrink-0
          ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        `}
        style={{ width: sidebarWidth }}
      >
        {/* ── Logo header ── */}
        <div
          className="flex items-center border-b border-white/10 shrink-0 overflow-hidden"
          style={{
            padding: collapsed ? "18px 16px" : "18px 20px",
            minHeight: "68px",
            justifyContent: collapsed ? "center" : "flex-start",
            gap: collapsed ? 0 : "12px",
          }}
        >
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 p-1 transition-all duration-200"
            style={{ background: "rgba(255,255,255,0.15)", backdropFilter: "blur(8px)" }}
          >
            <Image src="/logo_footer.webp" alt="PTEC Logo" width={32} height={32} className="object-contain" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-bold text-base tracking-tight text-white leading-tight">{tBrand("library")}</div>
              <div
                className="text-[11px] font-medium tracking-wide"
                style={{ color: "rgba(255,255,255,0.40)" }}
              >
                {tBrand("panel")}
              </div>
            </div>
          )}
        </div>

        {/* ── Navigation: parent groups with expandable children ── */}
        <nav
          aria-label={tNav("ariaSections")}
          className="flex-1 overflow-y-auto space-y-1"
          style={{ padding: collapsed ? "12px 8px" : "12px 10px" }}
        >
          {!collapsed && (
            <div
              className="px-3 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-widest select-none"
              style={{ color: "rgba(255,255,255,0.32)" }}
            >
              {tNav("menu")}
            </div>
          )}
          {navTree.map((node, i) => {
            const prev = navTree[i - 1];
            // Divider between the run of standalone links and the first group.
            const showDivider = node.type === "group" && prev?.type === "link";
            return (
              <div key={node.type === "link" ? node.href : node.key}>
                {showDivider && (
                  <div
                    className="my-2"
                    style={{ borderTop: "1px solid rgba(255,255,255,0.08)", marginInline: collapsed ? 4 : 6 }}
                    aria-hidden="true"
                  />
                )}
                {node.type === "link" ? (
                  <TopLevelLink
                    link={node}
                    active={isActive(node.href)}
                    collapsed={collapsed}
                    onClick={() => setMobileOpen(false)}
                  />
                ) : (
                  <NavGroup
                    group={node}
                    collapsed={collapsed}
                    open={!!openGroups[node.key]}
                    onToggle={() => toggleGroup(node.key)}
                    isActive={isActive}
                    onNavigate={() => setMobileOpen(false)}
                  />
                )}
              </div>
            );
          })}
        </nav>

        {/* ── Footer ── */}
        <div
          className="border-t border-white/10 shrink-0 space-y-0.5"
          style={{ padding: collapsed ? "10px 8px" : "10px 10px" }}
        >
          {/* Collapse toggle — desktop only */}
          <button
            type="button"
            onClick={toggleCollapsed}
            className="asb-foot asb-foot--dim hidden lg:flex w-full items-center gap-2.5 rounded-xl cursor-pointer"
            style={{
              padding: collapsed ? "9px" : "9px 12px",
              justifyContent: collapsed ? "center" : undefined,
            }}
            aria-label={collapsed ? tNav("expandSidebar") : tNav("collapseSidebar")}
          >
            {collapsed
              ? <PanelLeftOpen className="w-4 h-4 shrink-0" />
              : (
                <>
                  <PanelLeftClose className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-medium">{tNav("collapse")}</span>
                </>
              )
            }
          </button>

          {/* Email */}
          {!collapsed && email && (
            <div
              className="px-3 py-1.5 text-[10px] font-mono truncate"
              style={{ color: "rgba(255,255,255,0.30)" }}
            >
              {email}
            </div>
          )}

          {/* View public site */}
          <a
            href={
              process.env.NEXT_PUBLIC_ROOT_DOMAIN
                ? `https://${process.env.NEXT_PUBLIC_ROOT_DOMAIN}`
                : "https://library.ptec.edu.kh"
            }
            target="_blank"
            rel="noopener noreferrer"
            className="asb-foot flex items-center gap-2.5 rounded-xl cursor-pointer"
            style={{
              padding: collapsed ? "9px" : "9px 12px",
              justifyContent: collapsed ? "center" : undefined,
            }}
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="text-xs font-medium">{tNav("viewPublicSite")}</span>}
          </a>

          {/* Sign out */}
          <form action="/admin/auth/signout" method="POST">
            <button
              type="submit"
              className="asb-foot asb-foot--danger flex w-full items-center gap-2.5 rounded-xl cursor-pointer"
              style={{
                padding: collapsed ? "9px" : "9px 12px",
                justifyContent: collapsed ? "center" : undefined,
              }}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="text-xs font-medium">{tNav("signOut")}</span>}
            </button>
          </form>
        </div>
      </aside>

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col min-h-0 pt-14 lg:pt-0 overflow-hidden">

        {/* Desktop topbar */}
        <header className="dash-topbar hidden h-16 shrink-0 items-center gap-4 px-7 lg:flex">
          {/* Left: page title */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className="w-1.5 h-5 rounded-full shrink-0"
              style={{ background: "linear-gradient(to bottom, var(--ptec-accent), var(--ptec-indigo))" }}
            />
            {/* Contextual label only — each page owns its real <h1>. */}
            <span className="text-sm font-semibold text-text-heading capitalize truncate">{pageLabel}</span>

          </div>

          {/* Center: one search surface — opens the ⌘K command palette (actions,
              pages and an e-book search) instead of a second, separate box. */}
          <button
            type="button"
            onClick={() => paletteRef.current?.open()}
            aria-haspopup="dialog"
            aria-keyshortcuts="Meta+K Control+K"
            className="dash-topbar-search hidden max-w-sm flex-1 items-center gap-2 px-3 py-2 text-left xl:flex"
          >
            <Search className="h-4 w-4 shrink-0 text-[var(--dash-ink-3)]" />
            {/* This is a real label (not a placeholder), so it must clear WCAG
                AA 4.5:1 against the near-white field — hence ink-2, not the
                decorative ramp. */}
            <span className="flex-1 text-sm text-[var(--dash-ink-2)]">
              {tTopbar("searchLabel")}
            </span>
            <kbd className="hidden select-none items-center rounded border border-[var(--dash-line)] bg-[var(--dash-line-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--dash-ink-3)] sm:inline-flex">
              ⌘K
            </kbd>
          </button>

          {/* Right: actions + avatar */}
          <div className="flex items-center gap-2 shrink-0">

            {/* EN/ខ្មែរ locale toggle (cookie-driven) */}
            <AdminLanguageSwitcher />

            {/* Notification bell — self-contained with polling + slide panel */}
            <NotificationBell />

            {/* Profile settings shortcut */}
            <button
              type="button"
              className="dash-topbar-btn flex h-9 w-9 cursor-pointer items-center justify-center"
              aria-label={tTopbar("openProfileSettings")}
              onClick={() => router.push("/admin/profile")}
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            {/* Divider */}
            <div className="w-px h-6 bg-divider mx-1" />

            {/* Avatar profile dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen(prev => !prev)}
                className="dash-topbar-btn flex cursor-pointer items-center gap-2.5 px-2 py-1.5"
                aria-label={tTopbar("openProfileMenu")}
                aria-expanded={profileOpen}
              >
                <Avatar url={avatarUrl} name={fullName} email={email ?? "admin"} size={32} />
                {/* Name + role */}
                <div className="hidden min-w-0 max-w-[140px] flex-col items-start xl:flex">
                  <span className="max-w-full truncate text-xs font-semibold leading-tight text-text-heading">
                    {fullName ?? email?.split("@")[0] ?? "Admin"}
                  </span>
                  {/* ink-3, not the decorative ramp: #94A3B8 on white was 2.8:1
                      — below WCAG AA for this 10px label. #64748B clears 4.5:1. */}
                  <span className="max-w-full truncate text-[10px] leading-tight text-[var(--dash-ink-3)]">
                    {roleLabel}
                  </span>
                </div>
                <ChevronDown
                  aria-hidden="true"
                  className={`dash-topbar-chevron h-3.5 w-3.5 transition-transform duration-200 ${profileOpen ? "rotate-180" : ""}`}
                />
              </button>

              {/* Dropdown panel */}
              {profileOpen && (
                <div
                  className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-[var(--dash-line)] bg-[var(--dash-surface)] shadow-[var(--dash-elev-3)]"
                >
                  {/* User info header */}
                  <div className="flex items-center gap-3 border-b border-[var(--dash-line)] p-4">
                    <Avatar url={avatarUrl} name={fullName} email={email ?? "admin"} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-text-heading">
                        {fullName ?? email?.split("@")[0] ?? "Admin"}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[var(--dash-ink-3)]">{email}</div>
                      <div className="mt-1.5">
                        <span
                          className={`dash-rolechip dash-rolechip--${
                            isSuperAdmin || role === "super_admin"
                              ? "super"
                              : role === "admin"
                                ? "admin"
                                : "staff"
                          }`}
                        >
                          {roleLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="p-2">
                    <Link
                      href="/admin/profile"
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-[var(--dash-ink-2)] transition-colors duration-200 hover:bg-[var(--dash-line-subtle)]"
                      onClick={() => setProfileOpen(false)}
                    >
                      <UserCircle className="h-[15px] w-[15px]" aria-hidden="true" />
                      <span>{tTopbar("myProfile")}</span>
                    </Link>

                    <a
                      href={
                        process.env.NEXT_PUBLIC_ROOT_DOMAIN
                          ? `https://${process.env.NEXT_PUBLIC_ROOT_DOMAIN}`
                          : "https://library.ptec.edu.kh"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-[var(--dash-ink-2)] transition-colors duration-200 hover:bg-[var(--dash-line-subtle)]"
                      onClick={() => setProfileOpen(false)}
                    >
                      <ExternalLink className="h-[15px] w-[15px]" aria-hidden="true" />
                      <span>{tNav("viewPublicSite")}</span>
                    </a>

                    <div className="mx-2 my-1 h-px bg-[var(--dash-line)]" />

                    <form action="/admin/auth/signout" method="POST">
                      {/* --ptec-danger, not #EF4444: the latter is 3.8:1 on
                          white and fails AA for 14px text. */}
                      <button
                        type="submit"
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-[var(--ptec-danger)] transition-colors hover:bg-[var(--ptec-danger-soft)]"
                      >
                        <LogOut className="h-[15px] w-[15px]" aria-hidden="true" />
                        <span>{tNav("signOut")}</span>
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content.

            The padding stays on <main> itself (px-7 = 28px, py-6 = 24px) —
            the dashboard bleeds its shell background edge-to-edge with a
            matching `-mx-7 -my-6`, which resolves against this content box.
            Change one and you must change the other.

            The inner wrapper caps the reading measure at 1440px and centres
            it. A plain div creates no new scroll container or containing
            block, so `.dash-navbar`'s `position: sticky` still resolves
            against <main>. */}
        <main className="flex-1 overflow-y-auto bg-[var(--dash-bg)] px-7 py-6">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
