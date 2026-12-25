"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { SearchField } from "@/components/admin/kit";
import { withUpdatedParams } from "@/lib/admin/ebooks-url";

/** The search box, with the filters beside it. */
export default function EbookToolbar({ children }: { children?: React.ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminEbooks.toolbar");
  const [query, setQuery] = useUrlSearch(searchParams.get("q") ?? "", (q) =>
    router.push(withUpdatedParams(searchParams, { q: q || null }), { scroll: false }),
  );

  return (
    <div className="adm-tools ebk-tools" role="search">
      <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaceholder")} />
      {children}
    </div>
  );
}
