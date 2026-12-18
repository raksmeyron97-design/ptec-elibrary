// components/ui/home/explore-kit.tsx
//
// The pieces the Explore section's three columns share: a column with its
// heading and "All …" link, and the hairline row (label, an optional line of
// description, a gold count or an arrow). No directive and no server-only
// import — both ExploreSection and SubjectHubLinks render these.

import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { GOLD } from "@/components/about/primitives";
import { isKhmer } from "@/lib/home/layout";

/** One row: a hairline above, a tint on hover, and the whole row as the
 *  target (its link's ::after covers it), at least 48px tall. */
export const ROW =
  "hm-row group relative flex min-h-12 items-center justify-between gap-4 border-t border-divider px-2 py-3 transition-colors hover:bg-bg-surface";

/** The link inside a row; its ::after makes the whole row clickable. */
export const ROW_LINK =
  "no-underline text-text-heading after:absolute after:inset-0 after:content-[''] group-hover:text-brand";

export function ExploreColumn({
  headingId,
  title,
  action,
  children,
}: {
  headingId: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-4">
        <h3 id={headingId} className="about-title about-wrap font-record text-[22px] font-semibold leading-[1.25] text-brand lg:text-[24px]">
          {title}
        </h3>
        {action && <div className="hm-arrow shrink-0 text-[14px]">{action}</div>}
      </div>
      {children}
    </div>
  );
}

/** A row's label, with its description under it when there is one. */
export function RowLabel({ label, description }: { label: string; description?: string | null }) {
  const km = isKhmer(label);
  return (
    <span className="min-w-0">
      <span
        lang={km ? "km" : undefined}
        className={`block text-[16px] font-semibold ${km ? "font-kh leading-[1.6]" : "leading-[1.35]"}`}
      >
        {label}
      </span>
      {description && (
        <span className="about-copy mt-0.5 block text-[14px] font-normal leading-[1.55] text-text-muted">
          {description}
        </span>
      )}
    </span>
  );
}

/** A figure in a row, in gold. */
export function GoldCount({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <span className={`${GOLD} shrink-0 font-record font-semibold tabular-nums ${large ? "text-[24px]" : "text-[19px]"}`}>
      {children}
    </span>
  );
}

/** The trailing mark of a row without a figure: → inside, ↗ for another site. */
export function RowArrow({ external = false }: { external?: boolean }) {
  const Icon = external ? ArrowUpRight : ArrowRight;
  return (
    <Icon
      aria-hidden
      className="hm-go h-4 w-4 shrink-0 text-text-muted transition-colors group-hover:text-accent-text dark:group-hover:text-accent"
    />
  );
}
