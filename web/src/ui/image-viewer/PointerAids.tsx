// SPDX-License-Identifier: AGPL-3.0-or-later
// The magnifying glass and the spot, which go along with the pointer (aids.ts).
import { type RefObject, useEffect, useRef, useState } from "react";
import { type AidsInUse, MAGNIFIER_RADIUS, type Paint, spotRadius, stretch } from "./aids";
import { PillButton } from "./Controls";
import type { Point } from "./geometry";
import styles from "./ImageViewer.module.css";

/** In `host`, which is placed. `paint`: null while there is no picture. */
export function Aids({
  host,
  aids,
  paint,
}: {
  host: RefObject<HTMLElement | null>;
  aids: AidsInUse;
  paint: Paint | null;
}) {
  const spot = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  /** Where the pointer is on the host, in CSS pixels. */
  const pointer = useRef<Point | null>(null);
  const latest = useRef({ aids, paint });
  latest.current = { aids, paint };

  const show = useRef(() => {
    const { aids, paint } = latest.current;
    for (const [canvas, zoom, radius] of [
      [spot.current, aids.hasSpot ? 1 : 0, aids.radius],
      [glass.current, aids.magnifier, MAGNIFIER_RADIUS],
    ] as const) {
      const at = pointer.current;
      if (!canvas) continue;
      canvas.hidden = !at || !paint || zoom === 0;
      if (!at || !paint || zoom === 0) continue;
      const ratio = devicePixelRatio || 1;
      const side = Math.round(2 * radius * ratio);
      // This empties it too.
      canvas.width = side;
      canvas.height = side;
      canvas.style.width = canvas.style.height = `${2 * radius}px`;
      canvas.style.left = `${at.x - radius}px`;
      canvas.style.top = `${at.y - radius}px`;
      const pen = canvas.getContext("2d", { willReadFrequently: canvas === spot.current });
      if (!pen) continue;
      const box = { x: Math.round(at.x * ratio - side / 2), y: Math.round(at.y * ratio - side / 2), side };
      pen.imageSmoothingQuality = "high";
      pen.save();
      paint(pen, box, zoom);
      pen.restore();
      if (canvas !== spot.current) continue;
      const pixels = pen.getImageData(0, 0, side, side);
      stretch(pixels.data);
      pen.putImageData(pixels, 0, 0);
    }
  });
  const frame = useRef(0);
  const soon = useRef(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(show.current);
  });
  // Also when the picture below has changed.
  useEffect(() => soon.current());
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const heard = new AbortController();
    const listening = { signal: heard.signal, capture: true };
    const go = (event: PointerEvent) => {
      const { left, top } = element.getBoundingClientRect();
      pointer.current = { x: event.clientX - left - element.clientLeft, y: event.clientY - top - element.clientTop };
      const { aids } = latest.current;
      if (aids.magnifier > 0 || aids.hasSpot) soon.current();
    };
    element.addEventListener("pointermove", go, listening);
    element.addEventListener("pointerdown", go, listening);
    element.addEventListener(
      "pointerleave",
      (event) => {
        // Not when it leaves something in it.
        if (event.target !== element) return;
        pointer.current = null;
        soon.current();
      },
      listening,
    );
    // Before the picture hears it and zooms.
    element.addEventListener(
      "wheel",
      (event) => {
        const { aids } = latest.current;
        if (!aids.hasSpot || !event.ctrlKey || event.deltaY === 0) return;
        event.preventDefault();
        event.stopPropagation();
        aids.onRadius(spotRadius(aids.radius, event.deltaY < 0));
      },
      { ...listening, passive: false },
    );
    return () => heard.abort();
  }, [host]);

  const words = `${aids.magnifier ? `Magnifier, ${aids.magnifier} times` : "No magnifier"}. ${aids.hasSpot ? "Spotlight" : "No spotlight"}`;
  const [first] = useState(words);
  return (
    <>
      <canvas ref={spot} className={styles.spot} hidden />
      <canvas ref={glass} className={styles.glass} hidden />
      {/* Said when it changes, by a key or a button. */}
      <p role="status" className={styles.said}>
        {words === first ? "" : words}
      </p>
    </>
  );
}

export function AidButtons({ aids }: { aids: AidsInUse }) {
  return (
    <>
      <PillButton pressed={aids.magnifier > 0} onPress={aids.onMagnifier}>
        {aids.magnifier ? `Magnifier ${aids.magnifier}x` : "Magnifier"}
      </PillButton>
      <PillButton pressed={aids.hasSpot} onPress={aids.onSpot}>
        Spotlight
      </PillButton>
    </>
  );
}
