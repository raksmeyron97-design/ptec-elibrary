import Image from "next/image";
import type { ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { LearningPathSummary } from "@/app/actions/learning-paths";
import { Link } from "@/i18n/navigation";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import { LangText } from "@/components/ui/core/LangText";
import PhotoBand from "@/components/ui/books/listing/PhotoBand";
import { localizeDigits } from "@/lib/reader/page-input";
import { deriveGradeBand } from "@/lib/learning-paths/taxonomy";
import { splitPathTitle } from "@/lib/learning-paths/titles";
import { formatDuration } from "./format-duration";
import PathCovers from "./PathCovers";
import { pathDescription, pathTitle } from "./path-meta";

type TFn = (key: string, values?: Record<string, string | number>) => string;

/** Trail on navy, for both Learning Paths pages. The last entry is the page itself. */
export function PathsBreadcrumb({ trail, className = "" }: { trail: { name: ReactNode; href?: string }[]; className?: string }) {
  return (
    <BreadcrumbNav className={`eb-in text-small text-white/80 ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {trail.map(({ name, href }, i) => (
          <li key={i} className="flex min-w-0 max-w-full items-center gap-2">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-white/55" />}
            {href ? (
              <Link href={href} className="focus-field rounded-sm underline-offset-4 hover:text-white hover:underline [--focus-color:var(--color-white)]">
                {name}
              </Link>
            ) : i < trail.length - 1 ? (
              <span>{name}</span>
            ) : (
              <span aria-current="page" className="truncate font-medium text-white">
                {name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </BreadcrumbNav>
  );
}

/**
 * The catalogue's head: what the page is, the collection's three figures, and
 * the one path to start with.
 *
 * The H1 is the page's name and must keep matching the <title> (SEO N5): it is
 * one message with its key words marked, so the two cannot drift by a word.
 */
export default function PathsHero({
  locale,
  title,
  otherTitle,
  intro,
  stats,
  trail,
  featured,
  covers,
  t,
}: {
  locale: string;
  title: ReactNode;
  otherTitle: string;
  intro: string;
  stats: { value: number; label: string }[];
  trail: { name: string; href?: string }[];
  featured: LearningPathSummary | null;
  covers: readonly string[];
  t: TFn;
}) {
  const other = locale === "km" ? "en" : "km";
  return (
    <PhotoBand
      labelledBy="paths-title"
      className="lp-hero"
      photo={<Image src="/home/study-desks-2.webp" alt="" fill sizes="100vw" quality={70} className="object-cover object-[65%_62%]" />}
    >
      <div className="page-container pb-8 pt-5 lg:pb-14 lg:pt-7">
        <PathsBreadcrumb trail={trail} />
        <div className="mt-7 flex flex-col gap-8 lg:mt-9 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <div className="min-w-0 lg:max-w-[680px]">
            <p lang={other} className="eb-in text-[16px] leading-[1.7] text-white/80 [--eb-d:40ms] lg:text-[19px]">
              {otherTitle}
            </p>
            <h1
              id="paths-title"
              className="eb-in mt-1 font-record text-[40px] font-bold leading-[1.08] text-white [--eb-d:80ms] lg:text-[60px] [&:lang(km)]:text-[34px] [&:lang(km)]:leading-[1.5] lg:[&:lang(km)]:text-[50px]"
            >
              {title}
            </h1>
            <p className="eb-in mt-3.5 max-w-[560px] text-[16px] leading-[1.7] text-white/85 [--eb-d:160ms] lg:text-[18px] [&:lang(km)]:leading-[1.9]">
              {intro}
            </p>
            {stats.length > 0 && (
              <dl className="eb-in mt-6 flex flex-wrap gap-x-8 gap-y-4 [--eb-d:240ms] lg:mt-8 lg:gap-x-11">
                {stats.map((s) => (
                  <div key={s.label} className="flex flex-col-reverse">
                    <dt className="text-label font-normal text-white/80">{s.label}</dt>
                    <dd className="font-record text-[30px] font-bold leading-[1.2] tabular-nums text-gold-200 lg:text-[36px]">
                      {localizeDigits(s.value, locale)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          {featured && <LeadCard path={featured} covers={covers} locale={locale} t={t} />}
        </div>
      </div>
    </PhotoBand>
  );
}

function LeadCard({ path, covers, locale, t }: { path: LearningPathSummary; covers: readonly string[]; locale: string; t: TFn }) {
  const title = pathTitle(path, locale);
  const description = pathDescription(path, locale);
  const duration = formatDuration(path.durationMinutes, t);
  const facts = [
    { value: String(path.moduleCount), label: t("factModules", { count: path.moduleCount }) },
    { value: String(path.stepCount), label: t("factSteps", { count: path.stepCount }) },
    ...(duration ? [{ value: duration, label: t("factTime") }] : []),
  ];
  return (
    <article className="eb-in w-full rounded-2xl bg-bg-surface p-5 text-text-heading shadow-[0_30px_60px_-30px_rgb(6_11_26/0.7)] [--eb-d:200ms] sm:p-7 lg:w-[440px] lg:shrink-0">
      <div className="lp-fan flex items-center gap-4">
        <PathCovers covers={covers} title={title} fan priority className="w-24" />
        <div className="min-w-0">
          <p className="text-small font-semibold text-accent-text">
            {t(deriveGradeBand(path) === "g1_3" ? "leadComplete" : "featuredEyebrow")}
          </p>
          <h2 className="mt-0.5 font-record text-[26px] font-bold leading-[1.2] text-brand [&:lang(km)]:text-[22px] [&:lang(km)]:leading-[1.55]">
            <LangText text={splitPathTitle(title).lead} locale={locale} />
          </h2>
        </div>
      </div>
      {description && <LangText as="p" text={description} locale={locale} className="mt-3.5 line-clamp-4 text-[15px] leading-[1.65] text-text-body" />}
      <dl className="mt-4 flex gap-3 border-t border-divider pt-4">
        {facts.map((f) => (
          <div key={f.label} className="flex flex-1 flex-col-reverse justify-end">
            <dt className="text-small text-text-muted">{f.label}</dt>
            <dd className="font-record text-[24px] font-bold leading-[1.25] tabular-nums text-brand [&:lang(km)]:text-[20px]">{localizeDigits(f.value, locale)}</dd>
          </div>
        ))}
      </dl>
      <Link
        href={`/paths/${path.slug}`}
        aria-label={`${t("cardViewPath")}: ${title}`}
        className="lp-cta focus-field mt-[18px] flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-brand px-5 text-[15px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover"
      >
        {t("cardViewPath")}
        <ArrowRight aria-hidden="true" className="lp-row-arrow size-4" />
      </Link>
    </article>
  );
}
