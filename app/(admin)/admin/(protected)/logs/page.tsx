import { getAdminIdentity } from "@/lib/auth/admin-identity";
import SecurityLogsClient, { type ClientFilters } from "./_components/SecurityLogsClient";
import { queryActivity, type ActivityFilters } from "@/lib/admin/activity-log";
import {
  RESOURCE_TYPES,
  maskEmail,
  type ActivityTab,
  type EventStatus,
  type RangePreset,
  type ResourceType,
} from "@/lib/admin/activity-log-shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";

// Logs are session-dependent + contain personal data: never prerender or cache.
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminLogs");
  return { title: `${t("title")} - PTEC Library`, robots: { index: false, follow: false } };
}

const TABS: ActivityTab[] = ["all", "downloads", "views", "security", "account", "admin"];
const RANGES: RangePreset[] = ["24h", "7d", "30d", "90d", "custom"];
const STATUSES: EventStatus[] = ["authorized", "denied", "failed", "success"];
const PAGE_SIZE = 20;

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export default async function AdminLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  /* `canRead("users")` decides whether an actor's name becomes a link to their
     profile. The logs page admits admin and super_admin, both of which hold
     `users: write` by default — but `users` is delegable on /admin/roles, so a
     super admin can take it away, and a link that 403s is exactly the dead end
     the registry exists to prevent. Asked, not assumed. */
  const { canRead } = await requireRouteAccess("logs.activity");
  const canOpenUserProfile = canRead("users");

  const identity = await getAdminIdentity();
  const canSeePersonal = identity.isSuperAdmin || identity.role === "super_admin";

  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) as string | undefined;

  const filters: ActivityFilters = {
    range: pick<RangePreset>(one("range"), RANGES, "24h"),
    customStart: one("start") ?? null,
    customEnd: one("end") ?? null,
    tab: pick<ActivityTab>(one("tab"), TABS, "all"),
    resourceType: pick<ResourceType | "all">(one("resource"), ["all", ...RESOURCE_TYPES], "all"),
    status: pick<EventStatus | "all">(one("status"), ["all", ...STATUSES], "all"),
    search: (one("q") ?? "").slice(0, 120),
    page: Math.max(0, parseInt(one("page") ?? "0", 10) || 0),
    pageSize: PAGE_SIZE,
  };

  const result = await queryActivity(filters);

  // Never ship raw personal data to admins who lack the reveal privilege — mask
  // the email at the server boundary so it isn't even present in the payload.
  if (!canSeePersonal) {
    result.events = result.events.map((e) => ({ ...e, actorEmail: maskEmail(e.actorEmail) }));
  }

  const clientFilters: ClientFilters = {
    range: filters.range,
    tab: filters.tab,
    resourceType: filters.resourceType,
    status: filters.status,
    search: filters.search,
    customStart: filters.customStart ?? null,
    customEnd: filters.customEnd ?? null,
  };

  return (
    <SecurityLogsClient
      result={result}
      filters={clientFilters}
      canSeePersonal={canSeePersonal}
      canOpenUserProfile={canOpenUserProfile}
    />
  );
}
