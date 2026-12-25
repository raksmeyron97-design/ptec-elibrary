import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import type { createServiceClient } from "@/lib/supabase/server";
import CatalogCover from "../../_components/CatalogCover";

/** The six newest records, to see that the last one went in, or to go back to it. */
export default async function RecentlyAdded({ supabase }: { supabase: ReturnType<typeof createServiceClient> }) {
  const { data } = await supabase
    .from("catalog_books")
    .select("id, title, category, cover_url, copies_total, created_at")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(0, 5);
  if (!data?.length) return null;

  const [locale, t] = await Promise.all([getLocale(), getTranslations("adminCatalog.isbn")]);
  const day = dateTimeFormat(locale, { day: "numeric", month: "short" });
  return (
    <section aria-labelledby="recently-added" className="ccf-recent">
      <h2 id="recently-added" className="af-h">{t("recentTitle")}</h2>
      <ul>
        {data.map((b) => (
          <li key={b.id}>
            <Link href={`/admin/catalogs/edit/${b.id}`}>
              <CatalogCover coverUrl={b.cover_url} seed={b.id} category={b.category} />
              <span className="adm-title">{b.title}</span>
            </Link>
            <p className="adm-meta">
              {t("copiesCount", { count: b.copies_total ?? 0 })} · {day.format(new Date(b.created_at))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
