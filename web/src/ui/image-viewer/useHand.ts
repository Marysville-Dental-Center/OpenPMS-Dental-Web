// SPDX-License-Identifier: AGPL-3.0-or-later
// A tool of the page's own that works on the picture, with mouse, pen, finger or keys: what happens, and where in pixels of the picture.
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { between, type Point, type Size } from "./geometry";
import { ARROWS } from "./onScreen";

/** A place on the picture, never outside of it. */
export interface HandAt extends Point {
  /** So many points of the screen are one pixel of the picture. */
  zoom: number;
  isShift: boolean;
  /** It covers more than a pointer. */
  isFinger: boolean;
  /** Since the button went down it has gone farther than a click does. */
  hasMoved: boolean;
}
export interface Hand {
  /** Another one begins anew. */
  name: string;
  /** Where something is held: false when there is nothing to hold, and nothing at all when it is a mere click. */
  // biome-ignore lint/suspicious/noConfusingVoidType: most have nothing to say
  onDown: (at: HandAt) => boolean | void;
  /** Also while no button is down. */
  onMove?: (at: HandAt) => void;
  onUp?: (at: HandAt) => void;
  /** A second finger came: it is a zoom, and nothing was meant. */
  onCancel?: () => void;
  /** It drags something. With the keys, Enter takes hold of it, and Enter again lets go. */
  isHolding?: boolean;
  /** What one hears when Enter has taken hold. */
  held?: string;
  /** Something is typed for it, so the picture doesn't take the keys by itself. */
  isTyped?: boolean;
}

/** A button "Draw" above the picture. While Draw is open, what the page has for it stands in place of the other buttons: the picture needs the room. */
export interface DrawPart {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** It was open before, so its button gets the keys back. */
  wasOpen: boolean;
  /** Why nothing can be drawn here at all. */
  why?: string | undefined;
  /** Another button of the page, beside Draw. */
  beside?: ReactNode;
  /** The tool in use. */
  hand: Hand | undefined;
  /** `more`: buttons of the picture that are of use here too. `asked`: why one of them can't be used, once it was pressed. */
  bar: (more?: ReactNode, asked?: string) => ReactNode;
}

/** Movement that is still a click or a tap, in CSS pixels. */
export const STILL = 4;

/** `size`: of the picture. `zoom`: so many points of the screen are one pixel of it. `place`: what hears the keys. */
export function useHand(hand: Hand | undefined, size: Size, zoom: number, place: RefObject<HTMLElement | null>) {
  const press = useRef<{ x: number; y: number; hasMoved: boolean } | null>(null);
  /** By the keys, and whether they have moved it since. */
  const isHeld = useRef<{ hasMoved: boolean } | null>(null);
  /** Where the keys have gone. */
  const [cross, setCross] = useState<Point | null>(null);
  const name = hand?.name;
  // biome-ignore lint/correctness/useExhaustiveDependencies: with another tool it begins anew
  useEffect(() => {
    press.current = null;
    isHeld.current = null;
    setCross(null);
    if (hand && !hand.isTyped) place.current?.focus({ preventScroll: true });
  }, [name]);

  const at = (point: Point, event: { shiftKey: boolean; pointerType?: string }, hasMoved: boolean): HandAt => ({
    x: between(0, point.x, size.width),
    y: between(0, point.y, size.height),
    zoom,
    isShift: event.shiftKey,
    isFinger: event.pointerType === "touch",
    hasMoved,
  });
  const cancel = () => {
    if (press.current) hand?.onCancel?.();
    press.current = null;
  };
  return {
    cross,
    down(event: PointerEvent, point: Point) {
      if (!hand) return;
      press.current = { x: event.clientX, y: event.clientY, hasMoved: false };
      setCross(null);
      hand.onDown(at(point, event, false));
    },
    move(event: PointerEvent, point: Point) {
      const now = press.current;
      if (now && Math.hypot(event.clientX - now.x, event.clientY - now.y) > STILL) now.hasMoved = true;
      hand?.onMove?.(at(point, event, now?.hasMoved ?? false));
    },
    up(event: PointerEvent, point: Point) {
      const now = press.current;
      if (!now) return;
      press.current = null;
      if (event.type === "pointercancel") hand?.onCancel?.();
      else hand?.onUp?.(at(point, event, now.hasMoved));
    },
    cancel,
    /** `steps`: how far an arrow goes, in pixels of the picture. Answers what a person who doesn't see it should hear; nothing: no key of it. */
    key(event: KeyboardEvent, middle: Point, steps: (arrow: Point) => Point): string | null {
      if (!hand) return null;
      const arrow = ARROWS[event.key];
      const from = cross ?? middle;
      if (arrow) {
        const far = event.shiftKey ? 10 : 1;
        const by = steps({ x: arrow.x * far, y: arrow.y * far });
        const to = at({ x: from.x + by.x, y: from.y + by.y }, event, true);
        setCross({ x: to.x, y: to.y });
        if (isHeld.current) isHeld.current.hasMoved = true;
        hand.onMove?.(to);
        return `${Math.round(to.x)} from the left, ${Math.round(to.y)} from the top`;
      }
      if (event.key !== "Enter" && event.key !== " ") return null;
      setCross(from);
      if (isHeld.current) {
        const { hasMoved } = isHeld.current;
        isHeld.current = null;
        hand.onUp?.(at(from, event, hasMoved));
        return "Let go";
      }
      const isTaken = hand.onDown(at(from, event, false));
      if (hand.isHolding && isTaken !== undefined) {
        isHeld.current = isTaken ? { hasMoved: false } : null;
        if (!isTaken) return "Nothing to take hold of here";
        return hand.held ?? "Taken hold of. The arrow keys move it, Enter lets go.";
      }
      hand.onUp?.(at(from, event, false));
      return "";
    },
  };
}
