// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  flippedOver,
  type Look,
  type Orientation,
  type Point,
  panned,
  placement,
  type Size,
  scaleOf,
  toPicture,
  toView,
  turnedBy,
  WHOLE,
  ZOOM_STEP,
  zoomedAt,
} from "./geometry";
import styles from "./ImageViewer.module.css";
import { faultOf, type ViewerImage } from "./image";
import { lengthText } from "./measure";
import { createRenderer, DrawingFailed, type Renderer } from "./renderer";
import {
  clampWindowing,
  type GrayWindow,
  type Levels,
  levelsOfWindow,
  onDisplayScale,
  windowOfLevels,
  windowSteps,
} from "./window";

/** What is stored with an image and changes how both apps show it. */
export type ViewSettings = Orientation & { window: GrayWindow };

export type ImageViewerProps = {
  image: ViewerImage;
  /** What the picture is, for who doesn't see it, for example "Bitewing, right, January 5, 2026". */
  label: string;
  settings: ViewSettings;
  /** Called for each step while somebody moves a slider or drags, with isSettled false, and once at the end with true: save then. */
  onSettings: (settings: ViewSettings, isSettled: boolean) => void;
  /** Why brightness, contrast, turning and flipping can't be changed, for example the permission that is needed. */
  readOnlyReason?: string;
};

type Line = { points: Point[]; cursor: Point };
/** Pixels of the screen, and how many of them make one CSS pixel. */
type ScreenSize = Size & { ratio: number };
type Graphics = "starting" | "ready" | "missing" | "lost";

/** Movement that is still a click or a tap, in CSS pixels. */
const STILL = 4;

/**
 * Shows one gray picture at its full depth. Zoom, pan and the measured line belong to the viewer and stay when the picture is
 * replaced by a better one of the same X-ray; for another X-ray the page gives another `key`.
 */
export function ImageViewer({ image, label, settings, onSettings, readOnlyReason }: ImageViewerProps) {
  const ids = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const [graphics, setGraphics] = useState<Graphics>("starting");
  /** Counts how often drawing had to start anew, as the picture must then be given to the graphics card again. */
  const [start, setStart] = useState(0);
  const [failure, setFailure] = useState("");
  const [view, setView] = useState<ScreenSize>({ width: 0, height: 0, ratio: 1 });
  const [look, setLook] = useState<Look>(WHOLE);
  const [line, setLine] = useState<Line | null>(null);
  const [said, setSaid] = useState("");
  const [chosen, setChosen] = useState<{ levels: Levels; window: GrayWindow } | null>(null);
  const [shownImage, setShownImage] = useState(image);
  if (shownImage !== image) {
    setShownImage(image);
    // The ends of a line are pixels of the picture, and another picture may have another number of them.
    if (shownImage.width !== image.width || shownImage.height !== image.height)
      setLine((old) => old && { ...old, points: [] });
  }

  const { window: grays, turn, flipped } = settings;
  const steps = useMemo(() => windowSteps(image, grays), [image, grays]);
  const hasSize = view.width > 0 && view.height > 0;
  const matrix = placement(hasSize ? view : image, image, settings, look);
  const percent = Math.round(100 * matrix.scale);
  const fault = useMemo(() => faultOf(image), [image]) ?? failure;

  const message =
    graphics === "missing"
      ? "This browser can't show X-rays here: WebGL 2 is missing or turned off. Use a current Chrome, Edge, Firefox or Safari, and let it use the graphics card."
      : graphics === "lost"
        ? "The graphics card was reset. The image comes back by itself. If it doesn't, reload the page."
        : fault
          ? `This image can't be shown. ${fault}`
          : "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const begin = () => {
      try {
        rendererRef.current = createRenderer(canvas);
      } catch (error) {
        setFailure(wordsOf(error));
        return;
      }
      setGraphics(rendererRef.current ? "ready" : "missing");
      setStart((count) => count + 1);
    };
    const lose = (event: Event) => {
      event.preventDefault(); // without this the browser doesn't give the context back
      rendererRef.current = null;
      setGraphics("lost");
    };
    begin();
    canvas.addEventListener("webglcontextlost", lose);
    canvas.addEventListener("webglcontextrestored", begin);
    return () => {
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("webglcontextrestored", begin);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: after a new start the picture must be given over again
  useEffect(() => {
    if (!rendererRef.current) return; // and what went wrong then still holds
    setFailure("");
    if (faultOf(image)) return;
    try {
      rendererRef.current.setImage(image);
    } catch (error) {
      setFailure(wordsOf(error));
    }
  }, [image, start]);

  useEffect(() => {
    if (!hasSize || fault || graphics !== "ready") return;
    // Events may come faster than the screen shows; only the last of them is drawn.
    const frame = requestAnimationFrame(() => rendererRef.current?.draw(steps, matrix, view));
    return () => cancelAnimationFrame(frame);
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return watchSize(canvas, setView);
  }, []);

  const zoomBy = (factor: number, at: Point = { x: view.width / 2, y: view.height / 2 }) => {
    if (!hasSize) return;
    const next = zoomedAt(view, image, turn, look, factor, at);
    setLook(next);
    setSaid(`Zoom ${Math.round(100 * scaleOf(view, image, turn, next))}%`);
  };
  const showWhole = () => {
    setLook(WHOLE);
    setSaid("The whole image");
  };
  const panBy = (x: number, y: number) =>
    setLook(panned(view, image, turn, { ...look, panX: look.panX + x, panY: look.panY + y }));

  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheelRef.current = (event) => zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, pointIn(event));
  });
  useEffect(() => {
    const canvas = canvasRef.current;
    // React listens to the wheel passively, and then the page would scroll along.
    const listen = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY !== 0) wheelRef.current(event);
    };
    canvas?.addEventListener("wheel", listen, { passive: false });
    return () => canvas?.removeEventListener("wheel", listen);
  }, []);

  /** A place of a mouse, pen or finger in pixels of the screen. */
  function pointIn(event: { clientX: number; clientY: number }): Point {
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { x: 0, y: 0 };
    return {
      x: ((event.clientX - box.left) / box.width) * view.width,
      y: ((event.clientY - box.top) / box.height) * view.height,
    };
  }
  const inCss = (point: Point): Point => {
    const { x, y } = toView(matrix, point);
    return { x: x / view.ratio, y: y / view.ratio };
  };
  const onPicture = ({ x, y }: Point): Point => ({ x: between(0, x, image.width), y: between(0, y, image.height) });

  // --- Brightness and contrast. The sliders keep what was chosen, as not every pair comes back from its window unchanged.
  // A window stored on the older scale is brought to 0 to 255 first, or the sliders would stand at their ends.
  // An image that isn't shown isn't changed blindly either.
  const isFixed = readOnlyReason !== undefined || message !== "";
  const shownGrays = useMemo(() => {
    const scale = image.kind === "dicom" ? onDisplayScale : clampWindowing;
    return { min: scale(grays.min), max: scale(grays.max) };
  }, [grays, image.kind]);
  const levels =
    chosen && chosen.window.min === grays.min && chosen.window.max === grays.max
      ? chosen.levels
      : levelsOfWindow(shownGrays);
  function setLevels(next: Levels, isSettled: boolean) {
    if (isFixed) return setSaid(readOnlyReason ?? message);
    const window = windowOfLevels(next);
    setChosen({ levels: next, window });
    onSettings({ ...settings, window }, isSettled);
  }

  function orient(next: Orientation) {
    if (isFixed) return setSaid(readOnlyReason ?? message);
    onSettings({ ...settings, turn: next.turn, flipped: next.flipped }, true);
    setSaid(orientationText(next));
  }

  // --- Measuring
  function startMeasuring() {
    setLine({ points: [], cursor: onPicture(toPicture(matrix, { x: view.width / 2, y: view.height / 2 })) });
    setSaid("Measure: set both ends with a click, or with the arrow keys and Enter. Esc ends it.");
    canvasRef.current?.focus();
  }
  function stopMeasuring() {
    setLine(null);
    setSaid("Measuring ended");
  }
  function setEnd(point: Point) {
    const first = line?.points.length === 1 ? line.points[0] : undefined;
    setLine({ points: first ? [first, point] : [point], cursor: point });
    setSaid(first ? `Length ${lengthText(first, point, image.spacing)}` : "First end set");
  }
  function moveCursor(x: number, y: number) {
    if (!line) return;
    // The arrows go where they point on the screen, however the picture is turned.
    const origin = toPicture(matrix, { x: 0, y: 0 });
    const step = toPicture(matrix, { x: x * matrix.scale, y: y * matrix.scale });
    const cursor = onPicture({ x: line.cursor.x + step.x - origin.x, y: line.cursor.y + step.y - origin.y });
    setLine({ ...line, cursor });
    const first = line.points.length === 1 ? line.points[0] : undefined;
    setSaid(
      first
        ? `Length ${lengthText(first, cursor, image.spacing)}`
        : `${Math.round(cursor.x)} from the left, ${Math.round(cursor.y)} from the top`,
    );
  }

  // --- Mouse, pen, fingers
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{
    from: Point;
    clientX: number;
    clientY: number;
    button: number;
    levels: Levels;
    moved: boolean;
  } | null>(null);
  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const at = pointIn(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, at);
    // A second finger makes it a zoom, never the end of a line.
    if (pointers.current.size > 1) {
      if (drag.current) drag.current.button = 1;
      return;
    }
    drag.current = {
      from: at,
      clientX: event.clientX,
      clientY: event.clientY,
      button: event.button,
      levels,
      moved: false,
    };
    if (line && event.button === 0 && line.points.length !== 1) setEnd(onPicture(toPicture(matrix, at)));
  }
  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const at = pointIn(event);
    const before = pointers.current.get(event.pointerId);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (before) pointers.current.set(event.pointerId, at);
    if (before && other) {
      const middle = (point: Point) => ({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 });
      const apart = (point: Point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
      const moved = {
        ...look,
        panX: look.panX + middle(at).x - middle(before).x,
        panY: look.panY + middle(at).y - middle(before).y,
      };
      setLook(zoomedAt(view, image, turn, moved, apart(at) / apart(before), middle(at)));
      return;
    }
    if (line && drag.current?.button !== 2) setLine({ ...line, cursor: onPicture(toPicture(matrix, at)) });
    const now = drag.current;
    if (!before || !now) return;
    const x = event.clientX - now.clientX;
    const y = event.clientY - now.clientY;
    if (!now.moved && Math.abs(x) <= STILL && Math.abs(y) <= STILL) return;
    now.moved = true;
    // ControlImageDisplay.cs, RightDrag: sideways is contrast, up and down brightness.
    if (now.button === 2) setLevels(draggedLevels(now.levels, x, y), false);
    else if (!line && now.button !== 2) panBy(at.x - before.x, at.y - before.y);
  }
  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
    const now = drag.current;
    if (!now || pointers.current.size > 0) return;
    drag.current = null;
    if (now.button === 2 && now.moved) {
      setLevels(draggedLevels(now.levels, event.clientX - now.clientX, event.clientY - now.clientY), true);
    }
    // Drawn in one go, or with one click for each end.
    if (now.button === 0 && line?.points.length === 1) {
      const end = onPicture(toPicture(matrix, pointIn(event)));
      const first = line.points[0] ?? end;
      if (Math.hypot(end.x - first.x, end.y - first.y) * matrix.scale > STILL) setEnd(end);
    }
  }

  function keyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const arrow = ARROWS[event.key];
    if (line && arrow) moveCursor(arrow.x * (event.shiftKey ? 10 : 1), arrow.y * (event.shiftKey ? 10 : 1));
    else if (line && (event.key === "Enter" || event.key === " ")) setEnd(line.cursor);
    else if (line && event.key === "Escape") stopMeasuring();
    // Left and Right alone belong to the page: in the Windows app they go to the next image of a mount.
    else if (arrow && event.shiftKey) panBy(-arrow.x * (view.width / 10), -arrow.y * (view.height / 10));
    else if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
    else if (event.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (event.key === "Home") showWhole();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const facts = [
    `${image.width} × ${image.height}, ${image.bitsStored} bit`,
    `zoom ${percent}%`,
    `grays ${shownGrays.max === 0 ? "0 to 255" : `${shownGrays.min} to ${shownGrays.max}`}`,
    ...(turn || flipped ? [orientationText(settings)] : []),
    ...(image.photometric === "MONOCHROME1" ? ["stored as a negative"] : []),
    ...(image.spacing ? [] : ["scale not known"]),
  ].join(" · ");
  const start0 = line?.points[0];
  const end = line?.points[1] ?? (start0 && line?.cursor);

  // Not "disabled": the keyboard must reach a button to hear why it can't be used.
  const change = { "aria-disabled": isFixed, "aria-describedby": readOnlyReason ? `${ids}reason` : undefined };
  return (
    <section className={styles.viewer} aria-label={label}>
      <div className={styles.bar}>
        <button type="button" onClick={showWhole}>
          Fit
        </button>
        <button type="button" onClick={() => zoomBy(1 / matrix.scale)}>
          100%
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          -
        </button>
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
          +
        </button>
        <Slider
          name="Brightness"
          min={-100}
          max={100}
          value={levels.brightness}
          {...change}
          onValue={(brightness, isSettled) => setLevels({ ...levels, brightness }, isSettled)}
        />
        <Slider
          name="Contrast"
          min={0}
          max={100}
          value={levels.contrast}
          {...change}
          onValue={(contrast, isSettled) => setLevels({ ...levels, contrast }, isSettled)}
        />
        <button type="button" {...change} onClick={() => setLevels({ brightness: 0, contrast: 0 }, true)}>
          Reset
        </button>
        <button type="button" {...change} onClick={() => orient(turnedBy(settings, -90))}>
          Rotate Left
        </button>
        <button type="button" {...change} onClick={() => orient(turnedBy(settings, 90))}>
          Rotate Right
        </button>
        <button type="button" {...change} onClick={() => orient(flippedOver(settings))}>
          Flip
        </button>
        <button type="button" aria-pressed={line !== null} onClick={line ? stopMeasuring : startMeasuring}>
          Measure
        </button>
        {readOnlyReason && <span id={`${ids}reason`}>{readOnlyReason}</span>}
      </div>
      <div className={styles.stage}>
        {/* biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: it has keys of its own, and "application" lets them through */}
        <canvas
          ref={canvasRef}
          className={line ? styles.measuring : styles.picture}
          role="application"
          aria-label={label}
          aria-roledescription="X-ray image"
          aria-describedby={`${ids}facts ${ids}keys`}
          tabIndex={0}
          onKeyDown={keyDown}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
          // "Save image as" would put an X-ray on this computer's disk.
          onContextMenu={(event) => event.preventDefault()}
        />
        {line && hasSize && !message && (
          <svg
            className={styles.overlay}
            viewBox={`0 0 ${view.width / view.ratio} ${view.height / view.ratio}`}
            aria-hidden="true"
          >
            {start0 && end && (
              <MeasuredLine
                from={inCss(start0)}
                to={inCss(end)}
                isLeft={inCss(end).x < view.width / view.ratio / 2}
                text={lengthText(start0, end, image.spacing)}
              />
            )}
            <Cross at={inCss(line.cursor)} />
          </svg>
        )}
        {message && (
          <p className={styles.message} role="alert">
            {message}
          </p>
        )}
      </div>
      <p id={`${ids}facts`} className={styles.facts}>
        {facts}
      </p>
      <p id={`${ids}keys`} hidden>
        Plus and minus zoom, Home shows the whole image, Shift with an arrow key moves it.
      </p>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </section>
  );
}

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** OpenPmsDental/User Controls/ControlImageDisplay.cs, RightDrag. It divides whole numbers, so the rest is cut off. */
function draggedLevels(from: Levels, x: number, y: number): Levels {
  return {
    brightness: between(-100, from.brightness - Math.trunc(y / 2), 100),
    contrast: between(0, from.contrast + Math.trunc(x / 3), 100),
  };
}

function between(low: number, value: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function orientationText({ turn, flipped }: Orientation): string {
  const words = [turn ? `turned ${turn}° clockwise` : "", flipped ? "flipped" : ""].filter(Boolean);
  return words.join(", ") || "not turned";
}

function wordsOf(error: unknown): string {
  if (error instanceof DrawingFailed) return error.message;
  throw error;
}

/** Tells the size of the canvas in pixels of the screen, now and after each change. */
function watchSize(canvas: HTMLCanvasElement, onSize: (size: ScreenSize) => void): () => void {
  let last: ScreenSize = { width: 0, height: 0, ratio: 1 };
  const tell = (width: number, height: number) => {
    if (width === last.width && height === last.height) return;
    last = { width, height, ratio: canvas.clientWidth ? width / canvas.clientWidth : 1 };
    onSize(last);
  };
  const estimate = () =>
    tell(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
  const observer = new ResizeObserver(([entry]) => {
    // The exact number, where the browser has it: one pixel off, and the whole picture would be resampled.
    const exact = entry?.devicePixelContentBoxSize?.[0];
    if (exact) tell(exact.inlineSize, exact.blockSize);
    else estimate();
  });
  try {
    observer.observe(canvas, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(canvas);
    window.addEventListener("resize", estimate); // also comes when the browser's own zoom changes
  }
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", estimate);
  };
}

type SliderProps = {
  name: string;
  min: number;
  max: number;
  value: number;
  "aria-disabled": boolean;
  "aria-describedby": string | undefined;
  onValue: (value: number, isSettled: boolean) => void;
};

function Slider({ name, min, max, value, onValue, ...aria }: SliderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const settleRef = useRef(onValue);
  useEffect(() => {
    settleRef.current = onValue;
  });
  // React's onChange is the browser's "input" and comes for each step. The browser's "change" comes when the slider is let go.
  useEffect(() => {
    const input = inputRef.current;
    const settle = () => input && settleRef.current(input.valueAsNumber, true);
    input?.addEventListener("change", settle);
    return () => input?.removeEventListener("change", settle);
  }, []);
  return (
    <label className={styles.slider}>
      {name}
      <input
        ref={inputRef}
        type="range"
        min={min}
        max={max}
        value={value}
        {...aria}
        onChange={(event) => onValue(event.target.valueAsNumber, false)}
      />
      <output>{value}</output>
    </label>
  );
}

function MeasuredLine({ from, to, text, isLeft }: { from: Point; to: Point; text: string; isLeft: boolean }) {
  return (
    <>
      <line className={styles.lineEdge} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <line className={styles.line} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <Cross at={from} />
      <text
        className={styles.length}
        x={to.x + (isLeft ? 16 : -16)}
        y={to.y - 16}
        textAnchor={isLeft ? "start" : "end"}
      >
        {text}
      </text>
    </>
  );
}

function Cross({ at }: { at: Point }) {
  const path = `M${at.x - 12} ${at.y}h24M${at.x} ${at.y - 12}v24`;
  return (
    <>
      <path className={styles.lineEdge} d={path} />
      <path className={styles.line} d={path} />
    </>
  );
}
