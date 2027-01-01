// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { DrawReport } from "./drawing";
import { loadModels } from "./loadModels";
import { normalLook } from "./look";
import { ToothChart } from "./ToothChart";
import { testModels } from "./testModels";
import type { ChartTool } from "./tools";
import { fillingsAndCanals, missingTeeth } from "./try/mouths";

vi.mock("./loadModels", () => ({ loadModels: vi.fn() }));

const nothing = () => {};

beforeEach(() => {
  vi.mocked(loadModels).mockResolvedValue(testModels);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function findNothingWrong(element: Element) {
  const { violations } = await axe.run(element, { rules: { region: { enabled: false } } });
  expect(violations.map((violation) => violation.id)).toEqual([]);
}

describe("where the browser can't draw", () => {
  test("says so, and says in words what the chart would show", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { container } = render(<ToothChart content={missingTeeth.content} selected={[]} onSelect={nothing} />);
    expect(screen.getByRole("status").textContent).toContain("WebGL2");
    expect(screen.getByText("Tooth 9: missing; implant (planned)")).toBeTruthy();
    await findNothingWrong(container);
  });
});

/** Stands for WebGL2 and the flat canvas: takes every call, and counts them. */
function fakeContext(calls: Map<string, number>): unknown {
  return new Proxy<Record<string, unknown>>(
    {},
    {
      get(target, name) {
        if (typeof name !== "string") return undefined;
        if (name in target) return target[name];
        if (/^[A-Z]/.test(name)) return 1;
        if (name === "canvas") return { width: 500, height: 375 };
        return () => {
          calls.set(name, (calls.get(name) ?? 0) + 1);
          if (name === "measureText") return { width: 10 };
          if (name === "getParameter") return 16384;
          if (name === "isContextLost") return false;
          if (name === "getExtension") return null;
          return {};
        };
      },
      set(target, name, value) {
        target[String(name)] = value;
        return true;
      },
    },
  );
}

describe("where it can", () => {
  const calls = new Map<string, number>();

  beforeEach(() => {
    calls.clear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => fakeContext(calls) as never);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(375);
    const box = { left: 0, top: 0, width: 500, height: 375 } as DOMRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box);
    HTMLElement.prototype.setPointerCapture = nothing;
  });

  test("the models go to the graphics card once, and a change draws only its tooth anew", async () => {
    const reports: DrawReport[] = [];
    const onDrawn = (report: DrawReport) => reports.push(report);
    const chart = (content: typeof fillingsAndCanals.content, selected: readonly "3"[] = []) => (
      <ToothChart content={content} selected={selected} onSelect={nothing} onDrawn={onDrawn} />
    );
    const { rerender } = render(chart(fillingsAndCanals.content));
    await act(async () => {});
    expect(reports.at(-1)?.rebuilt).toHaveLength(52);
    const draws = calls.get("drawElements") ?? 0;
    expect(draws).toBeGreaterThan(200);

    rerender(chart(fillingsAndCanals.content, ["3"]));
    expect(reports.at(-1)).toMatchObject({ rebuilt: [], hasDrawnTeeth: false });
    expect(calls.get("drawElements")).toBe(draws);

    const treatments = [...(fillingsAndCanals.content.treatments ?? [])].slice(1); // the first is on tooth 2
    rerender(chart({ ...fillingsAndCanals.content, treatments }));
    expect(reports.at(-1)).toMatchObject({ rebuilt: ["2"], hasDrawnTeeth: true });
    expect((calls.get("drawElements") ?? 0) - draws).toBeLessThan(draws / 4);
    // The models: two. The canals: one for each of the two pictures.
    expect(calls.get("bufferData")).toBe(4);
  });

  test("a click gives the tooth and its surface; moving on with the button pressed selects several", async () => {
    const onSelect = vi.fn();
    const onToothClick = vi.fn();
    const { container } = render(
      <ToothChart content={{}} selected={["5"]} onSelect={onSelect} onToothClick={onToothClick} />,
    );
    await act(async () => {});
    const picture = container.querySelector("canvas")?.parentElement;
    if (!picture) throw new Error("no picture");
    const scale = 500 / 130;
    const at = (x: number, y: number) => ({
      clientX: 250 + x * scale,
      clientY: 187.5 - y * scale,
      button: 0,
      pointerId: 1,
    });

    fireEvent.pointerDown(picture, at(-41.5, 15));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Tooth 3" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.pointerUp(picture, at(-41.5, 15));
    expect(onSelect).toHaveBeenLastCalledWith(["5", "3"]);
    expect(onToothClick).toHaveBeenLastCalledWith({ tooth: "3", surface: "O" });

    fireEvent.pointerDown(picture, at(-4.25, 20));
    fireEvent.pointerMove(picture, at(11.75, 20));
    fireEvent.pointerUp(picture, at(11.75, 20));
    expect(onSelect.mock.lastCall?.[0]).toEqual(["5", "8", "10", "9"]);
    expect(onToothClick).toHaveBeenCalledTimes(1);
  });

  test("everything works by keyboard", async () => {
    const onSelect = vi.fn();
    const onToothClick = vi.fn();
    const { container } = render(
      <ToothChart content={{}} selected={[]} onSelect={onSelect} onToothClick={onToothClick} />,
    );
    await act(async () => {});
    const first = screen.getByRole("button", { name: "Tooth 1" });
    expect(screen.getAllByRole("button").filter((button) => button.tabIndex === 0)).toEqual([first]);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tooth 32" }));
    fireEvent.keyDown(document.activeElement ?? first, { key: "ArrowRight" });
    const next = screen.getByRole("button", { name: "Tooth 31" });
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(onSelect).toHaveBeenLastCalledWith(["31"]);
    fireEvent.keyDown(next, { key: "o" });
    expect(onToothClick).toHaveBeenLastCalledWith({ tooth: "31", surface: "O" });
    fireEvent.keyDown(next, { key: "f" }); // a molar has no F
    expect(onToothClick).toHaveBeenCalledTimes(2);
    await findNothingWrong(container);
  });

  test("the words of a tooth come by resting the mouse, by a long press, and with the keyboard", async () => {
    vi.useFakeTimers();
    try {
      const onSelect = vi.fn();
      const { container } = render(<ToothChart content={missingTeeth.content} selected={[]} onSelect={onSelect} />);
      await act(async () => {});
      const picture = container.querySelector("canvas")?.parentElement;
      if (!picture) throw new Error("no picture");
      const scale = 500 / 130;
      const at = (x: number, y: number, pointerType: string) => ({
        clientX: 250 + x * scale,
        clientY: 187.5 - y * scale,
        button: 0,
        pointerId: 1,
        pointerType,
      });
      const words = "Tooth 3: missing; implant (done); crown (done)";
      const wait = (time: number) => act(() => vi.advanceTimersByTime(time));

      fireEvent.pointerMove(picture, at(-41.5, 13, "mouse"));
      wait(200);
      expect(screen.queryByText(words)).toBeNull();
      wait(300);
      expect(screen.getByText(words)).toBeTruthy();
      fireEvent.pointerLeave(picture, at(-41.5, 13, "mouse"));
      expect(screen.queryByText(words)).toBeNull();

      // A finger that stays asks, and selects nothing.
      fireEvent.pointerDown(picture, at(-41.5, 13, "touch"));
      wait(600);
      fireEvent.pointerUp(picture, at(-41.5, 13, "touch"));
      expect(screen.getByText(words)).toBeTruthy();
      expect(onSelect).not.toHaveBeenCalled();
      fireEvent.pointerDown(picture, at(-41.5, 13, "touch"));
      fireEvent.pointerUp(picture, at(-41.5, 13, "touch"));
      wait(600);
      expect(screen.queryByText(words)).toBeNull();
      expect(onSelect).toHaveBeenCalledWith(["3"]);

      act(() => screen.getByRole("button", { name: words }).focus());
      expect(screen.getByText(words)).toBeTruthy();
      vi.useRealTimers();
      await findNothingWrong(container);
    } finally {
      vi.useRealTimers();
    }
  });

  test("from the tongue a line says so, and that drawings are hidden where there are any", async () => {
    const chart = (content: typeof missingTeeth.content, isFromTongue: boolean) => (
      <ToothChart content={content} selected={[]} onSelect={nothing} look={{ ...normalLook, isFromTongue }} />
    );
    const { rerender } = render(chart(missingTeeth.content, true));
    await act(async () => {});
    expect(screen.getByRole("status").textContent).toBe("Seen from the tongue side");
    rerender(chart(fillingsAndCanals.content, true));
    expect(screen.getByRole("status").textContent).toBe("Seen from the tongue side. Drawings and text are hidden");
    rerender(chart(fillingsAndCanals.content, false));
    expect(screen.queryByRole("status")).toBeNull();
  });

  describe("tilting, turning and making larger", () => {
    const at = (x: number, y: number, more: object = {}) => ({ clientX: x, clientY: y, pointerId: 1, ...more });
    const open = async (more: { tool?: ChartTool } = {}) => {
      const onLook = vi.fn();
      const onSelect = vi.fn();
      const { container } = render(
        <ToothChart content={{}} selected={[]} onSelect={onSelect} onLook={onLook} {...more} />,
      );
      await act(async () => {});
      const picture = container.querySelector("canvas")?.parentElement;
      if (!picture) throw new Error("no picture");
      return { onLook, onSelect, picture };
    };

    test("the right button held and moved, and it chooses no tooth", async () => {
      const { onLook, onSelect, picture } = await open();
      fireEvent.pointerDown(picture, at(250, 100, { button: 2 }));
      fireEvent.pointerMove(picture, at(300, 25));
      expect(screen.getByRole("status").textContent).toBe("Seen from another angle");
      expect(onLook).not.toHaveBeenCalled();
      fireEvent.pointerUp(picture, at(300, 25, { button: 2 }));
      expect(onLook.mock.lastCall?.[0].tilt).toBeCloseTo(24);
      expect(onLook.mock.lastCall?.[0].turn).toBeCloseTo(16);
      expect(onSelect).not.toHaveBeenCalled();
    });

    test("two fingers: apart makes it larger, together tilts it, and neither chooses a tooth", async () => {
      const { onLook, onSelect, picture } = await open();
      const finger = (pointerId: number, x: number, y: number) => ({
        ...{ clientX: x, clientY: y, pointerId, button: 0, pointerType: "touch" },
      });
      const both = (from: readonly [number, number][], to: readonly [number, number][]) => {
        from.forEach(([x, y], id) => void fireEvent.pointerDown(picture, finger(id, x, y)));
        to.forEach(([x, y], id) => void fireEvent.pointerMove(picture, finger(id, x, y)));
        to.forEach(([x, y], id) => void fireEvent.pointerUp(picture, finger(id, x, y)));
        fireEvent.touchEnd(picture, { touches: [] });
      };
      both(
        [
          [200, 100],
          [300, 100],
        ],
        [
          [150, 100],
          [350, 100],
        ],
      );
      expect(onLook.mock.lastCall?.[0].zoom).toBeCloseTo(2);
      both(
        [
          [200, 100],
          [300, 100],
        ],
        [
          [200, 50],
          [300, 50],
        ],
      );
      expect(onLook.mock.lastCall?.[0]).toMatchObject({ zoom: 1 });
      expect(onLook.mock.lastCall?.[0].tilt).toBeGreaterThan(10);
      expect(onSelect).not.toHaveBeenCalled();
      // One finger chooses again.
      fireEvent.pointerDown(picture, finger(5, 250, 100));
      fireEvent.pointerUp(picture, finger(5, 250, 100));
      expect(onSelect).toHaveBeenCalledTimes(1);
    });

    test("the keyboard does the same, and with a tool nothing turns", async () => {
      const { onLook } = await open();
      const tooth = screen.getByRole("button", { name: "Tooth 30" });
      act(() => tooth.focus());
      fireEvent.keyDown(tooth, { key: "ArrowDown", shiftKey: true });
      expect(onLook.mock.lastCall?.[0]).toMatchObject({ tilt: 10, turn: 0 });
      fireEvent.keyDown(tooth, { key: "ArrowLeft", shiftKey: true });
      expect(onLook.mock.lastCall?.[0]).toMatchObject({ turn: -10 });
      fireEvent.keyDown(tooth, { key: "+" });
      expect(onLook.mock.lastCall?.[0].zoom).toBe(1.25);
      fireEvent.keyDown(tooth, { key: "0" });
      expect(onLook).toHaveBeenLastCalledWith(normalLook);
      cleanup();
      const other = await open({ tool: { kind: "pen", color: "#000000", onStroke: nothing } });
      fireEvent.pointerDown(other.picture, at(250, 100, { button: 2 }));
      fireEvent.pointerMove(other.picture, at(300, 25));
      fireEvent.pointerUp(other.picture, at(300, 25, { button: 2 }));
      fireEvent.keyDown(screen.getByRole("button", { name: "Tooth 30" }), { key: "+" });
      expect(other.onLook).not.toHaveBeenCalled();
    });
  });

  test("when the graphics card is taken away the words stand in, until the teeth are drawn again", async () => {
    const reports: DrawReport[] = [];
    const { container } = render(
      <ToothChart
        content={missingTeeth.content}
        selected={[]}
        onSelect={nothing}
        onDrawn={(report) => reports.push(report)}
      />,
    );
    await act(async () => {});
    // The first is the ground.
    const canvas = container.querySelectorAll("canvas")[1];
    if (!canvas) throw new Error("no canvas");
    const lost = new Event("webglcontextlost", { cancelable: true });
    act(() => void canvas.dispatchEvent(lost));
    expect(lost.defaultPrevented).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("graphics card");
    act(() => void canvas.dispatchEvent(new Event("webglcontextrestored")));
    expect(screen.queryByRole("status")).toBeNull();
    expect(reports.at(-1)).toMatchObject({ rebuilt: [], hasDrawnTeeth: true });
    expect(calls.get("bufferData")).toBe(4);
  });

  test("models that don't load can be asked for again", async () => {
    vi.mocked(loadModels).mockRejectedValueOnce(new Error("no answer"));
    render(<ToothChart content={missingTeeth.content} selected={[]} onSelect={nothing} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await act(async () => {});
    expect(screen.queryByRole("status")).toBeNull();
    expect(calls.get("drawElements")).toBeGreaterThan(50);
  });
});
