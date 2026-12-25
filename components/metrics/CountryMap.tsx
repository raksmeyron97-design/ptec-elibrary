"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import { MIN_GROUP, type ContentMetrics } from "@/lib/metrics/types";
import WorldMap, { type Area, type MapHandle } from "./country-map/WorldMap";
import { loadWorld, type WorldShapes } from "./country-map/shapes";

const TOP = 5;

/**
 * Which countries the views came from: a map, and the first five by name. The
 * admin page draws it from the first view, and empty before that. A public
 * page has had its small groups folded already, and waits for MIN_GROUP.
 */
export default function CountryMap({
  countries,
  total,
  locale,
}: {
  countries: ContentMetrics["countries"];
  /** All views, with a country or without. */
  total: number;
  locale: string;
}) {
  const t = useTranslations("contentMetrics.map");
  const fmt = (n: number) => numberFormat(locale).format(n);
  const { recorded, since, other } = countries;
  const missing = other ?? Math.max(0, total - recorded);

  const enough = other === undefined || recorded >= MIN_GROUP;
  const noCountry = missing > 0 && t(other === undefined ? "missing" : "other", { count: missing, n: fmt(missing) });
  const started =
    since && t("since", { date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(since)) });

  return (
    <div className="cmm">
      {enough ? (
        <Places countries={countries} locale={locale} />
      ) : (
        <p className="cmm-few">{t("few", { min: fmt(MIN_GROUP), count: recorded, n: fmt(recorded) })}</p>
      )}
      <p className="cmm-note">{[recorded > 0 && enough && t(other === undefined ? "base" : "baseShown", { n: fmt(recorded) }), noCountry, started].filter(Boolean).join(" ")}</p>
    </div>
  );
}

function Places({ countries, locale }: { countries: ContentMetrics["countries"]; locale: string }) {
  const t = useTranslations("contentMetrics.map");
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<MapHandle>(null);
  const [world, setWorld] = useState<WorldShapes | "failed" | null>(null);
  const [area, setArea] = useState<Area | null>("world");
  const [picked, setPicked] = useState<string | null>(null);
  /** Under the pointer on the map, which also gets the card. */
  const [pointed, setPointed] = useState<string | null>(null);
  /** Under the pointer or the focus in the list. */
  const [listed, setListed] = useState<string | null>(null);

  // The shapes weigh more than the rest of the page: not before they are near.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let live = true;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        loadWorld().then((w) => live && setWorld(w), () => live && setWorld("failed"));
      },
      { rootMargin: "500px" },
    );
    near.observe(element);
    return () => {
      live = false;
      near.disconnect();
    };
  }, []);

  // One list for as long as the data is the same: a new one resets the camera.
  const places = useMemo(
    () => countries.parts.map((p) => ({ code: p.key, name: p.name, count: p.count })).sort((a, b) => b.count - a.count),
    [countries.parts],
  );
  // A public page leaves small countries out, so a grey one may have a few.
  const least = countries.other === undefined ? 1 : MIN_GROUP;
  const shapes = world === "failed" ? null : world;
  const fmt = (n: number) => numberFormat(locale).format(n);
  const share = (n: number) => {
    const percent = (n / countries.recorded) * 100;
    return percent < 1 ? "<1%" : `${fmt(Math.round(percent))}%`;
  };
  const views = (n: number) => t("views", { count: n, n: fmt(n) });
  const describe = (code: string) => {
    const place = places.find((p) => p.code === code);
    const names = shapes?.names[locale === "km" ? "km" : "en"];
    return {
      name: place?.name ?? names?.[code] ?? code,
      detail: place ? t("viewsShare", { views: views(place.count), share: share(place.count) }) : least > 1 ? t("fewViews", { min: fmt(least) }) : t("noViews"),
    };
  };

  const top = places.slice(0, TOP);
  const others = places.slice(TOP);
  const otherViews = others.reduce((sum, p) => sum + p.count, 0);
  const max = places[0]?.count ?? 0;
  const active = pointed ?? listed ?? picked;
  const line = active
    ? describe(active)
    : places.length === 0
      ? { name: t("noneYet"), detail: "" }
      : { name: t("countries", { count: places.length, n: fmt(places.length) }), detail: t("hint") };

  return (
    <div className="cmm-columns" ref={root}>
      <div>
        <div className="cmm-head">
          <p className="cmm-live" aria-live="polite">
            <strong>{line.name}</strong> <span>{line.detail}</span>
          </p>
          <div className="cmm-seg" role="group" aria-label={t("area")}>
            {(["world", "near"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={area === key}
                onClick={() => {
                  setPicked(null);
                  map.current?.showArea(key);
                }}
              >
                {t(key)}
              </button>
            ))}
          </div>
        </div>
        {shapes ? (
          <WorldMap
            ref={map}
            world={shapes}
            places={places}
            active={active}
            card={pointed ? describe(pointed) : null}
            onPoint={setPointed}
            onPick={setPicked}
            onArea={setArea}
            legend={max > least ? [fmt(least), fmt(max)] : [fmt(least)]}
            texts={{
              map: t("label"),
              zoom: t("zoom"),
              zoomIn: t("zoomIn"),
              zoomOut: t("zoomOut"),
              whole: t("whole"),
              legend: t("legend", { min: fmt(least), max: fmt(max) }),
            }}
          />
        ) : (
          <div className="cmm-wait">
            <div className="cmm-map" role="status">{world === "failed" ? t("failed") : <span className="sr-only">{t("loading")}</span>}</div>
            <div className="cmm-under" />
          </div>
        )}
      </div>

      <div>
        {places.length > 0 && <h3>{others.length ? t("top", { n: fmt(TOP) }) : t("all")}</h3>}
        <ol className="cmm-list">
          {top.map((p) => (
            <li key={p.code}>
              <button
                type="button"
                title={t("show")}
                data-on={active === p.code ? "" : undefined}
                onClick={() => {
                  setPicked(p.code);
                  map.current?.showCountry(p.code);
                }}
                onPointerEnter={(e) => e.pointerType !== "touch" && setListed(p.code)}
                onPointerLeave={() => setListed(null)}
                onFocus={() => setListed(p.code)}
                onBlur={() => setListed(null)}
              >
                <span className="cmm-name">{p.name}</span>
                <b>{fmt(p.count)}</b>
                <small>{share(p.count)}</small>
                <span className="cmm-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${Math.max(0.01, p.count / max)})` }} />
                </span>
              </button>
            </li>
          ))}
        </ol>
        {others.length > 0 && (
          <>
            <p className="cmm-others">
              {t("others", { views: views(otherViews), count: others.length, n: fmt(others.length) })}
            </p>
            {/* On the map only by pointer, so they are written out here. */}
            <ul className="sr-only">
              {others.map((p) => <li key={p.code}>{`${p.name}: ${describe(p.code).detail}`}</li>)}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
