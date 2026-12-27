import { ArrowRight } from "lucide-react";
import type { LearningPathSummary, PathProgressRecord } from "@/app/actions/learning-paths";
import { Link } from "@/i18n/navigation";
import { LangText } from "@/components/ui/core/LangText";
import { progressPercent, progressState } from "@/lib/learning-paths/format";
import PathCovers from "./PathCovers";
import { pathDescription, pathMeta, pathTitle } from "./path-meta";

type TFn = (key: string, values?: Record<string, string | number>) => string;

/**
 * One path as a row: a real cover, its title, one line on it, its figures.
 * The grade table, the "other paths" row and "More paths like this" all draw
 * their paths with it. The link is named by the path's FULL title, whatever
 * short form the cell shows.
 */
export default function PathCell({
  path,
  covers,
  title,
  eyebrow,
  eyebrowClassName = "",
  fan = false,
  progress,
  locale,
  t,
}: {
  path: LearningPathSummary;
  covers: readonly string[];
  /** The visible title; the full one when omitted. */
  title?: string;
  eyebrow?: string | null;
  eyebrowClassName?: string;
  fan?: boolean;
  progress?: PathProgressRecord | null;
  locale: string;
  t: TFn;
}) {
  const full = pathTitle(path, locale);
  const description = pathDescription(path, locale);
  const state = progressState(progress);
  return (
    <Link
      href={`/paths/${path.slug}`}
      aria-label={full}
      title={full}
      className="lp-row focus-field group flex h-full min-w-0 items-start gap-4 px-[var(--page-gutter)] py-4 lg:items-center lg:px-6 lg:py-6"
    >
      <PathCovers covers={covers} title={full} fan={fan} className={fan ? "w-[68px] lg:w-[84px]" : "w-14 lg:w-[68px]"} />
      <span className="min-w-0 flex-1">
        {eyebrow && <LangText text={eyebrow} locale={locale} className={`block text-small font-semibold text-accent-text ${eyebrowClassName}`} />}
        <LangText
          text={title ?? full}
          locale={locale}
          className="lp-row-title line-clamp-2 text-[16px] font-semibold leading-[1.4] text-text-heading lg:text-[17px] [&:lang(km)]:leading-[1.7]"
        />
        {description && <LangText text={description} locale={locale} className="mt-1 line-clamp-2 text-label font-normal text-text-body" />}
        <span className="mt-1.5 block text-small tabular-nums text-text-muted">{pathMeta(path, t, locale)}</span>
        {progress && state !== "not-started" && (
          <span
            role="progressbar"
            aria-label={t("yourProgress")}
            aria-valuemin={0}
            aria-valuemax={progress.totalSteps}
            aria-valuenow={progress.completedSteps}
            aria-valuetext={t("progressComplete", { completed: progress.completedSteps, total: progress.totalSteps })}
            className="mt-2 block h-1.5 max-w-[220px] overflow-hidden rounded-full bg-divider"
          >
            <span
              className="block h-full rounded-full bg-success"
              style={{ width: `${progressPercent(progress.completedSteps, progress.totalSteps)}%` }}
            />
          </span>
        )}
      </span>
      <ArrowRight aria-hidden="true" className="lp-row-arrow mt-5 size-[18px] shrink-0 text-brand lg:mt-0" />
    </Link>
  );
}
