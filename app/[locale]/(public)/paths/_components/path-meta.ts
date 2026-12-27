import type { LearningPathSummary } from "@/app/actions/learning-paths";
import { localizeDigits } from "@/lib/reader/page-input";
import { formatDuration } from "./format-duration";

type TFn = (key: string, values?: Record<string, string | number>) => string;

/** "4 steps · 4h · Beginner", in the reader's digits. */
export function pathMeta(path: LearningPathSummary, t: TFn, locale: string): string {
  const text = [
    t("steps", { count: path.stepCount }),
    formatDuration(path.durationMinutes, t),
    path.difficulty ? t(`difficulty.${path.difficulty}`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return localizeDigits(text, locale);
}

export function pathTitle(path: Pick<LearningPathSummary, "title" | "title_km">, locale: string): string {
  return (locale === "km" && path.title_km) || path.title;
}

export function pathDescription(path: Pick<LearningPathSummary, "description" | "description_km">, locale: string): string | null {
  return (locale === "km" && path.description_km) || path.description;
}
