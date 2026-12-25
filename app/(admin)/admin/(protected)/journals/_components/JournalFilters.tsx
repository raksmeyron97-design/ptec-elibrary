"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import Pick from "@/components/admin/content/Pick";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { SearchField } from "@/components/admin/kit";

/** Search and "Show" above the journals. Both live in the address. */
export default function JournalFilters({ q, status, options }: { q: string; status: string; options: { value: string; label: string }[] }) {
  const t = useTranslations("adminJournals");
  const router = useRouter();

  function go(change: { q?: string; status?: string }) {
    const next = { q, status, ...change };
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.status !== "all") params.set("status", next.status);
    const qs = params.toString();
    router.push(qs ? `/admin/journals?${qs}` : "/admin/journals", { scroll: false });
  }
  const [query, setQuery] = useUrlSearch(q, (text) => go({ q: text }));

  return (
    <div className="adm-tools ct-tools">
      <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaceholder")} />
      <Pick name="status" label={t("filterStatus")} value={status} onChange={(v) => go({ status: v })} options={options} />
    </div>
  );
}
