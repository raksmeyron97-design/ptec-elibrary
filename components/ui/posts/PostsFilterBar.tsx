"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { FilterLink, useClientNav } from "@/components/ui/books/ClientNavWrapper";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import type { PostCategory } from "@/lib/admin/posts-shared";
import { play } from "@/lib/motion/play";

type Option = { value: string; label: string };

/**
 * The listing's one row of controls: the kinds of post as text tabs, then year
 * and order. Tabs are real links, so they are crawlable and work before the
 * script does. Every choice lives in the address.
 *
 * From `md` the row sticks: under the phone header at `--ptec-sticky-top`, and
 * from `lg` under the floating menu while that is on screen (posts.css).
 */
export default function PostsFilterBar({
  basePath,
  category,
  year,
  when,
  sort,
  categories,
  years,
  totalCount,
  sortOptions,
}: {
  basePath: string;
  category?: string;
  year?: string;
  when?: string;
  sort?: string;
  categories: { key: PostCategory; count: number }[];
  years: number[];
  totalCount: number;
  sortOptions: Option[];
}) {
  const t = useTranslations("posts");
  const { navigate } = useClientNav();
  const searchParams = useSearchParams();
  const address = searchParams.toString();

  // `when` only ever matches events, so an address that carries it alone is
  // showing the Events tab in all but name.
  const active = category && category !== "All" ? category : when ? "Event" : "All";

  function hrefWith(changes: Record<string, string | undefined>): string {
    const p = new URLSearchParams(address);
    for (const [key, value] of Object.entries(changes)) {
      if (value) p.set(key, value);
      else p.delete(key);
    }
    p.delete("page");
    const qs = p.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  }

  // The bar is stuck once the line just above it has left the top.
  const sentinel = useRef<HTMLSpanElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A choice made far down the list answers from the top of the new one.
  const shown = useRef(address);
  useLayoutEffect(() => {
    if (shown.current === address) return;
    shown.current = address;
    const el = sentinel.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start", behavior: "instant" });
  }, [address]);

  // The marker under the active tab slides over from the tab it was under.
  const marker = useRef<HTMLSpanElement>(null);
  const markerWas = useRef<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = marker.current;
    const tab = el?.closest("li");
    if (!el || !tab) return;
    const now = { left: tab.offsetLeft, width: tab.offsetWidth };
    // On a phone the row scrolls sideways; keep the chosen tab in it.
    const row = tab.parentElement;
    if (row && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    }
    const was = markerWas.current;
    markerWas.current = now;
    if (!was || !now.width || was.left === now.left) return;
    play(
      el,
      [
        { transformOrigin: "0 0", transform: `translateX(${was.left - now.left}px) scaleX(${was.width / now.width})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      220,
    );
  }, [active]);

  const tabs = [
    { key: "All", count: totalCount },
    ...categories.map((c) => ({ key: c.key as string, count: c.count })),
  ];

  return (
    <>
      <span ref={sentinel} aria-hidden="true" className="block h-px scroll-mt-[var(--ptec-sticky-top)]" />
      <div
        data-stuck={stuck || undefined}
        className="posts-bar flex flex-wrap items-center justify-between gap-x-8 border-b border-divider bg-bg-app"
      >
        <nav aria-label={t("categoriesTitle")} className="max-w-full">
          <ul className="relative flex list-none gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => {
              const on = tab.key === active;
              return (
                <li key={tab.key} className="relative shrink-0">
                  <FilterLink
                    href={hrefWith({
                      category: tab.key === "All" ? undefined : tab.key,
                      when: tab.key === "Event" ? when : undefined,
                    })}
                    aria-current={on ? "true" : undefined}
                    className={`focus-field focus-inset inline-flex min-h-[54px] items-center gap-1.5 whitespace-nowrap rounded-sm text-[16px] no-underline transition-colors duration-150 ${
                      on ? "font-semibold text-brand" : "text-text-body hover:text-brand"
                    }`}
                  >
                    {t(`categoryTab.${tab.key}` as never)}
                    <span className="text-[14px] font-normal tabular-nums text-text-muted">{tab.count}</span>
                  </FilterLink>
                  {on && (
                    <span ref={marker} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-brand" />
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-7">
          {years.length > 0 && (
            <SearchableSelect
              name="year"
              appearance="text"
              value={year ?? ""}
              onChange={(value) => navigate(hrefWith({ year: value || undefined }))}
              options={[{ value: "", label: t("yearAll") }, ...years.map((y) => ({ value: String(y), label: String(y) }))]}
              ariaLabel={t("yearLabel")}
              chevron="down"
              placement="bottom"
              searchPlaceholder={t("findYear")}
              searchLabel={t("findYear")}
              noResultsText={t("nothingFound")}
            />
          )}
          <SearchableSelect
            name="sort"
            appearance="text"
            value={sort || "newest"}
            onChange={(value) => navigate(hrefWith({ sort: value === "newest" ? undefined : value }))}
            options={sortOptions}
            ariaLabel={t("sortLabel")}
            chevron="down"
            placement="bottom"
            searchPlaceholder={t("findSort")}
            searchLabel={t("findSort")}
            noResultsText={t("nothingFound")}
          />
        </div>
      </div>

      {active === "Event" && (
        <nav aria-label={t("eventWhenLabel")} className="pt-2">
          <ul className="flex list-none gap-6 text-[15px]">
            {[
              { value: undefined, label: t("eventWhenAll") },
              { value: "upcoming", label: t("eventWhenUpcoming") },
              { value: "past", label: t("eventWhenPast") },
            ].map((o) => {
              const on = (when || undefined) === o.value;
              return (
                <li key={o.value ?? "all"}>
                  <FilterLink
                    href={hrefWith({ category: "Event", when: o.value })}
                    aria-current={on ? "true" : undefined}
                    className={`focus-field inline-flex min-h-11 items-center rounded-sm no-underline transition-colors duration-150 ${
                      on ? "font-semibold text-brand" : "text-text-body hover:text-brand"
                    }`}
                  >
                    {o.label}
                  </FilterLink>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
