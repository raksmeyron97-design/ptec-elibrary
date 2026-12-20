// components/ui/books/listing/EbooksHero.tsx
//
// The E-Books hero: a full-bleed navy photo band (PhotoBand; listing-motion.css
// → .eb-band, .eb-hero) holding the breadcrumb, the title, the search and the
// department pills. Server-rendered; only the search and the request button
// are islands.
//
// The photo is decorative — the veil carries the text's contrast — and the
// H1 is the page's LCP element, so nothing above it waits for an image.

import RequestBookButton from "@/components/ui/books/RequestBookButton";
import HeroSearch, { type HeroScope } from "./HeroSearch";
import HeroPills from "./HeroPills";
import HeroHeading, { HeroBreadcrumb } from "./HeroHeading";
import PhotoBand from "./PhotoBand";
import { listingHref, type ListingQuery } from "@/lib/books/listing";

/** The hero's ghost button on navy: frosted, white text, 10px radius. */
export const GHOST_ON_NAVY =
  "focus-field inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] border border-white/35 " +
  "bg-plate/40 px-5 text-[15px] font-semibold text-white backdrop-blur-md transition-colors " +
  "hover:border-white/60 hover:bg-white/10 [--focus-color:var(--color-white)]";

export type EbooksHeroLabels = {
  home: string;
  digitalLibrary: string;
  title: string;
  otherTitle: string;
  titleLead: string;
  titleKey: string;
  intro: string;
  countLine: string;
  browseByDept: string;
  all: string;
};

export default function EbooksHero({
  locale,
  otherLocale,
  basePath,
  query,
  labels,
  searchLabels,
  scopeLabels,
  hidden,
  departments,
  total,
}: {
  locale: string;
  otherLocale: string;
  basePath: string;
  query: ListingQuery;
  labels: EbooksHeroLabels;
  searchLabels: Parameters<typeof HeroSearch>[0]["labels"];
  scopeLabels: Record<HeroScope, string>;
  hidden: Record<string, string>;
  departments: { name: string; count: number }[] | null;
  total: number | null;
}) {
  return (
    <PhotoBand labelledBy="ebooks-title" className="eb-hero" seal glow>
      <div className="page-container pb-8 pt-6 sm:pt-8 lg:pb-12 lg:pt-9">
        <HeroBreadcrumb home={labels.home} section={labels.digitalLibrary} title={labels.title} />

        <div className="mt-8 flex flex-col gap-6 lg:mt-12 lg:flex-row lg:items-end lg:justify-between">
          <HeroHeading
            id="ebooks-title"
            locale={locale}
            otherLocale={otherLocale}
            labels={{
              eyebrow: labels.digitalLibrary,
              otherTitle: labels.otherTitle,
              titleLead: labels.titleLead,
              titleKey: labels.titleKey,
              intro: labels.intro,
              countLine: total != null ? labels.countLine : null,
            }}
          />
          <div className="eb-in hidden shrink-0 [--eb-d:200ms] lg:block">
            <RequestBookButton className={GHOST_ON_NAVY} />
          </div>
        </div>

        <div className="eb-in mt-6 max-w-[900px] [--eb-d:200ms] lg:mt-8">
          <HeroSearch
            action={basePath}
            initialQuery={query.q}
            hidden={hidden}
            labels={searchLabels}
            scopeLabels={scopeLabels}
          />
        </div>

        {/* A pill picks ONE department (the filter panel is where several are
            combined); whole-collection counts, so the row reads the same on
            every view. */}
        {departments && departments.length > 0 && (
          <HeroPills
            id="eb-dept-label"
            locale={locale}
            label={labels.browseByDept}
            all={{ label: labels.all, count: total, href: listingHref(basePath, query, { dept: [] }), active: query.dept.length === 0 }}
            pills={departments.map((d) => ({
              key: d.name,
              label: d.name,
              count: d.count,
              href: listingHref(basePath, query, { dept: [d.name] }),
              active: query.dept.includes(d.name),
            }))}
          />
        )}
      </div>
    </PhotoBand>
  );
}
