import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader, StatusBadge } from "@/components/admin/kit";
import { requireRouteAccess, canRoute } from "@/lib/admin/route-guard";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { loadMembershipQueue } from "@/lib/admin/memberships-server";
import { isQueueTab, tabCounts } from "@/lib/institutional/queue";
import MembershipsClient from "./_components/MembershipsClient";

export const dynamic = "force-dynamic";

/**
 * PTEC institutional memberships (docs/INSTITUTIONAL-ACCESS.md, Phase 3): the
 * requests readers made from their dashboard, and every decision since. One
 * read; the tabs and their counts are views over it (lib/institutional/queue.ts).
 */
export default async function MembershipsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  if (!institutionalAccessEnabled()) notFound();
  const { supabase, userId } = await requireRouteAccess("memberships.manage");

  const [t, params, queue, canOpenProfile] = await Promise.all([
    getTranslations("adminMemberships"),
    searchParams,
    loadMembershipQueue(supabase),
    canRoute("users.profile"),
  ]);

  const tab = isQueueTab(params.tab) ? params.tab : "pending";
  const query = typeof params.q === "string" ? params.q.slice(0, 200) : "";

  if (!queue.ok) {
    return (
      <div className="w-full space-y-6">
        <PageHeader title={t("title")} description={t("description")} />
        {/* A failed read is never an empty queue: "nobody has asked" and "we
            could not look" are opposite statements. */}
        <div role="alert" className="rounded-2xl border border-danger-line bg-danger-soft px-5 py-4 text-sm text-danger-text">
          <div className="font-semibold">{t("unavailable.title")}</div>
          <div className="mt-1">{queue.missingTable ? t("unavailable.missingTable") : t("unavailable.body")}</div>
        </div>
      </div>
    );
  }

  const now = new Date();
  const counts = tabCounts(queue.rows, now);

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          counts.pending > 0 ? (
            <StatusBadge tone="warning" className="px-2.5 py-1 text-xs">
              {t("pendingBadge", { count: counts.pending })}
            </StatusBadge>
          ) : undefined
        }
      />
      <MembershipsClient
        rows={queue.rows}
        counts={counts}
        initialTab={tab}
        initialQuery={query}
        viewerId={userId}
        nowIso={now.toISOString()}
        canOpenProfile={canOpenProfile}
      />
    </div>
  );
}
