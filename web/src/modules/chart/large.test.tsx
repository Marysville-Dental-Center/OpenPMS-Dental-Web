// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth through time, the large tooth chart within the page, and where the buttons of the head lead.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Schemas } from "../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { linesOnTeeth } from "./OnTeeth";
import { codes, linesOf, makeChart, PatNum, procedure, today } from "./testing";
import { closeChart, openChart, TestServer } from "./testServer";
import { happenedOn, paceOf, stepAfter } from "./time";

giveSizes();

const filling = procedure(
  codes.filling,
  "C",
  { ToothNum: "3", Surf: "MO", DateTP: "2026-03-02", DateEntryC: "2026-05-04" },
  { Date: "2026-05-04" },
);
const crown = procedure(codes.crown, "TP", { ToothNum: "14", DateTP: "2026-05-04", DateEntryC: "2026-05-04" });
const denture = procedure(codes.denture, "EO", { ToothRange: "2,3,4", DateTP: "2020-01-01", DateEntryC: "2020-01-01" });
const gone = procedure(codes.crown, "D", { ToothNum: "3" });
const lines = linesOf([denture, filling, crown, gone]);

describe("through time", () => {
  test("what happened on a day, said once and in one order", () => {
    expect(happenedOn(lines, "2026-05-04")).toBe("Planned: 14 Treatment 2. Completed: 3 MO Filling");
    expect(happenedOn(lines, "2026-03-02")).toBe("Planned: 3 MO Filling");
    expect(happenedOn(lines, "2020-01-01")).toContain("Existing, other provider: ");
    expect(happenedOn(lines, "2021-01-01")).toBe("");
  });

  test("few days go slowly and many quickly, and it ends with the last", () => {
    expect([paceOf(3), paceOf(24), paceOf(400)]).toEqual([1000, 500, 250]);
    expect([stepAfter(0, 3), stepAfter(2, 3)]).toEqual([1, null]);
  });
});

test("on a tooth is what names it, also in a range, the newest first and nothing that was deleted", () => {
  expect(linesOnTeeth(lines, ["3"]).map(({ row }) => row)).toEqual([filling, denture]);
  expect(linesOnTeeth(lines, [])).toEqual([]);
});

describe("on the page", () => {
  let server: TestServer;
  beforeEach(() => {
    server = new TestServer();
    server.permissions = [{ PermType: "RxCreate" } as Partial<Schemas["AuthPermission"]>];
    server.chart = makeChart({ ProgressNotes: [denture, filling, crown] });
  });
  afterEach(() => {
    vi.useRealTimers();
    closeChart();
  });
  const button = (name: string | RegExp) => screen.getByRole("button", { name });
  const openings = () => server.asked.filter(({ path }) => path === `/chartmodules/${PatNum}`);
  const slider = () => screen.getByRole("slider", { name: "The teeth as they were on" }) as HTMLInputElement;

  test("Large stays at the same address, so the patient isn't opened again, and the tools are beside it", async () => {
    await openChart(server);
    const field = screen.getByRole("searchbox", { name: "Search the progress notes" });
    fireEvent.change(field, { target: { value: "typed here" } });
    const before = openings().length;
    fireEvent.click(button("Large"));
    expect(location.pathname).toBe(`/patients/${PatNum}/chart`);
    expect(screen.queryByRole("treegrid", { name: "Progress Notes" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Draw" })).toBeTruthy();
    await expectNoAxeFaults();
    fireEvent.click(button(/^3\b|Tooth 3\b/));
    const card = await screen.findByRole("region", { name: "On tooth 3" });
    expect(within(card).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(button("Back to the Chart"));
    expect(openings()).toHaveLength(before);
    // What was typed below is still there.
    expect((screen.getByRole("searchbox", { name: "Search the progress notes" }) as HTMLInputElement).value).toBe(
      "typed here",
    );
  });

  test("Tongue side turns the large teeth and back, and a tool to draw with brings the normal view", async () => {
    await openChart(server);
    expect(screen.queryByRole("button", { name: "Tongue side" })).toBeNull();
    fireEvent.click(button("Large"));
    fireEvent.click(button("Tongue side"));
    fireEvent.click(button("Front side"));
    fireEvent.click(button("Tongue side"));
    fireEvent.click(button("Back to normal"));
    expect(screen.queryByRole("button", { name: "Back to normal" })).toBeNull();
    fireEvent.click(button("Tongue side"));
    await expectNoAxeFaults();
    fireEvent.click(screen.getByRole("radio", { name: "Draw" }));
    fireEvent.click(button("Pen"));
    await waitFor(() => expect(button("Tongue side").getAttribute("aria-disabled")).toBe("true"));
    fireEvent.click(button("Pointer"));
    expect(button("Tongue side").getAttribute("aria-disabled")).not.toBe("true");
  });

  test("Play begins with the first day and ends with today; a hand on the slider stops it", async () => {
    await openChart(server);
    expect(slider().getAttribute("aria-valuetext")).toBe("01/12/2027");
    vi.useFakeTimers();
    fireEvent.click(button(/^Play/));
    expect(slider().getAttribute("aria-valuetext")).toBe("01/01/2020");
    act(() => void vi.advanceTimersByTime(1000));
    expect(slider().getAttribute("aria-valuetext")).toBe("03/02/2026");
    expect(screen.getByText("Planned: 3 MO Filling")).toBeTruthy();
    fireEvent.change(slider(), { target: { value: "0" } });
    act(() => void vi.advanceTimersByTime(5000));
    expect(slider().getAttribute("aria-valuetext")).toBe("01/01/2020");
    fireEvent.click(button(/^Play/));
    for (let step = 0; step < 4; step++) act(() => void vi.advanceTimersByTime(1000));
    expect(slider().getAttribute("aria-valuetext")).toBe("01/12/2027");
    expect(button(/^Play/)).toBeTruthy();
    expect(today).toBe("2027-01-12");
  });

  test("New Rx says which permission it takes", async () => {
    server.permissions = [];
    await openChart(server);
    await waitFor(() => expect(button("New Rx").getAttribute("aria-disabled")).toBe("true"));
    fireEvent.click(button("New Rx"));
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
