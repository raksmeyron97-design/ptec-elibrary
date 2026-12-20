// components/ui/books/listing/EbooksHero.tsx
//
// The E-Books hero: a full-bleed navy photo band (listing-motion.css → .eb-band,
// .eb-hero) holding the breadcrumb, the title, the search and the department
// pills. Server-rendered; only the search and the request button are islands.
//
// The photo is decorative — the veil carries the text's contrast — and the
// H1 is the page's LCP element, so nothing above it waits for an image.

import Image from "next/image";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import RequestBookButton from "@/components/ui/books/RequestBookButton";
import { Eyebrow } from "@/components/about/primitives";
import HeroSearch, { type HeroScope } from "./HeroSearch";
import DeptPills from "./DeptPills";
import type { ListingQuery } from "@/lib/books/listing";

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
  const km = locale === "km";
  return (
    <section aria-labelledby="ebooks-title" className="eb-band eb-hero text-white">
      <div className="eb-band-photo" aria-hidden />
      <div className="eb-band-veil" aria-hidden />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-[1] overflow-clip">
        <div className="eb-grid absolute inset-0" />
        <div className="eb-glow absolute -right-32 top-1/4 hidden size-[620px] rounded-full lg:block" />
        {/* The college seal, barely there, off the top-right corner. */}
        <Image
          src="/home/ptec-seal-white.webp"
          alt=""
          width={512}
          height={512}
          sizes="640px"
          className="absolute -right-36 -top-24 hidden w-[640px] max-w-none opacity-5 lg:block"
        />
        <div className="eb-rule absolute inset-x-0 bottom-0 h-0.5" />
      </div>

      <div className="page-container pb-8 pt-6 sm:pt-8 lg:pb-12 lg:pt-9">
        <BreadcrumbNav className="eb-in flex flex-wrap items-center gap-1.5 text-[14px] text-white/80">
          <Link href="/" className="rounded-sm underline-offset-4 hover:text-white hover:underline [--focus-color:var(--color-white)]">
            {labels.home}
          </Link>
          <ChevronRight aria-hidden className="size-3.5 text-white/55" />
          <span>{labels.digitalLibrary}</span>
          <ChevronRight aria-hidden className="size-3.5 text-white/55" />
          <span aria-current="page" className="font-semibold text-white">
            {labels.title}
          </span>
        </BreadcrumbNav>

        <div className="mt-8 flex flex-col gap-6 lg:mt-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <Eyebrow tone="onDark" className="eb-in mb-3 !text-gold-200 [--eb-d:40ms]">
              {labels.digitalLibrary}
            </Eyebrow>
            {/* The title in the other language, small, above the H1 — as on
                the homepage. Hidden on a phone, where the hero is compact. */}
            <p
              lang={otherLocale}
              className={`eb-in mb-1 hidden text-white/80 [--eb-d:80ms] sm:block ${
                otherLocale === "km" ? "font-kh text-[20px] leading-[1.7]" : "text-[17px] leading-[1.5]"
              }`}
            >
              {labels.otherTitle}
            </p>
            <h1
              id="ebooks-title"
              className={`eb-in font-record font-bold text-white [--eb-d:120ms] ${
                km
                  ? "text-[38px] leading-[1.5] lg:text-[56px]"
                  : "text-[44px] leading-[1.05] tracking-[-0.01em] lg:text-[72px]"
              }`}
            >
              {labels.titleLead}
              <span className="text-gold-200">{labels.titleKey}</span>
            </h1>
            <p
              className={`eb-in mt-3 max-w-[600px] text-white/85 [--eb-d:160ms] max-sm:hidden ${
                km ? "font-kh text-[17px] leading-[1.85] lg:text-[18px]" : "text-[17px] leading-[1.65] lg:text-[18px]"
              }`}
            >
              {labels.intro}
            </p>
            {total != null && (
              <p className={`eb-in mt-2 text-[16px] text-white/85 [--eb-d:160ms] sm:hidden ${km ? "font-kh leading-[1.75]" : ""}`}>
                {labels.countLine}
              </p>
            )}
          </div>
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

        {departments && departments.length > 0 && (
          <DeptPills
            basePath={basePath}
            query={query}
            locale={locale}
            label={labels.browseByDept}
            allLabel={labels.all}
            total={total}
            departments={departments}
          />
        )}
      </div>
    </section>
  );
}
