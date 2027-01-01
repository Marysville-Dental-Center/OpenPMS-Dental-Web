// SPDX-License-Identifier: AGPL-3.0-or-later
// The keys of whatever is on the screen, in one place, so that the page of keys (?) can list them and no two parts quarrel.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useIsCovered } from "./covered";

export interface KeyBinding {
  /** As it is written for people: "Ctrl+S", "F2", "Alt+1", "?", "T". */
  keys: string;
  /** What it does, for the list of keys. */
  does: string;
  run: () => void;
}

interface Layer {
  bindings: readonly KeyBinding[];
  /** Nothing below hears a key: a dialog waits for its answer. */
  isClosed: boolean;
}

let layers: readonly Layer[] = [];
const listeners = new Set<() => void>();

function change(next: readonly Layer[]) {
  if (next.length > 0 && layers.length === 0) document.addEventListener("keydown", onKeyDown);
  if (next.length === 0) document.removeEventListener("keydown", onKeyDown);
  layers = next;
  for (const listener of listeners) listener();
}

/** Keys without Ctrl or Alt count only when nobody is typing; the function keys always do. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.matches("textarea, select")) return true;
  return target instanceof HTMLInputElement && !["button", "checkbox", "radio"].includes(target.type);
}

export function keysOf(event: KeyboardEvent): string {
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key === "Escape" ? "Esc" : event.key;
  // "?" and "+" need Shift on most keyboards, so Shift counts only with letters, digits and named keys.
  const isShift = event.shiftKey && (key.length > 1 || /[A-Z0-9]/.test(key));
  const control = event.ctrlKey || event.metaKey;
  return `${control ? "Ctrl+" : ""}${event.altKey ? "Alt+" : ""}${isShift ? "Shift+" : ""}${key}`;
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  const pressed = keysOf(event);
  const isPlain =
    !event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key) && event.key !== "Escape";
  if (isPlain && isTyping(event.target)) return;
  for (const layer of layers.toReversed()) {
    const binding = layer.bindings.find((one) => one.keys === pressed);
    if (binding) {
      event.preventDefault();
      // A held key doesn't save ten times.
      if (!event.repeat || isPlain) binding.run();
      return;
    }
    if (layer.isClosed) return;
  }
}

/**
 * The keys of a part, as long as it is on the screen. What came last is asked first. `closed`: nothing below hears a key. `below`: the keys
 * of the frame, which any page may use for something else. In a panel below another one there are none.
 */
export function useKeys(bindings: readonly KeyBinding[], place?: "closed" | "below"): void {
  const isClosed = place === "closed";
  const isBelow = place === "below";
  const isOff = useIsCovered();
  const layer = useRef<Layer>({ bindings, isClosed });
  layer.current.bindings = bindings;
  layer.current.isClosed = isClosed;
  useEffect(() => {
    if (isOff) return;
    const own = layer.current;
    change(isBelow ? [own, ...layers] : [...layers, own]);
    return () => change(layers.filter((other) => other !== own));
  }, [isBelow, isOff]);
}

/** All keys that work now, the nearest first. */
export function useActiveKeys(): readonly KeyBinding[] {
  const now = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => layers,
  );
  const seen = new Set<string>();
  return now
    .toReversed()
    .flatMap((layer) => layer.bindings)
    .filter((binding) => !seen.has(binding.keys) && seen.add(binding.keys));
}
