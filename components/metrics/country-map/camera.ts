import {
  clampCamera, flight, isWhole, panBy, wheelRatio, wholeMap, zoomAt,
  type Camera, type Size, type View,
} from "@/lib/metrics/map-view";

type Spot = { x: number; y: number };

type Options = {
  map: Size;
  /** Called on every frame of a move. Writes to the page directly: React
   *  would redraw two hundred countries sixty times a second. */
  draw: (camera: Camera, view: View) => void;
  /** The zoom has settled. `byHand`: the reader moved it, no button did. */
  settle: (zoom: number, byHand: boolean) => void;
};

const STEP = 1.8;
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** Moves the map: pointer, wheel, keys, and the flights the buttons ask for. */
export class MapCamera {
  view: View;
  private camera: Camera;
  /** Where the last button press is heading, so quick presses add up. */
  private heading: Camera | null = null;
  private frame = 0;
  private wheelTimer: ReturnType<typeof setTimeout> | undefined;
  private fingers = new Map<number, Spot>();
  private dragged = false;
  private readonly stop = new AbortController();
  private readonly resize: ResizeObserver;

  constructor(private readonly box: HTMLElement, private readonly options: Options) {
    this.view = { map: options.map, frame: { width: box.clientWidth || 1, height: box.clientHeight || 1 } };
    this.camera = wholeMap(this.view);
    this.resize = new ResizeObserver(() => {
      if (!box.clientWidth) return;
      this.view = { map: options.map, frame: { width: box.clientWidth, height: box.clientHeight } };
      this.set(this.camera);
    });
    this.resize.observe(box);

    const { signal } = this.stop;
    box.addEventListener("pointerdown", this.onDown, { signal });
    box.addEventListener("pointermove", this.onMove, { signal });
    box.addEventListener("pointerup", this.onUp, { signal });
    box.addEventListener("pointercancel", this.onUp, { signal });
    box.addEventListener("dblclick", this.onDouble, { signal });
    box.addEventListener("keydown", this.onKey, { signal });
    // The end of a drag is not a choice of the country under it.
    box.addEventListener("click", (e) => this.dragged && e.stopPropagation(), { signal, capture: true });
    box.addEventListener("wheel", this.onWheel, { signal, passive: false });
    this.set(this.camera);
  }

  dispose() {
    this.stop.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.wheelTimer);
  }

  fly(to: Camera, ms = 900, byHand = false) {
    cancelAnimationFrame(this.frame);
    const from = this.camera;
    const target = clampCamera(to, this.view);
    this.heading = target;
    // Said at the start, so that a button is not still offered while flying.
    this.options.settle(target.zoom, byHand);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.set(target);
      this.heading = null;
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / ms);
      this.set(flight(from, target, t));
      if (t < 1) this.frame = requestAnimationFrame(step);
      else this.heading = null;
    };
    this.frame = requestAnimationFrame(step);
  }

  zoomBy(ratio: number) {
    const from = this.heading ?? this.camera;
    this.fly({ ...from, zoom: from.zoom * ratio }, 450, true);
  }
  zoomIn = () => this.zoomBy(STEP);
  zoomOut = () => this.zoomBy(1 / STEP);
  showAll = () => this.fly(wholeMap(this.view));

  private set(camera: Camera) {
    this.camera = clampCamera(camera, this.view);
    const zoomed = !isWhole(this.camera.zoom);
    this.box.toggleAttribute("data-zoomed", zoomed);
    this.options.draw(this.camera, this.view);
  }

  private hold() {
    cancelAnimationFrame(this.frame);
    this.heading = null;
  }

  private spot(e: MouseEvent): Spot {
    const r = this.box.getBoundingClientRect();
    return { x: e.clientX - r.left - this.box.clientLeft, y: e.clientY - r.top - this.box.clientTop };
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button) return;
    if (!this.fingers.size) this.dragged = false;
    this.fingers.set(e.pointerId, this.spot(e));
    // A press stops a flight where it is, and the buttons must know where.
    if (this.heading) {
      this.hold();
      this.options.settle(this.camera.zoom, true);
    }
  };

  private onMove = (e: PointerEvent) => {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    const now = this.spot(e);
    const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const gap = (a: Spot) => Math.hypot(a.x - other.x, a.y - other.y) || 1;
      const middle = (a: Spot) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
      const [m0, m1] = [middle(was), middle(now)];
      const moved = panBy(this.camera, m1.x - m0.x, m1.y - m0.y, this.view);
      this.dragged = true;
      this.set(zoomAt(moved, (this.camera.zoom * gap(now)) / gap(was), m1, this.view));
    } else {
      if (isWhole(this.camera.zoom)) return;
      // A click with a shaky hand is still a click.
      if (!this.dragged && Math.hypot(now.x - was.x, now.y - was.y) < 4) return;
      if (!this.dragged) this.box.setPointerCapture(e.pointerId);
      this.dragged = true;
      this.box.toggleAttribute("data-dragging", true);
      this.set(panBy(this.camera, now.x - was.x, now.y - was.y, this.view));
    }
    this.fingers.set(e.pointerId, now);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.fingers.delete(e.pointerId) || this.fingers.size) return;
    this.box.toggleAttribute("data-dragging", false);
    if (this.dragged) this.options.settle(this.camera.zoom, true);
  };

  private onDouble = (e: MouseEvent) => {
    this.fly(zoomAt(this.camera, this.camera.zoom * 2.2, this.spot(e), this.view), 500, true);
  };

  /** Only with ctrl or cmd (a trackpad pinch sends ctrl): a plain wheel
   *  belongs to the page. */
  private onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.hold();
    this.set(zoomAt(this.camera, this.camera.zoom * wheelRatio(e.deltaY), this.spot(e), this.view));
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => this.options.settle(this.camera.zoom, true), 150);
  };

  private onKey = (e: KeyboardEvent) => {
    // Ctrl and plus is the browser's own zoom.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const from = this.heading ?? this.camera;
    const arrow = KEYS[e.key];
    if (e.key === "+" || e.key === "=") this.zoomIn();
    else if (e.key === "-") this.zoomOut();
    else if (e.key === "0") this.showAll();
    else if (arrow && !isWhole(from.zoom)) this.fly(panBy(from, arrow[0] * 100, arrow[1] * 100, this.view), 250, true);
    else return;
    e.preventDefault();
  };
}
