// The visible trail on journal, issue-list and issue pages, drawn as on the
// article page: a phone gets one step back, `lg` the whole trail. The JSON-LD
// BreadcrumbList is built by each page from the same crumbs
// (lib/seo/schema.ts `breadcrumbSchema`).
import { Fragment } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";

export type JournalCrumb = { label: string; href?: string };

const CRUMB = "focus-field rounded-sm hover:text-brand hover:underline";

export default function JournalBreadcrumb({ crumbs }: { crumbs: JournalCrumb[] }) {
  const up = crumbs.findLast((c, i) => i < crumbs.length - 1 && c.href);
  return (
    <div className="flex min-h-11 items-center pt-3 lg:pt-6">
      <BreadcrumbNav className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-text-muted">
        {up?.href && (
          <Link href={up.href} className={`${CRUMB} inline-flex min-h-11 items-center gap-2 lg:hidden`}>
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{up.label}</span>
          </Link>
        )}
        <span className="hidden flex-wrap items-center gap-x-2 gap-y-1 lg:flex">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={`${i}-${c.label}`}>
                {i > 0 && <span aria-hidden="true" className="text-border-strong">/</span>}
                {c.href && !last ? (
                  <Link href={c.href} className={CRUMB}>{c.label}</Link>
                ) : (
                  <span aria-current={last ? "page" : undefined}>{c.label}</span>
                )}
              </Fragment>
            );
          })}
        </span>
      </BreadcrumbNav>
    </div>
  );
}
