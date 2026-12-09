"use client";

// components/layout/AboutDropdown.tsx
//
// The header's "About" menu: one 820px panel under its trigger, with a
// feature column (the library building, a line about the section, and the
// way to the About landing page) and the seven pages beside it as plain
// titles with a one-line description each, in two columns. No icon tiles,
// no uppercase labels — the same quiet language as the About pages.
//
// Accessibility notes that are load-bearing:
//
//   • Each item is named by its LABEL only (`aria-labelledby`) and described
//     by its blurb (`aria-describedby`). Putting both inside the accessible
//     name would turn "Library Rules" into a two-sentence link name for a
//     screen reader — and break every `{ name: /^Library Rules$/ }` locator.
//   • The item list comes FIRST in the DOM and the feature column is placed
//     to its left by the grid, so the first Tab after opening lands on the
//     first page, and "Explore all About pages" comes after the pages.
//   • Arrow keys move between the pages (Home / End jump to the ends);
//     Escape closes and returns focus to the trigger.
//   • The panel is `inert` while closed, so nothing in it is reachable by Tab.
//   • The photo is requested only once the reader shows interest in the
//     menu (hover or focus on the trigger), never on page load.

import Image from "next/image";
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ArrowRight, ChevronDown, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { NAV_TRIGGER_CLASS, NAV_TRIGGER_FOCUS_CLASS } from "./nav-chrome";
import {
  ABOUT_NAV_GROUPS,
  ABOUT_NAV_ITEMS,
  type AboutNavItem,
  isAboutItemActive,
  isAboutSectionActive,
} from "./about-nav";

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const ITEM_FOCUS_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface";

/** The panel's width, and the space it keeps from the viewport's edges. */
const PANEL_WIDTH = 820;
const VIEWPORT_MARGIN = 16;

type AboutMenuItemProps = {
  item: AboutNavItem;
  active: boolean;
  onNavigate: () => void;
};

function AboutMenuItem({ item, active, onNavigate }: AboutMenuItemProps) {
  const t = useTranslations("nav");
  const tAbout = useTranslations("about");
  const labelId = useId();
  const descriptionId = useId();

  return (
    <Link
      href={item.href}
      data-about-menu-item
      aria-current={active ? "page" : undefined}
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      onClick={onNavigate}
      className={cx(
        "block h-full rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-surface-brand-soft motion-reduce:transition-none",
        ITEM_FOCUS_CLASS,
        active && "bg-surface-brand-soft",
      )}
    >
      <span
        id={labelId}
        className="block break-words text-[15px] font-semibold leading-normal text-brand"
      >
        {t(item.labelKey)}
      </span>
      <span
        id={descriptionId}
        className="mt-0.5 block text-[13px] leading-normal text-text-muted"
      >
        {tAbout(item.descriptionKey)}
      </span>
    </Link>
  );
}

export default function AboutDropdown() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const headingId = useId();

  const panelRef = useRef<HTMLDivElement>(null);
  // How far the panel moves left of the trigger so it stays on screen: it
  // is wider than the space to the right of a trigger near the end of the
  // nav. Measured when the menu opens and when the window resizes.
  const [shift, setShift] = useState(0);
  // The photo is mounted from the first sign of interest in the menu.
  const [warm, setWarm] = useState(false);

  const open = openPath === pathname;
  const active = isAboutSectionActive(pathname);
  const close = () => setOpenPath(null);

  const measureShift = () => {
    const root = rootRef.current;
    if (!root) return;
    const left = root.getBoundingClientRect().left;
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 2 * VIEWPORT_MARGIN);
    const maxLeft = window.innerWidth - VIEWPORT_MARGIN - width;
    const target = Math.max(VIEWPORT_MARGIN, Math.min(left, maxLeft));
    setShift(target - left);
  };

  const toggle = () => {
    if (!open) {
      measureShift();
      setWarm(true);
    }
    setOpenPath((value) => (value === pathname ? null : pathname));
  };

  const items = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-about-menu-item]") ?? []);

  // Arrow keys between the pages, while focus is inside the open panel.
  const moveFocus = (event: KeyboardEvent) => {
    const list = items();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = index < 0 ? 0 : (index + 1) % list.length;
    else if (event.key === "ArrowUp") next = index < 0 ? list.length - 1 : (index - 1 + list.length) % list.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    if (next === null) return;
    event.preventDefault();
    list[next].focus();
  };

  // An Effect Event, so the key listener always calls the current one.
  const onArrowKey = useEffectEvent(moveFocus);

  // ArrowDown on the trigger opens the menu on its first page.
  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    if (!open) toggle();
    // The panel is inert until this render commits.
    requestAnimationFrame(() => items()[0]?.focus());
  };

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measureShift);
    return () => window.removeEventListener("resize", measureShift);
  });

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenPath(null);
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPath(null);
        triggerRef.current?.focus();
        return;
      }
      if (panelRef.current?.contains(document.activeElement)) onArrowKey(event);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex h-full items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={toggle}
        onKeyDown={onTriggerKeyDown}
        onPointerEnter={() => setWarm(true)}
        onFocus={() => setWarm(true)}
        className={cx(
          // NAV_TRIGGER_CLASS keeps this box in sync with PriorityNav's
          // measuring clones — don't add width-affecting classes here.
          NAV_TRIGGER_CLASS,
          NAV_TRIGGER_FOCUS_CLASS,
          "transition-colors duration-150 motion-reduce:transition-none",
          open || active
            ? "bg-brand/10 text-brand"
            : "text-text-body hover:bg-brand/5 hover:text-text-heading dark:hover:bg-white/[0.06]",
        )}
      >
        <Info
          className={cx(
            "h-5 w-5 shrink-0",
            open || active ? "text-brand" : "text-text-muted",
          )}
          aria-hidden="true"
          strokeWidth={2}
        />
        <span className="whitespace-nowrap">{t("about")}</span>
        <ChevronDown
          className={cx(
            "h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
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

      <div
        ref={panelRef}
        id={menuId}
        inert={!open}
        aria-hidden={!open}
        style={{ left: shift }}
        className={cx(
          "absolute top-[calc(100%+7px)] z-[100] w-[820px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[14px] border border-divider bg-bg-surface shadow-[0_24px_48px_rgba(11,21,48,0.14)] dark:shadow-[0_24px_48px_rgba(0,0,0,0.4)]",
          "transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none",
          open
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-1.5 opacity-0",
        )}
      >
        <nav aria-labelledby={headingId} className="grid grid-cols-[260px_minmax(0,1fr)]">
          {/* The pages. First in the DOM, second on screen. */}
          <div className="col-start-2 row-start-1 flex flex-col gap-4 px-5 pb-[18px] pt-5">
            {ABOUT_NAV_GROUPS.map((group) => (
              <div key={group.id}>
                <p className="mb-1.5 ml-3 flex items-center gap-2.5 text-[12px] font-semibold leading-normal text-text-muted">
                  <span>{t(group.labelKey)}</span>
                  <span aria-hidden="true" className="h-px flex-1 bg-divider" />
                </p>
                <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {ABOUT_NAV_ITEMS.filter((item) => item.group === group.id).map((item) => (
                    <li key={item.href}>
                      <AboutMenuItem
                        item={item}
                        active={isAboutItemActive(pathname, item)}
                        onNavigate={close}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* The feature column: the building, what the section is, and the
              way to all of it. */}
          <div className="col-start-1 row-start-1 flex flex-col border-r border-divider bg-bg-body p-5">
            <div className="relative aspect-[16/10] overflow-hidden rounded-[10px] bg-surface-brand-soft">
              {warm && (
                <Image
                  src="/about/library-building.webp"
                  alt={t("aboutPhotoAlt")}
                  fill
                  sizes="220px"
                  className="object-cover"
                />
              )}
            </div>
            <p
              id={headingId}
              className="mt-3.5 font-serif text-[20px] font-bold leading-snug text-brand [&:lang(km)]:leading-normal"
            >
              {t("aboutDropdownTitle")}
            </p>
            <p className="mt-1 text-[13px] leading-[1.6] text-text-muted">{t("aboutFeatureBody")}</p>
            <Link
              href="/about"
              onClick={close}
              className={cx(
                "mt-3 inline-flex min-h-11 items-center gap-1.5 self-start rounded-md text-[14px] font-semibold text-brand hover:underline hover:underline-offset-4",
                ITEM_FOCUS_CLASS,
              )}
            >
              {t("aboutViewAll")}
              <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}
