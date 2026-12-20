// components/ui/books/listing/BorrowTile.tsx
//
// The navy tile that fills the empty cells of a non-full last row on
// /catalogs: the library's shelves behind a heavy wash, and the borrowing
// account (LibraryAccountStrip, variant "tile") as its content. A grid item
// (<li>), so it sits in the results list's own flow.
//
// How many cells it spans depends on how many columns the grid has at the
// current width, which CSS knows and the server does not — so the server
// computes the span for every column count the grid uses and catalogs.css
// (.cat-tile) reads the one that applies. A full last row gets no tile.

import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { tileSpan } from "@/lib/catalogs/card-data";

/** The catalog grid's column counts from `lg`, where the tile is drawn (ResultsGrid). */
const COLUMNS = [3, 4, 5] as const;

export default function BorrowTile({ count, children }: { count: number; children: ReactNode }) {
  const style: Record<string, string> = { "--eb-i": String(Math.min(count, 12)) };
  for (const c of COLUMNS) {
    const span = tileSpan(count, c);
    style[`--cb-span-${c}`] = String(Math.max(span, 1));
    style[`--cb-show-${c}`] = span > 0 ? "flex" : "none";
  }
  if (COLUMNS.every((c) => tileSpan(count, c) === 0)) return null;

  return (
    <li className="cat-tile eb-rise relative isolate min-h-[200px] overflow-clip rounded-xl bg-plate p-6 text-white" style={style as CSSProperties}>
      <Image
        src="/images/catalogs/catalog-shelves.jpg"
        alt=""
        fill
        sizes="(min-width: 84rem) 600px, 50vw"
        quality={70}
        className="-z-[2] object-cover"
      />
      <span aria-hidden className="cat-tile-veil absolute inset-0 -z-[1]" />
      <div className="flex w-full items-center">{children}</div>
    </li>
  );
}
