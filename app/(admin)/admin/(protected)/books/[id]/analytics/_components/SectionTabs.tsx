"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { PageTabs } from "@/components/admin/kit";
import { METRIC_SECTIONS, metricSectionId, type MetricSection } from "@/lib/metrics/sections";

/** How far below the tabs a section's top may be and still be "the one here". */
const NEAR = 160;

const scroller = () => document.querySelector<HTMLElement>(".adm-main");
const tabStrip = () => document.querySelector<HTMLElement>(".cma > .adm-tabs");

/** The page's sections as tabs: a tab scrolls to its section, and scrolling
 *  marks the section in view. */
export default function SectionTabs() {
  const t = useTranslations("contentMetrics.sections");
  const [active, setActive] = useState<MetricSection>("views");
  /** Set while a click scrolls: the tabs passed on the way stay unmarked, and
   *  a short last section keeps its mark though it cannot reach the top. */
  const going = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const main = scroller();
    if (!main) return;
    // Another book opens at its top, also from a cover at the end of this page.
    main.scrollTop = 0;
    function settle() {
      if (going.current) clearTimeout(going.current);
      going.current = setTimeout(() => (going.current = null), 150);
    }
    function onScroll() {
      if (going.current) return settle();
      const line = (tabStrip()?.getBoundingClientRect().bottom ?? 0) + NEAR;
      const atEnd = main!.scrollTop > 0 && main!.scrollTop + main!.clientHeight >= main!.scrollHeight - 2;
      const passed = METRIC_SECTIONS.filter((s) => {
        const el = document.getElementById(metricSectionId(s));
        return el && el.getBoundingClientRect().top <= line;
      });
      setActive(atEnd ? METRIC_SECTIONS[METRIC_SECTIONS.length - 1] : (passed.at(-1) ?? "views"));
    }
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      main.removeEventListener("scroll", onScroll);
      if (going.current) clearTimeout(going.current);
    };
  }, []);

  // On a phone the strip is wider than the screen: keep the marked tab in it.
  useEffect(() => {
    const strip = tabStrip();
    const tab = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  function goTo(key: string) {
    const section = document.getElementById(metricSectionId(key as MetricSection));
    const main = scroller();
    if (!section || !main) return;
    if (going.current) clearTimeout(going.current);
    going.current = setTimeout(() => (going.current = null), 300);
    setActive(key as MetricSection);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Not scrollIntoView: that also scrolls the shell around the page, and the
    // top bar slides away. The tabs end up stuck at the top of the scroller.
    const under = main.getBoundingClientRect().top + (tabStrip()?.offsetHeight ?? 0);
    main.scrollTo({
      top: main.scrollTop + section.getBoundingClientRect().top - under,
      behavior: calm ? "auto" : "smooth",
    });
  }

  return (
    <PageTabs
      label={t("label")}
      active={active}
      onSelect={goTo}
      tabs={METRIC_SECTIONS.map((key) => ({ key, label: t(key) }))}
    />
  );
}
