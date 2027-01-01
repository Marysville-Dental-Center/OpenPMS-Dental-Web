// SPDX-License-Identifier: AGPL-3.0-or-later
// The two pictures under their frame, moved by mouse, finger and keys. They are made smaller once by the server and laid by the browser's own
// transforms, so that two photos of many million points follow the finger; the final ones are drawn by the server.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import styles from "./Adjust.module.css";
import { type Cut, cutBy, type Edge, matrixOf, whole } from "./frame";
import type { Side } from "./server";
import { type Act, crop, type Draft, move, type Target, turn, zoom } from "./work";

export type Look = "half" | "over";

/** The pictures that are laid: each whole, as wide as this in the sums, whatever size its file has. */
const WIDTH = 1000;
const sizeOf = ({ PixelWidth, PixelHeight }: Side) => ({ width: WIDTH, height: (WIDTH * PixelHeight) / PixelWidth });
/** The part of the room that the frame takes. */
const ROOM = 0.8;

const handles: readonly { edges: readonly Edge[]; name: string }[] = [
  { edges: ["left", "top"], name: "Upper left corner" },
  { edges: ["top"], name: "Upper edge" },
  { edges: ["right", "top"], name: "Upper right corner" },
  { edges: ["right"], name: "Right edge" },
  { edges: ["right", "bottom"], name: "Lower right corner" },
  { edges: ["bottom"], name: "Lower edge" },
  { edges: ["left", "bottom"], name: "Lower left corner" },
  { edges: ["left"], name: "Left edge" },
];
const arrows: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** An arrow key moves by so much of the frame's width, with Shift by ten times as much. */
const STEP = 0.002;
const stepOf = (event: KeyboardEvent): readonly [number, number] | null => {
  const arrow = arrows[event.key];
  const by = event.shiftKey ? STEP * 10 : STEP;
  return arrow ? [arrow[0] * by, arrow[1] * by] : null;
};

/** The room that an element has. In a test there is none, so it begins with some. */
function useRoom() {
  const place = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 800, height: 500 });
  useEffect(() => {
    const element = place.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const look = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width > 0 && height > 0) setRoom({ width, height });
    });
    look.observe(element);
    return () => look.disconnect();
  }, []);
  return { place, room };
}

export function Stage({
  draft,
  act,
  target,
  look,
  mix,
  shape,
  hasLines,
  pictures,
}: {
  draft: Draft;
  act: (act: Act) => void;
  target: Target;
  look: Look;
  /** With `over`: how much of the after shows, in percent. */
  mix: number;
  /** The frame keeps this shape; null: any. */
  shape: number | null;
  hasLines: boolean;
  /** The addresses of the two whole pictures. */
  pictures: { Before: string; After: string };
}) {
  const { place, room } = useRoom();
  const { AspectRatio: aspect } = draft;
  const width = Math.min(room.width * ROOM, room.height * ROOM * aspect);
  const box = { width, height: width / aspect };
  const corner = { left: (room.width - box.width) / 2, top: (room.height - box.height) / 2 };
  /** While a handle is held: the frame as it would be. The pictures take their new place when it is let go. */
  const [cut, setCut] = useState<Cut | null>(null);
  const held = useRef<{ edges: readonly Edge[]; x: number; y: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // ---- The pictures ----

  const middleOf = () => {
    const all = [...pointers.current.values()];
    const [x, y] = [all.reduce((sum, one) => sum + one.x, 0), all.reduce((sum, one) => sum + one.y, 0)];
    const [one, other] = all;
    return {
      x: x / all.length,
      y: y / all.length,
      apart: one && other ? Math.hypot(one.x - other.x, one.y - other.y) : 0,
    };
  };
  const inFrame = (x: number, y: number) => {
    const { left, top } = (place.current as HTMLDivElement).getBoundingClientRect();
    return { u: (x - left - corner.left) / width - 0.5, v: (y - top - corner.top) / width - 0.5 / aspect };
  };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const onMove = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    const was = middleOf();
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = middleOf();
    const [u, v] = [(now.x - was.x) / width, (now.y - was.y) / width];
    const factor = was.apart > 0 && now.apart > 0 ? now.apart / was.apart : 1;
    const at = inFrame(now.x, now.y);
    act({
      as: "drag",
      does: (one) => {
        const moved = move(one, target, u, v);
        return factor === 1 ? moved : zoom(moved, target, factor, at);
      },
    });
  };
  const onUp = (event: PointerEvent) => {
    if (pointers.current.delete(event.pointerId) && pointers.current.size === 0) act("rest");
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const step = stepOf(event);
    const factor = { "+": 1.01, "=": 1.01, "-": 1 / 1.01 }[event.key];
    const degrees = { "]": 0.1, "[": -0.1 }[event.key];
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (step) act({ as: "keys", does: (one) => move(one, target, ...step) });
    else if (factor) act({ as: "zoom keys", does: (one) => zoom(one, target, factor) });
    else if (degrees) act({ as: "turn keys", does: (one) => turn(one, target, degrees) });
    else return;
    event.preventDefault();
  };
  // React listens to the wheel without the right to keep the page from scrolling.
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = (event) => {
    event.preventDefault();
    const at = inFrame(event.clientX, event.clientY);
    const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.03 : 0.001));
    act({ as: "wheel", does: (one) => zoom(one, target, factor, at) });
  };
  useEffect(() => {
    const element = place.current;
    const listen = (event: WheelEvent) => wheel.current(event);
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, [place]);

  // ---- The frame ----

  const byHandle = (edges: readonly Edge[], u: number, v: number) => cutBy(whole(aspect), edges, { u, v }, shape);
  const onHandleDown = (event: PointerEvent<HTMLButtonElement>, edges: readonly Edge[]) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    held.current = { edges, x: event.clientX, y: event.clientY };
  };
  const onHandleMove = (event: PointerEvent) => {
    const now = held.current;
    if (now) setCut(byHandle(now.edges, (event.clientX - now.x) / width, (event.clientY - now.y) / width));
  };
  const onHandleUp = () => {
    if (held.current && cut) act({ does: (one) => crop(one, cut) });
    held.current = null;
    setCut(null);
  };
  const onHandleKey = (event: KeyboardEvent, edges: readonly Edge[], name: string) => {
    const step = stepOf(event);
    if (!step) return;
    event.preventDefault();
    const next = byHandle(edges, ...step);
    act({ as: name, does: (one) => crop(one, next) });
  };

  const now = cut ?? whole(aspect);
  const at = (u: number) => (u + 0.5) * width;
  const down = (v: number) => (v + 0.5 / aspect) * width;
  const rim = {
    left: at(now.left),
    top: down(now.top),
    width: (now.right - now.left) * width,
    height: (now.bottom - now.top) * width,
  };
  const laid = (name: "Before" | "After", opacity = 1) => {
    const size = sizeOf(draft[name]);
    return (
      <img
        src={pictures[name]}
        alt=""
        draggable={false}
        className={styles.picture}
        style={{ ...size, opacity, transform: matrixOf(draft[name], size, aspect, width) }}
      />
    );
  };
  const what = target === "both" ? "both pictures" : draft[target].Label;

  return (
    // biome-ignore lint/a11y/useSemanticElements: no element of the browser moves a picture in two directions
    <div
      ref={place}
      className={styles.stage}
      role="group"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the keys move the picture
      tabIndex={0}
      aria-label={`Move ${what}: arrow keys, plus and minus to zoom, [ and ] to turn`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <div className={styles.frame} style={{ ...corner, ...box, "--at": `${draft.StartAt}%` } as CSSProperties}>
        {look === "half" ? (
          <>
            {laid("After")}
            <div className={styles.cut}>{laid("Before")}</div>
          </>
        ) : (
          <>
            {laid("Before")}
            {laid("After", mix / 100)}
          </>
        )}
        {look === "half" && <div className={styles.line} />}
        <div className={styles.edge} style={rim}>
          {hasLines &&
            [1, 2].flatMap((third) => [
              <div
                key={`down ${third}`}
                className={styles.third}
                style={{ left: `${(third * 100) / 3}%`, top: 0, bottom: 0, width: 1 }}
              />,
              <div
                key={`across ${third}`}
                className={styles.third}
                style={{ top: `${(third * 100) / 3}%`, left: 0, right: 0, height: 1 }}
              />,
            ])}
        </div>
        {handles.map(({ edges, name }) => (
          <button
            key={name}
            type="button"
            className={styles.handle}
            aria-label={`Crop: ${name}`}
            title="Crop: drag, or the arrow keys"
            style={{
              left: edges.includes("left")
                ? rim.left
                : edges.includes("right")
                  ? rim.left + rim.width
                  : rim.left + rim.width / 2,
              top: edges.includes("top")
                ? rim.top
                : edges.includes("bottom")
                  ? rim.top + rim.height
                  : rim.top + rim.height / 2,
            }}
            onPointerDown={(event) => onHandleDown(event, edges)}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={() => {
              held.current = null;
              setCut(null);
            }}
            onKeyDown={(event) => onHandleKey(event, edges, name)}
          />
        ))}
      </div>
    </div>
  );
}
