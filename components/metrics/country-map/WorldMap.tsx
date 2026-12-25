"use client";

import { memo, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref } from "react";
import {
  isClosest, isWhole, labelsThatFit, lookAt, scaleOf, shadeOf,
  type Box, type Camera, type View,
} from "@/lib/metrics/map-view";
import { MapCamera } from "./camera";
import type { WorldShapes } from "./shapes";

export type Place = { code: string; name: string; count: number };
export type Area = "world" | "near";
export type MapHandle = { showArea: (area: Area) => void; showCountry: (code: string) => void };

/** Small places without views, and their names, wait until the map is close. */
const CLOSE = 3;

const zoomIcons = {
  out: "M5 12h14",
  in: "M5 12h14M12 5v14",
  all: "M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3",
};

/** The land. Kept apart so that pointing at a country does not redraw it. */
const Land = memo(function Land({ world, places, max }: { world: WorldShapes; places: Place[]; max: number }) {
  const shade = new Map(places.map((p) => [p.code, shadeOf(p.count, max)]));
  return (
    <>
      {Object.entries(world.shapes).map(([code, { d }]) => (
        <path key={code} data-c={code} data-shade={shade.get(code) ?? 0} d={d} />
      ))}
      {Object.entries(world.points).map(([code, [x, y]]) => (
        // A line of no length with a round, unscaled stroke: a dot that keeps its size.
        <g key={code} className="cmm-dot" data-c={code} data-shade={shade.get(code) ?? 0}>
          <path className="cmm-dot-edge" d={`M${x} ${y}h0`} />
          <path d={`M${x} ${y}h0`} />
        </g>
      ))}
    </>
  );
});

export default function WorldMap({
  ref,
  world,
  places,
  active,
  card,
  texts,
  onPoint,
  onPick,
  onArea,
  legend,
}: {
  ref: Ref<MapHandle>;
  world: WorldShapes;
  /** Countries with views, most first. */
  places: Place[];
  active: string | null;
  /** What to write beside the pointer. */
  card: { name: string; detail: string } | null;
  texts: { map: string; zoom: string; zoomIn: string; zoomOut: string; whole: string; legend: string };
  onPoint: (code: string | null) => void;
  onPick: (code: string | null) => void;
  /** The area the camera shows, or null once the reader has moved it. */
  onArea: (area: Area | null) => void;
  legend: string[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const landRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const camera = useRef<MapCamera | null>(null);
  const areaChanged = useRef(onArea);
  const [zoom, setZoom] = useState(1);
  const max = places[0]?.count ?? 0;

  useEffect(() => {
    areaChanged.current = onArea;
  });

  useEffect(() => {
    const box = boxRef.current;
    const land = landRef.current;
    const labels = labelsRef.current;
    if (!box || !land || !labels) return;

    const names = [...labels.querySelectorAll("text")].map((element) => {
      const code = element.dataset.label ?? "";
      const shape = world.shapes[code];
      const [x, y] = shape?.at ?? world.points[code];
      return { element, x, y, land: shape ? shape.box[2] - shape.box[0] : null, width: 0 };
    });
    const measure = () => names.forEach((n) => { n.width = n.element.getComputedTextLength(); });
    measure();

    const draw = (at: Camera, view: View) => {
      const scale = scaleOf(at.zoom, view);
      const left = view.frame.width / 2 - at.x * scale;
      const top = view.frame.height / 2 - at.y * scale;
      land.setAttribute("transform", `translate(${left.toFixed(2)} ${top.toFixed(2)}) scale(${scale.toFixed(4)})`);
      box.toggleAttribute("data-close", at.zoom >= CLOSE);
      const spots = names.map((n) => ({
        x: left + n.x * scale,
        // Beside a shape's middle, but clear of a dot.
        y: top + n.y * scale - (n.land === null ? 14 : 0),
        width: n.width,
        height: 18,
        room: n.land === null ? (at.zoom >= CLOSE ? Infinity : 0) : at.zoom >= CLOSE ? n.land * scale * 1.6 : n.land * scale,
      }));
      const fits = labelsThatFit(spots, view.frame);
      names.forEach(({ element }, i) => {
        element.setAttribute("transform", `translate(${spots[i].x.toFixed(1)} ${spots[i].y.toFixed(1)})`);
        element.toggleAttribute("data-on", fits[i]);
      });
    };

    const map = new MapCamera(box, {
      map: world,
      draw,
      settle: (to, byHand) => {
        setZoom(to);
        if (byHand) areaChanged.current(isWhole(to) ? "world" : null);
      },
    });
    camera.current = map;
    // The page font may arrive after the map.
    let live = true;
    document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      map.dispose();
      camera.current = null;
    };
  }, [world, places]);

  const showAll = () => {
    camera.current?.showAll();
    onArea("world");
  };

  useImperativeHandle(ref, () => ({
    showArea(area) {
      const map = camera.current;
      if (!map) return;
      if (area === "world") map.showAll();
      else map.fly(lookAt(world.near, map.view), 1100);
      onArea(area);
    },
    showCountry(code) {
      const map = camera.current;
      const point = world.points[code];
      const box: Box | undefined = world.shapes[code]?.box ?? (point && [...point, ...point]);
      if (!map || !box) return;
      map.fly(lookAt(box, map.view, 0.45, 8), 1000);
      onArea(null);
    },
  }));

  const codeAt = (target: EventTarget) => (target as Element).closest("[data-c]")?.getAttribute("data-c") ?? null;

  const point = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.buttons) return;
    onPoint(codeAt(e.target));
    const box = boxRef.current;
    const tip = cardRef.current;
    if (!box || !tip) return;
    const r = box.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    // On the side with more room, so the card never leaves the map.
    tip.style.transform = `translate(${x}px, ${y}px) translate(${x > r.width / 2 ? "calc(-100% - 14px)" : "14px"}, ${y > r.height / 2 ? "calc(-100% - 10px)" : "14px"})`;
  };

  const shape = active ? world.shapes[active] : undefined;
  const dot = active ? world.points[active] : undefined;
  const whole = isWhole(zoom);

  return (
    <div>
      <div
        ref={boxRef}
        className="cmm-map"
        tabIndex={0}
        role="group"
        aria-label={texts.map}
        onPointerMove={point}
        onPointerLeave={() => onPoint(null)}
        onClick={(e) => onPick(codeAt(e.target))}
      >
        <svg aria-hidden="true">
          <g ref={landRef}>
            <Land world={world} places={places} max={max} />
            {shape && <path className="cmm-active" d={shape.d} />}
            {dot && <path className="cmm-active-dot" d={`M${dot[0]} ${dot[1]}h0`} />}
          </g>
          <g ref={labelsRef} className="cmm-labels">
            {places.map((p) =>
              world.shapes[p.code] || world.points[p.code] ? (
                <text key={p.code} data-label={p.code} textAnchor="middle" dominantBaseline="central">{p.name}</text>
              ) : null,
            )}
          </g>
        </svg>
        <div ref={cardRef} className="cmm-card" data-on={card ? "" : undefined} aria-hidden="true">
          {card && (
            <>
              <strong>{card.name}</strong>
              <span>{card.detail}</span>
            </>
          )}
        </div>
      </div>

      <div className="cmm-under">
        <div className="cmm-legend" role="img" aria-label={texts.legend}>
          <span>{legend[0]}</span>
          {legend.length > 1 && (
            <>
              <i data-shade="1" /><i data-shade="2" /><i data-shade="3" /><i data-shade="4" /><i data-shade="5" />
              <span>{legend[1]}</span>
            </>
          )}
          {legend.length === 1 && <i data-shade="5" />}
        </div>
        <div className="cmm-zoom" role="group" aria-label={texts.zoom}>
          {/* aria-disabled, so the button that reaches the end keeps the focus. */}
          <ZoomButton label={texts.zoomOut} icon={zoomIcons.out} off={whole} onClick={() => camera.current?.zoomOut()} />
          <ZoomButton label={texts.zoomIn} icon={zoomIcons.in} off={isClosest(zoom)} onClick={() => camera.current?.zoomIn()} />
          <ZoomButton label={texts.whole} icon={zoomIcons.all} off={whole} onClick={showAll} />
        </div>
      </div>
    </div>
  );
}

function ZoomButton({ label, icon, off, onClick }: { label: string; icon: string; off: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} aria-disabled={off} onClick={() => !off && onClick()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
    </button>
  );
}
