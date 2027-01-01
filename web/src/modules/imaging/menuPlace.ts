// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MouseEvent } from "react";
import type { Point } from "../../ui/image-viewer/geometry";

/**
 * The menu key or Shift+F10, and not a right click or a finger that rests. Chromium says "mouse" for it too, with a place in the middle of what
 * has the focus: only the button, -1 for none, tells it. Other browsers name no kind of pointer, or no place.
 */
export function isByKey({ button, clientX, clientY, nativeEvent }: MouseEvent): boolean {
  return button === -1 || (nativeEvent as Partial<PointerEvent>).pointerType === "" || (clientX === 0 && clientY === 0);
}

/** Where the menu of an element opens: at the pointer, or below the element. */
export function menuPlace(event: MouseEvent, element: Element): Point {
  if (!isByKey(event)) return { x: event.clientX, y: event.clientY };
  const { left, bottom } = element.getBoundingClientRect();
  return { x: left, y: bottom };
}
