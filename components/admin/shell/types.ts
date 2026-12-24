import type { AppRole } from "@/lib/types/roles";

export type NavIcon = React.ComponentType<{ className?: string; style?: React.CSSProperties }>;

/** An actionable count attached to a nav destination.
 *  "critical" → something is broken; "attention" → work is waiting. */
export type BadgeInfo = { count: number; severity: "critical" | "attention" };

export type NavChild = {
  name: string;
  href: string;
  /** Not drawn in the sidebar's child rows; the command palette uses it. */
  icon: NavIcon;
  badge?: BadgeInfo;
};

/** Which caption a top-level entry sits under. Entries with none come first. */
export type NavSection = "library" | "system";

export type NavNode = { section?: NavSection } & (
  | { type: "link"; name: string; href: string; icon: NavIcon; badge?: BadgeInfo }
  /** `key` is the stable, locale-independent id (open-state storage etc.);
   *  `name` is the translated label. */
  | { type: "group"; key: string; name: string; icon: NavIcon; children: NavChild[] }
);

/** Translator narrowed to what the shell needs. */
export type NavT = (key: string, values?: Record<string, string | number>) => string;

/** One entry of the top bar's Create menu. */
export type CreateItem = { key: string; label: string; href: string; icon: NavIcon };

/** One step of the top bar's trail. No `href` = plain text. */
export type Crumb = { label: string; href?: string };

export type ShellAccount = {
  email: string | undefined;
  fullName: string | null;
  avatarUrl: string | null;
  role: AppRole;
  roleLabel: string;
};
