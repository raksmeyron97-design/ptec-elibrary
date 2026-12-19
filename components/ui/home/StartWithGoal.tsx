// components/ui/home/StartWithGoal.tsx
// Section 2 of the homepage: six teacher goals, each wired to a REAL
// destination — a published learning path where one teaches it, otherwise
// the library route that does.
//
// The resolution rules — match on a path's NAME fields only, and let no two
// goals claim the same path — live in lib/home/goals.ts, which is pure and
// unit-tested. Two production mislinks came from matching librarian prose;
// see that file's header for the full account. This component only renders.
//
// Each goal is a hairline row — a gold number, the goal, one line, an arrow
// — not a card: six cards with icon tiles were the busiest band on the old
// page for six labels a reader scans in a glance.
import { getLocale, getTranslations } from "next-intl/server";
import { ordinal } from "@/lib/home/layout";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { GOLD } from "@/components/about/primitives";
import type { LearningPathSummary } from "@/app/actions/learning-paths";
import { resolveGoals } from "@/lib/home/goals";
import GoalPathProgress from "./GoalPathProgress";
import { HomeSection, SectionHead, keyWord } from "./kit";
import { AboutArrowLink } from "@/components/about/actions";

export default async function StartWithGoal({ paths }: { paths: LearningPathSummary[] }) {
  const [t, tPage, locale] = await Promise.all([getTranslations("home"), getTranslations("homePage"), getLocale()]);
  const goals = resolveGoals(paths);
  const allPaths = paths.length > 0 ? tPage("goalsAllPathsCount", { count: paths.length }) : t("goalsAllPaths");

  return (
    <HomeSection headingId="goals-title">
      <SectionHead
        headingId="goals-title"
        eyebrow={t("goalsEyebrow")}
        title={tPage.rich("goalsTitleRich", { k: keyWord })}
        intro={t("goalsBody")}
        action={<AboutArrowLink href="/paths">{allPaths}</AboutArrowLink>}
      />

      <ol className="hm-stagger grid sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3 lg:gap-x-10">
        {goals.map(({ key, href, path }, i) => (
          <li key={key} className="border-t border-divider">
            <Link
              href={href}
              className="hm-row group grid h-full grid-cols-[36px_minmax(0,1fr)_20px] items-start gap-3 py-5 pr-2 no-underline hover:bg-bg-surface lg:grid-cols-[44px_minmax(0,1fr)_20px] lg:pb-7 lg:pr-4 lg:pt-[26px]"
            >
              <span aria-hidden className={`${GOLD} font-record text-[20px] font-bold leading-[1.2] tabular-nums lg:text-[22px]`}>
                {ordinal(i + 1, locale)}
              </span>
              <span className="min-w-0">
                <span className="about-title about-wrap block text-[17px] font-semibold leading-[1.35] text-brand lg:text-[19px]">
                  {t(`goal${key}`)}
                </span>
                <span className="about-copy about-wrap mt-1.5 block text-[15px] text-text-body">
                  {t(`goal${key}Body`)}
                </span>
                {/* The learner's own progress on the path behind this goal —
                    fills in after hydration, for signed-in enrolled readers only. */}
                {path && <GoalPathProgress slug={path.slug} />}
              </span>
              <ArrowRight
                aria-hidden
                className="hm-go mt-1 size-5 text-text-muted group-hover:text-accent-text dark:group-hover:text-accent"
              />
            </Link>
          </li>
        ))}
      </ol>
    </HomeSection>
  );
}
