#!/usr/bin/env node
/**
 * Draws components/metrics/world-shapes.json, the map behind "Where readers are".
 *
 *   npm pack world-atlas@2    (in a temporary directory, never in this repo)
 *   node scripts/build-world-map.mjs <path to countries-110m.json>
 *
 * The borders are Natural Earth's (public domain), in the Natural Earth
 * projection. Needs no packages: TopoJSON is small enough to read by hand.
 * The country names are Node's own, the same ones the server uses; they are
 * stored because browsers have no Khmer ones.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
if (!source) {
  console.error("usage: node scripts/build-world-map.mjs <countries-110m.json>");
  process.exit(1);
}
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../components/metrics/world-shapes.json");

const WIDTH = 1000;
const MARGIN = 6;

// ISO 3166-1 numeric (the ids in the source) to alpha-2 (what is stored with a view).
const ISO =
  "004AF008AL010AQ012DZ024AO031AZ032AR036AU040AT044BS050BD051AM056BE064BT068BO070BA072BW076BR084BZ090SB096BN100BG104MM108BI112BY116KH120CM124CA140CF144LK148TD152CL156CN158TW170CO178CG180CD188CR191HR192CU196CY203CZ204BJ208DK214DO218EC222SV226GQ231ET232ER233EE238FK242FJ246FI250FR260TF262DJ266GA268GE270GM275PS276DE288GH300GR304GL320GT324GN328GY332HT340HN348HU352IS356IN360ID364IR368IQ372IE376IL380IT384CI388JM392JP398KZ400JO404KE408KP410KR414KW417KG418LA422LB426LS428LV430LR434LY440LT442LU450MG454MW458MY466ML478MR484MX496MN498MD499ME504MA508MZ512OM516NA524NP528NL540NC548VU554NZ558NI562NE566NG578NO586PK591PA598PG600PY604PE608PH616PL620PT624GW626TL630PR634QA642RO643RU646RW682SA686SN688RS694SL703SK704VN705SI706SO710ZA716ZW724ES728SS729SD732EH740SR748SZ752SE756CH760SY762TJ764TH768TG780TT784AE788TN792TR795TM800UG804UA807MK818EG826GB834TZ840US854BF858UY860UZ862VE887YE894ZM";
const ALPHA2 = Object.fromEntries(ISO.match(/\d{3}[A-Z]{2}/g).map((x) => [x.slice(0, 3), x.slice(3)]));
// Places without an ISO number. A view from the last two is recorded under the country.
const BY_NAME = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };
const LEAVE_OUT = new Set(["AQ", "TF"]);

// Places too small for 1:110m, as [longitude, latitude].
const POINTS = {
  SG: [103.82, 1.35], HK: [114.16, 22.36], MO: [113.55, 22.17], MT: [14.4, 35.92], BH: [50.55, 26.05],
  MV: [73.51, 4.18], MU: [57.57, -20.28], RE: [55.53, -21.13], SC: [55.45, -4.68], KM: [43.68, -11.88], YT: [45.15, -12.82],
  CV: [-23.63, 15.09], ST: [6.61, 0.22], AD: [1.56, 42.55], LI: [9.55, 47.16], MC: [7.41, 43.74],
  SM: [12.46, 43.94], VA: [12.45, 41.9], GI: [-5.35, 36.14], JE: [-2.13, 49.21], GG: [-2.57, 49.46],
  IM: [-4.53, 54.22], FO: [-6.88, 62.05], AX: [20.0, 60.21], BM: [-64.75, 32.31], KY: [-81.25, 19.32], TC: [-71.8, 21.8],
  VG: [-64.62, 18.43], VI: [-64.8, 18.0], AI: [-63.06, 18.22], KN: [-62.7, 17.27], AG: [-61.8, 17.08],
  SX: [-63.06, 18.04], MF: [-63.06, 18.08], GP: [-61.55, 16.2], DM: [-61.36, 15.43], MQ: [-61.02, 14.65], LC: [-60.97, 13.9],
  VC: [-61.2, 13.25], BB: [-59.56, 13.18], GD: [-61.68, 12.12], AW: [-69.98, 12.52], CW: [-68.97, 12.19], BQ: [-68.29, 12.18],
  GF: [-53.1, 3.9], GU: [144.78, 13.45], MP: [145.75, 15.19], PW: [134.58, 7.5], FM: [158.23, 6.88], MH: [171.18, 7.1],
  NR: [166.93, -0.53], KI: [173.0, 1.42], TV: [179.2, -8.52], WS: [-172.1, -13.76], AS: [-170.7, -14.3], TO: [-175.2, -21.18],
  CK: [-159.78, -21.23], PF: [-149.4, -17.65],
};
// What the "near Cambodia" view shows: west, south, east, north.
const NEAR = [94, -3, 121, 24];

const topo = JSON.parse(readFileSync(source, "utf8"));
const { scale, translate } = topo.transform;

const RADIUS = (WIDTH - 2 * MARGIN) / (2 * Math.PI * 0.8707);
function project([longitude, latitude]) {
  const l = (longitude * Math.PI) / 180;
  const p = (latitude * Math.PI) / 180;
  const p2 = p * p;
  const p4 = p2 * p2;
  return [
    WIDTH / 2 + RADIUS * l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    -RADIUS * p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}

const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
});
const pointsOf = (i) => (i < 0 ? [...arcs[~i]].reverse() : arcs[i]);

/** The outlines of one or more joined areas. A border that two of them share
 *  runs once each way: both are dropped, and what is left is chained again. */
function outlines(rings) {
  const used = new Set(rings.flat());
  if (![...used].some((i) => used.has(~i))) return rings.map((ring) => ring.flatMap((i) => pointsOf(i).slice(1)));
  const left = [...used].filter((i) => !used.has(~i)).map(pointsOf);
  const result = [];
  while (left.length) {
    const line = [...left.pop()];
    for (;;) {
      const end = String(line.at(-1));
      const next = left.findIndex((part) => String(part[0]) === end);
      if (next < 0) break;
      line.push(...left.splice(next, 1)[0].slice(1));
    }
    result.push(line.slice(1));
  }
  return result;
}

/** The part of a ring on one side of a meridian. `side` 1 keeps the west. */
function cut(ring, meridian, side) {
  const out = (p) => (p[0] - meridian) * side > 0;
  return ring.flatMap((b, i) => {
    const a = ring.at(i - 1);
    const t = (meridian - a[0]) / (b[0] - a[0]);
    const crossing = out(a) === out(b) ? [] : [[meridian, a[1] + (b[1] - a[1]) * t]];
    return out(b) ? crossing : [...crossing, b];
  });
}

/** Russia and Fiji lie on both ends of the map. The source joins them across
 *  the 180th meridian; on a flat map they are two pieces. */
function splitAtEdge(ring) {
  let turn = 0;
  const whole = ring.map(([x, y], i) => {
    if (i) {
      const step = x - ring[i - 1][0];
      if (step > 180) turn -= 360;
      if (step < -180) turn += 360;
    }
    return [x + turn, y];
  });
  return [-360, 0, 360]
    .map((shift) => cut(cut(whole.map(([x, y]) => [x + shift, y]), 180, 1), -180, -1))
    .filter((part) => part.length > 2);
}

const areaOf = (ring) =>
  Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;

const inside = ([x, y], ring) =>
  ring.reduce((hit, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
  }, false);

const toEdge = ([x, y], ring) =>
  Math.min(
    ...ring.map(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
      return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    }),
  );

/** Where a name sits best: the point inside, on a grid, furthest from the edge. */
function middleOf(ring, [x0, y0, x1, y1]) {
  let best = [(x0 + x1) / 2, (y0 + y1) / 2];
  let room = -1;
  for (let i = 1; i < 24; i++) {
    for (let j = 1; j < 24; j++) {
      const at = [x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * j) / 24];
      const d = inside(at, ring) ? toEdge(at, ring) : -1;
      if (d > room) [best, room] = [at, d];
    }
  }
  return best;
}

const byCode = new Map();
for (const g of topo.objects.countries.geometries) {
  const code = ALPHA2[g.id] ?? BY_NAME[g.properties.name];
  if (!code) throw new Error(`No country code for ${g.properties.name} (${g.id})`);
  if (LEAVE_OUT.has(code)) continue;
  const rings = (g.type === "Polygon" ? [g.arcs] : g.arcs).flat();
  byCode.set(code, [...(byCode.get(code) ?? []), ...rings]);
}

const drawn = [...byCode].sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, rings]) => [code, outlines(rings).flatMap(splitAtEdge).map((ring) => ring.map(project))]);
const ys = drawn.flatMap(([, rings]) => rings.flat().map((p) => p[1]));
const top = Math.min(...ys) - MARGIN;
const height = Math.ceil(Math.max(...ys) + MARGIN - top);

const tenth = (n) => Math.round(n * 10);
const move = ([x, y]) => [x, y - top];
const pair = (x, y) => `${x / 10}${y < 0 ? "" : " "}${y / 10}`;

/** Steps from point to point, in whole tenths so that rounding never adds up. */
function pathOf(ring) {
  const points = ring.map(([x, y]) => [tenth(x), tenth(y)]).filter((p, i, all) => String(p) !== String(all.at(i - 1)));
  if (points.length < 3) return "";
  const steps = points.slice(1).map(([x, y], i) => pair(x - points[i][0], y - points[i][1]));
  return `M${pair(...points[0])}l${steps.reduce((d, s) => d + (d && s[0] !== "-" ? " " : "") + s, "")}z`.replace(/(^|[^\d])0\./g, "$1.");
}

const shapes = {};
for (const [code, rings] of drawn) {
  const moved = rings.map((ring) => ring.map(move));
  // The main land alone: France without Guiana, the United States without Alaska.
  const main = moved.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
  const xs = main.map((p) => p[0]);
  const yy = main.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...yy), Math.max(...xs), Math.max(...yy)];
  const round = (n) => tenth(n) / 10;
  shapes[code] = { d: moved.map(pathOf).join(""), at: middleOf(main, box).map(round), box: box.map(round) };
}

const points = Object.fromEntries(Object.entries(POINTS).map(([code, at]) => [code, move(project(at)).map((n) => tenth(n) / 10)]));

// The long forms of these say more about status than a map label needs to.
const SHORT = new Set(["HK", "MO", "PS"]);
const namesIn = (locale) => {
  const long = new Intl.DisplayNames([locale], { type: "region" });
  const short = new Intl.DisplayNames([locale], { type: "region", style: "short" });
  return Object.fromEntries(
    [...Object.keys(shapes), ...Object.keys(points)].map((code) => [code, (SHORT.has(code) ? short : long).of(code)]),
  );
};

const [west, south, east, north] = NEAR;
const [x0, y0] = move(project([west, north]));
const [x1, y1] = move(project([east, south]));

const json = JSON.stringify({
  width: WIDTH,
  height,
  near: [x0, y0, x1, y1].map((n) => tenth(n) / 10),
  shapes,
  points,
  names: { en: namesIn("en"), km: namesIn("km") },
});
writeFileSync(OUT, `${json}\n`);
console.log(`${Object.keys(shapes).length} shapes, ${Object.keys(points).length} points, ${WIDTH} x ${height}, ${Math.round(Buffer.byteLength(json) / 1024)} KB`);
