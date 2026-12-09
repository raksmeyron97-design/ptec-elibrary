"use client";

import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { PathProgressRecord } from "@/app/actions/learning-paths";
import { progressPercent } from "@/lib/learning-paths/format";
import { LangText } from "@/components/ui/core/LangText";

/**
 * "Continue where you left off": one plain row for the path the learner
 * touched most recently, rendered only from client-fetched progress so
 * nothing here can leak into the ISR shell.
 *
 * One row, not a rail of cards: a learner resumes one thing at a time, and
 * every other path they have started is in the grid below with its own
 * progress bar. Renders nothing for a visitor with nothing in progress.
 */
export default function ContinueRail({ inProgress }: { inProgress: PathProgressRecord[] }) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const record = inProgress[0];
  if (!record) return null;

  const title = locale === "km" && record.title_km ? record.title_km : record.title;
  const pct = progressPercent(record.completedSteps, record.totalSteps);
  const next = record.nextStep?.stepTitle;
  const progressText = t("stepsOf", { done: record.completedSteps, total: record.totalSteps });

  return (
    <section
      aria-labelledby="continue-heading"
      className="mb-8 flex flex-col gap-4 rounded-card border border-divider bg-paper p-5 sm:flex-row sm:items-center sm:gap-6"
    >
      <div className="min-w-0 flex-1">
        <h2 id="continue-heading" className="text-small text-text-muted">
          {t("continueHeading")}
        </h2>
        <LangText
          as="p"
          text={title}
          locale={locale}
          className="mt-1 line-clamp-2 text-body-md font-semibold text-text-heading"
        />
        <div
          role="progressbar"
          aria-valuenow={record.completedSteps}
          aria-valuemin={0}
          aria-valuemax={record.totalSteps}
          aria-valuetext={progressText}
          aria-label={t("yourProgress")}
          className="mt-3 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-bg-surface"
        >
          <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-small tabular-nums text-text-muted">
          {progressText}
          {next && (
            <>
              {" · "}
              <LangText text={t("continueNext", { step: next })} locale={locale} />
            </>
          )}
        </p>
      </div>

      <Link
        href={`/paths/${record.slug}`}
        aria-label={`${t("resume")} — ${title}`}
        className="focus-field inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-md bg-brand px-5 text-label text-brand-contrast transition-colors duration-150 hover:bg-brand-hover sm:w-auto"
      >
        {t("resume")}
      </Link>
    </section>
  );
}
