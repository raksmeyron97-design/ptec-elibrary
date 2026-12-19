"use client";

// components/layout/AboutDropdown.tsx
//
// The header's "About" menu: an 880px panel that hangs to the LEFT of its
// trigger (About is the last item in the bar). The seven pages come first, in
// two groups and two columns, each a tile, a title and one line; on the right
// a feature column — the library building, what the section is, and the way
// to the About landing page.
//
// Opening, closing, keyboard and placement are nav-menu.tsx's; this file is
// only what the menu says. Accessibility notes that are load-bearing:
//
//   • Each page is named by its TITLE only (`aria-labelledby`) and described
//     by its line (`aria-describedby`), so `{ name: /^Library Rules$/ }`
//     locators keep matching.
//   • The pages come first in the DOM, so the first Tab after opening lands
//     on Our Journey and "Explore all About pages" comes after the pages.
//     Arrow keys move between the pages only; Home / End jump to the ends.
//   • The panel is a <nav> named by the feature column's title.
//   • The photo is requested only once the reader shows interest in the menu
//     (hover or focus on the trigger), never on page load.

import Image from "next/image";
import { useId, useState } from "react";
import { ArrowRight, ChevronDown, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { NAV_TRIGGER_CLASS, NAV_TRIGGER_FOCUS_CLASS } from "./nav-chrome";
import {
  ABOUT_NAV_GROUPS,
  ABOUT_NAV_ITEMS,
  isAboutItemActive,
  isAboutSectionActive,
} from "./about-nav";
import { NavMenuGroupLabel, NavMenuItem, NavMenuPanel, useNavMenu } from "./nav-menu";
import { NAV_MENU_FOCUS_CLASS, cx, staggerStyle, type NavMenuPlacement } from "./nav-menu-core";

const FEATURE_WIDTH = 270;

/** The caret points at the trigger from 134px in from the panel's right
 *  edge, over the feature column (docs/navbar/Dropdowns.dc.html). */
const PLACEMENT: NavMenuPlacement = { width: 880, caretFrom: "end", caretOffset: 134 };

const FEATURE = {
  side: "end",
  width: FEATURE_WIDTH,
  caretClassName: "border-l border-t border-divider bg-bg-body",
} as const;

/** Each group's label, then its pages, numbered in reading order from 1 so
 *  the entrance cascades down the list (the feature column takes 0–3). */
const GROUPS = (() => {
  let order = 1;
  return ABOUT_NAV_GROUPS.map((group) => {
    const labelOrder = order++;
    const items = ABOUT_NAV_ITEMS.filter((item) => item.group === group.id).map((item) => ({
      item,
      order: order++,
    }));
    return { group, labelOrder, items };
  });
})();

export default function AboutDropdown() {
  const t = useTranslations("nav");
  const tAbout = useTranslations("about");
  const pathname = usePathname();
  const titleId = useId();
  const menu = useNavMenu("about", PLACEMENT);
  // The photo is mounted from the first sign of interest in the menu.
  const [warm, setWarm] = useState(false);

  const active = isAboutSectionActive(pathname);
  const lit = menu.open || active;

  return (
    <div {...menu.rootProps} className="relative flex h-full items-center">
      <button
        type="button"
        {...menu.triggerProps}
        onPointerEnter={(event) => {
          setWarm(true);
          menu.triggerProps.onPointerEnter(event);
        }}
        onFocus={() => setWarm(true)}
        className={cx(
          // NAV_TRIGGER_CLASS keeps this box in sync with PriorityNav's
          // measuring clones — don't add width-affecting classes here.
          NAV_TRIGGER_CLASS,
          NAV_TRIGGER_FOCUS_CLASS,
          "transition-colors duration-150 motion-reduce:transition-none",
          lit
            ? "bg-brand/10 text-brand"
            : "text-text-body hover:bg-brand/5 hover:text-text-heading dark:hover:bg-white/[0.06]",
        )}
      >
        <Info
          className={cx("h-5 w-5 shrink-0", lit ? "text-brand" : "text-text-muted")}
          aria-hidden="true"
          strokeWidth={2}
        />
        <span className="whitespace-nowrap">{t("about")}</span>
        <ChevronDown
          data-state={menu.state}
          className="nm-chevron h-4 w-4 shrink-0 text-text-muted"
          aria-hidden="true"
          strokeWidth={2.4}
        />
      </button>

      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-1/2 h-[3px] w-8 -translate-x-1/2 rounded-t-md bg-accent"
        />
      )}

      <NavMenuPanel
        panelProps={menu.panelProps}
        position={menu.position}
        feature={FEATURE}
        labelledBy={titleId}
        className="grid-cols-[minmax(0,1fr)_270px]"
      >
        {/* The pages. */}
        <div className="px-5 py-[22px]">
          {GROUPS.map(({ group, labelOrder, items }, index) => (
            <div key={group.id}>
              {index > 0 && (
                <div aria-hidden="true" className="mx-3.5 mb-3.5 mt-3 h-px bg-divider" />
              )}
              <NavMenuGroupLabel index={labelOrder}>{t(group.labelKey)}</NavMenuGroupLabel>
              <ul className="grid grid-cols-2 gap-0.5">
                {items.map(({ item, order }) => {
                  const ItemIcon = item.icon;
                  return (
                    <li key={item.href} className="nm-stagger" style={staggerStyle(order)}>
                      <NavMenuItem
                        href={item.href}
                        title={t(item.labelKey)}
                        description={tAbout(item.descriptionKey)}
                        icon={<ItemIcon className="size-[18px]" strokeWidth={2} />}
                        active={isAboutItemActive(pathname, item)}
                        onNavigate={menu.close}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* The feature column: the building, what the section is, and the
            way to all of it. */}
        <div className="flex flex-col gap-2.5 bg-bg-body p-4">
          <div
            style={staggerStyle(0)}
            className="nm-stagger relative h-[150px] overflow-hidden rounded-xl bg-surface-brand-soft"
          >
            {warm && (
              <Image
                src="/about/library-building.webp"
                alt={t("aboutPhotoAlt")}
                fill
                sizes="240px"
                className="nm-photo object-cover"
              />
            )}
          </div>
          <p
            id={titleId}
            style={staggerStyle(1)}
            className="nm-stagger mt-1.5 px-1 font-serif text-[24px] font-bold leading-tight text-text-heading [&:lang(km)]:font-khmer-serif [&:lang(km)]:text-[20px] [&:lang(km)]:leading-normal"
          >
            {t("aboutDropdownTitle")}
          </p>
          <p
            style={staggerStyle(2)}
            className="nm-stagger px-1 text-[14px] leading-[1.55] text-text-muted [&:lang(km)]:leading-[1.7]"
          >
            {t("aboutFeatureBody")}
          </p>
          <div style={staggerStyle(3)} className="nm-stagger mt-auto px-1 pb-1">
            <Link
              href="/about"
              onClick={menu.close}
              className={cx(
                "nm-cta inline-flex min-h-11 items-center gap-1.5 rounded-md text-[15px] font-semibold text-brand hover:underline hover:underline-offset-4",
                NAV_MENU_FOCUS_CLASS,
              )}
            >
              {t("aboutViewAll")}
              <ArrowRight aria-hidden="true" className="nm-cta-arrow size-[15px] shrink-0" strokeWidth={2} />
            </Link>
          </div>
        </div>
      </NavMenuPanel>
    </div>
  );
}
