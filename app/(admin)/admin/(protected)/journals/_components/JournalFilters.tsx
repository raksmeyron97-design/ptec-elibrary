"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";

import { INPUT_CLASS } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";

/**
 * Search and "Show" on one row. The search is a plain GET form, so it works
 * from the address bar and before the page's script arrives; choosing a status
 * keeps whatever is typed.
 */
export default function JournalFilters({
  q,
  status,
  options,
}: {
  q: string;
  status: string;
  options: { value: string; label: string }[];
}) {
  const t = useTranslations("adminJournals");
  const router = useRouter();
  const [text, setText] = useState(q);
  const current = options.find((o) => o.value === status)?.label ?? "";

  function go(nextStatus: string) {
    const params = new URLSearchParams();
    if (text.trim()) params.set("q", text.trim());
    if (nextStatus !== "all") params.set("status", nextStatus);
    const qs = params.toString();
    router.push(qs ? `/admin/journals?${qs}` : "/admin/journals");
  }

  return (
    <form
      method="get"
      action="/admin/journals"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(status);
      }}
      className="flex flex-col gap-3 p-4 sm:flex-row"
    >
      <div className="relative min-w-0 flex-1">
        <button
          type="submit"
          aria-label={t("searchLabel")}
          className="focus-field absolute inset-y-0 left-0 flex w-11 items-center justify-center rounded-lg text-text-muted hover:text-text-heading"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          name="q"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          className={`${INPUT_CLASS} pl-11 max-sm:text-base`}
        />
      </div>
      <div className="sm:w-56">
        <SearchableSelect
          menuClassName="adm-menu"
          name="status"
          options={options}
          value={status}
          onChange={go}
          ariaLabel={`${t("filterStatus")}: ${current}`}
          chevron="down"
          placement="bottom"
          searchPlaceholder={t("searchOptions")}
          searchLabel={t("searchIn", { field: t("filterStatus") })}
          noResultsText={t("noOptions")}
        />
      </div>
    </form>
  );
}
