"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { ChevronDown, ChevronLeft, ChevronRight, Download, Maximize2, X } from "lucide-react";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { play, prefersReducedMotion } from "@/lib/motion/play";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";

export type PostPhotoItem = { url: string; alt: string };

/** Photos in the mosaic at the top; the Photos section carries on from there.
 *  page.tsx decides from the same number whether that section exists. */
const ON_TOP = 3;
/** Tiles in the Photos section before "+N more photos". */
const PREVIEW = 9;

type PhotosContext = { photos: PostPhotoItem[]; open: (index: number) => void };
const Photos = createContext<PhotosContext | null>(null);
function usePhotos(): PhotosContext {
  const value = useContext(Photos);
  if (!value) throw new Error("Post photos must be inside <PostPhotos>");
  return value;
}

/** Holds a post's photos and the one full-size viewer both groups open. */
export default function PostPhotos({ photos, children }: { photos: PostPhotoItem[]; children: ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const value = useMemo(() => ({ photos, open: setAt }), [photos]);
  return (
    <Photos.Provider value={value}>
      {children}
      {at !== null && createPortal(
        <Viewer photos={photos} at={at} onMove={setAt} onClosed={() => setAt(null)} />,
        document.body,
      )}
    </Photos.Provider>
  );
}

function Tile({ index, sizes, priority = false, settle = false }: {
  index: number; sizes: string; priority?: boolean; settle?: boolean;
}) {
  const t = useTranslations("posts");
  const { photos, open } = usePhotos();
  const { url, alt } = photos[index];
  return (
    <button
      type="button"
      data-photo={index}
      onClick={() => open(index)}
      aria-label={t("galleryOpenPhoto", { index: index + 1 }) + (alt ? `: ${alt}` : "")}
      className="post-tile relative block cursor-pointer overflow-hidden rounded-lg bg-divider"
    >
      <Image
        src={url}
        alt=""
        fill
        priority={priority}
        sizes={sizes}
        data-settle
        className={`object-cover ${settle ? "post-settle" : ""}`}
      />
      <span
        aria-hidden="true"
        className="post-eye absolute bottom-3 right-3 flex size-[38px] items-center justify-center rounded-full bg-white text-[#1E3A8A]"
      >
        <Maximize2 className="size-[18px]" />
      </span>
    </button>
  );
}

/** The top of the post: its first photo large, the next two beside it. */
export function PhotoMosaic() {
  const t = useTranslations("posts");
  const { photos, open } = usePhotos();
  if (photos.length === 0) return null;
  const shown = photos.slice(0, ON_TOP);
  return (
    <div className="relative mt-5">
      <div className="post-mosaic" data-count={shown.length}>
        {shown.map((photo, i) => (
          <Tile
            key={photo.url}
            index={i}
            priority={i === 0}
            settle={i === 0}
            sizes={
              shown.length === 1
                ? "(max-width: 1439px) 100vw, 1376px"
                : i === 0 && shown.length === 3
                  ? "(max-width: 767px) 100vw, 910px"
                  : "(max-width: 767px) 50vw, 680px"
            }
          />
        ))}
      </div>
      {photos.length > shown.length && (
        <button
          type="button"
          onClick={() => open(0)}
          className="focus-field absolute bottom-3 right-3 inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-bg-surface px-[18px] text-[14.5px] font-semibold text-text-heading shadow-sm transition-colors duration-150 hover:text-brand"
        >
          {t("seeAllPhotos", { count: photos.length })}
        </button>
      )}
    </div>
  );
}

/** The rest of the photos. A long set opens in place from its last tile. */
export function PhotoGallery({ headingId }: { headingId: string }) {
  const t = useTranslations("posts");
  const { photos } = usePhotos();
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const rest = photos.length - ON_TOP;
  const folds = rest > PREVIEW;
  const count = folds && !expanded ? PREVIEW : rest;
  const hidden = rest - PREVIEW;

  // The new tiles rise one after the other; the ones already here stay still.
  useLayoutEffect(() => {
    if (!expanded) return;
    const added = Array.from(list.current?.children ?? []).slice(PREVIEW);
    added.forEach((el, i) =>
      play(el, [{ opacity: 0, transform: "translateY(32px)" }, { opacity: 1, transform: "none" }], 480, {
        delay: Math.min(i, 9) * 60,
      }),
    );
    // The button that was pressed is gone; keep the reader where they were.
    added[0]?.previousElementSibling?.querySelector<HTMLElement>("[data-photo]")?.focus({ preventScroll: true });
  }, [expanded]);

  function fold() {
    setExpanded(false);
    requestAnimationFrame(() => {
      document.getElementById(headingId)?.scrollIntoView({ block: "start", behavior: "instant" });
      list.current?.querySelector<HTMLElement>("[data-more]")?.focus({ preventScroll: true });
    });
  }

  if (rest <= 0) return null;
  return (
    <>
      <ul ref={list} className="post-gallery mt-[18px] list-none" data-large={count >= 5 || undefined}>
        {Array.from({ length: count }, (_, i) => {
          const index = i + ON_TOP;
          const more = folds && !expanded && i === PREVIEW - 1;
          return (
            <li key={photos[index].url} data-rise>
              {more ? (
                <button
                  type="button"
                  data-more
                  onClick={() => setExpanded(true)}
                  aria-label={t("showMorePhotos", { count: hidden })}
                  className="post-tile relative block cursor-pointer overflow-hidden rounded-lg bg-plate"
                >
                  <Image src={photos[index].url} alt="" fill sizes="(max-width: 767px) 50vw, 260px" className="object-cover" />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex flex-col items-center justify-center bg-plate/80 text-[15px] font-semibold text-white transition-colors duration-200 hover:bg-plate/90"
                  >
                    <span className="font-record text-[clamp(30px,3vw,44px)] font-bold leading-[1.1]">+{hidden}</span>
                    {t("morePhotos")}
                  </span>
                </button>
              ) : (
                <Tile
                  index={index}
                  sizes={i % 9 === 0 ? "(max-width: 767px) 100vw, 530px" : "(max-width: 767px) 50vw, 260px"}
                />
              )}
            </li>
          );
        })}
      </ul>
      {expanded && (
        <button type="button" onClick={fold} className={`${BUTTON_SECONDARY} mx-auto mt-5 !flex`}>
          {t("showFewerPhotos")}
          <ChevronDown aria-hidden="true" className="rotate-180" />
        </button>
      )}
    </>
  );
}

const VIEWER_BUTTON =
  "flex size-11 cursor-pointer items-center justify-center rounded-lg text-white transition-colors duration-150 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

/**
 * One photo at full size. It grows out of its own place on the page and goes
 * back there; the next one slides in from the side it comes from. Arrow keys,
 * the thumbnails, or a finger: sideways changes the photo, down closes.
 */
function Viewer({
  photos,
  at,
  onMove,
  onClosed,
}: {
  photos: PostPhotoItem[];
  at: number;
  onMove: (index: number) => void;
  onClosed: () => void;
}) {
  const t = useTranslations("posts");
  const count = photos.length;
  const box = useFocusTrap<HTMLDivElement>(true, { initialFocus: "[data-close]" });
  const frame = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const arrived = useRef<number | null>(null);
  const direction = useRef(0);
  const touch = useRef<{ x: number; y: number } | null>(null);

  /** The transform that lays the open photo over its own tile, if that is on screen. */
  const overTile = useCallback((index: number): string | null => {
    const img = [preview.current, image.current].find((el) => el?.naturalWidth);
    const box = frame.current;
    if (!img || !box) return null;
    const tile = Array.from(document.querySelectorAll(`[data-photo="${index}"]`), (el) => el.getBoundingClientRect()).find(
      (r) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight,
    );
    if (!tile) return null;
    const full = box.getBoundingClientRect();
    const fit = Math.min(full.width / img.naturalWidth, full.height / img.naturalHeight);
    const scale = Math.max(tile.width / (img.naturalWidth * fit), tile.height / (img.naturalHeight * fit));
    const x = tile.left + tile.width / 2 - full.left - full.width / 2;
    const y = tile.top + tile.height / 2 - full.top - full.height / 2;
    return `translate(${x}px, ${y}px) scale(${scale})`;
  }, []);

  const step = useCallback(
    (by: number) => {
      if (leaving.current || count < 2) return;
      direction.current = by;
      onMove((at + by + count) % count);
    },
    [at, count, onMove],
  );

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    const to = overTile(at);
    box.current?.querySelectorAll("[data-fade]").forEach((el) => play(el, [{ opacity: 1 }, { opacity: 0 }], 180, { fill: "both" }));
    const going = play(frame.current, to ? [{ transform: "none" }, { transform: to }] : [{ opacity: 1 }, { opacity: 0 }], 180, {
      fill: "both",
    });
    if (going) going.finished.then(onClosed, onClosed);
    else onClosed();
  }, [at, box, onClosed, overTile]);

  /** There is something to show of this photo: bring it in, once. */
  const arrive = useCallback(() => {
    if (arrived.current === at) return;
    const first = arrived.current === null;
    arrived.current = at;
    if (first) {
      const from = overTile(at);
      play(frame.current, from ? [{ transform: from }, { transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], 260);
    } else {
      play(
        frame.current,
        [{ opacity: 0, transform: `translateX(${64 * direction.current}px)` }, { opacity: 1, transform: "none" }],
        320,
      );
    }
  }, [at, overTile]);

  // The full-size file can take seconds on a slow connection. The copy already
  // on the page, from the tile or the strip, stands in for it until then.
  useLayoutEffect(() => {
    const stand = preview.current;
    if (!stand) return;
    const loaded = Array.from(
      document.querySelectorAll<HTMLImageElement>(`[data-photo="${at}"] img, [data-thumb="${at}"] img`),
    )
      .filter((el) => el.complete && el.naturalWidth > 0)
      .sort((a, b) => b.naturalWidth - a.naturalWidth)[0];
    stand.hidden = !loaded;
    if (loaded) stand.src = loaded.currentSrc;
    else stand.removeAttribute("src");
    if (loaded || image.current?.naturalWidth) arrive();
  }, [at, arrive]);

  useEffect(() => {
    box.current?.querySelectorAll("[data-fade]").forEach((el) => play(el, [{ opacity: 0 }, { opacity: 1 }], 200));
  }, [box]);

  // The strip keeps the open photo in its middle.
  const placed = useRef(false);
  useEffect(() => {
    const row = strip.current;
    const on = row?.children[at] as HTMLElement | undefined;
    if (!row || !on) return;
    row.scrollTo({
      left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2,
      behavior: placed.current && !prefersReducedMotion() ? "smooth" : "instant",
    });
    placed.current = true;
  }, [at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "Escape") close();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, close]);

  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, []);

  const photo = photos[at];
  const next = photos[(at + 1) % count];

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={t("galleryTitle")}
      tabIndex={-1}
      className="fixed inset-0 z-[200] flex flex-col text-white outline-none"
      onTouchStart={(e) => {
        const inStrip = strip.current?.contains(e.target as Node);
        touch.current = inStrip || e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
        else if (dy > 90) close();
      }}
    >
      <div data-fade aria-hidden="true" className="absolute inset-0 bg-[#0B1530]" />

      <div
        data-fade
        className="relative flex items-center justify-between px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]"
      >
        <span role="status" className="text-[15px] tabular-nums">
          {t("photoPosition", { current: at + 1, total: count })}
        </span>
        <span className="flex gap-2">
          <a
            href={photo.url}
            download={`photo-${at + 1}.jpg`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("downloadPhoto")}
            className={VIEWER_BUTTON}
          >
            <Download aria-hidden="true" className="size-[21px]" />
          </a>
          <button type="button" data-close onClick={close} aria-label={t("closePhotos")} className={VIEWER_BUTTON}>
            <X aria-hidden="true" className="size-[22px]" />
          </button>
        </span>
      </div>

      <div className="relative min-h-0 flex-1 md:mx-14">
        <div ref={frame} className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- a file the page has already loaded */}
          <img ref={preview} alt="" className="absolute inset-0 size-full object-contain" />
          <Image
            key={photo.url}
            ref={image}
            src={photo.url}
            alt={photo.alt || t("photoAlt", { index: at + 1 })}
            fill
            loading="eager"
            sizes="100vw"
            onLoad={arrive}
            className="object-contain"
          />
        </div>
        {/* The next one is fetched ahead, so it slides in instead of popping up late. */}
        {count > 1 && <Image key={`next-${next.url}`} src={next.url} alt="" fill loading="eager" sizes="100vw" className="hidden" />}
      </div>
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={t("previousPhoto")}
            className={`${VIEWER_BUTTON} absolute left-1 top-1/2 h-16 -translate-y-1/2 max-md:bg-[#0B1530]/60`}
          >
            <ChevronLeft aria-hidden="true" className="size-[26px]" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={t("nextPhoto")}
            className={`${VIEWER_BUTTON} absolute right-1 top-1/2 h-16 -translate-y-1/2 max-md:bg-[#0B1530]/60`}
          >
            <ChevronRight aria-hidden="true" className="size-[26px]" />
          </button>
          {/* For a pointer. The keyboard has the arrow keys and the two buttons above. */}
          <div
            ref={strip}
            data-fade
            aria-hidden="true"
            className="relative flex flex-none gap-2 overflow-x-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {photos.map((p, i) => (
              <button
                key={p.url}
                type="button"
                data-thumb={i}
                tabIndex={-1}
                onClick={() => {
                  if (leaving.current || i === at) return;
                  direction.current = Math.sign(i - at);
                  onMove(i);
                }}
                className={`relative h-14 w-[84px] flex-none cursor-pointer overflow-hidden rounded-md bg-white/10 transition-opacity duration-200 ${
                  i === at ? "ring-[3px] ring-[#DDB022]" : "opacity-55 hover:opacity-90"
                }`}
              >
                <Image src={p.url} alt="" fill sizes="84px" className="object-cover" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
