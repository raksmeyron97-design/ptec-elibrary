"use client";

// components/layout/nav-menu.tsx
//
// What the header's two mega-menus (DigitalLibraryDropdown, AboutDropdown)
// share: one controller that knows which of them is open, the panel shell
// they open into, the row they list pages with, and the scrim behind them.
//
// ── Opening and closing ─────────────────────────────────────────────────────
//
//   • A mouse opens a menu after 90ms over its trigger (a pointer passing
//     across the bar on its way somewhere else opens nothing), and once one
//     menu is open, moving onto the other trigger switches instantly.
//   • Leaving both the trigger and its panel closes the menu after 160ms, so
//     a pointer that overshoots the panel's edge by a few pixels is forgiven.
//   • A click toggles. It is the only way in on a touch screen: hover
//     handlers ignore every pointer that is not a mouse. A click on a menu the
//     mouse has already opened keeps it open rather than closing it under the
//     reader's cursor.
//   • Enter/Space opens (the trigger is a <button>), ArrowDown opens on the
//     first page, arrow keys / Home / End move between pages, Escape closes
//     and returns focus to the trigger, and Tab out of the menu closes it.
//   • Navigating closes it: the open state is keyed to the pathname.
//
// ── Motion ──────────────────────────────────────────────────────────────────
//
//   CSS transitions on data-state (nav-menu.css). Both panels stay mounted —
//   `inert` while closed — so closing animates too.
//
// ── Position ────────────────────────────────────────────────────────────────
//
//   A panel hangs under its trigger with a caret pointing at it, and is
//   clamped inside the page container (`.page-container`: --page-max wide,
//   --page-gutter in from the viewport) so it never runs off-screen. Measured
//   when the menu opens and when the window resizes.

import "./nav-menu.css";

import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";

export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** Hover intent, in ms. */
export const OPEN_DELAY = 90;
export const CLOSE_DELAY = 160;

/** Stagger step and ceiling for the rows and the feature column, in ms. */
const STAGGER_START = 40;
const STAGGER_STEP = 30;
const STAGGER_MAX = 250;

/** The `transition-delay` for the n-th element in reading order. */
export function staggerStyle(index: number): CSSProperties {
  return {
    transitionDelay: `${Math.min(STAGGER_START + index * STAGGER_STEP, STAGGER_MAX)}ms`,
  };
}

/** The focus ring every control in a panel wears. */
export const NAV_MENU_FOCUS_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface";

// ── The controller ──────────────────────────────────────────────────────────

export type NavMenuId = "digitalLibrary" | "about";
type OpenVia = "hover" | "click" | "keyboard";

type OpenState = { id: NavMenuId; path: string; via: OpenVia } | null;

type NavMenuController = {
  openId: NavMenuId | null;
  via: OpenVia | null;
  show: (id: NavMenuId, via: OpenVia) => void;
  pin: () => void;
  close: () => void;
  scheduleOpen: (run: () => void) => void;
  scheduleClose: () => void;
  cancelTimers: () => void;
};

const NavMenuContext = createContext<NavMenuController | null>(null);

const subscribeNothing = () => () => {};

/** The header's bottom edge in the viewport, or 0 once it has scrolled away
 *  (in the floating "pill" mode the pill paints over the scrim anyway). */
function headerBottom() {
  const header = document.querySelector(".site-header");
  return Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
}

export function NavMenuProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<OpenState>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  // The scrim is portalled into <body>, which exists only in the browser.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);

  const open = state !== null && state.path === pathname;
  const openId = open ? state.id : null;

  const cancelTimers = () => {
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  };

  const placeScrim = () => {
    if (scrimRef.current) scrimRef.current.style.top = `${headerBottom()}px`;
  };

  const controller: NavMenuController = {
    openId,
    via: open ? state.via : null,
    show: (id, via) => {
      cancelTimers();
      placeScrim();
      setState({ id, path: pathname, via });
    },
    pin: () => setState((value) => (value ? { ...value, via: "click" } : value)),
    close: () => {
      cancelTimers();
      setState(null);
    },
    scheduleOpen: (run) => {
      cancelTimers();
      openTimer.current = window.setTimeout(run, OPEN_DELAY);
    },
    scheduleClose: () => {
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      openTimer.current = null;
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(() => setState(null), CLOSE_DELAY);
    },
    cancelTimers,
  };

  // Keep the scrim under the header while the page scrolls behind it.
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (scrimRef.current) scrimRef.current.style.top = `${headerBottom()}px`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  // A pending timer must not fire into an unmounted provider.
  useEffect(
    () => () => {
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  return (
    <NavMenuContext value={controller}>
      {children}
      {isClient &&
        createPortal(
          // Below the header (z-100), over the page. Clicking it closes the
          // menu — the menus' own outside-press handler does the closing.
          <div
            ref={scrimRef}
            aria-hidden="true"
            data-state={open ? "open" : "closed"}
            className="nm-scrim fixed inset-x-0 bottom-0 top-0 z-[99] hidden lg:block"
          />,
          document.body,
        )}
    </NavMenuContext>
  );
}

// ── Placement ───────────────────────────────────────────────────────────────

export type NavMenuPlacement = {
  /** The panel's width when there is room for it. */
  width: number;
  /** Which end of the panel the caret is measured from, and how far in it
   *  sits: Digital Library hangs to the right of its trigger, About to the
   *  left (it is the last item in the bar). */
  caretFrom: "start" | "end";
  caretOffset: number;
};

type Position = { left: number; width: number; caret: number };

/** The page container's content box in the viewport. Mirrors the
 *  `page-container` utility in app/globals.css: --page-max wide at most, and
 *  --page-gutter (clamp(16px, 4vw, 32px)) in from each edge. */
function containerBounds() {
  const viewport = document.documentElement.clientWidth;
  const max =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-max")) ||
    1440;
  const gutter = Math.min(32, Math.max(16, viewport * 0.04));
  const width = Math.min(viewport - 2 * gutter, max);
  const left = (viewport - width) / 2;
  return { left, right: left + width };
}

const CARET_INSET = 24;

function measure(
  root: HTMLElement,
  trigger: HTMLElement,
  placement: NavMenuPlacement,
): Position {
  const bounds = containerBounds();
  const rootLeft = root.getBoundingClientRect().left;
  const box = trigger.getBoundingClientRect();
  const center = box.left + box.width / 2;
  const width = Math.min(placement.width, bounds.right - bounds.left);
  const wanted =
    placement.caretFrom === "start"
      ? center - placement.caretOffset
      : center - (width - placement.caretOffset);
  const left = Math.min(Math.max(wanted, bounds.left), bounds.right - width);
  const caret = Math.min(Math.max(center - left, CARET_INSET), width - CARET_INSET);
  return { left: left - rootLeft, width, caret };
}

// ── One menu ────────────────────────────────────────────────────────────────

const ITEM_SELECTOR = "[data-nav-menu-item]";

export function useNavMenu(id: NavMenuId, placement: NavMenuPlacement) {
  const controller = use(NavMenuContext);
  if (!controller) throw new Error("useNavMenu must be used inside <NavMenuProvider>");

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [position, setPosition] = useState<Position>({
    left: 0,
    width: placement.width,
    caret: placement.caretOffset,
  });

  const open = controller.openId === id;

  const place = () => {
    if (rootRef.current && triggerRef.current) {
      setPosition(measure(rootRef.current, triggerRef.current, placement));
    }
  };

  const show = (via: OpenVia) => {
    place();
    controller.show(id, via);
  };

  const items = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);

  // ── Trigger ──
  const onTriggerPointerEnter = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (open) {
      controller.cancelTimers();
      return;
    }
    // Another menu is already open: no hover delay between the two.
    if (controller.openId !== null) show("hover");
    else controller.scheduleOpen(() => show("hover"));
  };

  const onTriggerClick = (event: ReactMouseEvent) => {
    // detail is 0 for a click the keyboard made (Enter / Space).
    const via: OpenVia = event.detail === 0 ? "keyboard" : "click";
    controller.cancelTimers();
    if (!open) show(via);
    else if (controller.via === "hover" && via === "click") controller.pin();
    else controller.close();
  };

  // ArrowDown on the trigger opens the menu on its first page.
  const onTriggerKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    if (!open) show("keyboard");
    // The panel is inert until this render commits.
    requestAnimationFrame(() => items()[0]?.focus());
  };

  // ── Root: the trigger and its panel together ──
  const onRootPointerEnter = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse" && open) controller.cancelTimers();
  };
  const onRootPointerLeave = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (open) controller.scheduleClose();
    else controller.cancelTimers();
  };
  // Tab out of the menu closes it. A null relatedTarget is a click on
  // something unfocusable — the outside-press handler decides that one.
  const onRootBlur = (event: ReactFocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (open && next && !rootRef.current?.contains(next)) controller.close();
  };

  // ── Panel: arrow keys between the pages ──
  const onPanelKeyDown = (event: ReactKeyboardEvent) => {
    const list = items();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = index < 0 ? 0 : (index + 1) % list.length;
    else if (event.key === "ArrowUp")
      next = index < 0 ? list.length - 1 : (index - 1 + list.length) % list.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    if (next === null) return;
    event.preventDefault();
    list[next].focus();
  };

  // Outside press, Escape and resize, while open. Effect Events, so the
  // listeners always call this render's controller.
  const close = controller.close;
  const onOutsidePress = useEffectEvent((event: PointerEvent) => {
    if (!rootRef.current?.contains(event.target as Node)) close();
  });
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    close();
    triggerRef.current?.focus();
  });
  const onResize = useEffectEvent(place);

  useEffect(() => {
    if (!open) return;
    document.addEventListener("pointerdown", onOutsidePress);
    document.addEventListener("keydown", onEscape);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onOutsidePress);
      document.removeEventListener("keydown", onEscape);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const state = open ? "open" : "closed";

  return {
    open,
    state,
    position,
    close,
    rootProps: {
      ref: rootRef,
      onPointerEnter: onRootPointerEnter,
      onPointerLeave: onRootPointerLeave,
      onBlur: onRootBlur,
    },
    triggerProps: {
      ref: triggerRef,
      type: "button" as const,
      "aria-haspopup": "true" as const,
      "aria-expanded": open,
      "aria-controls": menuId,
      onClick: onTriggerClick,
      onPointerEnter: onTriggerPointerEnter,
      onKeyDown: onTriggerKeyDown,
    },
    panelProps: {
      ref: panelRef,
      id: menuId,
      "data-state": state,
      inert: !open,
      "aria-hidden": !open,
      onKeyDown: onPanelKeyDown,
    },
  };
}

// ── The panel shell ─────────────────────────────────────────────────────────

type NavMenu = ReturnType<typeof useNavMenu>;

type NavMenuPanelProps = {
  panelProps: NavMenu["panelProps"];
  position: NavMenu["position"];
  /** Where the feature column sits and how wide it is, so the caret can take
   *  the colour of whatever it touches. */
  feature: { side: "start" | "end"; width: number; caretClassName: string };
  /** The id of the feature column's title: the panel is a <nav> named by it. */
  labelledBy: string;
  className?: string;
  children: ReactNode;
};

const CARET_ON_SURFACE = "border-l border-t border-divider bg-bg-surface";

export function NavMenuPanel({
  panelProps,
  position,
  feature,
  labelledBy,
  className,
  children,
}: NavMenuPanelProps) {
  const { left, width, caret } = position;
  const onFeature =
    feature.side === "start" ? caret < feature.width - 8 : caret > width - feature.width + 8;

  return (
    <div
      {...panelProps}
      style={{ left, width, transformOrigin: `${caret}px 0` }}
      // 10px below the bar: 8px of air under its 2px gold edge.
      className="nm-panel absolute top-[calc(100%+10px)] z-[100]"
    >
      <span
        aria-hidden="true"
        style={{ left: caret - 6 }}
        className={cx(
          "absolute -top-1.5 z-[1] size-3 rotate-45 rounded-[2px]",
          onFeature ? feature.caretClassName : CARET_ON_SURFACE,
        )}
      />
      <nav
        aria-labelledby={labelledBy}
        className={cx(
          "relative grid overflow-hidden rounded-2xl border border-divider bg-bg-surface",
          "shadow-[0_24px_56px_rgb(14_27_63/0.18),0_2px_6px_rgb(14_27_63/0.06)] dark:shadow-[0_24px_56px_rgb(0_0_0/0.45),0_2px_6px_rgb(0_0_0/0.3)]",
          className,
        )}
      >
        {children}
      </nav>
    </div>
  );
}

// ── Group label ─────────────────────────────────────────────────────────────

export function NavMenuGroupLabel({ index, children }: { index: number; children: ReactNode }) {
  return (
    <p
      style={staggerStyle(index)}
      className="nm-stagger mb-1 px-3.5 text-[12px] font-semibold leading-normal text-text-muted"
    >
      {children}
    </p>
  );
}

// ── A row ──────────────────────────────────────────────────────────────────

type NavMenuItemProps = {
  href: string;
  title: string;
  description: string;
  icon: ReactNode;
  /** A picture instead of a line icon (the SVA logo). */
  image?: boolean;
  active?: boolean;
  /** Set for a page on another site: new tab, ↗, and the sr-only label. */
  external?: { label: string };
  onNavigate: () => void;
};

/**
 * One page in a menu. Named by its TITLE only (`aria-labelledby`) and
 * described by its line (`aria-describedby`): a screen reader hears "Library
 * Rules", not two sentences, and `{ name: /^Library Rules$/ }` locators keep
 * matching.
 *
 * It does not stagger itself: the row has a hover transition of its own, so
 * the entrance (nm-stagger) goes on the <li> around it.
 */
export function NavMenuItem({
  href,
  title,
  description,
  icon,
  image,
  active,
  external,
  onNavigate,
}: NavMenuItemProps) {
  const titleId = useId();
  const descriptionId = useId();
  const newTabId = useId();

  const className = cx(
    "nm-item flex h-full gap-3.5 rounded-xl px-3.5 py-3",
    NAV_MENU_FOCUS_CLASS,
  );

  const content = (
    <>
      <span
        aria-hidden="true"
        className={cx(
          "nm-tile flex size-[38px] shrink-0 items-center justify-center overflow-hidden rounded-[10px]",
          image && "nm-tile--image",
        )}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          id={titleId}
          className="flex items-center gap-1.5 text-[15px] font-semibold leading-5 text-text-heading [&:lang(km)]:leading-[1.6]"
        >
          <span className="min-w-0 break-words">{title}</span>
          {external && (
            <ArrowUpRight
              aria-hidden="true"
              className="nm-ext size-[13px] shrink-0"
              strokeWidth={2.2}
            />
          )}
        </span>
        <span
          id={descriptionId}
          className="text-[13px] leading-[1.45] text-text-muted [&:lang(km)]:leading-[1.6]"
        >
          {description}
        </span>
        {external && (
          <span id={newTabId} className="sr-only">
            {`(${external.label})`}
          </span>
        )}
      </span>
    </>
  );

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-nav-menu-item=""
        aria-labelledby={`${titleId} ${newTabId}`}
        aria-describedby={descriptionId}
        className={className}
        onClick={onNavigate}
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      href={href}
      data-nav-menu-item=""
      aria-current={active ? "page" : undefined}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      // Never prefetch the page you are standing on (see PriorityNav).
      prefetch={active ? false : undefined}
      className={className}
      onClick={onNavigate}
    >
      {content}
    </Link>
  );
}
