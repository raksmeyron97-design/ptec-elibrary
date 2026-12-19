"use client";

// components/layout/DigitalLibraryDropdown.tsx
//
// The header's "Digital Library" menu: a 900px panel under its trigger. On
// the left, a navy feature column — "Open 24/7", the section's name, one
// line, the LIVE digital resource count and the way into everything; on the
// right the collections in two columns, "In the library" above "Elsewhere".
//
// Opening, closing, keyboard and placement are nav-menu.tsx's; this file is
// only what the menu says. Accessibility notes that are load-bearing:
//
//   • The pages come FIRST in the DOM and the grid puts the feature column to
//     their left, so the first Tab after opening lands on Books.
//   • The panel is a <nav> named by the feature column's title, "Digital
//     Library".
//   • Elsewhere links open in a new tab, show ↗, and say so to a screen
//     reader. SVA keeps its logo in the tile.

import Image from "next/image";
import { useId } from "react";
import { ArrowRight, ChevronDown, LibraryBig } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { NAV_TRIGGER_CLASS, NAV_TRIGGER_FOCUS_CLASS } from "./nav-chrome";
import {
  DIGITAL_LIBRARY_ITEMS,
  isDigitalLibraryItemActive,
  isDigitalLibrarySectionActive,
} from "./digital-library-nav";
import { NavMenuGroupLabel, NavMenuItem, NavMenuPanel, useNavMenu } from "./nav-menu";
import { cx, staggerStyle, type NavMenuPlacement } from "./nav-menu-core";

/** The live count, formatted on the server with formatCount(). */
export type DigitalResourceCount = { value: number; display: string };

const FEATURE_WIDTH = 280;

/** The caret points at the trigger from 250px into the panel, over the navy
 *  column (the reference artboard, docs/navbar/Dropdowns.dc.html). */
const PLACEMENT: NavMenuPlacement = { width: 900, caretFrom: "start", caretOffset: 250 };

const FEATURE = { side: "start", width: FEATURE_WIDTH, caretClassName: "bg-plate" } as const;

export default function DigitalLibraryDropdown({
  resourceCount,
}: {
  resourceCount: DigitalResourceCount | null;
}) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const titleId = useId();
  const menu = useNavMenu("digitalLibrary", PLACEMENT);

  const active = isDigitalLibrarySectionActive(pathname);
  const lit = menu.open || active;

  const internalItems = DIGITAL_LIBRARY_ITEMS.filter((item) => !item.external);
  const externalItems = DIGITAL_LIBRARY_ITEMS.filter((item) => item.external);

  // Reading order for the entrance: the feature column top to bottom (0–4),
  // and beside it, from 1, each label and page in turn.
  const elsewhereLabelOrder = 2 + internalItems.length;

  return (
    <div {...menu.rootProps} className="relative flex h-full items-center">
      <button
        type="button"
        {...menu.triggerProps}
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
        <LibraryBig
          className={cx("h-5 w-5 shrink-0", lit ? "text-brand" : "text-text-muted")}
          aria-hidden="true"
          strokeWidth={2}
        />
        <span className="whitespace-nowrap">{t("eResources")}</span>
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
        className="grid-cols-[280px_minmax(0,1fr)]"
      >
        {/* The pages. First in the DOM, second on screen. */}
        <div className="col-start-2 row-start-1 px-5 py-[22px]">
          <NavMenuGroupLabel index={1}>{t("digitalLibraryInLibraryGroup")}</NavMenuGroupLabel>
          <ul className="grid grid-cols-2 gap-0.5">
            {internalItems.map((item, index) => {
              const ItemIcon = item.icon;
              return (
                <li key={item.href} className="nm-stagger" style={staggerStyle(2 + index)}>
                  <NavMenuItem
                    href={item.href}
                    title={t(item.menuTitleKey)}
                    description={t(item.menuDescriptionKey)}
                    icon={<ItemIcon className="size-[18px]" strokeWidth={2} />}
                    active={isDigitalLibraryItemActive(pathname, item)}
                    onNavigate={menu.close}
                  />
                </li>
              );
            })}
          </ul>

          {externalItems.length > 0 && (
            <>
              <div aria-hidden="true" className="mx-3.5 mb-3.5 mt-3 h-px bg-divider" />
              <NavMenuGroupLabel index={elsewhereLabelOrder}>
                {t("digitalLibraryElsewhereGroup")}
              </NavMenuGroupLabel>
              <ul className="grid grid-cols-2 gap-0.5">
                {externalItems.map((item, index) => {
                  const ItemIcon = item.icon;
                  return (
                    <li
                      key={item.href}
                      className="nm-stagger"
                      style={staggerStyle(elsewhereLabelOrder + 1 + index)}
                    >
                      <NavMenuItem
                        href={item.href}
                        title={t(item.menuTitleKey)}
                        description={t(item.menuDescriptionKey)}
                        image={Boolean(item.imageSrc)}
                        icon={
                          item.imageSrc ? (
                            <Image
                              src={item.imageSrc}
                              alt=""
                              width={38}
                              height={38}
                              className="size-[38px] object-cover"
                            />
                          ) : (
                            <ItemIcon className="size-[18px]" strokeWidth={2} />
                          )
                        }
                        external={{ label: t("opensNewTab") }}
                        onNavigate={menu.close}
                      />
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {/* The feature column. */}
        <div className="col-start-1 row-start-1 flex flex-col gap-2.5 bg-plate p-7 text-white">
          <p
            style={staggerStyle(0)}
            className="nm-stagger flex items-center gap-2 text-[12px] font-semibold leading-normal text-gold-200"
          >
            <span aria-hidden="true" className="h-0.5 w-6 shrink-0 bg-gold-300" />
            {t("digitalLibraryEyebrow")}
          </p>
          <p
            id={titleId}
            style={staggerStyle(1)}
            className="nm-stagger font-serif text-[28px] font-bold leading-tight [&:lang(km)]:font-khmer-serif [&:lang(km)]:text-[24px] [&:lang(km)]:leading-normal"
          >
            {t("digitalLibraryTitle")}
          </p>
          <p
            style={staggerStyle(2)}
            className="nm-stagger text-[14px] leading-[1.55] text-white/75 [&:lang(km)]:leading-[1.7]"
          >
            {t("digitalLibraryFeatureBody")}
          </p>
          {resourceCount !== null && (
            <p style={staggerStyle(3)} className="nm-stagger mt-4 flex flex-col gap-1.5">
              <span className="font-serif text-[44px] font-bold leading-none text-gold-200">
                {resourceCount.display}
              </span>
              <span className="text-[13px] leading-normal text-white/75">
                {t("digitalLibraryResourceLabel", { count: resourceCount.value })}
              </span>
            </p>
          )}
          <div style={staggerStyle(4)} className="nm-stagger mt-auto pt-4">
            <Link
              href="/search"
              onClick={menu.close}
              className={cx(
                "nm-cta flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-white px-4 text-[15px] font-semibold text-plate transition-colors duration-150 hover:bg-gold-50 motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-300 focus-visible:ring-offset-2 focus-visible:ring-offset-plate",
              )}
            >
              {t("digitalLibraryBrowseAll")}
              <ArrowRight aria-hidden="true" className="nm-cta-arrow size-[15px] shrink-0" strokeWidth={2} />
            </Link>
          </div>
        </div>
      </NavMenuPanel>
    </div>
  );
}
