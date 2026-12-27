// components/ui/books/GeneratedBookCover.tsx
//
// The PTEC generated book cover — shown whenever a book has no usable cover
// image. Pure CSS/SVG (no network request, no canvas), server-renderable, and
// deterministic: the same book always gets the same design (category theme +
// seed-based motif placement).
//
// Decorative by default: the card/detail layouts around it always repeat the
// title and author as real text, so the whole cover is aria-hidden unless a
// caller passes `srLabel` (use only when the cover is the sole representation).
//
// The "catalog" variant is the Physical Library card's cover
// (docs/catalogs-redesign-assets): a plain coloured panel, "PTEC Library" at
// the top, the title at the bottom, a gold base rule. Its palette and motif
// come from a stable hash of the record id rather than from the category,
// because nearly the whole catalogue sits in a handful of Dewey classes and a
// category-driven grid would be one colour. It leaves the bottom 42px clear
// for the card's Dewey tag. "catalog-detail" is the same cover at the size of
// the record page's hero, with no tag to leave room for.

import {
  getCategoryAcronym,
  getCategoryCoverTheme,
  getDeterministicCoverVariant,
  hashSeed,
} from "@/lib/cover-theme";

export type GeneratedCoverVariant = "thumbnail" | "card" | "detail" | "catalog" | "catalog-detail";

/**
 * The catalog covers' six panels. Each sets the panel and a light motif
 * colour (`text-*`, read by the motif through currentColor); the title is
 * white, or navy on the light parchment panel. Printed artwork, so the same
 * in both themes — the gold scale and plate do not change with the theme.
 */
const CATALOG_PALETTES = [
  { panel: "bg-plate text-white", motif: "text-gold-200" },
  { panel: "bg-emerald-900 text-white", motif: "text-emerald-200" },
  { panel: "bg-slate-700 text-white", motif: "text-slate-300" },
  { panel: "bg-purple-900 text-white", motif: "text-purple-200" },
  { panel: "bg-red-900 text-white", motif: "text-orange-200" },
  { panel: "bg-gold-50 text-plate", motif: "text-gold-700" },
] as const;

/** Five quiet motifs, all drawn in currentColor. */
function CatalogMotif({ kind }: { kind: number }) {
  switch (kind) {
    case 0: // three diagonal bands
      return (
        <>
          {[18, 29, 40].map((top, i) => (
            <span
              key={top}
              className="absolute -inset-x-[20%] h-[6%] -rotate-[18deg] bg-current"
              style={{ top: `${top}%`, opacity: 0.3 - i * 0.07 }}
            />
          ))}
        </>
      );
    case 1: // a short rule and a ring
      return (
        <>
          <span className="absolute left-4 top-[22%] h-[3px] w-[30%] bg-current opacity-60" />
          <span className="absolute -bottom-[8%] -right-[12%] aspect-square w-[62%] rounded-full border-2 border-current opacity-40" />
        </>
      );
    case 2: // a heavy ring
      return <span className="absolute -right-[28%] top-[14%] aspect-square w-[86%] rounded-full border-[12px] border-current opacity-30" />;
    case 3: // a dot field
      return (
        <span
          className="absolute right-[10%] top-[16%] h-[34%] w-[52%] opacity-45"
          style={{ backgroundImage: "radial-gradient(currentColor 1.6px, transparent 1.8px)", backgroundSize: "11px 11px" }}
        />
      );
    default: // a rising disc and a small sun
      return (
        <>
          <span className="absolute -bottom-[30%] -right-[35%] aspect-square w-[110%] rounded-full bg-current opacity-[0.16]" />
          <span className="absolute right-[8%] top-[30%] aspect-square w-[34%] rounded-full bg-current opacity-[0.22]" />
        </>
      );
  }
}

function CatalogCover({ title, seed, large, className }: { title: string; seed: string; large: boolean; className: string }) {
  const h = hashSeed(seed);
  const palette = CATALOG_PALETTES[h % CATALOG_PALETTES.length];
  const motif = Math.floor(h / CATALOG_PALETTES.length) % 5;
  const km = /[\u1780-\u17FF]/.test(title);
  return (
    <div
      aria-hidden
      className={`relative flex aspect-[3/4] h-full w-full flex-col overflow-hidden ${large ? "px-3 pb-4 pl-4 pt-3 lg:px-6 lg:pb-8 lg:pt-6" : "px-3 pb-[42px] pl-4 pt-3"} ${palette.panel} ${className}`}
    >
      <span className={`pointer-events-none absolute inset-0 ${palette.motif}`}>
        <CatalogMotif kind={motif} />
      </span>
      <span className="relative flex min-w-0 items-center gap-1.5">
        <span className={`size-[13px] shrink-0 rounded-full border-[1.5px] border-current ${palette.motif}`} />
        <span className={`truncate font-kh font-semibold leading-[1.4] opacity-85 ${large ? "text-[9px] lg:text-[13px]" : "text-[9px]"}`}>PTEC Library</span>
      </span>
      <span
        lang={km ? "km" : undefined}
        className={`relative mt-auto line-clamp-4 font-bold ${
          km ? "font-kh text-[12px] leading-[1.6]" : "font-record text-[13px] leading-[1.2]"
        } ${large ? "lg:text-[22px]" : ""}`}
      >
        {title}
      </span>
      <span className="absolute inset-x-0 bottom-0 h-[5px] bg-gold-200" />
    </div>
  );
}

type GeneratedBookCoverProps = {
  title: string;
  author?: string | null;
  category?: string | null;
  callNumber?: string | null;
  /** Stable identity for the per-book variation (slug or id). Defaults to title. */
  seed?: string | null;
  variant?: GeneratedCoverVariant;
  /** Screen-reader label. Omit (default) to keep the cover decorative. */
  srLabel?: string;
  className?: string;
};

/** Khmer text must never get uppercase/tracking treatments meant for Latin. */
function isLatinOnly(s: string): boolean {
  return /[A-Za-z]/.test(s) && !/[\u1780-\u17FF]/.test(s);
}

/** Per-variant placement of the category motif (kept out of the title zone). */
const MOTIF_POS = [
  "right-[-12%] top-[6%]",
  "left-[-12%] top-[10%]",
  "right-[-16%] top-[22%]",
  "left-[-8%] top-[24%] rotate-6",
] as const;

const PATTERN_OFFSET = ["0px 0px", "8px 4px", "4px 10px", "12px 2px"] as const;

const SIZES: Record<
  Exclude<GeneratedCoverVariant, "catalog" | "catalog-detail">,
  {
    pad: string;
    /** Top wordmark — detail only; cards keep the top strip free for badges. */
    brand: string;
    /** Small PTEC mark in the footer row (cards). */
    footerBrand: string;
    category: string;
    title: string;
    titleClamp: string;
    author: string;
    chip: string;
    motif: string;
  }
> = {
  thumbnail: {
    pad: "p-2",
    brand: "hidden",
    footerBrand: "hidden",
    category: "hidden",
    title: "text-[10px] leading-[1.4]",
    titleClamp: "line-clamp-3",
    author: "hidden",
    chip: "hidden",
    motif: "hidden",
  },
  card: {
    pad: "p-3",
    brand: "hidden",
    footerBrand: "text-[8px] tracking-[0.14em]",
    category: "text-[9px]",
    title: "text-[13.5px] leading-snug",
    titleClamp: "line-clamp-3",
    author: "text-[10.5px]",
    chip: "text-[9px]",
    motif: "h-[52%] w-[52%]",
  },
  detail: {
    pad: "p-5",
    brand: "text-[10px] tracking-[0.2em]",
    footerBrand: "hidden",
    category: "text-[11px]",
    title: "text-xl leading-snug",
    titleClamp: "line-clamp-4",
    author: "text-[13px]",
    chip: "text-[10px]",
    motif: "h-[56%] w-[56%]",
  },
};

export default function GeneratedBookCover({
  title,
  author,
  category,
  callNumber,
  seed,
  variant = "card",
  srLabel,
  className = "",
}: GeneratedBookCoverProps) {
  if (variant === "catalog" || variant === "catalog-detail") {
    return <CatalogCover title={title} seed={seed ?? title} large={variant === "catalog-detail"} className={className} />;
  }

  const theme = getCategoryCoverTheme(category);
  const acronym = getCategoryAcronym(category);
  const idx = getDeterministicCoverVariant(seed ?? title);
  const s = SIZES[variant];

  const categoryLabel = category?.trim() || null;
  const chipText = callNumber?.trim() || acronym;

  return (
    <div
      aria-hidden={srLabel ? undefined : true}
      role={srLabel ? "img" : undefined}
      aria-label={srLabel}
      className={`relative flex h-full w-full flex-col overflow-hidden ${className}`}
      style={{
        background: `linear-gradient(150deg, ${theme.background} 0%, ${theme.backgroundSoft} 100%)`,
        color: theme.foreground,
      }}
    >
      {/* Subtle dot grid (currentColor so it inherits the foreground) */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
          backgroundSize: "18px 18px",
          backgroundPosition: PATTERN_OFFSET[idx],
        }}
      />

      {/* Category motif — large, faint, never over the title block */}
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`pointer-events-none absolute select-none opacity-[0.09] ${s.motif} ${MOTIF_POS[idx]}`}
      >
        <path d={theme.iconPath} />
      </svg>

      {/* Gold spine — the PTEC brand signature carried over from the old covers */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-[4px]"
        style={{ background: "#DDB022" }}
      />

      {/* Content */}
      <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${s.pad} pl-3.5`}>
        <p className={`font-bold uppercase opacity-90 ${s.brand}`} style={{ color: "#EDCB55" }}>
          PTEC Library
        </p>

        <div className="mt-auto min-w-0">
          {categoryLabel && (
            <p
              className={`truncate font-bold opacity-95 ${s.category} ${
                isLatinOnly(categoryLabel) ? "uppercase tracking-[0.14em]" : ""
              }`}
              style={{ color: theme.accent }}
            >
              {categoryLabel}
            </p>
          )}

          <p className={`font-khmer-serif mt-1 font-bold ${s.title} ${s.titleClamp}`}>
            {title}
          </p>

          {author && (
            <p className={`mt-1.5 font-medium opacity-80 ${s.author} line-clamp-1`}>
              {author}
            </p>
          )}

          {/* Footer: gold rule + PTEC mark, category/call-number chip */}
          <div className={`mt-2.5 flex items-center justify-between gap-2 ${s.chip === "hidden" ? "hidden" : ""}`}>
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="h-[2px] w-5 shrink-0" style={{ background: "#DDB022" }} />
              <span className={`font-bold uppercase ${s.footerBrand}`} style={{ color: "#EDCB55" }}>
                PTEC
              </span>
            </span>
            <span
              className={`truncate rounded-[4px] px-1.5 py-0.5 font-mono font-semibold ${s.chip}`}
              style={{ background: "rgba(0,0,0,0.28)", color: theme.accent }}
            >
              {chipText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
