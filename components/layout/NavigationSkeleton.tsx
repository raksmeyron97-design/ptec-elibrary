"use client";

// components/layout/NavigationSkeleton.tsx
// The skeleton a reader sees when a tapped link is slow to answer.
//
// WHY NOT loading.tsx. A route-level loading.tsx also applies to the first
// load of the page: the server streams the skeleton and puts the real content,
// H1 included, in a hidden container for a script to reveal. Crawlers that run
// no script saw a skeleton and a footer (docs/seo/AUDIT-VERIFICATION.md F2,
// decision D9; lib/seo/no-route-loading.test.ts). This one exists only in the
// browser and only between a tap and the page it leads to, so the HTML the
// server sends is untouched.
//
// IT WAITS 150 ms. Most navigations are prefetched and land sooner; a skeleton
// that flashes for a frame reads as a glitch, not as speed.
//
// It covers the page area only. The top bar, the tab bar and the assistant
// stay above it and keep working, so a reader can change their mind. It leaves
// in the same render as the new page arrives, because it is drawn only while
// the path is still the one the tap was made on.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { NAVIGATION_GIVE_UP_MS, onNavigationStart } from "@/lib/nav/navigation-start";
import { skeletonShape, type SkeletonShape } from "@/lib/nav/route-skeleton";
import { PHONE_SHELL_QUERY, stripLocale } from "@/lib/nav/shell-routes";
import { PathPageSkeleton, PathsPageSkeleton } from "@/components/ui/skeletons/PathsSkeleton";

const SHOW_AFTER_MS = 150;

type Shown = { shape: SkeletonShape; from: string; top: number };

/** Where the page area starts: under the header, and under the announcement
 *  banner when the reader is at the top and it is on screen. */
function pageTop(): number {
  const header = document.querySelector<HTMLElement>(".site-header");
  const main = document.getElementById("main-content");
  let bar = 0;
  if (header) {
    // A phone's bar may be tucked away; it is coming back (see below).
    bar = window.matchMedia(PHONE_SHELL_QUERY).matches ? header.offsetHeight : header.getBoundingClientRect().bottom;
  }
  return Math.max(0, bar, main?.getBoundingClientRect().top ?? 0);
}

export default function NavigationSkeleton() {
  const t = useTranslations("notifications");
  const pathname = usePathname() ?? "/";
  const [shown, setShown] = useState<Shown | null>(null);
  // Landed: dropped during render, so no frame shows both.
  if (shown && shown.from !== pathname) setShown(null);
  const swapTimer = useRef(0);
  // The path on SCREEN. Not `location`: on Back it is already the new one.
  const onScreen = useRef(pathname);

  useEffect(() => {
    const root = document.documentElement;
    let show = 0;
    let giveUp = 0;
    const stop = onNavigationStart((target) => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      const from = onScreen.current;
      const shape = skeletonShape(target.pathname);
      // The same page with other filters keeps its content on screen.
      if (!shape || stripLocale(target.pathname) === stripLocale(from)) {
        show = window.setTimeout(() => {
          delete root.dataset.navSkeleton;
          setShown(null);
        });
        return;
      }
      show = window.setTimeout(() => {
        if (onScreen.current !== from) return; // it has landed
        // A new page starts with both bars on screen.
        if (root.dataset.topbar) root.dataset.topbar = "shown";
        window.clearTimeout(swapTimer.current);
        root.dataset.navSkeleton = "";
        setShown({ shape, from, top: pageTop() });
      }, SHOW_AFTER_MS);
      giveUp = window.setTimeout(() => {
        delete root.dataset.navSkeleton;
        setShown(null);
      }, NAVIGATION_GIVE_UP_MS);
    });
    return () => {
      stop();
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      delete root.dataset.navSkeleton;
    };
  }, []);

  useEffect(() => {
    onScreen.current = pathname;
    // Outlives the page's arrival on purpose: it tells the page transition
    // to swap rather than fade (app/globals.css, "Page transitions").
    swapTimer.current = window.setTimeout(() => delete document.documentElement.dataset.navSkeleton, 400);
    return () => window.clearTimeout(swapTimer.current);
  }, [pathname]);

  if (!shown || shown.from !== pathname) return null;
  return (
    <div
      data-navigation-skeleton={shown.shape}
      className="nav-skeleton fixed inset-x-0 bottom-0 z-40 touch-none overflow-hidden bg-bg-body print:hidden"
      style={{ top: shown.top }}
    >
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
      <div aria-hidden="true">{SHAPES[shown.shape]}</div>
    </div>
  );
}

// ── Shapes ──────────────────────────────────────────────────────────────────
// Drawn from the real pages' first screen. They match in placement and weight,
// not to the pixel: near enough that the page settles in rather than jumps.

const Bar = ({ className }: { className: string }) => <div className={`skeleton rounded-md ${className}`} />;
/** The same, on the dark heroes, which stay dark in both themes. */
const Ink = ({ className }: { className: string }) => (
  <div className={`skeleton rounded-md [--skeleton-base:rgba(255,255,255,.12)] [--skeleton-shine:rgba(255,255,255,.08)] ${className}`} />
);
const times = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => draw(i));

const Lines = ({ n = 4 }: { n?: number }) => (
  <div className="space-y-3">{times(n, (i) => <Bar key={i} className={`h-4 ${i === n - 1 ? "w-3/5" : "w-full"}`} />)}</div>
);
const Heading = () => (
  <div className="space-y-4">
    <Bar className="h-3 w-32" />
    <Bar className="h-9 w-3/4 max-w-md" />
    <Bar className="h-4 w-full max-w-xl" />
    <Bar className="h-4 w-2/3 max-w-sm" />
  </div>
);
const Covers = () => (
  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-6">
    {times(10, (i) => (
      <div key={i} className="space-y-3">
        <Bar className="aspect-[3/4] w-full rounded-xl" />
        <Bar className="h-4 w-5/6" />
        <Bar className="h-3 w-1/2" />
      </div>
    ))}
  </div>
);
const Rows = () => (
  <div className="space-y-4">
    {times(6, (i) => (
      <div key={i} className="flex gap-4 rounded-2xl border border-divider bg-bg-surface p-4">
        <Bar className="h-20 w-16 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1 space-y-3 py-1">
          <Bar className="h-4 w-4/5" />
          <Bar className="h-3 w-1/2" />
          <Bar className="h-3 w-2/3" />
        </div>
      </div>
    ))}
  </div>
);
/** Text rows under a hairline, as the thesis and journal lists draw them. */
const Papers = () => (
  <div className="divide-y divide-divider">
    {times(5, (i) => (
      <div key={i} className="space-y-3 py-5">
        <Bar className="h-5 w-11/12 max-w-xl" />
        <Bar className="h-3 w-32" />
        <Bar className="h-3 w-3/5 max-w-sm" />
        <Bar className="h-3 w-full" />
      </div>
    ))}
  </div>
);
/** A thesis record: no cover on a phone. */
const Record = () => (
  <div className="page-container pt-6 lg:pt-8">
    <Bar className="h-3 w-48" />
    <div className="mt-6 grid gap-7 lg:grid-cols-[260px_1fr] lg:gap-16">
      <Bar className="hidden aspect-[3/4] w-full rounded-xl lg:block" />
      <div className="flex flex-col gap-4 lg:items-start">
        <Bar className="h-3 w-40" />
        <Bar className="h-8 w-4/5 max-w-lg" />
        <Bar className="h-8 w-3/5 max-w-sm" />
        <Bar className="h-4 w-36" />
        <Bar className="mt-2 h-12 w-full rounded-xl lg:w-56" />
        <div className="mt-6 w-full max-w-3xl">
          <Lines n={5} />
        </div>
      </div>
    </div>
  </div>
);

/** A catalogue record: the navy hero with the cover, the title and the borrow card. */
const CatalogRecord = () => (
  <>
    <div className="bg-plate pb-8 pt-6 lg:pb-14 lg:pt-7">
      <div className="page-container">
        <Ink className="h-3 w-56" />
        <div className="mt-6 grid grid-cols-[116px_minmax(0,1fr)] items-center gap-x-[18px] gap-y-6 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-x-7 lg:mt-8 lg:grid-cols-[190px_minmax(0,1fr)_330px] lg:gap-x-8 xl:grid-cols-[252px_minmax(0,1fr)_372px] xl:gap-x-12">
          <Ink className="aspect-[2/3] w-full" />
          <div className="space-y-4">
            <Ink className="h-3 w-3/5 max-w-48" />
            <Ink className="h-7 w-full max-w-md lg:h-11" />
            <Ink className="h-7 w-3/5 max-w-xs lg:h-11" />
            <Ink className="h-4 w-2/5 max-w-40" />
          </div>
          <div className="col-span-2 space-y-4 rounded-2xl bg-bg-surface p-5 sm:p-[26px] lg:col-span-1">
            <Bar className="h-4 w-36" />
            <Bar className="h-11 w-44" />
            <Bar className="h-12 w-full rounded-lg" />
            <Bar className="h-12 w-full rounded-lg" />
            <Bar className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    </div>
    <div className="page-container grid gap-14 pt-10 lg:grid-cols-[260px_minmax(0,1fr)] lg:pt-16">
      <div className="hidden lg:block">
        <Lines n={6} />
      </div>
      <div className="space-y-6">
        <Bar className="h-8 w-52" />
        <Lines n={6} />
      </div>
    </div>
  </>
);

const SHAPES: Record<SkeletonShape, ReactNode> = {
  home: (
    <>
      <div className="bg-blue-950 pb-14 pt-16 lg:pb-24 lg:pt-24">
        <div className="page-container space-y-5">
          <Ink className="h-3 w-56" />
          <Ink className="h-10 w-full max-w-xl" />
          <Ink className="h-10 w-3/4 max-w-md" />
          <Ink className="h-4 w-full max-w-lg" />
          <Ink className="!mt-10 h-14 w-full max-w-2xl rounded-2xl" />
        </div>
      </div>
      <div className="page-container pt-10">
        <Rows />
      </div>
    </>
  ),
  shelf: (
    <>
      <div className="bg-blue-950 pb-8 pt-6 lg:pb-12">
        <div className="page-container space-y-5">
          <Ink className="h-3 w-44" />
          <Ink className="!mt-8 h-9 w-56" />
          <Ink className="h-4 w-64 max-w-full" />
          <Ink className="h-14 w-full max-w-3xl rounded-2xl" />
          <div className="flex gap-3 overflow-hidden pt-1">
            {times(4, (i) => (
              <Ink key={i} className="h-11 w-32 shrink-0 rounded-full" />
            ))}
          </div>
        </div>
      </div>
      <div className="page-container space-y-6 pt-8">
        <div className="flex gap-3">
          <Bar className="h-11 w-24 rounded-xl" />
          <Bar className="h-11 w-36 rounded-xl" />
        </div>
        <Covers />
      </div>
    </>
  ),
  cards: (
    <div className="page-container space-y-8 pt-8 lg:pt-12">
      <Heading />
      <Bar className="h-12 w-full max-w-xl rounded-xl" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {times(6, (i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-divider bg-bg-surface">
            <Bar className="aspect-video w-full rounded-none" />
            <div className="space-y-3 p-5">
              <Bar className="h-5 w-4/5" />
              <Bar className="h-3 w-full" />
              <Bar className="h-3 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  ),
  list: (
    <div className="page-container space-y-7 pt-8 lg:pt-10">
      <Heading />
      <Bar className="h-12 w-full max-w-2xl rounded-xl" />
      <Rows />
    </div>
  ),
  papers: (
    <>
      <div className="bg-blue-950 pb-9 pt-5 lg:pb-14 lg:pt-9">
        <div className="page-container space-y-4">
          <Ink className="h-3 w-44" />
          <Ink className="h-7 w-52 lg:h-10 lg:w-80" />
          <Ink className="hidden h-4 w-80 lg:block" />
          <Ink className="h-14 w-full max-w-3xl rounded-2xl" />
        </div>
      </div>
      <div className="page-container grid gap-5 pt-5 lg:grid-cols-[200px_1fr] lg:gap-14 lg:pt-8">
        <div className="flex gap-3 lg:hidden">
          <Bar className="h-11 flex-1 rounded-xl" />
          <Bar className="h-11 flex-1 rounded-xl" />
        </div>
        <div className="hidden lg:block">
          <Lines n={7} />
        </div>
        <Papers />
      </div>
    </>
  ),
  book: (
    <div className="page-container pt-6 lg:pt-7">
      <Bar className="h-3 w-48" />
      <div className="mt-5 grid grid-cols-[96px_1fr] gap-4 lg:grid-cols-[230px_1fr] lg:gap-16">
        <Bar className="aspect-[3/4] w-full rounded-lg" />
        <div className="space-y-3 lg:space-y-4">
          <Bar className="h-3 w-32" />
          <Bar className="h-6 w-full max-w-lg lg:h-8" />
          <Bar className="h-6 w-3/4 max-w-sm lg:hidden" />
          <Bar className="h-4 w-28" />
          <div className="hidden max-w-3xl space-y-8 pt-3 lg:block">
            <Bar className="h-4 w-72" />
            <Lines n={3} />
            <Lines n={5} />
          </div>
        </div>
      </div>
      <div className="mt-6 space-y-8 lg:hidden">
        <Bar className="h-12 w-full rounded-xl" />
        <Lines n={2} />
        <Lines n={5} />
      </div>
    </div>
  ),
  record: <CatalogRecord />,
  thesis: <Record />,
  paths: <PathsPageSkeleton />,
  path: <PathPageSkeleton />,
  text: (
    <div className="page-container space-y-9 pt-8 lg:pt-12">
      <Heading />
      <div className="max-w-3xl space-y-8">
        <Lines n={4} />
        <Bar className="h-7 w-52" />
        <Lines n={5} />
      </div>
    </div>
  ),
};
