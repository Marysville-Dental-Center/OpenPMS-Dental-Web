// SPDX-License-Identifier: AGPL-3.0-or-later
// Planned appointments, through the page, against a made-up server.
import { fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { usePins } from "../../../app/pins";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, makeLists, PatNum, procedure } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { movedTo, type Planned, pinQuestion, plannedLines, toPlan, whyNotPin } from "./planned";

giveSizes();

const grants = (...all: string[]) => all.map((PermType) => ({ PermType }) as Partial<Schemas["AuthPermission"]>);
const plan = (AptNum: number, ProcDescript: string, more: Partial<Planned> = {}): Planned => ({
  AptNum,
  ItemOrder: AptNum,
  Pattern: "XXXX",
  Note: "",
  ProcDescript,
  Procs: [{ ProcNum: 900 + AptNum, ProcStatus: "TP" }],
  ...more,
});
const over = plan(2, "second", { Procs: [{ ProcNum: 902, ProcStatus: "C" }] });
const PlannedAppts = [plan(1, "first", { Note: "Laboratory first" }), over, plan(3, "third"), plan(4, "fourth")];
const crown = procedure(codes.crown, "TP", { ToothNum: "14", Priority: 402 }, { ObjectNum: 12 });
const filling = procedure(codes.filling, "TP", { ToothNum: "3", Surf: "MO", Priority: 401 }, { ObjectNum: 13 });
const taken = procedure(codes.cleaning, "TP", { PlannedAptNum: 1 }, { ObjectNum: 14 });
const done = procedure(codes.watch, "C", { ToothNum: "9" }, { ObjectNum: 15 });

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = grants("AppointmentCreate", "AppointmentDelete");
  server.chart = makeChart({ PlannedAppts, ProgressNotes: [crown, filling, taken, done] });
});
afterEach(closeChart);

const list = () => screen.getByRole("grid", { name: "Planned Appointments" });
const mark = (text: string) =>
  fireEvent.pointerDown(within(list()).getByText(text), { pointerType: "mouse", button: 0 });
const press = (name: string, place: HTMLElement = screen.getByRole("region", { name: "Enter and plan" })) =>
  fireEvent.click(within(place).getByRole("button", { name }));
const open = async () => {
  await openChart(server);
  fireEvent.click(screen.getByRole("radio", { name: "Planned Appts 3" }));
};
const saved = () => server.saves.map(({ path, body }) => ({ path, body }));

describe("the tab", () => {
  test("shows note and scheduling below the row", async () => {
    await open();
    expect(list().textContent).toContain("Laboratory first");
    expect(list().textContent).not.toContain("second");
    await expectNoAxeFaults();
  });

  test("Down goes behind the next one that shows, and what is hidden keeps its place between them", async () => {
    await open();
    mark("first");
    press("Down");
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toEqual({
      path: "/appointments/Planned/Reorder",
      body: { PatNum, AptNums: [2, 3, 1, 4] },
    });
  });

  test("Delete asks, and deletes the marked ones as the Chart does", async () => {
    server.answer("POST /appointments/Remove", { body: { AptNums: [3], ProcNumsCompleted: [] } });
    await open();
    mark("third");
    press("Delete");
    press("Delete", await screen.findByRole("dialog"));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]?.body).toEqual({ AptNums: [3], Source: "Chart" });
  });

  test("Pinboard goes to the appointment book with the marked ones, and is asked about one that has its time", async () => {
    const Scheduled = { AptNum: 77, AptStatus: "Scheduled" as const, AptDateTime: "2027-02-01T09:00:00" };
    server.chart = makeChart({ PlannedAppts: [plan(1, "first"), plan(3, "third", { Scheduled })] });
    await openChart(server);
    fireEvent.click(screen.getByRole("radio", { name: "Planned Appts 2" }));
    mark("third");
    expect(
      screen.getByRole("button", { name: "Pinboard" }).getAttribute("aria-disabled") ??
        (screen.getByRole("button", { name: "Pinboard" }) as HTMLButtonElement).disabled,
    ).toBeTruthy();
    mark("first");
    press("Pinboard");
    await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
    expect(renderHook(() => usePins()).result.current).toEqual([1]);
  });

  test("Done deletes all after a question, and nothing with No", async () => {
    server.answer("POST /appointments/Planned/Done", { body: { AptNums: [1, 2, 3, 4] } });
    await open();
    fireEvent.click(screen.getByLabelText("Done"));
    press("Cancel", await screen.findByRole("dialog"));
    expect(server.saves).toEqual([]);
    fireEvent.click(screen.getByLabelText("Done"));
    press("Delete them", await screen.findByRole("dialog"));
    await waitFor(() => expect(saved()[0]?.body).toEqual({ PatNum, IsDone: true }));
  });

  test("a new one begins with what is marked in the progress notes", async () => {
    server.answer("POST /appointments/Planned", { body: { AptNum: 9 } });
    await open();
    const notes = screen.getByRole("treegrid", { name: "Progress Notes" });
    fireEvent.pointerDown(within(notes).getByText("Treatment 2"), { pointerType: "mouse", button: 0 });
    press("Add");
    const panel = await screen.findByRole("complementary", { name: "New planned appointment" });
    await expectNoAxeFaults();
    const boxes = within(panel).getAllByRole("checkbox") as HTMLInputElement[];
    // The first priority first; not what is done or planned already.
    expect(boxes.map((one) => one.checked)).toEqual([false, true]);
    fireEvent.click(boxes[0] as HTMLElement);
    fireEvent.change(within(panel).getByLabelText("Note"), { target: { value: "Both at once" } });
    press("Cancel", panel);
    press("Stay", await screen.findByRole("dialog"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    press("Plan 2 procedures", panel);
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toEqual({
      path: "/appointments/Planned",
      body: { PatNum, ProcNums: [13, 12], Note: "Both at once" },
    });
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  });

  test("without the permission the buttons say so", async () => {
    server.permissions = grants();
    await open();
    mark("first");
    press("Delete");
    press("Add");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

test("one goes to the place of another", () => {
  expect(movedTo(PlannedAppts, 4, 3)).toEqual([1, 2, 4, 3]);
  expect(movedTo(PlannedAppts, 4, 1)).toEqual([4, 1, 2, 3]);
  expect(movedTo(PlannedAppts, 7, 1)).toEqual([1, 2, 3, 4]);
  expect(toPlan([], makeLists())).toEqual([]);
});

describe("what may go to the pinboard", () => {
  const withStatus = (AptNum: number, AptStatus: "Complete" | "Scheduled" | "Broken") =>
    plan(AptNum, "x", { Scheduled: { AptNum: 70 + AptNum, AptStatus, AptDateTime: "2027-02-01T09:00:00" } });
  const lines = (...all: readonly Planned[]) => plannedLines(all, true, makeLists(), "2027-01-12");

  test("nobody's who can't come, and none with something completed", () => {
    expect(whyNotPin([], "Patient")).toBe("Mark one first.");
    expect(whyNotPin(lines(plan(1, "first")), "Deceased")).toBe(
      "Appointments cannot be scheduled for deceased patients.",
    );
    expect(whyNotPin(lines(plan(1, "first"), over), "Patient")).toContain("Completed procedures are attached");
    expect(whyNotPin(lines(plan(1, "first")), "Patient")).toBeUndefined();
  });

  test("it is asked about those that would be moved from their time, not about broken ones", () => {
    expect(pinQuestion(lines(plan(1, "first"), withStatus(2, "Broken")))).toBeNull();
    expect(pinQuestion(lines(withStatus(2, "Complete"), withStatus(3, "Scheduled")))).toBe(
      "You are about to move appointments: one already completed, one already on the schedule. Continue?",
    );
  });
});
