// app/[locale]/(public)/search/layout.tsx
//
// The part of /search that never waits and never repaints: the navy photo
// strip and the page title. It sits in the segment's LAYOUT, above loading.tsx
// and above the page's own Suspense boundary, so the skeleton, the "searching"
// fallback and the finished page change underneath one photo and one <h1> —
// the photo settles once per visit instead of once per swap.
//
// The strip is an absolutely placed layer taller than the band it backs; the
// page's body (.sr-main) is opaque and covers the rest of it. That way the
// search field and the tabs, which the client renders, stand on the photo
// without the photo having to know how tall they are.

import { getTranslations } from "next-intl/server";
import { plusJakarta } from "@/app/fonts";
import "./search.css";

export default async function SearchLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });

  return (
    <div className={`${plusJakarta.variable} sr-page font-ui`}>
      <div className="sr-photo" aria-hidden="true">
        <div className="sr-photo-img" />
      </div>
      <div className="page-container">
        <h1 className="sr-h1 font-record">{t.rich("pageTitle", { k: (chunks) => <span>{chunks}</span> })}</h1>
      </div>
      {children}
    </div>
  );
}
