"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import StorageDialogShell from "@/components/admin/storage/StorageDialogShell";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import { MAX_CUSTOM_DAYS, SEARCH_RANGES, type SearchRange } from "@/lib/admin/search-insights-shared";

/**
 * The one control that scopes the whole page.
 *
 * Range and comparison live in the URL, so a view is bookmarkable and every
 * section below re-renders against the same window.
 *
 * Refresh is `router.refresh()`, not a reload: the server components re-run
 * and the DOM is reconciled, so scroll position, open menus and focus survive.
 */
export default function InsightsToolbar({
  range,
  from,
  to,
  compare,
  generatedAt,
}: {
  range: SearchRange;
  from?: string;
  to?: string;
  compare: boolean;
  generatedAt: string;
}) {
  const t = useTranslations("adminSearchInsights.toolbar");
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [age, setAge] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [dates, setDates] = useState({ from: from ?? "", to: to ?? "" });

  // "Updated just now" has to keep counting without re-rendering the tree.
  useEffect(() => {
    const tick = () => {
      const minutes = Math.floor((Date.now() - new Date(generatedAt).getTime()) / 60_000);
      setAge(minutes < 1 ? t("justNow") : t("minutesAgo", { count: minutes }));
    };
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [generatedAt, t]);

  const push = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    mutate(next);
    // Any scope change invalidates both tables' page numbers.
    next.delete("page");
    next.delete("apage");
    startTransition(() => router.push(`?${next.toString()}`, { scroll: false }));
  };

  // The rules of parseSearchInsightsFilters: anything else falls back to 30 days.
  const today = generatedAt.slice(0, 10);
  const days = (Date.parse(dates.to) - Date.parse(dates.from)) / 86_400_000;
  const problem = !dates.from || !dates.to
    ? null
    : days < 0
      ? t("custom.order")
      : days >= MAX_CUSTOM_DAYS || dates.from > today
        ? t("custom.limit", { count: MAX_CUSTOM_DAYS })
        : null;

  return (
    <div className="ains-range" aria-busy={pending}>
      <div className="ains-days" role="group" aria-label={t("rangeLabel")}>
        {SEARCH_RANGES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={range === value}
            aria-haspopup={value === "custom" ? "dialog" : undefined}
            onClick={() =>
              value === "custom"
                ? setChoosing(true)
                : push((next) => {
                    next.set("range", value);
                    next.delete("from");
                    next.delete("to");
                  })
            }
          >
            {t(`range.${value}`)}
          </button>
        ))}
      </div>
      <label className="ains-compare">
        <input
          type="checkbox"
          checked={compare}
          onChange={(event) =>
            push((next) => {
              if (event.target.checked) next.delete("compare");
              else next.set("compare", "off");
            })
          }
        />
        {t("compare")}
      </label>
      <button type="button" className="ains-refresh" onClick={() => startTransition(() => router.refresh())} disabled={pending}>
        <RefreshCw className={pending ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
        {t("refresh")}
      </button>
      <span className="ains-age" aria-live="polite">
        {age}
      </span>

      <StorageDialogShell
        open={choosing}
        title={t("custom.title")}
        onClose={() => setChoosing(false)}
        footer={
          <button type="submit" form="ains-dates" className="adm-btn adm-btn--main" disabled={!dates.from || !dates.to || problem !== null}>
            {t("custom.show")}
          </button>
        }
      >
        <form
          id="ains-dates"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            setChoosing(false);
            push((next) => {
              next.set("range", "custom");
              next.set("from", dates.from);
              next.set("to", dates.to);
            });
          }}
        >
          {(["from", "to"] as const).map((key) => (
            <label key={key} className="block">
              <span className={LABEL_CLASS}>{t(`custom.${key}`)}</span>
              <input
                type="date"
                required
                max={today}
                value={dates[key]}
                onChange={(event) => setDates((now) => ({ ...now, [key]: event.target.value }))}
                className={INPUT_CLASS}
                aria-describedby={problem ? "ains-dates-problem" : undefined}
              />
            </label>
          ))}
          {problem && (
            <p id="ains-dates-problem" role="alert" className="text-danger-text sm:col-span-2">
              {problem}
            </p>
          )}
        </form>
      </StorageDialogShell>
    </div>
  );
}
