// SPDX-License-Identifier: AGPL-3.0-or-later
// What an X-ray and a photo have in common on the screen: how large and where they show, moving them with mouse, fingers and keys, and two
// points that somebody sets on them, for a length or a crop.
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  clipOf,
  type Look,
  lieWords,
  type Matrix,
  type Orientation,
  type Point,
  panned,
  pinched,
  placement,
  type Size,
  scaleOf,
  toPicture,
  toView,
  WHOLE,
  ZOOM_STEP,
  zoomedAt,
} from "./geometry";
import { ARROWS, type ScreenSize, watchSize } from "./onScreen";
import { type Hand, STILL, useHand } from "./useHand";

/** Two points are set with it. The words are for who doesn't see them. */
export type Tool = {
  begins: string;
  ends: string;
  /** The nearest point that may be set. */
  hold: (point: Point) => Point;
  /** What lies between the two. */
  between: (one: Point, other: Point) => string;
  /** With both set. Without it they stay, and the next click begins anew. */
  done?: (one: Point, other: Point) => void;
};

/** What the page does for a picture. Places are those of the window, in CSS pixels. */
export type PictureActs = {
  /** A right click that isn't a drag, the menu key, or a finger that rests. */
  onMenu?: ((at: Point) => void) | undefined;
  /** A double click, while no tool is in use. */
  onOpen?: (() => void) | undefined;
  /** Where the pointer is while it does nothing, in pixels of the picture and in the window. Null: no more. */
  onPoint?: OnPoint | undefined;
};
export type OnPoint = (at: (Point & { clientX: number; clientY: number }) | null) => void;

/** In pixels of the picture. */
type Marks = { points: Point[]; cursor: Point };

export function useStage<E extends HTMLElement, Name extends string>(
  stage: RefObject<E | null>,
  size: Size,
  lie: Orientation,
  tools: Record<Name, Tool>,
  /** Dragging with the right button: how far from where it began, in CSS pixels. */
  onRight?: (is: "begun" | "moving" | "done", x: number, y: number) => void,
  { onMenu, onOpen, onPoint }: PictureActs = {},
  /** A tool of the page's own, in place of those here. */
  hand?: Hand,
) {
  const [view, setView] = useState<ScreenSize>({ width: 0, height: 0, ratio: 1 });
  const [look, setLook] = useState<Look>(WHOLE);
  const [said, say] = useState("");
  const [chosen, setChosen] = useState<Name | null>(null);
  const tool = chosen && tools[chosen];
  const [marks, setMarks] = useState<Marks | null>(null);

  // Turned or cropped anew, it shows whole, as in the Windows app (ControlImageDisplay.cs, SetZoomSliderToFit). Flipped, it stays in place.
  const shape = JSON.stringify([lie.turn, lie.crop]);
  const [before, setBefore] = useState({ shape, flipped: lie.flipped });
  if (before.shape !== shape || before.flipped !== lie.flipped) {
    setBefore({ shape, flipped: lie.flipped });
    if (before.flipped === lie.flipped) setLook(WHOLE);
    say(lieWords(lie).join(", ") || "As it was taken: not turned, not flipped, not cropped");
  }
  // The points are pixels of the picture, and another picture may have another number of them.
  const [markedSize, setMarkedSize] = useState(size);
  if (markedSize.width !== size.width || markedSize.height !== size.height) {
    setMarkedSize(size);
    setMarks((old) => old && { ...old, points: [] });
  }

  const hasSize = view.width > 0 && view.height > 0;
  const space = hasSize ? view : size;
  const matrix = placement(space, size, lie, look);

  useEffect(() => (stage.current ? watchSize(stage.current, setView) : undefined), [stage]);

  const zoomBy = (factor: number, at: Point = { x: view.width / 2, y: view.height / 2 }) => {
    if (!hasSize) return;
    const next = zoomedAt(view, size, lie, look, factor, at);
    setLook(next);
    say(`Zoom ${Math.round(100 * scaleOf(view, size, lie, next))}%`);
  };
  const showWhole = () => {
    setLook(WHOLE);
    say("The whole image");
  };
  const panBy = (x: number, y: number) =>
    setLook(panned(view, size, lie, { ...look, panX: look.panX + x, panY: look.panY + y }));

  /** A place of a mouse, pen or finger in pixels of the screen. */
  function pointIn(event: { clientX: number; clientY: number }): Point {
    const box = stage.current?.getBoundingClientRect();
    return { x: (event.clientX - (box?.left ?? 0)) * view.ratio, y: (event.clientY - (box?.top ?? 0)) * view.ratio };
  }

  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheel.current = (event) => zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, pointIn(event));
  });
  useEffect(() => {
    const element = stage.current;
    // React listens to the wheel passively, and then the page would scroll along.
    const listen = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY !== 0) wheel.current(event);
    };
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, [stage]);

  // --- Setting two points
  function begin(name: Name) {
    const middle = toPicture(matrix, { x: space.width / 2, y: space.height / 2 });
    setChosen(name);
    setMarks({ points: [], cursor: tools[name].hold(middle) });
    say(tools[name].begins);
    stage.current?.focus();
  }
  function end(words = tool?.ends ?? "") {
    setChosen(null);
    setMarks(null);
    say(words);
  }
  function setPoint(to: Point) {
    if (!tool) return;
    const first = marks?.points.length === 1 ? marks.points[0] : undefined;
    setMarks({ points: first ? [first, to] : [to], cursor: to });
    say(first ? tool.between(first, to) : "First point set");
    if (first) tool.done?.(first, to);
  }
  function moveCursor(x: number, y: number) {
    if (!tool || !marks) return;
    // The arrows go where they point on the screen, however the picture is turned.
    const origin = toPicture(matrix, { x: 0, y: 0 });
    const step = toPicture(matrix, { x: x * matrix.scale, y: y * matrix.scale });
    const cursor = tool.hold({ x: marks.cursor.x + step.x - origin.x, y: marks.cursor.y + step.y - origin.y });
    setMarks({ ...marks, cursor });
    const first = marks.points.length === 1 ? marks.points[0] : undefined;
    say(
      first
        ? tool.between(first, cursor)
        : `${Math.round(cursor.x)} from the left, ${Math.round(cursor.y)} from the top`,
    );
  }

  const held = useHand(hand, size, matrix.scale / view.ratio, stage);
  const hasHand = hand !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as the page takes up its tool
  useEffect(() => {
    if (hasHand && chosen) end("");
  }, [hasHand]);

  // --- Mouse, pen, fingers
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{ clientX: number; clientY: number; button: number; moved: boolean } | null>(null);
  const markAt = (at: Point) => tool?.hold(toPicture(matrix, at)) ?? at;
  function onPointerDown(event: PointerEvent<E>) {
    const at = pointIn(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    onPoint?.(null);
    pointers.current.set(event.pointerId, at);
    // A second finger makes it a zoom, never the end of a line.
    if (pointers.current.size > 1) {
      if (drag.current) drag.current.button = 1;
      held.cancel();
      return;
    }
    drag.current = { clientX: event.clientX, clientY: event.clientY, button: event.button, moved: false };
    if (event.button === 2) onRight?.("begun", 0, 0);
    if (marks && event.button === 0 && marks.points.length !== 1) setPoint(markAt(at));
    if (event.button === 0) held.down(event, toPicture(matrix, at));
  }
  function onPointerMove(event: PointerEvent<E>) {
    const at = pointIn(event);
    const last = pointers.current.get(event.pointerId);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (last) pointers.current.set(event.pointerId, at);
    if (last && other) {
      setLook(pinched(view, size, lie, look, last, at, other));
      return;
    }
    if (marks && drag.current?.button !== 2) setMarks({ ...marks, cursor: markAt(at) });
    const now = drag.current;
    if (!now || now.button === 0) held.move(event, toPicture(matrix, at));
    if (!now && !hand && !tool) onPoint?.({ ...toPicture(matrix, at), clientX: event.clientX, clientY: event.clientY });
    if (!last || !now) return;
    const x = event.clientX - now.clientX;
    const y = event.clientY - now.clientY;
    if (!now.moved && Math.abs(x) <= STILL && Math.abs(y) <= STILL) return;
    now.moved = true;
    if (now.button === 2) onRight?.("moving", x, y);
    else if (!marks && !(hand && now.button === 0)) panBy(at.x - last.x, at.y - last.y);
  }
  function onPointerUp(event: PointerEvent<E>) {
    pointers.current.delete(event.pointerId);
    const now = drag.current;
    if (!now || pointers.current.size > 0) return;
    drag.current = null;
    if (now.button === 2 && now.moved) onRight?.("done", event.clientX - now.clientX, event.clientY - now.clientY);
    else if (now.button === 2 && event.type === "pointerup") openMenu(event.clientX, event.clientY);
    if (now.button === 0) held.up(event, toPicture(matrix, pointIn(event)));
    // Drawn in one go, or with one click for each point.
    const first = marks?.points.length === 1 ? marks.points[0] : undefined;
    if (now.button === 0 && first) {
      const to = markAt(pointIn(event));
      if (Math.hypot(to.x - first.x, to.y - first.y) * matrix.scale > STILL) setPoint(to);
    }
  }

  /** A moment later: in Windows the browser's own menu is asked for right after the button is let go, and that must still meet the picture. */
  const openMenu = (x: number, y: number) => void (onMenu && setTimeout(() => onMenu({ x, y })));
  /** "Save image as" would put the picture on this computer's disk, and nobody would know. */
  function onContextMenu(event: MouseEvent<E>) {
    event.preventDefault();
    // On some computers it comes as the button goes down, and then it isn't known yet whether somebody drags.
    const isTouch = (event.nativeEvent as Partial<globalThis.PointerEvent>).pointerType === "touch";
    if (event.button === 2 && !isTouch) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    openMenu(event.clientX || left, event.clientY || top);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const arrow = ARROWS[event.key];
    const middle = toPicture(matrix, { x: space.width / 2, y: space.height / 2 });
    const words = held.key(event, middle, (by) => {
      // The arrows go where they point on the screen, as above.
      const origin = toPicture(matrix, { x: 0, y: 0 });
      const step = toPicture(matrix, { x: by.x * matrix.scale, y: by.y * matrix.scale });
      return { x: step.x - origin.x, y: step.y - origin.y };
    });
    if (words !== null) say(words);
    else if (marks && arrow) moveCursor(arrow.x * (event.shiftKey ? 10 : 1), arrow.y * (event.shiftKey ? 10 : 1));
    else if (marks && (event.key === "Enter" || event.key === " ")) setPoint(marks.cursor);
    else if (marks && event.key === "Escape") end();
    // Left and Right alone belong to the page: in the Windows app they go to the next image of a mount.
    else if (arrow && event.shiftKey) panBy(-arrow.x * (view.width / 10), -arrow.y * (view.height / 10));
    else if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
    else if (event.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (event.key === "Home") showWhole();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const inCss = (point: Point): Point => {
    const { x, y } = toView(matrix, point);
    return { x: x / view.ratio, y: y / view.ratio };
  };
  const first = marks?.points[0];
  const second = marks?.points[1] ?? (first && marks?.cursor);
  return {
    view,
    hasSize,
    matrix,
    clip: clipOf(matrix, size, lie),
    percent: Math.round(100 * matrix.scale),
    zoomBy,
    showWhole,
    said,
    say,
    /** The tool in use. */
    tool: chosen,
    begin,
    end,
    /** The points go, and the tool stays. */
    clear: () => setMarks((old) => old && { ...old, points: [] }),
    /** `second` is where the pointer is, until it is set. */
    marks: marks && hasSize ? { first, second, cursor: marks.cursor } : null,
    /** Where the keys have gone with the page's tool. */
    cross: hasSize ? held.cross : null,
    /** From the picture to CSS pixels of the view. */
    inCss,
    events: {
      onKeyDown,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onPointerLeave: () => onPoint?.(null),
      onContextMenu,
      onDoubleClick: () => void (tool === null && !hand && onOpen?.()),
    },
  };
}
/** What a part needs that stands beside the picture. */
export type Zoom = Pick<ReturnType<typeof useStage>, "percent" | "zoomBy" | "showWhole"> & {
  matrix: Pick<Matrix, "scale">;
};
