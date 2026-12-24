import Link from "next/link";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import type { TrendInfo } from "@/lib/admin/dashboard";

/** The shared status vocabulary, so a trend here is the same green and red as
 *  every other "this moved" mark in the app. Direction is never carried by
 *  colour alone — each has its own glyph. */
const TREND_STYLE = {
  up:      { icon: TrendingUp,   className: "text-success-text" },
  down:    { icon: TrendingDown, className: "text-danger-text" },
  neutral: { icon: Minus,        className: "text-text-muted" },
} as const;

/**
 * One figure at the top of a list page: the number, what it counts, and what
 * moved. Figures are told apart by a rule between them, not by eight tinted
 * boxes: colour on every card meant that none of them signalled anything.
 * Wraps in a link when `href` is given, so a figure opens the list it counts.
 */
export default function StatCard({
  title,
  value,
  description,
  trend,
  href,
}: {
  title: string;
  value: string | number;
  description?: string;
  trend?: TrendInfo;
  href?: string;
}) {
  const trendStyle = trend ? TREND_STYLE[trend.direction] : null;
  const TrendIcon = trendStyle?.icon;
  const frame = "block border-l border-divider py-1 pl-4";

  const body = (
    <>
      {/* Proportional numerals — see `.dash-num-display` in admin.css. */}
      <div className="dash-num-display text-[28px] font-bold leading-tight text-brand">{value}</div>
      <div className="mt-0.5 text-[14px] leading-6 text-text-heading group-hover:underline group-hover:underline-offset-4">
        {title}
      </div>
      {trend && TrendIcon && (
        <div className="flex flex-wrap items-center gap-1.5 text-[14px] leading-6">
          <span className={`inline-flex items-center gap-1 font-bold ${trendStyle.className}`}>
            <TrendIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {trend.value}
          </span>
          <span className="text-text-muted">{trend.label}</span>
        </div>
      )}
      {description && <div className="text-[14px] leading-6 text-text-muted">{description}</div>}
    </>
  );

  if (!href) return <div className={frame}>{body}</div>;
  return (
    <Link href={href} className={`${frame} group focus-field transition-colors duration-150 hover:border-accent`}>
      {body}
    </Link>
  );
}
