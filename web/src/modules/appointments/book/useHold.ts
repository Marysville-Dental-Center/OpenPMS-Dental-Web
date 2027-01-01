// SPDX-License-Identifier: AGPL-3.0-or-later
// Taking hold of an appointment, by mouse or by key, or of a blockout by mouse, to move it or to make it longer or shorter. Only an outline moves; the appointment
// stays where it is until the API has said yes.
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Day } from "../../../ui/dates";
import { lengthWithin, startWithin } from "../move/rules";
import { type Appointment, type Block, lengthOf, minutesOf } from "./answers";

export type Kind = "move" | "length";

/** A blockout can stand in several operatories: it is taken in one of them. */
export type Grabbed = Appointment | { blockout: Block; operatory: number };
const isBlockout = (one: Grabbed) => "blockout" in one;
interface Place {
  day: Day;
  operatory: number;
  start: number;
  length: number;
}

export interface Held<Of extends Grabbed = Grabbed> extends Place {
  what: Of;
  kind: Kind;
  by: "mouse" | "key";
  /** It comes from the pinboard, and has no place yet or leaves its old one. */
  isPinned: boolean;
  /** It was let go: a question is open, or the save is on its way. */
  isWaiting: boolean;
}

interface Pressed {
  what: Grabbed;
  kind: Kind;
  x: number;
  y: number;
  /** How far below the upper edge it was taken. */
  grip: number;
  isHeld: boolean;
}

/** So far the mouse moves before it is more than a click, in pixels. */
const slack = 7;
/** So near an edge the book scrolls along. */
const edge = 32;

/** One column of the book. */
export interface Column {
  day: Day;
  operatory: number;
}

export interface HoldOptions {
  step: number;
  /** From left to right, those one may put something on. */
  columns: readonly Column[];
  /** Why this one may not be moved or changed. */
  whyNot: (what: Grabbed, kind: Kind, isPinned?: boolean) => string | null;
  onRefused: (why: string) => void;
  onDrop: (held: Held) => Promise<void>;
  /** It was let go over the pinboard. */
  onPin: (appointment: Appointment) => void;
}

export const dayOf = ({ AptDateTime }: Pick<Appointment, "AptDateTime">): Day => AptDateTime?.slice(0, 10) ?? "";

export const placeOf = (what: Grabbed): Place => {
  if (!("blockout" in what))
    return {
      day: dayOf(what),
      operatory: what.Op ?? 0,
      start: minutesOf(what.AptDateTime),
      length: lengthOf(what),
    };
  const { SchedDate, StartTime, StopTime } = what.blockout;
  const start = minutesOf(StartTime);
  return { day: SchedDate ?? "", operatory: what.operatory, start, length: minutesOf(StopTime) - start };
};
const isMoved = ({ what, isPinned, ...now }: Held): boolean => {
  const was = placeOf(what);
  return isPinned || (["day", "operatory", "start", "length"] as const).some((name) => now[name] !== was[name]);
};

const isSame = (one: Column) => (other: Column) => one.day === other.day && one.operatory === other.operatory;

export function useHold(options: HoldOptions) {
  const scroller = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  // `held` is changed by change() alone, at once: a key can come before the next picture is drawn.
  const now = useRef({ ...options, held });
  now.current = { ...options, held: now.current.held };
  const pressed = useRef<Pressed | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const frame = useRef(0);
  const wasDragged = useRef(false);

  const change = useCallback((next: Held | null) => {
    now.current.held = next;
    setHeld(next);
  }, []);
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    pressed.current = null;
  }, []);
  const cancel = useCallback(() => {
    stop();
    if (!now.current.held?.isWaiting) change(null);
  }, [change, stop]);

  const drop = useCallback(async () => {
    const { held: last, onDrop } = now.current;
    stop();
    if (!last || last.isWaiting) return;
    if (!isMoved(last)) {
      change(null);
      return;
    }
    change({ ...last, isWaiting: true });
    try {
      await onDrop(last);
    } finally {
      change(null);
    }
  }, [change, stop]);

  const take = useCallback(
    (what: Grabbed, kind: Kind, by: Held["by"]): Held => ({
      what,
      kind,
      ...placeOf(what),
      by,
      isPinned: false,
      isWaiting: false,
    }),
    [],
  );

  /** By key or from the menu: then the arrow keys move it. `steps` is how much longer it is from the start. */
  const begin = useCallback(
    (appointment: Appointment, kind: Kind, steps = 0) => {
      const { held: last, whyNot, onRefused, step } = now.current;
      if (last) return;
      const why = whyNot(appointment, kind);
      if (why) {
        onRefused(why);
        return;
      }
      scroller.current?.querySelector<HTMLElement>(`[data-appointment="${appointment.AptNum}"]`)?.focus();
      const next = take(appointment, kind, "key");
      change(steps === 0 ? next : { ...next, length: lengthWithin(next.length + steps * step, next.start, step) });
    },
    [change, take],
  );

  /** One from the pinboard, by key: it begins in the first operatory, where the book is looked at. */
  const beginPinned = useCallback(
    (appointment: Appointment) => {
      const { held: last, whyNot, onRefused, step, columns } = now.current;
      const [column] = columns;
      const why = whyNot(appointment, "move", true);
      if (last || !column) return;
      if (why) {
        onRefused(why);
        return;
      }
      const element = scroller.current;
      element?.focus();
      const shown = element?.scrollHeight ? (element.scrollTop / element.scrollHeight) * 24 * 60 : 0;
      const next = take(appointment, "move", "key");
      change({ ...next, ...column, start: startWithin(shown + 60, next.length, step), isPinned: true });
    },
    [change, take],
  );

  /** And by mouse: from here on the book follows the pointer, which has left the pinboard's card. */
  const dragPinned = useCallback(
    (event: PointerEvent, appointment: Appointment) => {
      const { held: last, whyNot, onRefused } = now.current;
      if (last || pressed.current) return;
      const why = whyNot(appointment, "move", true);
      if (why) {
        onRefused(why);
        return;
      }
      pressed.current = { what: appointment, kind: "move", x: event.clientX, y: event.clientY, grip: 0, isHeld: true };
      wasDragged.current = true;
      scroller.current?.setPointerCapture?.(event.pointerId);
      change({ ...take(appointment, "move", "mouse"), day: "", operatory: 0, isPinned: true });
    },
    [change, take],
  );

  /** Where the outline is for the place of the pointer. */
  const follow = useCallback(() => {
    const { held: last, step, columns: mayTake } = now.current;
    const from = pressed.current;
    if (!last || !from || !scroller.current) return;
    const columns = [...scroller.current.querySelectorAll<HTMLElement>("[data-operatory]")]
      .map((element) => ({
        operatory: Number(element.getAttribute("data-operatory")),
        day: element.getAttribute("data-day") ?? "",
        box: element.getBoundingClientRect(),
      }))
      .filter((one) => mayTake.some(isSame(one)));
    const { x, y } = pointer.current;
    const own = columns.find(isSame(last));
    const column =
      last.kind === "length"
        ? own
        : (columns.find(({ box }) => x >= box.left && x < box.right) ??
          own ??
          (last.isPinned ? undefined : columns[0]));
    if (!column || column.box.height === 0) return;
    const minutes = (height: number) => ((height - column.box.top) / column.box.height) * 24 * 60;
    const next =
      last.kind === "move"
        ? {
            ...last,
            day: column.day,
            operatory: column.operatory,
            start: startWithin(minutes(y - from.grip), last.length, step),
          }
        : {
            ...last,
            length: lengthWithin(
              Math.round(minutes(y) / step) * step - last.start,
              last.start,
              step,
              isBlockout(last.what) ? Number.POSITIVE_INFINITY : undefined,
            ),
          };
    if (!isSame(next)(last) || next.start !== last.start || next.length !== last.length) change(next);
  }, [change]);

  /** At an edge the book goes along as long as the pointer is there. */
  const scroll = useCallback(() => {
    frame.current = 0;
    const element = scroller.current;
    // What comes from the pinboard passes the edge on its way in: the book stands still until it is over it.
    if (!element || !pressed.current?.isHeld || now.current.held?.day === "") return;
    const box = element.getBoundingClientRect();
    const head = element.querySelector<HTMLElement>("[data-head]")?.offsetHeight ?? 0;
    const { x, y } = pointer.current;
    const beyond = (at: number, from: number, to: number) =>
      at < from + edge ? Math.max(at - from - edge, -edge) : at > to - edge ? Math.min(at - to + edge, edge) : 0;
    const down = beyond(y, box.top + head, box.bottom);
    const right = pressed.current.kind === "move" ? beyond(x, box.left, box.right) : 0;
    if (down === 0 && right === 0) return;
    element.scrollBy(right / 3, down / 3);
    follow();
    frame.current = requestAnimationFrame(scroll);
  }, [follow]);

  const handlers = useMemo(
    () => ({
      onPointerDown: (event: PointerEvent, what: Grabbed | undefined) => {
        // A finger scrolls. What it can do instead stands in docs/ui.md.
        if (event.button !== 0 || event.pointerType === "touch" || !what || now.current.held) return;
        const target = event.target as Element;
        const box = target.closest("[data-appointment],[data-blockout]")?.getBoundingClientRect();
        pressed.current = {
          what,
          kind: target.closest("[data-edge]") ? "length" : "move",
          x: event.clientX,
          y: event.clientY,
          grip: event.clientY - (box?.top ?? event.clientY),
          isHeld: false,
        };
      },
      onPointerMove: (event: PointerEvent) => {
        const from = pressed.current;
        if (!from) return;
        // The button was let go outside of the window.
        if (event.buttons === 0) {
          cancel();
          return;
        }
        pointer.current = { x: event.clientX, y: event.clientY };
        if (!from.isHeld) {
          const isFar =
            Math.abs(event.clientY - from.y) >= (from.kind === "length" ? 3 : slack) ||
            (from.kind === "move" && Math.abs(event.clientX - from.x) >= slack);
          if (!isFar) return;
          wasDragged.current = true;
          const why = now.current.whyNot(from.what, from.kind);
          if (why) {
            pressed.current = null;
            now.current.onRefused(why);
            return;
          }
          from.isHeld = true;
          scroller.current?.setPointerCapture?.(event.pointerId);
          change(take(from.what, from.kind, "mouse"));
        }
        follow();
        if (!frame.current) frame.current = requestAnimationFrame(scroll);
      },
      onPointerUp: () => {
        const isHeld = pressed.current?.isHeld;
        const last = now.current.held;
        pressed.current = null;
        const { x, y } = pointer.current;
        const isOverPins = document.elementFromPoint?.(x, y)?.closest("[data-pinboard]");
        if (isHeld && last && isOverPins) {
          cancel();
          if (last.kind === "move" && !last.isPinned && !("blockout" in last.what)) now.current.onPin(last.what);
        } else if (isHeld && last?.day === "")
          // It never came over the book.
          cancel();
        else if (isHeld) void drop();
        // The click that follows is none.
        setTimeout(() => {
          wasDragged.current = false;
        });
      },
      onPointerCancel: cancel,
    }),
    [cancel, change, drop, follow, scroll, take],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { held: last, step, columns } = now.current;
      if (!last || last.isWaiting || event.ctrlKey || event.altKey || event.metaKey) return;
      // Nothing else hears a key meanwhile: another day would pull the book away from under it.
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape" || event.key === "Tab") cancel();
      else if (last.by === "key" && event.key === "Enter") void drop();
      else if (last.by === "key") {
        const down = { ArrowDown: 1, "+": 1, ArrowUp: -1, "-": -1 }[event.key] ?? 0;
        const right = { ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0;
        if (down === 0 && right === 0) return;
        change(
          last.kind === "length"
            ? { ...last, length: lengthWithin(last.length + down * step, last.start, step) }
            : {
                ...last,
                start: down === 0 ? last.start : startWithin(last.start + down * step, last.length, step),
                ...columns[columns.findIndex(isSame(last)) + right],
              },
        );
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [cancel, change, drop]);

  useEffect(() => stop, [stop]);

  const isDragged = useCallback(() => wasDragged.current, []);
  return { held, scroller, begin, beginPinned, dragPinned, cancel, handlers, isDragged };
}
export type Hold = ReturnType<typeof useHold>;
