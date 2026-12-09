"use client";

import { useState } from "react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import type { LearningPathSummary, PathProgressRecord } from "@/app/actions/learning-paths";
import { progressState, progressPercent } from "@/lib/learning-paths/format";
import { deriveScope, scopeLabelKeys } from "@/lib/learning-paths/taxonomy";
import { LangText } from "@/components/ui/core/LangText";
import { formatDuration } from "./format-duration";

/**
 * One learning path in the grid: a single bordered card, no shadow, no lift.
 *
 * The cover is drawn only when the path HAS one — an empty tinted tile with
 * an icon in it is decoration standing in for an image, and on this
 * collection it was most of the cards. Hover changes the border and the
 * title colour, nothing else. The footer is pinned to the bottom so cards
 * in one row line up whatever their text length.
 */
export default function PathCard({
  path,
  progress,
}: {
  path: LearningPathSummary;
  progress?: PathProgressRecord | null;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const title = locale === "km" && path.title_km ? path.title_km : path.title;
  const description = locale === "km" && path.description_km ? path.description_km : path.description;
  const duration = formatDuration(path.durationMinutes, t);

  const state = progressState(progress);
  const started = !!progress && state !== "not-started";
  const pct = progress ? progressPercent(progress.completedSteps, progress.totalSteps) : 0;

  const cta =
    state === "completed" ? t("cardReview") : state === "in-progress" ? t("cardContinue") : t("cardViewPath");

  const [coverFailed, setCoverFailed] = useState(false);
  const showCover = !!path.cover_url && !coverFailed;

  const scopeKeys = scopeLabelKeys(deriveScope(path));
  const subjectLabel = path.subject || (scopeKeys.length > 0 ? scopeKeys.map((k) => t(k)).join(" · ") : null);
  const levelLabel = path.difficulty ? t(`difficulty.${path.difficulty}`) : null;
  const meta = [subjectLabel, levelLabel].filter(Boolean).join(" · ");

  return (
    <Link
      href={`/paths/${path.slug}`}
      aria-label={`${title} — ${cta}`}
      className="focus-field group flex h-full w-full flex-col overflow-hidden rounded-card border border-divider bg-bg-surface transition-colors duration-150 hover:border-brand/40"
    >
      {showCover && (
        <div className="relative aspect-video w-full bg-paper">
          <Image
            src={path.cover_url!}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 384px"
            onError={() => setCoverFailed(true)}
            className="object-cover"
          />
        </div>
      )}

      <div className="flex flex-1 flex-col p-5">
        {meta && <LangText as="p" text={meta} locale={locale} className="text-small font-medium text-brand" />}

        <h3 className={`mt-2 ${locale === "km" ? "line-clamp-3" : "line-clamp-2"} text-h3 font-semibold text-text-heading transition-colors duration-150 group-hover:text-brand`}>
          <LangText text={title} locale={locale} />
        </h3>

        {description && (
          <LangText
            as="p"
            text={description}
            locale={locale}
            className="mt-2 line-clamp-2 text-small text-text-body"
          />
        )}

        {started && (
          <div className="mt-4">
            <div
              role="progressbar"
              aria-valuenow={progress!.completedSteps}
              aria-valuemin={0}
              aria-valuemax={progress!.totalSteps}
              aria-label={t("yourProgress")}
              className="h-1.5 w-full overflow-hidden rounded-full bg-paper"
            >
              <div
                className={`h-full rounded-full ${state === "completed" ? "bg-success" : "bg-brand"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-2 text-small tabular-nums text-text-muted">
              {t("progressComplete", { completed: progress!.completedSteps, total: progress!.totalSteps })}
            </p>
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-small text-text-muted">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t("steps", { count: path.stepCount })}
              {duration && ` · ${duration}`}
            </span>
          </span>
          <span className="shrink-0 text-small font-semibold text-brand">
            {cta} <span aria-hidden="true">→</span>
          </span>
        </div>
      </div>
    </Link>
  );
}
