// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as the patient's header opens it, beside another page.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { refuse, serve } from "../testing";

giveSizes();
const drawn = vi.hoisted(() => ({ of: [] as unknown[], isBroken: false }));
vi.mock("../../../ui/tooth-chart/picture", () => ({
  pictureOf: async (content: unknown) => {
    if (drawn.isBroken) throw new Error("no WebGL");
    drawn.of.push(content);
    return new Blob(["png"]);
  },
}));
vi.mock("../../../app/NotBuilt", async (original) => ({
  ...(await original<object>()),
  Where: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("patient-dashboard", { PatNum: 912, SheetDefNum: 40 });
      isOpened.current = true;
    });
    return <h1>Another page</h1>;
  },
}));
beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const at = (SheetFieldDefNum: number, FieldType: string, YPos: number, more: object = {}) => ({
  SheetFieldDefNum,
  FieldType,
  XPos: 10,
  YPos,
  Width: 300,
  Height: 90,
  ItemColor: -16777216,
  ...more,
});
const visit = { ETag: "", Pattern: "XXXXXX", ProvNum: 1, NextAptNum: null, ItemOrderPlanned: 0, Note: "" };
const facts = {
  PatNum: 912,
  PatStatus: "Patient",
  PriProv: 1,
  SheetDefNum: 40,
  Parts: ["Texts", "Pictures", "Appointments", "Coverages"],
  Texts: [
    { SheetFieldDefNum: 1, FieldValue: "Ines Demo\r\nWants mornings" },
    { SheetFieldDefNum: 2, FieldValue: "" },
  ],
  Pictures: [{ SheetFieldDefNum: 3, Picture: null }],
  Appointments: [
    { ...visit, AptNum: 71, AptStatus: "Scheduled", AptDateTime: "2027-01-12T14:30:00-08:00", ProcDescript: "Crown" },
  ],
  ToothChart: {
    Procedures: [
      { ProcNum: 1, CodeNum: 5, ProcStatus: "TP", ToothNum: "3", ProvNum: 1 },
      { ProcNum: 2, CodeNum: 5, ProcStatus: "C", ToothNum: "4", ProvNum: 1 },
      { ProcNum: 3, CodeNum: 5, ProcStatus: "TPi", ToothNum: "5", ProvNum: 1 },
    ],
    ToothInitials: [{ ToothNum: "1", InitialType: "Missing" }],
    OrthoHardwares: [],
  },
  HasActivePlan: true,
  Coverages: [
    {
      PatPlanNum: 1,
      FamilyAnnualMax: null,
      FamilyDeductible: 150,
      AnnualMax: 1500,
      Deductible: 50,
      DeductibleRemaining: 0,
      Remaining: 1100,
      PendingInsEst: 0,
      InsUsed: 400,
    },
  ],
  Covers: { PatNums: [912] },
};
const layout = {
  SheetDef: { SheetDefNum: 40, Description: "Front desk", Width: 400, Height: 800 },
  Fields: [
    at(6, "Special", 300, { FieldName: "individualInsurance" }),
    at(1, "StaticText", 10, { FontSize: 11, FontIsBold: true }),
    at(2, "StaticText", 40),
    at(3, "PatImage", 60),
    at(4, "Grid", 120, { FieldName: "ApptsGrid" }),
    at(5, "Line", 290, { Height: 0 }),
    at(7, "Special", 420, { FieldName: "familyInsurance" }),
    at(8, "Special", 520, { FieldName: "toothChartLegend" }),
    at(9, "Special", 560, { FieldName: "toothChart" }),
  ],
};

function show(more: Parameters<typeof serve>[1] = () => ({})) {
  const asked = serve(
    () => [{ PermType: "DashboardWidget", FKey: 40 }],
    () => ({
      "POST /patients/Search": () => ({
        Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "" }],
      }),
      "GET /sheetdefs/40/Whole": () => layout,
      "GET /patients/912/Dashboard": () => facts,
      ...more(),
    }),
    {
      Prefs: [{ PrefName: "EasyNoClinics", ValueString: "1" }],
      Providers: [{ ProvNum: 1, Abbr: "DOC1" }],
      Defs: [],
      ProcedureCodes: [{ CodeNum: 5, ProcCode: "EX001", PaintType: "CrownDark", TreatArea: "Tooth", PaintText: "" }],
      Clinics: [],
    },
  );
  window.history.replaceState(null, "", "/where/patient-dashboard");
  render(<Frame />);
  return asked;
}
const panel = async () => within(await screen.findByRole("complementary", { name: "Front desk" }, { timeout: 8000 }));

test("what the layout has, in its words, from the top", async () => {
  show();
  const dashboard = await panel();
  const text = await dashboard.findByText(/Wants mornings/, {}, { timeout: 5000 });
  expect(text.style.fontSize).toBe("11pt");
  dashboard.getByText("Front desk");
  dashboard.getByText("No picture");
  const own = within(dashboard.getByRole("table", { name: "Individual Insurance" }));
  expect(own.getAllByRole("row").map((row) => row.textContent)).toEqual([
    "PrimarySecondary",
    "Annual Max1,500.00",
    "Deductible50.00",
    "Ded Remain0.00",
    "Ins Used400.00",
    "Pending0.00",
    "Remain1,100.00",
  ]);
  const family = within(dashboard.getByRole("table", { name: "Family Insurance" }));
  expect(family.getAllByRole("row").map((row) => row.textContent)).toEqual([
    "PrimarySecondary",
    "Annual Max",
    "Fam Ded150.00",
  ]);
  const row = await dashboard.findByRole("row", { name: /Today/ });
  expect(row.textContent).toContain("2:30 PM");
  // Planned work, as there is an active plan; nothing of an inactive one. Completed work is drawn first.
  await dashboard.findByRole("img", { name: "Tooth chart" });
  const [content] = drawn.of as { treatments: { kind: string; tooth: string }[] }[];
  expect(content?.treatments.map(({ kind, tooth }) => [kind, tooth])).toEqual([
    ["crown", "4"],
    ["crown", "3"],
  ]);
  await expectNoAxeFaults();
});

test("where the teeth can't be drawn it is said, and the words stand there all the same", async () => {
  drawn.isBroken = true;
  show();
  const dashboard = await panel();
  await dashboard.findByText("The tooth chart couldn't be drawn");
  expect(dashboard.getAllByText(/crown/i).length).toBeGreaterThan(0);
  drawn.isBroken = false;
});

test("Refresh asks again, and what can't be read isn't shown as empty", async () => {
  let isOut = false;
  const asked = show(() => ({
    "GET /patients/912/Dashboard": () => (isOut ? refuse(503, "api_away") : facts),
  }));
  const dashboard = await panel();
  await dashboard.findByText(/Wants mornings/);
  isOut = true;
  await act(async () => void fireEvent.click(dashboard.getByRole("button", { name: "Refresh" })));
  await waitFor(() => dashboard.getByText(/may be older/), { timeout: 15_000 });
  expect(asked.filter(({ name }) => name === "GET /patients/912/Dashboard").length).toBeGreaterThan(1);
  dashboard.getByText(/Wants mornings/);
}, 20_000);

test("a dashboard that isn't one's own", async () => {
  show(() => ({
    "GET /patients/912/Dashboard": () => refuse(403, "not_granted", { Permissions: ["DashboardWidget"] }),
  }));
  const dashboard = await panel();
  await dashboard.findByText(/Dashboard Widget/);
  expect(dashboard.queryByText("No picture")).toBeNull();
});
