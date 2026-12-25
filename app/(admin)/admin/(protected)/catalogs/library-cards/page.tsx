// app/admin/catalogs/library-cards/page.tsx
//
// Koha Phase 7/8: link a reader's e-Library account to their Koha library card,
// at the desk, so they see their own loans and holds in My Library
// (docs/KOHA-PATRONS.md). Opening this page needs catalog WRITE: it shows
// readers' names and emails and Koha patron details.

import { getLocale, getTranslations } from "next-intl/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { EmptyState, PageHeader } from "@/components/admin/kit";
import { dateTimeFormat, numberFormat, phnomPenhDay } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import { chunked, pagedScan } from "@/lib/db/paged-scan";
import { createServiceClient } from "@/lib/supabase/server";
import { kohaReadsPatrons } from "@/lib/koha/patron-server";
import CatalogStats from "../_components/CatalogStats";
import CatalogTabs from "../_components/CatalogTabs";
import LinkCard from "./_components/LinkCard";
import LinkedFilters from "./_components/LinkedFilters";
import LinkedReaders, { type LinkRow } from "./_components/LinkedReaders";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const LINK_CAP = 20_000;

type Link = { profile_id: string; card_hint: string; linked_by: string | null; linked_at: string };
type Person = { id: string; email: string | null; full_name: string | null };

export default async function LibraryCardsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { userId } = await requireRouteAccess("catalog.library-cards");
  const on = kohaReadsPatrons();
  const t = await getTranslations("adminCatalog.cards");
  const tu = await getTranslations("adminCatalog.ui");
  const locale = await getLocale();
  const nf = numberFormat(locale);

  const sp = (await searchParams) ?? {};
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : (sp[k] as string | undefined)) ?? "";
  const q = one("q").trim().slice(0, 100);
  const by = one("by") === "me" ? "me" : "";

  const header = <PageHeader title={t("title")} description={t("intro")} />;
  const notice = (text: string) => (
    <div className="adm-page cat">
      {header}
      <CatalogTabs active="cards" canCards />
      <p role="status" className="cat-hint adm-word--wait">{text}</p>
    </div>
  );
  if (!on) return notice(t("off"));

  const db = createServiceClient();
  const scan = await pagedScan<Link>(
    (from, to) =>
      db
        .from("koha_patron_links")
        .select("profile_id, card_hint, linked_by, linked_at")
        .order("linked_at", { ascending: false })
        .order("profile_id", { ascending: true })
        .range(from, to),
    LINK_CAP,
  );
  if (scan.error) {
    const missing = scan.error.code === "42P01" || scan.error.code === "PGRST205";
    return notice(missing ? t("missingTable") : t("loadFailed"));
  }
  const links = scan.data;

  const people = new Map<string, Person>();
  for (const ids of chunked([...new Set(links.flatMap((l) => (l.linked_by ? [l.profile_id, l.linked_by] : [l.profile_id])))])) {
    const { data } = await db.from("profiles").select("id, email, full_name").in("id", ids);
    for (const p of (data ?? []) as Person[]) people.set(p.id, p);
  }

  const month = phnomPenhDay(new Date().toISOString())?.slice(0, 7);
  const words = q.toLowerCase();
  const found = links
    .filter((l) => !by || l.linked_by === userId)
    .filter((l) => {
      const p = people.get(l.profile_id);
      return !words || [p?.full_name, p?.email, l.card_hint].some((v) => v?.toLowerCase().includes(words));
    });
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(one("page")) || 1), totalPages);
  const from = (page - 1) * PAGE_SIZE;
  const day = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const rows = found.slice(from, from + PAGE_SIZE).map((l): LinkRow => {
    const p = people.get(l.profile_id);
    const linker = l.linked_by ? people.get(l.linked_by) : undefined;
    const linkerName = linker?.full_name ?? linker?.email ?? null;
    return {
      profileId: l.profile_id,
      name: p?.full_name ?? null,
      email: p?.email ?? null,
      cardHint: l.card_hint,
      linkedAt: day.format(new Date(l.linked_at)),
      linkedBy: l.linked_by === userId ? t("byYou") : linkerName ? t("byName", { name: linkerName }) : null,
    };
  });
  const cut = scan.truncated;

  return (
    <div className="adm-page cat">
      {header}
      <CatalogStats
        label={t("stats.label")}
        unknown={tu("unknown")}
        items={[
          { label: t("stats.linked"), value: cut ? null : nf.format(links.length), note: t("stats.linkedNote") },
          {
            label: t("stats.month"),
            value: nf.format(links.filter((l) => phnomPenhDay(l.linked_at)?.slice(0, 7) === month).length),
            note: t("stats.monthNote"),
          },
          { label: t("stats.mine"), value: cut ? null : nf.format(links.filter((l) => l.linked_by === userId).length), note: t("stats.mineNote") },
        ]}
      />
      <CatalogTabs active="cards" canCards />

      <LinkCard />

      <section className="cat-part" aria-labelledby="cards-linked-heading">
        <h2 id="cards-linked-heading">{t("linkedTitle")}</h2>
        <LinkedFilters by={by} filtered={!!q || !!by} count={t("count", { count: found.length, n: nf.format(found.length) })} />
        {rows.length === 0 ? (
          <EmptyState
            title={links.length ? t("emptyTitle") : t("blankTitle")}
            description={links.length ? t("emptyBody") : t("blankBody")}
          />
        ) : (
          <LinkedReaders rows={rows} />
        )}
        <div className="cat-pages">
          <Pagination
            variant="bar"
            currentPage={page}
            totalPages={totalPages}
            totalItems={found.length}
            pageSize={PAGE_SIZE}
            searchParams={{ ...(q ? { q } : {}), ...(by ? { by } : {}), page: String(page) }}
            basePath="/admin/catalogs/library-cards"
            formatNumber={(n) => nf.format(n)}
            summary={tu("range", { from: nf.format(from + 1), to: nf.format(from + rows.length), total: nf.format(found.length) })}
          />
        </div>
      </section>
    </div>
  );
}
