// The admin panel's typefaces: Times New Roman for English, Koh Santepheap for
// Khmer. Public pages keep the faces in app/fonts.ts.
//
// Kept in their own module, imported only by the admin root layout, so no
// public route declares them. `preload: false` on both:
//   • Tinos is the fallback for a device without Times New Roman (most phones).
//     It has the same letter widths, so a page lays out the same either way,
//     and a computer that has Times New Roman never downloads it.
//   • Koh Santepheap is fetched when a page contains Khmer, which the browser
//     decides from the font's unicode-range.
import { Koh_Santepheap, Tinos } from "next/font/google";

export const kohSantepheap = Koh_Santepheap({
  weight: ["400", "700"],
  subsets: ["khmer"],
  display: "swap",
  variable: "--font-var-admin-khmer",
  preload: false,
});

export const tinos = Tinos({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-var-admin-latin",
  preload: false,
});
