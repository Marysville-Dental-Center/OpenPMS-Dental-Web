// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../testing";
import { ZoomView } from "./ZoomView";

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  // The browser tells a size at once; this one tells it without the exact number.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private tell: (entries: object[]) => void) {}
      observe() {
        this.tell([{}]);
      }
      disconnect() {}
    },
  );
  render(
    <ZoomView size={{ width: 800, height: 400 }} label="Smile, front">
      <rect data-testid="content" />
    </ZoomView>,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const stage = () => screen.getByRole("application", { name: "Smile, front" });
const placed = () => {
  const space = screen.getByTestId("content").parentElement;
  return ["x", "y", "width", "height"].map((name) => Number(space?.getAttribute(name)));
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const point = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY });

test("whole at first, and back to whole", async () => {
  expect(placed()).toEqual([0, 50, 400, 200]);
  await expectNoAxeFaults();
  press("100%");
  expect(placed()).toEqual([-200, -50, 800, 400]);
  expect(screen.getByText(/zoom 100%/)).toBeTruthy();
  fireEvent.keyDown(stage(), { key: "Home" });
  expect(placed()).toEqual([0, 50, 400, 200]);
});

test("the wheel leaves in place what is below the pointer", () => {
  // The pretended browser's own event of the wheel has no place.
  const turn = new MouseEvent("wheel", { clientX: 100, clientY: 150, cancelable: true });
  fireEvent(stage(), Object.assign(turn, { deltaY: -1 }));
  const [x = 0, , width = 0] = placed();
  expect(width).toBeCloseTo(480);
  // A quarter of the way across the picture before, and now.
  expect((100 - x) / width).toBeCloseTo(0.25);
});

test("moved by dragging and with Shift, and pulled apart with two fingers", () => {
  stage().setPointerCapture = () => {};
  fireEvent.pointerDown(stage(), point(1, 100, 100));
  fireEvent.pointerMove(stage(), point(1, 130, 90));
  expect(placed()).toEqual([30, 40, 400, 200]);
  fireEvent.pointerDown(stage(), point(2, 230, 90));
  fireEvent.pointerMove(stage(), point(2, 330, 90));
  expect(placed()[2]).toBeCloseTo(800);
  fireEvent.pointerUp(stage(), point(1, 130, 90));
  fireEvent.pointerUp(stage(), point(2, 330, 90));
  const before = placed();
  fireEvent.pointerMove(stage(), point(2, 10, 10));
  expect(placed()).toEqual(before);
  fireEvent.keyDown(stage(), { key: "ArrowLeft", shiftKey: true });
  expect(placed()[0]).toBe((before[0] ?? 0) + 40);
});

test("Left and Right alone are left to the page, and nothing is saved from the browser's own menu", () => {
  const heard = vi.fn();
  addEventListener("keydown", heard);
  fireEvent.keyDown(stage(), { key: "ArrowRight" });
  fireEvent.keyDown(stage(), { key: "+" });
  removeEventListener("keydown", heard);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(fireEvent.contextMenu(stage())).toBe(false);
});
