"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

export type TreeCanvasMemory = {
  zoom: number;
  left: number;
  top: number;
  ready: boolean;
};
export type TreeCanvasHandle = { fit: () => void };
type Size = { width: number; height: number };
type Rect = Size & { x: number; y: number };
const MIN = 0.001,
  MAX = 2,
  PAD = 28;
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

/** Only view geometry lives here. Never persist diagram content or encryption keys. */
const ProblemTreeCanvas = forwardRef<
  TreeCanvasHandle,
  {
    children: ReactNode;
    memory: TreeCanvasMemory;
  }
>(function ProblemTreeCanvas({ children, memory }, ref) {
  const viewport = useRef<HTMLDivElement>(null);
  const diagram = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(memory.zoom);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  const [boxes, setBoxes] = useState<Rect[]>([]);
  const [scroll, setScroll] = useState({ left: memory.left, top: memory.top });
  const [dragging, setDragging] = useState(false);
  const restored = useRef(false);
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const pending = useRef<
    { x: number; y: number; u: number; v: number } | "fit" | null
  >(null);
  const stageWidth = Math.max(area.width, size.width * zoom + PAD * 2);
  const stageHeight = Math.max(area.height, size.height * zoom + PAD * 2);
  const originX = (stageWidth - size.width * zoom) / 2;
  const originY = PAD;

  function measure() {
    const vp = viewport.current,
      d = diagram.current;
    if (!vp || !d) return;
    const w = d.offsetWidth,
      h = d.offsetHeight;
    setArea((prev) =>
      prev.width === vp.clientWidth && prev.height === vp.clientHeight
        ? prev
        : { width: vp.clientWidth, height: vp.clientHeight },
    );
    setSize((prev) =>
      prev.width === w && prev.height === h ? prev : { width: w, height: h },
    );
    const rect = d.getBoundingClientRect();
    const scale = rect.width / Math.max(1, w);
    if (scale > 0) {
      setBoxes(
        Array.from(d.querySelectorAll<HTMLElement>(".pt-node, .pt-root")).map(
          (el) => {
            const r = el.getBoundingClientRect();
            return {
              x: (r.left - rect.left) / scale,
              y: (r.top - rect.top) / scale,
              width: r.width / scale,
              height: r.height / scale,
            };
          },
        ),
      );
    }
  }
  useLayoutEffect(() => {
    measure();
  }, [children]);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    if (diagram.current) observer.observe(diagram.current);
    return () => observer.disconnect();
  }, []);

  function remember() {
    const vp = viewport.current;
    if (!vp || !restored.current) return;
    memory.left = vp.scrollLeft;
    memory.top = vp.scrollTop;
    setScroll((prev) =>
      prev.left === vp.scrollLeft && prev.top === vp.scrollTop
        ? prev
        : { left: vp.scrollLeft, top: vp.scrollTop },
    );
  }

  useLayoutEffect(() => {
    const vp = viewport.current;
    if (!vp || !size.width || !area.width) return;
    if (!restored.current) {
      vp.scrollTo(
        memory.ready ? memory.left : (stageWidth - area.width) / 2,
        memory.ready ? memory.top : 0,
      );
      restored.current = true;
      memory.ready = true;
    }
    const p = pending.current;
    if (p === "fit") vp.scrollTo((stageWidth - area.width) / 2, 0);
    else if (p)
      vp.scrollTo(originX + p.u * zoom - p.x, originY + p.v * zoom - p.y);
    pending.current = null;
    memory.zoom = zoom;
    remember();
  }, [
    zoom,
    size.width,
    size.height,
    area.width,
    area.height,
    stageWidth,
    originX,
  ]);

  function zoomTo(next: number, x = area.width / 2, y = area.height / 2) {
    const vp = viewport.current;
    if (!vp) return;
    next = clamp(next, MIN, MAX);
    if (Math.abs(next - zoom) < 0.0001) return;
    pending.current = {
      x,
      y,
      u: (vp.scrollLeft + x - originX) / zoom,
      v: (vp.scrollTop + y - originY) / zoom,
    };
    setZoom(next);
  }
  function fit() {
    if (!size.width || !size.height) return;
    const next = clamp(
      Math.min(
        1,
        (area.width - PAD * 2) / size.width,
        (area.height - PAD * 2) / size.height,
      ),
      MIN,
      MAX,
    );
    if (Math.abs(next - zoom) < 0.0001) {
      viewport.current?.scrollTo((stageWidth - area.width) / 2, 0);
      remember();
    } else {
      pending.current = "fit";
      setZoom(next);
    }
  }
  useImperativeHandle(ref, () => ({ fit }), [zoom, size, area]);

  // Native scroll handles trackpads/touch. Only intercept the wheel inside this canvas.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vp.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        const rect = vp.getBoundingClientRect();
        zoomTo(
          zoom * Math.exp(-clamp(e.deltaY * unit, -300, 300) * 0.002),
          e.clientX - rect.left,
          e.clientY - rect.top,
        );
      } else {
        vp.scrollBy(
          (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit,
          (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit,
        );
      }
    };
    vp.addEventListener("wheel", wheel, { passive: false });
    return () => vp.removeEventListener("wheel", wheel);
  }, [zoom, originX, originY, area.width, area.height]);

  function startPan(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch" || (e.button !== 0 && e.button !== 1)) return;
    if (
      e.button === 0 &&
      (e.target as HTMLElement).closest("button, a, input, textarea")
    )
      return;
    const vp = e.currentTarget;
    e.preventDefault();
    vp.focus({ preventScroll: true });
    vp.setPointerCapture(e.pointerId);
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: vp.scrollLeft,
      top: vp.scrollTop,
    };
    setDragging(true);
  }
  function movePan(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.currentTarget.scrollTo(d.left + d.x - e.clientX, d.top + d.y - e.clientY);
  }
  function endPan(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function keyboard(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const vp = e.currentTarget;
    switch (e.key) {
      case "ArrowLeft":
        vp.scrollBy(-80, 0);
        break;
      case "ArrowRight":
        vp.scrollBy(80, 0);
        break;
      case "ArrowUp":
        vp.scrollBy(0, -80);
        break;
      case "ArrowDown":
        vp.scrollBy(0, 80);
        break;
      case "+":
      case "=":
        zoomTo(zoom * 1.2);
        break;
      case "-":
        zoomTo(zoom / 1.2);
        break;
      case "Home":
        fit();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  // Map diagram coordinates into a 190×100 preview; real viewport rectangle, not dummy art.
  const mapScale = Math.min(
    174 / Math.max(1, size.width),
    84 / Math.max(1, size.height),
  );
  const mx = (190 - size.width * mapScale) / 2;
  const my = (100 - size.height * mapScale) / 2;
  const vx = clamp((scroll.left - originX) / zoom, 0, size.width);
  const vy = clamp((scroll.top - originY) / zoom, 0, size.height);
  const vr = clamp((scroll.left + area.width - originX) / zoom, 0, size.width);
  const vb = clamp((scroll.top + area.height - originY) / zoom, 0, size.height);
  function navigateMap(e: MouseEvent<HTMLButtonElement>) {
    const svg = e.currentTarget.querySelector("svg");
    const vp = viewport.current;
    if (!svg || !vp || !mapScale) return;
    const r = svg.getBoundingClientRect();
    const x = e.detail === 0 ? 95 : ((e.clientX - r.left) * 190) / r.width;
    const y = e.detail === 0 ? 50 : ((e.clientY - r.top) * 100) / r.height;
    vp.scrollTo(
      originX + ((x - mx) / mapScale) * zoom - area.width / 2,
      originY + ((y - my) / mapScale) * zoom - area.height / 2,
    );
  }
  return (
    <div className="pt-canvas-shell">
      <div
        className={"pt-viewport pt-pan-viewport" + (dragging ? " panning" : "")}
        ref={viewport}
        tabIndex={0}
        aria-label="Problem tree diagram"
        onScroll={remember}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
        onKeyDown={keyboard}
      >
        <div
          className="pt-canvas-stage"
          style={{ width: stageWidth, height: stageHeight }}
        >
          <div
            className="pt-diagram"
            ref={diagram}
            style={{
              left: originX,
              top: originY,
              transform: "scale(" + zoom + ")",
            }}
          >
            {children}
          </div>
        </div>
      </div>
      <div className="pt-canvas-controls">
        <div className="pt-zoom">
          <span
            className="pt-pan-symbol"
            title="Drag empty canvas to pan"
            aria-hidden="true"
          >
            ✥
          </span>
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= MIN}
            onClick={() => zoomTo(zoom / 1.2)}
          >
            −
          </button>
          <button type="button" title="Reset zoom" onClick={() => zoomTo(1)}>
            {zoom < 0.01 ? (zoom * 100).toFixed(1) : Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= MAX}
            onClick={() => zoomTo(zoom * 1.2)}
          >
            +
          </button>
          <button
            type="button"
            title="Fit entire tree"
            aria-label="Fit entire tree"
            onClick={fit}
          >
            ⛶
          </button>
        </div>
        <span className="pt-canvas-hint">
          Drag to pan · Ctrl + scroll to zoom
        </span>
        {boxes.length > 0 && (
          <button
            type="button"
            className="pt-minimap"
            onClick={navigateMap}
            aria-label="Navigate tree minimap"
            title="Click to navigate"
          >
            <svg viewBox="0 0 190 100" aria-hidden="true">
              {boxes.map((b, i) => (
                <rect
                  key={i}
                  x={mx + b.x * mapScale}
                  y={my + b.y * mapScale}
                  width={Math.max(1, b.width * mapScale)}
                  height={Math.max(1, b.height * mapScale)}
                  rx="1.5"
                  fill="#7774ba"
                  opacity=".75"
                />
              ))}
              <rect
                x={mx + vx * mapScale}
                y={my + vy * mapScale}
                width={Math.max(1, (vr - vx) * mapScale)}
                height={Math.max(1, (vb - vy) * mapScale)}
                rx="2"
                fill="#aaa5ff"
                fillOpacity=".1"
                stroke="#b6a8ff"
                strokeWidth="1.5"
              />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
});
export default ProblemTreeCanvas;
