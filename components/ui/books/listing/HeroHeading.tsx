// components/ui/books/listing/HeroHeading.tsx
//
// The listing heroes' title block, on navy: the gold eyebrow (the section
// name), the title in the OTHER language as a small line above the H1 — as on
// the homepage — the H1 with its key word in light gold, and one line under
// it. Used by the E-Books and the Physical Library catalog heroes.
//
// The gold key word is its own message (`titleKey`), never a slice of the
// title, so a translation can put it where its grammar wants it.
//
// The intro is hidden on a phone, where the hero is compact; `countLine`
// stands in for it there.

import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import { Eyebrow } from "@/components/about/primitives";

export type HeroHeadingLabels = {
  eyebrow: string;
  otherTitle: string;
  titleLead: string;
  titleKey: string;
  intro: string;
  /** The phone's one line under the H1; null to show none. */
  countLine: string | null;
};

export default function HeroHeading({
  id,
  locale,
  otherLocale,
  labels,
}: {
  /** The H1's id — the band's accessible name. */
  id: string;
  locale: string;
  otherLocale: string;
  labels: HeroHeadingLabels;
}) {
  const km = locale === "km";
  return (
    <div className="min-w-0">
      <Eyebrow tone="onDark" className="eb-in mb-3 !text-gold-200 [--eb-d:40ms]">
        {labels.eyebrow}
      </Eyebrow>
      <p
        lang={otherLocale}
        className={`eb-in mb-1 hidden text-white/80 [--eb-d:80ms] sm:block ${
          otherLocale === "km" ? "font-kh text-[20px] leading-[1.7]" : "text-[17px] leading-[1.5]"
        }`}
      >
        {labels.otherTitle}
      </p>
      <h1
        id={id}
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
      {labels.countLine != null && (
        <p className={`eb-in mt-2 text-[16px] text-white/85 [--eb-d:160ms] sm:hidden ${km ? "font-kh leading-[1.75]" : ""}`}>
          {labels.countLine}
        </p>
      )}
    </div>
  );
}

/** Home › {section} › {title}, white on navy. The section has no page of its own, so it is text. */
export function HeroBreadcrumb({ home, section, title }: { home: string; section: string; title: string }) {
  return (
    <BreadcrumbNav className="eb-in flex flex-wrap items-center gap-1.5 text-[14px] text-white/80">
      <Link href="/" className="rounded-sm underline-offset-4 hover:text-white hover:underline [--focus-color:var(--color-white)]">
        {home}
      </Link>
      <ChevronRight aria-hidden className="size-3.5 text-white/55" />
      <span>{section}</span>
      <ChevronRight aria-hidden className="size-3.5 text-white/55" />
      <span aria-current="page" className="font-semibold text-white">
        {title}
      </span>
    </BreadcrumbNav>
  );
}
