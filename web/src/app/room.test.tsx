// SPDX-License-Identifier: AGPL-3.0-or-later
// The header gives way step by step until it fits, and no further.
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type Room, room, useMeasuredRoom } from "./room";

/** How wide the window is, and what the header needs at each step. */
let window_: number;
let needs: readonly number[];
let search: number;
let watchers: (() => void)[];
beforeEach(() => {
  [window_, needs, search, watchers] = [1280, [1400, 1250, 1100, 900, 800], 200, []];
  const give = (name: string, size: (element: HTMLElement) => number) =>
    vi.spyOn(HTMLElement.prototype, name as "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return size(this);
    });
  give("clientWidth", (element) => ("search" in element.dataset ? search : window_));
  give("scrollWidth", (element) => Math.max(window_, needs[Number(element.dataset.room)] ?? 0));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(run: () => void) {
        watchers.push(run);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Header({ atLeast = room.whole, again = "" }: { atLeast?: Room; again?: string }) {
  const top = useRef<HTMLElement>(null);
  const now = useMeasuredRoom(top, atLeast, again);
  return (
    <header ref={top} data-room={now}>
      <div data-search="" />
      <p>{`Step ${now}`}</p>
    </header>
  );
}
const changed = () => act(() => watchers.at(-1)?.());
const step = () => screen.getByText(/^Step/).textContent;

test("what gives way first goes first, and with more room it comes back", () => {
  render(<Header />);
  expect(step()).toBe("Step 1");
  for (const [width, is] of [
    [1180, 2],
    [1000, 3],
    [850, 4],
    // Nothing more can go.
    [700, 4],
    [1600, 0],
    [1180, 2],
    [1280, 1],
  ] as const) {
    window_ = width;
    changed();
    expect([width, step()]).toEqual([width, `Step ${is}`]);
  }
});

test("a longer name or another number in it is enough, and so is a search that nobody can read", () => {
  window_ = 1600;
  render(<Header />);
  expect(step()).toBe("Step 0");
  needs = [1700, 1650, 1500, 900, 900];
  changed();
  expect(step()).toBe("Step 2");
  cleanup();
  search = 100;
  render(<Header />);
  expect(step()).toBe("Step 4");
});

test("a narrow window begins further on", () => {
  window_ = 1600;
  render(<Header atLeast={room.little} />);
  expect(step()).toBe("Step 2");
});
