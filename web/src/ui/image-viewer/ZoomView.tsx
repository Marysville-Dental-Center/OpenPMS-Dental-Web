// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  type Look,
  type Point,
  panned,
  pinched,
  placement,
  type Size,
  scaleOf,
  WHOLE,
  ZOOM_STEP,
  zoomedAt,
} from "./geometry";
import styles from "./ImageViewer.module.css";
import { ARROWS, type ScreenSize, watchSize } from "./onScreen";

/** What lies in it is turned already. */
const UPRIGHT = { turn: 0, flipped: false } as const;

/**
 * A picture in color, larger and smaller and moved, with the same buttons, keys, wheel and fingers as an X-ray in `ImageViewer`. It changes
 * nothing of the picture. `children` is SVG in a space as large as `size`, in pixels of the image, so that 100% is one of them on one pixel of
 * the screen. For another picture the page gives another `key`.
 */
export function ZoomView({ size, label, children }: { size: Size; label: string; children: ReactNode }) {
  const ids = useId();
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ScreenSize>({ width: 0, height: 0, ratio: 1 });
  const [look, setLook] = useState<Look>(WHOLE);
  const [said, setSaid] = useState("");
  const hasSize = view.width > 0 && view.height > 0;
  const { scale, e, f } = placement(hasSize ? view : size, size, UPRIGHT, look);

  useEffect(() => (stage.current ? watchSize(stage.current, setView) : undefined), []);

  const zoomBy = (factor: number, at: Point = { x: view.width / 2, y: view.height / 2 }) => {
    if (!hasSize) return;
    const next = zoomedAt(view, size, 0, look, factor, at);
    setLook(next);
    setSaid(`Zoom ${Math.round(100 * scaleOf(view, size, 0, next))}%`);
  };
  const showWhole = () => {
    setLook(WHOLE);
    setSaid("The whole image");
  };
  const panBy = (x: number, y: number) =>
    setLook(panned(view, size, 0, { ...look, panX: look.panX + x, panY: look.panY + y }));

  /** A place of a mouse, pen or finger in pixels of the screen. */
  const pointIn = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const box = stage.current?.getBoundingClientRect();
    return { x: (clientX - (box?.left ?? 0)) * view.ratio, y: (clientY - (box?.top ?? 0)) * view.ratio };
  };

  const onWheel = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => {
    onWheel.current = (event) => zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, pointIn(event));
  });
  useEffect(() => {
    const element = stage.current;
    // React listens to the wheel passively, and then the page would scroll along.
    const listen = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY !== 0) onWheel.current(event);
    };
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, []);

  const pointers = useRef(new Map<number, Point>());
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, pointIn(event));
  }
  function pointerMove(event: PointerEvent) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const at = pointIn(event);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, at);
    if (other) setLook(pinched(view, size, 0, look, before, at, other));
    else panBy(at.x - before.x, at.y - before.y);
  }
  const pointerUp = (event: PointerEvent) => void pointers.current.delete(event.pointerId);

  function keyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const arrow = ARROWS[event.key];
    // Left and Right alone belong to the page: they go to the next image of a mount.
    if (arrow && event.shiftKey) panBy(-arrow.x * (view.width / 10), -arrow.y * (view.height / 10));
    else if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
    else if (event.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (event.key === "Home") showWhole();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <section className={`${styles.viewer} ${styles.onPicture}`} aria-label={label}>
      <div className={styles.stage}>
        <div
          ref={stage}
          className={styles.picture}
          role="application"
          aria-label={label}
          aria-roledescription="Photo"
          aria-describedby={`${ids}facts ${ids}keys`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it has keys of its own, and "application" lets them through
          tabIndex={0}
          onKeyDown={keyDown}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
          // "Save image as" would put the picture on this computer's disk, and nobody would know.
          onContextMenu={(event) => event.preventDefault()}
        >
          {hasSize && (
            <svg className={styles.content} aria-hidden="true">
              <svg
                aria-hidden="true"
                x={e / view.ratio}
                y={f / view.ratio}
                width={(size.width * scale) / view.ratio}
                height={(size.height * scale) / view.ratio}
                viewBox={`0 0 ${size.width} ${size.height}`}
              >
                {children}
              </svg>
            </svg>
          )}
        </div>
      </div>
      <div className={styles.foot}>
        <p id={`${ids}facts`} className={styles.facts}>
          {`${size.width} × ${size.height} · zoom ${Math.round(100 * scale)}%`}
        </p>
        <div className={styles.zoom}>
          <button type="button" onClick={showWhole}>
            Fit
          </button>
          <button type="button" onClick={() => zoomBy(1 / scale)}>
            100%
          </button>
          <hr />
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
            −
          </button>
          <span className={styles.percent}>{`${Math.round(100 * scale)}%`}</span>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
            +
          </button>
        </div>
      </div>
      <p id={`${ids}keys`} hidden>
        Plus and minus zoom, Home shows the whole image, Shift with an arrow key moves it.
      </p>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </section>
  );
}
