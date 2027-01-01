// SPDX-License-Identifier: AGPL-3.0-or-later
// A consent form from the Chart or the Treatment Plan: what it still asks for, and the address that it goes to.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  useLocation,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { AskProvider } from "../../../ui/Dialog";
import { giveSizes } from "../../../ui/testing";

const layouts = [
  { SheetDefNum: 71, SheetType: "Consent", Description: "Plain" },
  { SheetDefNum: 72, SheetType: "Consent", Description: "With a table" },
  { SheetDefNum: 73, SheetType: "Consent", Description: "With a day" },
];
const fields = [
  { SheetFieldDefNum: 1, SheetDefNum: 72, FieldType: "Grid", FieldName: "ProcsWithFee", FieldValue: "" },
  { SheetFieldDefNum: 2, SheetDefNum: 73, FieldType: "StaticText", FieldName: "", FieldValue: "On [apptProcs]" },
];
const appointment = (AptNum: number, AptDateTime: string) => ({
  AptNum,
  AptDateTime,
  AptStatus: "Scheduled",
  ProcDescript: "Crown",
});
let asked: string[];
let isAway: boolean;

giveSizes();
beforeEach(() => {
  asked = [];
  isAway = false;
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(address);
    const say = (answer: unknown, status = 200) =>
      new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
    if (address.endsWith("/capabilities")) return say({ TimeZone: "America/Los_Angeles" });
    if (address.includes("/referencedata")) {
      const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
      const rows: Record<string, unknown> = { SheetDefs: layouts, SheetFieldDefs: fields };
      return say({
        Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
        ServerDateTime: new Date().toISOString(),
      });
    }
    if (isAway) return say({ type: "about:blank", title: "Away", status: 503, code: "away" }, 503);
    return say({
      PatNum: 912,
      Procedures: [
        { ProcNum: 3, ProcDate: "2026-06-18", ProcCode: "EX001", Description: "Sample filling", ProcStatus: "TP" },
      ],
      Appointments: [appointment(8, "2027-01-12T10:00:00-08:00"), appointment(9, "2027-02-01T10:00:00-08:00")],
    });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Page({ inputs }: { inputs: PanelInputs["patient-forms"] }) {
  const openPanel = useOpenPanel();
  const { panel } = useSidePanel();
  const at = useLocation({ select: ({ href }) => href });
  return (
    <>
      <button type="button" onClick={() => void openPanel("patient-forms", inputs)}>
        Open
      </button>
      <section aria-label="Address">{at}</section>
      {panel}
    </>
  );
}
async function open(inputs: PanelInputs["patient-forms"]) {
  const memory = newMemory();
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={memory}>
        <PracticeTime>
          <AskProvider>
            <NoticeProvider>
              <SidePanelProvider>
                <Page inputs={inputs} />
              </SidePanelProvider>
            </NoticeProvider>
          </AskProvider>
        </PracticeTime>
      </QueryClientProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  render(<RouterProvider router={router as never} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
}
const arrivesAt = (address: string) =>
  waitFor(() => expect(screen.getByRole("region", { name: "Address" }).textContent).toBe(address));

test("a form that asks for nothing opens at once, with the procedures of the plan for its text", async () => {
  await open({ PatNum: 912, SheetDefNum: 71, ProcNums: [3, 4], TreatmentPlanProcNums: [3, 4] });
  await arrivesAt("/forms/0?SheetDefNum=71&PatNum=912&TreatmentPlanProcNums=3.4");
  expect(asked.some((address) => address.includes("RecordsForSheet"))).toBe(false);
});

test("the one that every practice has", async () => {
  await open({ PatNum: 912, SheetDefNum: null });
  await arrivesAt("/forms/0?BuiltIn=Consent&PatNum=912");
});

test("a form with a table of procedures takes those that were selected, and asks when there are none", async () => {
  await open({ PatNum: 912, SheetDefNum: 72, ProcNums: [4] });
  await arrivesAt("/forms/0?SheetDefNum=72&PatNum=912&ProcNums=4");
  cleanup();
  await open({ PatNum: 912, SheetDefNum: 72, ProcNums: [] });
  await screen.findByText("Select one or more procedures to display on the selected sheet.");
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "OK" }));
  await arrivesAt("/forms/0?SheetDefNum=72&PatNum=912&ProcNums=3");
});

test("a form whose text names an appointment asks which; what can't be read can be tried again", async () => {
  isAway = true;
  await open({ PatNum: 912, SheetDefNum: 73 });
  const retry = await screen.findByRole("button", { name: "Retry" });
  isAway = false;
  fireEvent.click(retry);
  await screen.findByText("The sheet names an appointment. Choose which.");
  const [, second] = screen.getByRole("list", { name: "Appointments" }).querySelectorAll("button");
  if (second) fireEvent.click(second);
  await arrivesAt("/forms/0?SheetDefNum=73&PatNum=912&AptNum=9");
});

test("a form that the practice no longer has is said to be gone", async () => {
  await open({ PatNum: 912, SheetDefNum: 99 });
  await screen.findByText("The practice doesn't have this form any more.");
});
