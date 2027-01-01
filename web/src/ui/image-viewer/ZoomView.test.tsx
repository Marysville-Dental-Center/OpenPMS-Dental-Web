// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../testing";
import type { Orientation } from "./geometry";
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
  show();
});
const size = { width: 800, height: 400 };
const turning = { onTurn: vi.fn(), onCrop: vi.fn() };
const acts = { onMenu: vi.fn(), onOpen: vi.fn() };
const show = (lie: Orientation = { turn: 0, flipped: false }) => {
  cleanup();
  return render(
    <ZoomView size={size} lie={lie} label="Smile, front" turning={turning} acts={acts}>
      <rect data-testid="content" />
    </ZoomView>,
  );
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const stage = () => screen.getByRole("application", { name: "Smile, front" });
const placed = () => {
  const space = screen.getByTestId("content").parentElement;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = (space?.getAttribute("transform") ?? "")
    .replace(/[a-z()]/g, "")
    .split(" ")
    .map(Number);
  return [e, f, a * size.width + c * size.height, b * size.width + d * size.height].map((length) => length + 0);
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

test("turned and cropped as it is stored, with the crop in the middle", () => {
  const { container } = show({ turn: 180, flipped: false, crop: { x: 100, y: 0, width: 200, height: 150 } });
  // Twice as large as it was taken, the crop's center in the middle: 300 from the left of the turned picture's 800 is its left edge.
  expect(placed()).toEqual([200 + 300 * 2, 150 + 200 * 2, -1600, -800]);
  const clip = container.querySelector("clipPath rect");
  expect(["x", "y", "width", "height"].map((name) => clip?.getAttribute(name))).toEqual(["0", "0", "400", "300"]);
  expect(screen.getByText(/turned 180° clockwise · cropped to 200 × 150/)).toBeTruthy();
});

test("cropped with the mouse, and the rectangle stays until the page has answered", async () => {
  let answer: (isDone: boolean) => void = () => {};
  turning.onCrop.mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  stage().setPointerCapture = () => {};
  press("Crop");
  const mouse = (clientX: number, clientY: number) => ({ pointerId: 1, button: 0, clientX, clientY });
  const draw = () => {
    fireEvent.pointerDown(stage(), mouse(50, 100));
    fireEvent.pointerMove(stage(), mouse(150, 200));
    fireEvent.pointerUp(stage(), mouse(150, 200));
  };
  draw();
  // Half as large on the screen as it was taken, with 50 of the view above it.
  expect(turning.onCrop).toHaveBeenLastCalledWith({ x: -300, y: -100 }, { x: -100, y: 100 });
  const isPressed = () => screen.getByRole("button", { name: "Crop" }).getAttribute("aria-pressed");
  const drawn = () => stage().parentElement?.querySelectorAll("rect[height='100']").length;
  expect(drawn()).toBe(2);
  await act(async () => answer(false));
  expect([isPressed(), drawn()]).toEqual(["true", 0]);
  draw();
  await act(async () => answer(true));
  expect([isPressed(), drawn()]).toEqual(["false", 0]);
});

test("a right click asks for the menu once the button is let go, and dragging with it doesn't", async () => {
  stage().setPointerCapture = () => {};
  const soon = () => new Promise((done) => setTimeout(done, 5));
  const right = (x: number, y: number) => ({ pointerId: 1, button: 2, clientX: x, clientY: y });
  fireEvent.pointerDown(stage(), right(100, 100));
  // On some computers it comes now, and the browser's own menu never opens.
  expect(fireEvent.contextMenu(stage(), right(100, 100))).toBe(false);
  await soon();
  expect(acts.onMenu).not.toHaveBeenCalled();
  fireEvent.pointerUp(stage(), right(101, 100));
  await soon();
  expect(acts.onMenu.mock.calls).toEqual([[{ x: 101, y: 100 }]]);
  fireEvent.pointerDown(stage(), right(100, 100));
  fireEvent.pointerMove(stage(), right(140, 100));
  fireEvent.pointerUp(stage(), right(140, 100));
  await soon();
  expect(acts.onMenu).toHaveBeenCalledTimes(1);
  // The menu key
  fireEvent.contextMenu(stage(), { button: -1, clientX: 200, clientY: 150 });
  await soon();
  expect(acts.onMenu).toHaveBeenLastCalledWith({ x: 200, y: 150 });
});

test("a double click opens it, but not while somebody crops", () => {
  fireEvent.doubleClick(stage());
  expect(acts.onOpen).toHaveBeenCalledTimes(1);
  press("Crop");
  fireEvent.doubleClick(stage());
  expect(acts.onOpen).toHaveBeenCalledTimes(1);
});
