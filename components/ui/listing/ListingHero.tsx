// The short photo header of a listing (/journals, /theses): trail, title, one
// line, one search box. The search is a plain GET form, so it works without
// JavaScript, and it keeps the filters the reader has set.
import Image from "next/image";
import Form from "next/form";
import { Search } from "lucide-react";
import PhotoBand from "@/components/ui/books/listing/PhotoBand";
import { HeroBreadcrumb } from "@/components/ui/books/listing/HeroHeading";
import {
  HERO_SEARCH_BAR,
  HERO_SEARCH_FRAME,
  HERO_SEARCH_ICON,
  HERO_SEARCH_INPUT,
  HERO_SEARCH_SUBMIT,
} from "@/components/ui/books/listing/hero-search-styles";
import "@/components/ui/books/listing/listing-motion.css";
import "./listing-hero.css";

export default function ListingHero({
  id,
  photo,
  photoClassName,
  labels,
  action,
  query,
  kept,
}: {
  /** The H1's id: the band's accessible name. */
  id: string;
  /** A picture in public/, and the part of it to keep (`object-[50%_40%]`). */
  photo: string;
  photoClassName: string;
  labels: {
    home: string;
    section: string;
    title: string;
    titleLead: string;
    titleKey: string;
    intro: string;
    search: string;
    searchPlaceholder: string;
    submit: string;
  };
  /** Locale-prefixed listing path. */
  action: string;
  query: string;
  /** The other filters, sent with the search. */
  kept: [string, string][];
}) {
  return (
    <PhotoBand
      labelledBy={id}
      className="jr-hero"
      photo={
        <Image
          src={photo}
          alt=""
          fill
          preload
          fetchPriority="high"
          sizes="100vw"
          quality={70}
          className={`object-cover ${photoClassName}`}
        />
      }
    >
      <div className="page-container pb-7 pt-5 lg:pb-10 lg:pt-7">
        <HeroBreadcrumb home={labels.home} section={labels.section} title={labels.title} />
        <h1
          id={id}
          className="mt-3 font-record text-[30px] font-bold leading-[1.15] text-white lg:mt-6 lg:text-[56px] lg:leading-[1.08] [&:lang(km)]:leading-[1.6] lg:[&:lang(km)]:text-[46px]"
        >
          {labels.titleLead}
          <span className="text-gold-200">{labels.titleKey}</span>
        </h1>
        <p className="jr-hero-2 mt-3 max-w-[600px] text-[17px] leading-[1.6] text-white/85 max-sm:hidden [&:lang(km)]:leading-[1.75]">
          {labels.intro}
        </p>
        <Form action={action} role="search" className={`jr-hero-3 mt-4 max-w-[772px] lg:mt-6 ${HERO_SEARCH_FRAME}`}>
          {kept.map(([name, value]) => (
            <input key={`${name}-${value}`} type="hidden" name={name} value={value} />
          ))}
          <div className={HERO_SEARCH_BAR}>
            <Search aria-hidden="true" className={HERO_SEARCH_ICON} />
            <input
              // A new query is a new field: the box follows the address.
              key={query}
              type="search"
              name="q"
              defaultValue={query}
              aria-label={labels.search}
              placeholder={labels.searchPlaceholder}
              autoComplete="off"
              enterKeyHint="search"
              className={HERO_SEARCH_INPUT}
            />
            <button type="submit" className={HERO_SEARCH_SUBMIT}>
              <Search aria-hidden="true" className="size-4 sm:hidden" />
              <span className="max-sm:sr-only">{labels.submit}</span>
            </button>
          </div>
        </Form>
      </div>
    </PhotoBand>
  );
}
