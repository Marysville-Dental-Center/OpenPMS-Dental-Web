// SPDX-License-Identifier: AGPL-3.0-or-later
// The question for a planned appointment when one leaves the Chart.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Schemas } from "../../../api/types";
import { giveSizes } from "../../../ui/testing";
import { codes, makeChart, makeLists, PatNum, procedure, today } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { isCheckup, toPlanBeforeLeaving } from "./leaving";

giveSizes();

const categories = [
  { CovCatNum: 1, EbenefitCat: "RoutinePreventive" as const, IsHidden: false },
  { CovCatNum: 2, EbenefitCat: "Diagnostic" as const, IsHidden: true },
  { CovCatNum: 3, EbenefitCat: "Crowns" as const, IsHidden: false },
];
const spans = [
  { CovCatNum: 1, FromCode: "EX005", ToCode: "EX005" },
  { CovCatNum: 2, FromCode: "EX001", ToCode: "EX001" },
  { CovCatNum: 3, FromCode: "EX002", ToCode: "EX002" },
];
const crown = procedure(codes.crown, "TP", { ToothNum: "14", DateTP: today, Priority: 402 });
const filling = procedure(codes.filling, "TP", { ToothNum: "3", DateTP: "2026-05-04", Priority: 401 });
const cleaning = procedure(codes.cleaning, "TP", { DateTP: today });
const coming = { AptNum: 5, PatNum, AptStatus: "Scheduled" as const, AptDateTime: "2027-02-01T09:00:00" };

test("what belongs to the recall, by the categories that the practice shows", () => {
  expect(["EX005", "EX001", "EX002"].map((code) => isCheckup(code, categories, spans))).toEqual([true, false, false]);
});

describe("what it would be for", () => {
  const plan = (rows: readonly ReturnType<typeof procedure>[], appointments: readonly (typeof coming)[] = []) =>
    toPlanBeforeLeaving(
      { rows, appointments: appointments as unknown as Schemas["ChartModule"]["Appointments"], today },
      makeLists(),
      (code) => isCheckup(code, categories, spans),
    );
  const withApt = (more: object) => ({ ...crown, Procedure: { ...crown.Procedure, ...more } });

  test("the highest priority of all that is open, when anything was planned today", () => {
    expect(plan([crown, filling, cleaning])).toEqual([filling.ObjectNum]);
    expect(plan([crown])).toEqual([crown.ObjectNum]);
  });

  test("nothing when nothing was planned today, or only a checkup", () => {
    expect(plan([filling])).toEqual([]);
    expect(plan([cleaning])).toEqual([]);
  });

  test("nothing when a visit for such work is planned or coming", () => {
    expect(plan([crown, withApt({ PlannedAptNum: 9 })])).toEqual([]);
    expect(plan([crown, withApt({ AptNum: 5 })], [coming])).toEqual([]);
    // A coming visit for the cleaning alone is none for the crown.
    const visit = { ...cleaning, Procedure: { ...cleaning.Procedure, AptNum: 5 } };
    expect(plan([crown, visit], [coming])).toEqual([crown.ObjectNum]);
  });
});

describe("on the page", () => {
  let server: TestServer;
  beforeEach(() => {
    // The page learns the made-up day only with the first answer.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T18:00:00Z`) });
    server = new TestServer();
    server.permissions = [{ PermType: "AppointmentCreate" } as Partial<Schemas["AuthPermission"]>];
    server.lists = { prefs: { ShowPlannedAppointmentPrompt: "1" } };
    server.chart = makeChart({ ProgressNotes: [crown] });
    server.answer("POST /appointments/Planned", { body: { AptNum: 9 } });
  });
  afterEach(() => {
    vi.useRealTimers();
    closeChart();
  });
  const leave = async () => {
    await openChart(server);
    // The insurance categories come a moment after the page.
    await waitFor(() => expect(server.asked.some(({ query }) => /CovSpans/.test(query.toString()))).toBe(true), {
      timeout: 4000,
    });
    await act(() => new Promise((done) => setTimeout(done, 100)));
    fireEvent.click(screen.getByRole("button", { name: "Perio Chart" }));
  };
  const answer = async (name: string) =>
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

  test("Yes plans it and goes on", async () => {
    await leave();
    await answer("Yes");
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    expect(server.saves.map(({ body }) => body)).toEqual([{ PatNum, ProcNums: [crown.ObjectNum] }]);
  });

  test("No goes on without it", async () => {
    await leave();
    await answer("No");
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    expect(server.saves).toEqual([]);
  });

  test("after No it isn't asked again for this patient, until something else is planned", async () => {
    await leave();
    await answer("No");
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    const again = async () => {
      fireEvent.click(screen.getByRole("link", { name: "Chart" }));
      await screen.findByRole("treegrid", { name: "Progress Notes" });
      await act(() => new Promise((done) => setTimeout(done, 100)));
      fireEvent.click(screen.getByRole("button", { name: "Perio Chart" }));
    };
    await again();
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    expect(screen.queryByRole("dialog")).toBeNull();
    const other = procedure(codes.crown, "TP", { ToothNum: "19", DateTP: today });
    server.chart = makeChart({ ProgressNotes: [crown, other] });
    act(() => server.tells("procedure.created"));
    await again();
    await answer("No");
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    expect(server.saves).toEqual([]);
  });

  test("when it is refused one stays, and reads why", async () => {
    server.answer("POST /appointments/Planned", server.refuse("patient_restricted", { title: "May not be scheduled" }));
    await leave();
    await answer("Yes");
    expect(await screen.findByText(/May not be scheduled/)).toBeTruthy();
    expect(location.pathname).toBe(`/patients/${PatNum}/chart`);
  });

  test("a practice that doesn't want it isn't asked", async () => {
    server.lists = {};
    await leave();
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/perio`));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
