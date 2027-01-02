// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame, against made-up answers.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { noteServerTime } from "../../app/clock";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { EditWindow, Screen } from "./answers";
import { coverage, insured, listsAnswer, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";

giveSizes();

// ---- A web server that knows only what these tests need ---------------------------------------------------------------------------

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const people = [912, 913].map((PatNum) => ({
  PatNum,
  LName: "Sample",
  FName: PatNum === 912 ? "Anna" : "Ben",
  PatStatus: "Patient",
  Guarantor: 912,
}));

const filling = plannedAnswer(1, {
  Priority: 11,
  ToothNum: "3",
  Surf: "MO",
  FeeAmt: 230,
  FeeAllowed: 200,
  WriteOff: 30,
  Coverages: [coverage(1, { InsEst: 120, BaseEst: 160, DeductibleApplied: 50 })],
  PatAmt: 80,
  PatAmtWithoutMax: 40,
});
const crown = plannedAnswer(2, {
  CodeNum: 2,
  Priority: 12,
  ToothNum: "14",
  FeeAmt: 1000,
  FeeAllowed: 900,
  WriteOff: 100,
  Coverages: [
    coverage(1, {
      IsZeroForFrequency: true,
      FrequencyNote: "Frequency limit 1 per 5 years, last 03/04/2025, per the payer",
    }),
  ],
  PatAmt: 900,
  PatAmtWithoutMax: 900,
  PreAuthNeed: "Carrier",
});

const anna = (more: Partial<Screen> = {}) =>
  screenAnswer(912, {
    PatPlans: [insured(1)],
    TreatPlans: [
      planAnswer(50, "Active", "Active Treatment Plan", { Note: "Mornings are best.", Rows: [filling, crown] }),
      planAnswer(51, "Inactive", "Another way", { Rows: [crown] }),
      planAnswer(40, "Saved", "Shown in June", {
        DateTP: "2026-06-14",
        IsSignedByPatient: true,
        SavedRows: [savedAnswer(7, { Priority: 11, Descript: "As it was", FeeAmt: 90, PatAmt: 90, IsDone: true })],
      }),
    ],
    PreAuths: [
      {
        ClaimNum: 4471,
        DateSent: "2026-12-02",
        ClaimStatus: "S",
        PlanNum: 21,
        CarrierNum: 41,
        ClinicNum: null,
        MedType: "Dental",
        ProcNums: [2],
      },
    ],
    Covers: { PatNums: [912, 920] },
    ...more,
  });

const window50: EditWindow = {
  PatNum: 912,
  TreatPlan: { TreatPlanNum: 50, TPStatus: "Active", TPType: "Insurance", Heading: "Active Treatment Plan", Note: "" },
  TreatPlanETag: "1",
  TreatPlanNumUnassigned: null,
  HasDiscountPlan: false,
  Procedures: [filling, crown].map((row) => ({ ...row, PlannedAptStatus: null, TreatPlanNums: [50] })),
  Covers: { PatNums: [912] },
};
const saved40 = {
  TreatPlanNum: 40,
  TPStatus: "Saved",
  Heading: "Shown in June",
  DateTP: "2026-06-14",
  Signature: "made up",
  SignatureText: "Anna Sample",
  DateTSigned: "2026-06-14T20:30:00-07:00",
  UserNumPresenter: 2,
  DocNum: 5,
  Document: { DocNum: 5, Description: "June", IsFileThere: false },
};

const rightsOfAll = [
  "TPModule",
  "TreatPlanEdit",
  "TreatPlanSign",
  "AdjustmentCreate",
  "ProcDelete",
  "AppointmentCreate",
];
const me = (...has: string[]) => ({ Permissions: has.map((PermType) => ({ PermType })) });

interface Refused {
  status: number;
  code: string;
  Permissions?: string[];
}
type Answers = Record<string, unknown>;
let answers: Answers = {};
let refused: Refused | null = null;
const asked: { method: string; address: string; headers: Headers; body: unknown }[] = [];

async function serve(
  address: string,
  { method = "GET", headers, body }: { method?: string; headers: Headers; body?: string },
) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  asked.push({ method, address, headers, body: body && JSON.parse(body) });
  if (address === "/app/session") return say(200, session);
  if (address === "/api/v1/patients/Search") return say(200, { Items: people, HasMore: false, ServerDateTime: "" });
  const [path = "", query = ""] = address.split("?");
  if (refused && path.includes("/treat")) return say(refused.status, { type: "about:blank", title: "No", ...refused });
  const wanted = new URLSearchParams(query);
  const key = [path, wanted.get("AsOf"), wanted.get("TreatPlanNum")].filter(Boolean).join(" ");
  const answer = answers[method === "GET" ? key : `${method} ${path}`];
  return answer === undefined
    ? say(404, { type: "about:blank", title: "", status: 404, code: "not_found" })
    : say(200, answer);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor(readonly url: string) {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

const screens = "/api/v1/treatplanmodules/";
beforeEach(() => {
  noteServerTime("2026-12-31T20:00:00Z");
  refused = null;
  asked.length = 0;
  answers = {
    "/api/v1/referencedata": listsAnswer({ InsChecksFrequency: "1" }),
    "/api/v1/auth/me": me(...rightsOfAll),
    "/api/v1/capabilities": { TimeZone: "America/Los_Angeles" },
    [`${screens}912`]: anna(),
    [`${screens}913`]: screenAnswer(913),
    "/api/v1/patients/912/TreatPlanEdit 50": window50,
    "/api/v1/treatplans/40": saved40,
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  delete document.documentElement.dataset.density;
  noteServerTime(new Date().toISOString());
  vi.unstubAllGlobals();
});

// ---- What one sees and does -------------------------------------------------------------------------------------------------------

const open = async (address = "/patients/912/treatment-plan") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Treatment Plan" });
};
const grid = (name = "Procedures") => screen.getByRole("grid", { name });
const texts = (name = "Procedures") =>
  within(grid(name))
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));
const heads = () => texts()[0];
/** One column of the procedures: each group begins with its sum. */
const column = (head: string) => {
  const at = heads()?.indexOf(head) ?? -1;
  return texts()
    .slice(1)
    .map((row) => row[at]);
};
const key = (name: string, more = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
const main = () => within(screen.getByRole("main"));
const press = (name: string | RegExp) => fireEvent.click(main().getByRole("button", { name }));
const choose = (name: string | RegExp) =>
  fireEvent.click(
    screen.getAllByRole("menu").flatMap((menu) =>
      within(menu)
        .getAllByText(name)
        .map((text) => text.closest("button") as HTMLElement),
    )[0] as HTMLElement,
  );
const plan = (name: string | RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
const selected = () => within(grid()).queryAllByRole("row", { selected: true }).length;
const mouse = (text: string | RegExp, more = {}) =>
  fireEvent.pointerDown(within(grid()).getByText(text), { pointerType: "mouse", button: 0, ...more });
/** The panel, once it has read what it shows: until then another one stands in its place. */
const panelWith = async (name: string, role: string, what: string) => {
  const panel = () => within(screen.getByRole("complementary", { name }));
  await waitFor(() => panel().getByRole(role, { name: what }));
  return panel();
};
const reads = () => asked.filter(({ address }) => address.startsWith(screens));
const saves = () =>
  asked.filter(
    ({ method, address }) => method !== "GET" && address.startsWith("/api/v1/") && !address.endsWith("/Search"),
  );
const card = (name: string) => within(screen.getByRole("region", { name }));

test("a journey: the estimate, a saved plan, its panel and a row of it", async () => {
  await open();
  expect(document.title).toBe("Treatment Plan 912");
  expect(heads()).toEqual(["Tth", "Procedure", "Fee", "Insurance", "Patient"]);
  // Each group by its priority's own name, with what it comes to.
  expect(column("Procedure")).toEqual([
    expect.stringMatching(/^11 procedure/),
    "Sample fillingEX001 · MO · Pri Deduct Applied: $50.00",
    expect.stringMatching(/^21 procedure/),
    "CapPreAuthEX002 · Frequency limit 1 per 5 years",
  ]);
  expect(column("Patient")).toEqual(["80.00", "80.00", "900.00", "900.00"]);
  expect(column("Insurance")).toEqual(["120.00", "120.00", "0.00", "0.00"]);
  const estimate = card("Estimate");
  expect(estimate.getByText("$980.00")).toBeTruthy();
  expect(estimate.getByText("As of today, with maximum and deductible")).toBeTruthy();
  await expectNoAxeFaults();

  plan(/Shown in June/);
  await waitFor(() => expect(column("Procedure")[1]).toContain("As it was"));
  expect(location.search).toBe("?plan=40");
  expect(screen.getByText(/^Saved, 06\/14\/2026, signed by the patient/)).toBeTruthy();
  expect(card("Estimate").getByText("As saved on 06/14/2026")).toBeTruthy();

  fireEvent.doubleClick(screen.getByRole("radio", { name: /Shown in June/ }));
  const panel = await panelWith("Edit Treatment Plan", "button", "Delete");
  expect(panel.getByText(/^Signed by the patient, Anna Sample, on 06\/14\/2026 at 8:30 PM/)).toBeTruthy();
  expect(panel.getByText("June (Unreachable File)")).toBeTruthy();
  expect((panel.getByLabelText("Heading") as HTMLInputElement).readOnly).toBe(true);
  expect(panel.queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();
  key("Escape");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());

  grid().focus();
  key("ArrowDown");
  key("Enter");
  const row = await screen.findByRole("complementary", { name: "Edit Treatment Plan Procedure" });
  expect(
    within(row).getByText("Not allowed to edit signed Treatment Plan Procedures.", { selector: "aside > div *" }),
  ).toBeTruthy();
  expect((within(row).getByLabelText("Description") as HTMLTextAreaElement).value).toBe("As it was");
  await expectNoAxeFaults();
  // One opening of the patient, and nothing was sent that changes something.
  expect(reads()).toHaveLength(1);
  expect(saves()).toEqual([]);
});

test("clearing a signature is saved with Save, and only that is sent", async () => {
  answers["PUT /api/v1/treatplans/40"] = { ...saved40, Signature: "" };
  await open("/patients/912/treatment-plan?plan=40");
  fireEvent.doubleClick(screen.getByRole("radio", { name: /Shown in June/ }));
  const panel = await panelWith("Edit Treatment Plan", "button", "Delete");
  const remove = () => panel.getByRole("button", { name: "Delete" });
  expect(remove().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(panel.getByRole("button", { name: "Clear Signature" }));
  expect(panel.getByText("The signature is cleared when you save.")).toBeTruthy();
  expect(remove().getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(panel.getByLabelText("Heading"), { target: { value: "Shown again" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().map(({ body }) => body)).toEqual([{ ClearSignatures: true, Heading: "Shown again" }]);
});

test("the panel of a current plan: what one takes off and puts on goes with Save, into the plan as it is then", async () => {
  const other = { ...filling, ProcNum: 9, CodeNum: 2, ToothNum: "30" };
  answers["/api/v1/patients/912/TreatPlanEdit 51"] = {
    ...window50,
    TreatPlan: { ...window50.TreatPlan, TreatPlanNum: 51, TPStatus: "Inactive", Heading: "Another way" },
    Procedures: [
      { ...filling, PlannedAptStatus: null, TreatPlanNums: [51] },
      { ...other, PlannedAptStatus: null, TreatPlanNums: [50] },
    ],
  };
  answers["POST /api/v1/treatplans/51/Edit"] = {};
  await open("/patients/912/treatment-plan?plan=51");
  press("More for this plan");
  choose("Open");
  const panel = await panelWith("Current Treatment Plan", "button", "Delete");
  expect(texts("Treatment Planned Procedures")[1]?.slice(0, 7)).toEqual([
    "TP",
    "3",
    "MO",
    "EX001",
    "Sample filling",
    "1",
    "",
  ]);
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Add" }));
  fireEvent.click(panel.getAllByRole("button", { name: "Take Off" })[0] as HTMLElement);
  expect(panel.getByText("1 on this plan")).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: "Make Active Treatment Plan" }));
  // A name of one's own stays.
  expect((panel.getByLabelText("Heading") as HTMLInputElement).value).toBe("Another way");
  expect(saves()).toEqual([]);
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().map(({ body, headers }) => [body, headers.get("If-Match")])).toEqual([
    [{ MakeActive: true, ProcNums: [9] }, "1"],
  ]);
});

test("a new plan shows as soon as it is made", async () => {
  answers["/api/v1/patients/912/TreatPlanEdit"] = { ...window50, TreatPlan: null, TreatPlanETag: null };
  answers["POST /api/v1/treatplans"] = { TreatPlanNum: 51 };
  await open();
  press("New TP");
  const panel = await panelWith("New TP", "button", "Make Active Treatment Plan");
  expect((panel.getByLabelText("Heading") as HTMLInputElement).value).toBe("Inactive Treatment Plan");
  fireEvent.change(panel.getByLabelText("Heading"), { target: { value: "" } });
  expect(panel.getByText("Header name cannot be empty.")).toBeTruthy();
  fireEvent.change(panel.getByLabelText("Heading"), { target: { value: "Another way" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(location.search).toBe("?plan=51"));
  expect(saves().map(({ body }) => body)).toMatchObject([{ PatNum: 912, Heading: "Another way", ProcNums: [] }]);
});

test("a procedure of a current plan opens the panel of its place, and the whole reason shows from its menu", async () => {
  await open();
  const cell = within(grid()).getByText("Cap");
  fireEvent.contextMenu(cell);
  choose("More about Procedure");
  expect(screen.getByText("Primary: Frequency limit 1 per 5 years, last 03/04/2025, per the payer")).toBeTruthy();
  fireEvent.doubleClick(cell);
  await screen.findByRole("complementary", { name: "Procedure" });
});

test("columns, sums and the maximum are as somebody has chosen them, also for the next patient", async () => {
  await open();
  const toggle = (name: string) => {
    press("Columns");
    choose(name);
  };
  toggle("Discount");
  toggle("Fee");
  expect(heads()).toEqual(["Tth", "Procedure", "Insurance", "Discount", "Patient"]);
  // The card adds up the usual three; of another one the sum stands in a last row.
  expect(column("Discount")).toEqual(["30.00", "30.00", "100.00", "100.00", "130.00"]);
  toggle("Subtotals, Totals");
  expect(column("Patient")).toEqual(["", "80.00", "", "900.00"]);
  press("Change");
  fireEvent.click(screen.getByRole("checkbox", { name: "Use Ins Max and Deduct" }));
  expect(column("Patient")).toEqual(["", "40.00", "", "900.00"]);
  expect(card("Estimate").getByText("As of today, without maximum and deductible")).toBeTruthy();
  // Nobody signs other amounts than those shown, and only the usual ones can be saved yet.
  expect(main().queryByRole("button", { name: "Save TP" })).toBeNull();
  press("More for this plan");
  expect(within(screen.getByRole("menu")).getByText(/Turn them on under Change first/)).toBeTruthy();
  key("Escape");

  act(() => history.pushState(null, "", "/patients/913/treatment-plan"));
  await screen.findByText("This patient has no treatment plan.");
  act(() => history.pushState(null, "", "/patients/912/treatment-plan"));
  await waitFor(() => expect(column("Patient")).toEqual(["", "40.00", "", "900.00"]));
  expect(heads()).toContain("Discount");
});

test("a head sorts within a priority only, and Tooth within it too", async () => {
  const rows = [
    plannedAnswer(1, { Priority: 11, ToothNum: "9", FeeAmt: 1 }),
    plannedAnswer(2, { Priority: 11, ToothNum: "2", FeeAmt: 2 }),
    plannedAnswer(3, { Priority: 12, ToothNum: "1", FeeAmt: 3 }),
  ];
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "Active", { Rows: rows })] });
  await open();
  expect(column("Tth")).toEqual(["", "9", "2", "", "1"]);
  press("Columns");
  choose("Sort by Tooth");
  expect(column("Tth")).toEqual(["", "2", "9", "", "1"]);
  const fee = screen.getByRole("button", { name: "Fee" });
  fireEvent.click(fee);
  expect(column("Fee")).toEqual(["3.00", "1.00", "2.00", "3.00", "3.00"]);
});

test("another day is asked for and stands in the address, and is no second opening of the patient", async () => {
  answers[`${screens}912 2027-02-01`] = anna({
    AsOf: "2027-02-01",
    TreatPlans: [planAnswer(50, "Active", "Next year", { Rows: [] })],
  });
  await open();
  press("Change");
  const day = screen.getByLabelText("Estimates as of") as HTMLInputElement;
  expect(day.value).toBe("12/31/2026");
  fireEvent.change(day, { target: { value: "02/01/2027" } });
  fireEvent.keyDown(day, { key: "Enter" });
  await screen.findByRole("radio", { name: "Next year" });
  expect(location.search).toBe("?asOf=2027-02-01");
  expect(reads().map(({ headers }) => headers.get("Openpms-Background"))).toEqual([null, "reread"]);
  press("Today");
  await screen.findByRole("radio", { name: "Active Treatment Plan" });
  expect(location.search).toBe("");
  expect(reads()).toHaveLength(2);
});

test("where the practice doesn't check frequencies there is no day, also not from an address", async () => {
  answers["/api/v1/referencedata"] = listsAnswer();
  await open("/patients/912/treatment-plan?asOf=2027-02-01");
  press("Change");
  expect(screen.queryByLabelText("Estimates as of")).toBeNull();
  expect(reads().map(({ address }) => address)).toEqual([expect.not.stringContaining("AsOf")]);
});

test("rows that the first answer left out come when their plan is chosen", async () => {
  const left = { IsRowsLeftOut: true };
  answers[`${screens}912`] = anna({
    TreatPlans: [planAnswer(50, "Active", "First", { Rows: [filling] }), planAnswer(51, "Inactive", "Second", left)],
  });
  answers[`${screens}912 51`] = anna({
    TreatPlans: [planAnswer(50, "Active", "First", left), planAnswer(51, "Inactive", "Second", { Rows: [crown] })],
  });
  await open();
  plan("Second");
  await within(grid()).findByText("Cap");
  expect(column("Fee")).toEqual(["1,000.00", "1,000.00"]);
  expect(reads().at(-1)?.headers.get("Openpms-Background")).toBe("reread");
  plan("First");
  await waitFor(() => expect(column("Fee")).toEqual(["230.00", "230.00"]));
});

test("a group has its day, or Schedule for what has none", async () => {
  const booked = { ...filling, AptNum: 70, AptStatus: "Scheduled" as const };
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "Active", { Rows: [booked, crown] })] });
  answers["/api/v1/patients/912/AppointmentsShown"] = {
    Patient: { PatNum: 912 },
    Items: [{ AptNum: 70, AptDateTime: "2027-01-14T10:00:00-08:00" }],
  };
  await open();
  await screen.findByRole("button", { name: "01/14/2027, 10:00 AM" });
  expect(
    within(grid())
      .getAllByRole("button", { name: /^Schedule/ })
      .map((one) => one.textContent),
  ).toEqual(["Schedule 2"]);
  fireEvent.click(within(grid()).getByRole("button", { name: "Schedule 2" }));
  await screen.findByRole("complementary");
  expect(selected()).toBe(0);
});

test("who may not schedule has no button at the groups, and the name of the right under the rest", async () => {
  answers["/api/v1/auth/me"] = me("TPModule");
  await open();
  await waitFor(() => expect(within(grid()).queryByRole("button", { name: /^Schedule/ })).toBeNull());
  mouse("Cap");
  press("More for this plan");
  expect(screen.getAllByText(/You need the permission "Appointment Create"/).length).toBeGreaterThan(0);
});

test("several rows have a bar: their sum, a priority at once, and Undo", async () => {
  answers["POST /api/v1/treatplans/Priorities"] = {};
  await open();
  mouse("Sample filling");
  mouse("Cap", { ctrlKey: true });
  const bar = card("Selected rows");
  expect(bar.getByText("2 selected")).toBeTruthy();
  expect(bar.getByText("Patient $980.00")).toBeTruthy();
  await expectNoAxeFaults();
  answers[`${screens}912`] = anna({
    TreatPlans: [planAnswer(50, "Active", "Active Treatment Plan", { Rows: [filling, { ...crown, Priority: 11 }] })],
  });
  fireEvent.click(bar.getByRole("button", { name: "Set Priority" }));
  choose("1");
  await screen.findByText("1 procedure: 1");
  await waitFor(() => expect(column("Procedure")).toHaveLength(3));
  expect(saves()[0]?.body).toEqual({ PatNum: 912, Priority: 11, Plans: [{ TreatPlanNum: 50, ProcNums: [2] }] });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]?.body).toMatchObject({ Priority: 12 });
});

test("a hidden priority can't be set any more, and the menu of a row has all of the old one", async () => {
  await open();
  fireEvent.contextMenu(within(grid()).getByText("Cap"));
  const words = [...screen.getByRole("menu").querySelectorAll("[role^=menuitem]")].map((one) => one.textContent);
  expect(words.slice(0, 4)).toEqual(["OpenEnter", "Set Priority: no priority", "Set Priority: 1", "Set Priority: 2"]);
  expect(words.join()).not.toContain("Old");
  expect(words.join()).toMatch(/PreAuthorization You need.*Discount.*Lab Case.*Consent.*Delete.*Plan Appt.*Schedule/);
});

test("Consent opens the practice's form with the selected procedures", async () => {
  await open();
  fireEvent.contextMenu(within(grid()).getByText("Cap"));
  choose("Consent");
  await waitFor(() => expect(location.pathname).toBe("/forms/0"));
  const given = new URLSearchParams(location.search);
  expect([given.get("SheetDefNum"), given.get("PatNum"), given.get("TreatmentPlanProcNums")]).toEqual([
    "33",
    "912",
    "2",
  ]);
});

const canDo = (Path: string, feature: string) => ({
  TimeZone: "America/Los_Angeles",
  Parts: [{ Name: "patient", Resources: [{ Path, Since: "1.1", Features: [feature] }] }],
});
const openAdding = async () => {
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "ChartModule");
  answers["/api/v1/capabilities"] = canDo("/procedurelogs", "ProcedurePicks");
  answers["/api/v1/procbuttonquicks"] = {
    Items: [
      { ProcButtonQuickNum: 31, Description: "Cap quick", CodeValue: "EX002", Surf: "", YPos: 1, ItemOrder: 0 },
      { ProcButtonQuickNum: 32, Description: "A label", IsLabel: true, YPos: 0, ItemOrder: 0 },
    ],
  };
  await open();
  await waitFor(() => press("Add Procs"));
  const panel = () => within(screen.getByRole("complementary", { name: "Add Procs" }));
  await waitFor(() => panel().getByRole("button", { name: /Cap quick/ }));
  return panel;
};
const batch = "POST /api/v1/procedurelogs/Batch";

test("Add Procs: a code that one types and a quick button go onto the active plan in one save", async () => {
  const panel = await openAdding();
  const add = () => panel().getByRole("button", { name: /^Add to Plan/ });
  expect(add().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(panel().getByRole("combobox", { name: "Code" }));
  fireEvent.change(panel().getByRole("combobox", { name: "Search Code" }), { target: { value: "filling" } });
  key("Enter");
  const tooth = await waitFor(() => panel().getByRole("textbox", { name: "Tooth of EX001, row 1" }));
  expect(document.activeElement).toBe(tooth);
  fireEvent.change(tooth, { target: { value: "4, 5" } });
  expect(panel().getByText("Surface is missing")).toBeTruthy();
  fireEvent.change(panel().getByRole("textbox", { name: "Surface of EX001, row 1" }), { target: { value: "do" } });
  fireEvent.click(panel().getByRole("button", { name: /Cap quick/ }));
  fireEvent.change(panel().getByRole("textbox", { name: "Tooth of EX002, row 2" }), { target: { value: "12" } });
  expect(panel().getByText("2 rows, 3 procedures.")).toBeTruthy();
  fireEvent.click(panel().getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const priority = panel().getByRole("combobox", { name: "Priority" }) as HTMLSelectElement;
  fireEvent.change(priority, { target: { value: priority.options[2]?.value } });
  await expectNoAxeFaults();
  answers[batch] = { Items: [{}, {}, {}], Warnings: [] };
  fireEvent.click(add());
  await screen.findByText("3 procedures added");
  expect(screen.queryByRole("complementary", { name: "Add Procs" })).toBeNull();
  expect(saves().map(({ body }) => body)).toEqual([
    {
      ...{ PatNum: 912, Source: "TreatmentPlan", TreatPlanNums: [50] },
      Picks: [
        { CodeNum: 1, TeethSelected: ["4", "5"], Surfaces: "DO" },
        { ProcButtonQuickNum: 31, TeethSelected: ["12"] },
      ],
      Common: { ProcStatus: "TP", Priority: 12 },
    },
  ]);
  expect(saves()[0]?.headers.get("Openpms-Screen")).toContain("getTreatPlanModule?PatNum=912");
});

test("Add Procs: after a lost answer only the same goes out again, though there is an active plan now", async () => {
  // The first try made the plan, and only its answer was lost.
  answers[`${screens}912`] = anna({ TreatPlans: [] });
  const panel = await openAdding();
  fireEvent.click(panel().getByRole("button", { name: /Cap quick/ }));
  fireEvent.change(panel().getByRole("textbox", { name: "Tooth of EX002, row 1" }), { target: { value: "12" } });
  const before = globalThis.fetch;
  const lose = (error: () => Promise<Response>) =>
    vi.stubGlobal("fetch", async (address: string, init: never) => {
      const real = await before(address, init);
      return address.endsWith("/procedurelogs/Batch") ? error() : real;
    });
  const add = () => fireEvent.click(panel().getByRole("button", { name: "Add to Plan" }));
  answers[`${screens}912`] = anna();
  lose(() => Promise.reject(new TypeError("Failed to fetch")));
  add();
  const question = async () => within(await screen.findByRole("dialog", { name: "Save again?" }));
  await question();
  lose(async () => {
    const body = { type: "", title: "", status: 409, code: "idempotency_in_progress" };
    return new Response(JSON.stringify(body), { status: 409, headers: { "Content-Type": "application/json" } });
  });
  fireEvent.click((await question()).getByRole("button", { name: "Save again" }));
  await screen.findByText(/It is still being saved/);
  answers[batch] = { Items: [{}], Warnings: [] };
  vi.stubGlobal("fetch", before);
  fireEvent.click((await question()).getByRole("button", { name: "Save again" }));
  await screen.findByText("1 procedure added");
  const [first, ...others] = saves();
  expect(first?.body).not.toHaveProperty("TreatPlanNums");
  expect(others.map(({ body }) => body)).toEqual([first?.body, first?.body]);
  expect(new Set(saves().map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(1);
});

test("Add Procs: a better code is asked about and goes back with the entries; what is refused stands at its row", async () => {
  const panel = await openAdding();
  fireEvent.click(panel().getByRole("button", { name: /Cap quick/ }));
  const tooth = () => panel().getByRole("textbox", { name: "Tooth of EX002, row 1" });
  fireEvent.change(tooth(), { target: { value: "12" } });
  const Entries = [{ ProcStatus: "TP", Pick: 0, CodeNum: 2, ToothNum: "12" }];
  const replies: unknown[] = [
    {
      code: "question",
      question: { code: "auto_code", text: "EX003 is better than procedure #12.", choices: [] },
      references: [{ kind: "Procedure", num: 12, text: "procedure #12", name: "EX002 on tooth 12" }],
      CodeNum: 3,
      Entry: 0,
      Entries,
    },
    { code: "hidden_code", detail: "The code is hidden.", Entry: 0, Entries },
  ];
  const before = globalThis.fetch;
  vi.stubGlobal("fetch", async (address: string, init: never) => {
    const reply = address.endsWith("/procedurelogs/Batch") ? replies.shift() : undefined;
    const real = await before(address, init);
    if (!reply) return real;
    const body = { type: "", title: "", status: 409, ...(reply as object) };
    return new Response(JSON.stringify(body), { status: 409, headers: { "Content-Type": "application/json" } });
  });
  fireEvent.click(panel().getByRole("button", { name: "Add to Plan" }));
  const yes = await screen.findByRole("button", { name: "Yes, EX003" });
  expect(screen.getByText("EX003 is better than EX002 on tooth 12.")).toBeTruthy();
  fireEvent.click(yes);
  await waitFor(() => expect(panel().getByText("The code is hidden.")).toBeTruthy());
  expect(saves()[1]?.body).toMatchObject({
    Picks: saves()[0]?.body && expect.any(Array),
    Entries: [{ ...Entries[0], AutoCode: "Yes" }],
  });
  // Changed, it says no more what was wrong before.
  fireEvent.change(tooth(), { target: { value: "13" } });
  expect(panel().queryByText("The code is hidden.")).toBeNull();
});

test("Add Procs where the practice requires the recommended code: who doesn't take it hears why nothing was added", async () => {
  answers["/api/v1/referencedata"] = listsAnswer({ ProcEditRequireAutoCodes: "1" });
  const panel = await openAdding();
  fireEvent.click(panel().getByRole("button", { name: /Cap quick/ }));
  fireEvent.change(panel().getByRole("textbox", { name: "Tooth of EX002, row 1" }), { target: { value: "12" } });
  const before = globalThis.fetch;
  vi.stubGlobal("fetch", async (address: string, init: never) => {
    const real = await before(address, init);
    if (!address.endsWith("/procedurelogs/Batch")) return real;
    const question = { code: "auto_code", text: "EX003 is better.", choices: [] };
    const Entries = [{ ProcStatus: "TP", Pick: 0, CodeNum: 2, ToothNum: "12" }];
    const body = { type: "", title: "", status: 409, code: "question", question, CodeNum: 3, Entry: 0, Entries };
    return new Response(JSON.stringify(body), { status: 409, headers: { "Content-Type": "application/json" } });
  });
  fireEvent.click(panel().getByRole("button", { name: "Add to Plan" }));
  await screen.findByRole("button", { name: "Yes, EX003" });
  expect(screen.queryByRole("button", { name: "No" })).toBeNull();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() =>
    expect(panel().getByText(/requires the recommended code in place of EX002\. Take it/)).toBeTruthy(),
  );
  expect((panel().getByRole("textbox", { name: "Tooth of EX002, row 1" }) as HTMLInputElement).value).toBe("12");
  expect(saves()).toHaveLength(1);
});

test("without the server's feature Add Procs says so and sends nothing", async () => {
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "ChartModule");
  await open();
  press("More for this plan");
  expect(screen.getByRole("menu").textContent).toMatch(/Add Procs\s*This comes with a later version of the server/);
  expect(saves()).toEqual([]);
});

test("with the server's feature a plan is saved as it shows, without the maximum too", async () => {
  answers["/api/v1/capabilities"] = canDo("/treatplans", "SaveAsShown");
  answers["POST /api/v1/treatplans/50/Save"] = { TreatPlanNum: 60 };
  await open();
  press("Change");
  fireEvent.click(screen.getByLabelText(/Use Ins Max and Deduct/));
  await waitFor(() => press("Save TP"));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toMatchObject({ WithoutMax: true, ExpectedPatAmt: 940, ProcNums: [1, 2] });
  expect(saves()[0]?.body).not.toHaveProperty("AsOf");
});

test("PreAuthorization asks which insurance, and what was made opens", async () => {
  const insurance = (InsSubNum: number, CarrierName: string) => ({
    ...{ InsSubNum, PlanNum: InsSubNum - 100, CarrierName },
    ...{ IsOfPatient: true, IsPlanGone: false, IsMedical: false },
  });
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "ClaimView");
  answers["/api/v1/patients/912/InsPlansToChoose"] = {
    PatPlans: [121, 122].map((InsSubNum, at) => ({ InsSubNum, Ordinal: at + 1, Relationship: "Self" })),
    InsSubs: [insurance(121, "Sample Insurance"), insurance(122, "Example Mutual")],
  };
  answers["POST /api/v1/claims/FromProcedures"] = { Claims: [{ ClaimNum: 77 }], Messages: [] };
  await open();
  fireEvent.contextMenu(within(grid()).getByText("Cap"));
  choose("PreAuthorization");
  fireEvent.click(await screen.findByRole("button", { name: "Example Mutual" }));
  await screen.findByText("The preauthorization is made. Look at it here and send it.");
  await waitFor(() => expect(location.pathname).toBe("/claims/77"));
  expect(saves().map(({ body }) => body)).toEqual([
    {
      ...{ PatNum: 912, ProcNums: [2], ClaimType: "PreAuth", PlanNum: 22, InsSubNum: 122, PatRelat: "Self" },
      ...{ Source: "TreatPlan", Answers: {} },
    },
  ]);
});

test("a predetermination that went out is withdrawn by a task, in a list that one chooses", async () => {
  const list = (TaskListNum: number, Descript: string, more = {}) => ({
    ...{ TaskListNum, Descript, Parent: null, DateType: "None", IsRepeating: false, ObjectType: "None" },
    ...{ IsArchived: false, ...more },
  });
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "PredeterminationDecide");
  answers["/api/v1/workflow/predeterminations"] = {
    Items: [{ PatNum: 912, ProcNum: 2, State: "Sent", Decision: "Yes", ClaimNum: 77, DateSent: "2026-12-18" }],
  };
  answers["/api/v1/tasklists/Tree"] = {
    Items: [
      list(1, "Office"),
      list(2, "Payers", { Parent: 1, ObjectType: "Patient" }),
      list(3, "Old", { IsArchived: true }),
      list(4, "Each Monday", { DateType: "Week" }),
    ],
  };
  answers["POST /api/v1/tasks"] = { TaskNum: 5 };
  await open();
  await waitFor(() => {
    fireEvent.contextMenu(within(grid()).getByText("Cap"));
    choose("Withdraw Predetermination...");
  });
  const field = (await screen.findByLabelText("Task list")) as HTMLSelectElement;
  expect([...field.options].map((one) => one.text)).toEqual(["", "Office / Payers", "Office"]);
  fireEvent.change(field, { target: { value: field.options[1]?.value } });
  fireEvent.click(screen.getByRole("button", { name: "Create Task" }));
  await screen.findByText("The task is in Office / Payers");
  expect(saves()[0]?.body).toMatchObject({ TaskListNum: 2, ObjectType: "Patient", KeyNum: 912 });
  expect(saves()[0]?.headers.get("Openpms-Screen")).toBeNull();
});

test("a discount says what it comes to, for all when none is selected", async () => {
  answers["POST /api/v1/procedurelogs/Discount"] = { Items: [], Warnings: [] };
  answers["/api/v1/referencedata"] = listsAnswer({ TreatPlanDiscountPercent: "10" });
  await open();
  press("More for this plan");
  choose("Discount");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("10% of $1,230.00 is $123.00 off for 2 procedures.")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Percent"), { target: { value: "ten" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect(dialog.getByText(/Percent is invalid/)).toBeTruthy();
  expect(saves()).toEqual([]);
  fireEvent.change(dialog.getByLabelText("Percent"), { target: { value: "0" } });
  expect(dialog.getByText("The discounts of 2 procedures are cleared.")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await screen.findByText("Discounts cleared");
  expect(saves()[0]?.body).toMatchObject({ ProcNums: [1, 2], Percent: 0 });
});

test("the discount goes with the versions of the fees that one read, not with those that came meanwhile", async () => {
  const plans = (ETag: string, fee: number) =>
    anna({ TreatPlans: [planAnswer(50, "Active", "First", { Rows: [{ ...filling, ETag, FeeAmt: fee }] })] });
  answers["POST /api/v1/procedurelogs/Discount"] = { Items: [], Warnings: [] };
  answers["/api/v1/referencedata"] = listsAnswer({ TreatPlanDiscountPercent: "10" });
  answers[`${screens}912`] = plans('"1"', 230);
  await open();
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  press("More for this plan");
  choose("Discount");
  const dialog = within(screen.getByRole("dialog"));
  const said = dialog.getByText(/^10% of /).textContent;
  answers[`${screens}912`] = plans('"2"', 999);
  Stream.last?.say("change", { EventNum: 2, Type: "procedure.updated", PatNum: 912, ServerDateTime: "" });
  await waitFor(() => expect(reads()).toHaveLength(3));
  expect(dialog.getByText(/^10% of /).textContent).toBe(said);
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toMatchObject({ ETags: { 1: '"1"' } });
});

test("Save TP names what has no fee and asks, beginning at Go back", async () => {
  const noFee = { FeeAmt: 0, PatAmt: 0 };
  answers[`${screens}912`] = anna({
    TreatPlans: [
      planAnswer(50, "Active", "First", {
        Rows: [
          plannedAnswer(1, { CodeNum: 2, ToothNum: "14", ...noFee }),
          plannedAnswer(2, { ToothNum: "15", FeeAmt: 230, PatAmt: 230 }),
          plannedAnswer(3, { CodeNum: 3, ToothNum: "", ...noFee }),
        ],
      }),
    ],
  });
  answers["POST /api/v1/treatplans/50/Save"] = { TreatPlanNum: 40 };
  await open();
  press("Save TP");
  const question = within(await screen.findByRole("dialog", { name: "No fee" }));
  question.getByText("#14 Cap, Sample partial have no fee and would be shown as $0.00. Save anyway?");
  expect(document.activeElement).toBe(question.getByRole("button", { name: "Go back" }));
  fireEvent.click(question.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  press("Save TP");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save anyway" }));
  await waitFor(() => expect(saves()).toHaveLength(1));
});

test("what was saved all the same isn't asked about again when it is printed", async () => {
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "EmailSend");
  answers["/api/v1/capabilities"] = canDo("/sheets/Fill", "TreatPlanPaper");
  const rows = [plannedAnswer(1, { CodeNum: 2, ToothNum: "14", FeeAmt: 0, PatAmt: 0 })];
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "First", { Rows: rows })] });
  answers["POST /app/papers/Sheets"] = {};
  const papers = () => asked.filter(({ address }) => address === "/app/papers/Sheets");
  await open();
  await waitFor(() => press("Print TP"));
  const question = within(await screen.findByRole("dialog", { name: "No fee" }));
  question.getByText("#14 Cap has no fee and would be shown as $0.00. Print anyway?");
  fireEvent.click(question.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(papers()).toHaveLength(0);
  press("Email TP");
  const other = within(await screen.findByRole("dialog", { name: "No fee" }));
  other.getByText(/Email anyway\?$/);
  fireEvent.click(other.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  answers["POST /api/v1/treatplans/50/Save"] = {};
  press("Save TP");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save anyway" }));
  await waitFor(() => expect(saves()).toHaveLength(1));
  await waitFor(() => press("Print TP"));
  await waitFor(() => expect(papers()).toHaveLength(1));
  expect(screen.queryByRole("dialog", { name: "No fee" })).toBeNull();
});

test("Save TP asks for the heading where the practice wants it, saves the note first, and shows the new plan", async () => {
  answers["/api/v1/referencedata"] = listsAnswer({ TreatPlanPromptSave: "1" });
  answers["PUT /api/v1/treatplans/50"] = {};
  answers["POST /api/v1/treatplans/50/Save"] = { TreatPlanNum: 40 };
  await open();
  press("Edit Note");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Evenings are best." } });
  press("Save TP");
  const dialog = within(await screen.findByRole("dialog"));
  expect((dialog.getByLabelText("Heading") as HTMLInputElement).value).toBe("Active Treatment Plan");
  fireEvent.click(dialog.getByRole("button", { name: "Save TP" }));
  await waitFor(() => expect(location.search).toBe("?plan=40"));
  expect(saves().map(({ method, body }) => [method, body])).toEqual([
    ["PUT", { Note: "Evenings are best." }],
    ["POST", { Heading: "Active Treatment Plan", ProcNums: [1, 2], ExpectedPatAmt: 980 }],
  ]);
});

test("the note is saved when one leaves its field, and nothing is sent when it is as before", async () => {
  answers["PUT /api/v1/treatplans/50"] = {};
  await open();
  press("Edit Note");
  const field = () => screen.getByLabelText("Note") as HTMLTextAreaElement;
  expect(document.activeElement).toBe(field());
  const leave = () => act(() => screen.getByRole("button", { name: "New TP" }).focus());
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  leave();
  await screen.findByRole("button", { name: "Edit Note" });
  expect(saves()).toEqual([]);
  press("Edit Note");
  fireEvent.change(field(), { target: { value: "Evenings are best." } });
  leave();
  await screen.findByRole("button", { name: "Edit Note" });
  expect(saves().map(({ body }) => body)).toEqual([{ Note: "Evenings are best." }]);
});

test("a note that can't be saved stays in its field, and holds up what wants to save the plan", async () => {
  await open();
  press("Edit Note");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Mine" } });
  press("Save TP");
  await screen.findByRole("alert");
  expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("Mine");
  expect(saves().every(({ method }) => method === "PUT")).toBe(true);
});

test("somebody else's note that came while one wrote isn't overwritten unseen: both stand there, and one chooses", async () => {
  const versions = (ETag: string, more = {}) => ({
    ...anna({ TreatPlans: [planAnswer(50, "Active", "First", { Note: "Before", ...more })] }),
    ETags: [{ Resource: "treatplans", Key: 50, ETag }],
  });
  answers[`${screens}912`] = versions('"1"');
  await open();
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  press("Edit Note");
  const field = () => screen.getByLabelText("Note") as HTMLTextAreaElement;
  fireEvent.change(field(), { target: { value: "Mine" } });
  // The page shows the newer plan already, when one leaves the field.
  answers[`${screens}912`] = versions('"2"', { Note: "Theirs" });
  answers["/api/v1/treatplans/50"] = { TreatPlanNum: 50, Heading: "First", Note: "Theirs" };
  Stream.last?.say("change", { EventNum: 2, Type: "treatplan.updated", PatNum: 912, ServerDateTime: "" });
  await waitFor(() => expect(reads()).toHaveLength(3));
  const before = globalThis.fetch;
  vi.stubGlobal("fetch", async (address: string, init: { method?: string; headers: Headers }) => {
    const real = await before(address, init as never);
    if (init?.method !== "PUT" || init.headers.get("If-Match") === '"2"') return real;
    return new Response(JSON.stringify({ type: "", title: "", status: 412, code: "precondition_failed" }), {
      status: 412,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  act(() => screen.getByRole("button", { name: "New TP" }).focus());
  await screen.findByText(/Someone else changed this note meanwhile\. It is now: Theirs/);
  expect(field().value).toBe("Mine");
  expect(saves().map(({ headers }) => headers.get("If-Match"))).toEqual(['"1"']);
  press("Keep theirs");
  expect(await screen.findByRole("button", { name: "Edit Note" })).toBeTruthy();
  expect(saves()).toHaveLength(1);
});

test("a click on a preauthorization selects its procedures, and a click on a procedure leaves it", async () => {
  await open();
  const one = () => card("Pre Authorizations").getByRole("button", { name: "12/02/2026" });
  fireEvent.click(one());
  expect(selected()).toBe(1);
  expect(within(grid()).getByRole("row", { selected: true }).textContent).toContain("Cap");
  expect(one().getAttribute("aria-pressed")).toBe("true");
  mouse("Sample filling");
  expect(one().getAttribute("aria-pressed")).toBe("false");
});

test("what changes elsewhere shows by itself; plan, selection and columns stay", async () => {
  await open("/patients/912/treatment-plan?plan=51");
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  mouse("Cap");
  const change = (EventNum: number, Type: string, PatNum: number) =>
    Stream.last?.say("change", { EventNum, Type, PatNum, ServerDateTime: "" });
  change(2, "procedure.updated", 555);
  const more = planAnswer(51, "Inactive", "Another way", { Rows: [filling, crown], Note: "New" });
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "First", { Rows: [] }), more] });
  // Somebody of the family, whose claims count toward the same limit.
  change(3, "claim.updated", 920);
  await waitFor(() => expect(column("Fee")).toEqual(["230.00", "230.00", "1,000.00", "1,000.00"]));
  expect(reads()).toHaveLength(3);
  expect(reads().at(-1)?.headers.get("Openpms-Background")).toBe("true");
  expect(selected()).toBe(1);

  // The plan is gone: the first takes its place.
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "First", { Rows: [filling] })] });
  change(4, "treatplan.deleted", 912);
  await waitFor(() => expect(column("Fee")).toEqual(["230.00", "230.00"]));
  expect(selected()).toBe(0);
});

test("a saved plan that is deleted comes off with the save's own answer: nothing is read again, and another's change once", async () => {
  answers["/api/v1/treatplans/40"] = { ...saved40, Signature: "", SignatureText: "", DateTSigned: null };
  await open("/patients/912/treatment-plan?plan=40");
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  const change = (EventNum: number, Type: string) =>
    Stream.last?.say("change", { EventNum, Type, PatNum: 912, ServerDateTime: "" });
  const quiet = () => act(() => new Promise((go) => setTimeout(go, 800)));
  const after = anna({ TreatPlans: anna().TreatPlans.filter((one) => one.TreatPlanNum !== 40) });
  const before = globalThis.fetch;
  vi.stubGlobal("fetch", async (address: string, init: { method?: string }) => {
    if (init?.method !== "DELETE") return before(address, init as never);
    asked.push({ method: "DELETE", address, headers: new Headers(), body: undefined });
    // The API tells each record by itself, and before it answers.
    for (const [at, type] of ["proctp.deleted", "proctp.deleted", "treatplan.deleted", "document.updated"].entries())
      change(2 + at, type);
    await new Promise((go) => setTimeout(go, 400));
    const Screen = { Operation: "getTreatPlanModule", Result: "There", AsOf: "a.5", Body: after };
    return new Response(JSON.stringify({ Screen }), { headers: { "Content-Type": "application/json" } });
  });
  fireEvent.doubleClick(screen.getByRole("radio", { name: /Shown in June/ }));
  const panel = await panelWith("Edit Treatment Plan", "button", "Delete");
  const count = asked.length;
  fireEvent.click(panel.getByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByRole("radio", { name: /Shown in June/ })).toBeNull());
  await quiet();
  expect(reads()).toHaveLength(2);
  // The plan that is gone isn't asked for either.
  const since = asked.slice(count).map(({ method, address }) => `${method} ${address}`);
  expect(since.filter((one) => one.includes("/treatplans/40"))).toEqual(["DELETE /api/v1/treatplans/40"]);
  for (const number of [6, 7, 8]) change(number, "procedure.updated");
  await quiet();
  expect(reads()).toHaveLength(3);
});

test("what the server has already isn't named among what waits", async () => {
  answers["/api/v1/capabilities"] = canDo("/procedurelogs", "ProcedurePicks");
  await open();
  await card("Estimate").findByText(/^With a later version of the server: Print TP, Email TP\. /);
});

test("what waits for a later server stands on the page at once", async () => {
  const waits = /^With a later version of the server: Add Procs, Print TP, Email TP\. /;
  await open();
  await card("Estimate").findByText(waits);
  // A saved plan is deleted in its panel, as in the Windows app.
  plan(/Shown in June/);
  press("More for this plan");
  expect(screen.getByRole("menu").textContent).toContain("To delete this saved plan, use Open.");
});

test("Print TP draws the plan that shows; a signed one never, also where no copy of it is kept", async () => {
  answers["/api/v1/capabilities"] = canDo("/sheets/Fill", "TreatPlanPaper");
  const papers = () => asked.filter(({ address }) => address === "/app/papers/Sheets");
  await open();
  answers["POST /app/papers/Sheets"] = {};
  await waitFor(() => press("Print TP"));
  await waitFor(() => expect(papers()).toHaveLength(1));
  expect(papers()[0]?.body).toMatchObject({ PatNum: 912, TreatPlanNum: 50, TreatPlanShow: { SortByTooth: false } });
  // What shows on the paper is chosen there, and stays for the next one.
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Fees" }));
  await waitFor(() => expect(papers()).toHaveLength(2));
  expect(papers()[1]?.body).toMatchObject({ TreatPlanShow: { ShowFees: false } });
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  plan(/Shown in June/);
  await card("Estimate").findByText(/^The signed paper isn't kept as a document/);
  expect(main().queryByRole("button", { name: "Print TP" })).toBeNull();
  press("More for this plan");
  expect(screen.getByRole("menu").textContent).toMatch(/Print TP\s*The signed paper isn't kept as a document/);
  expect(papers()).toHaveLength(2);
});

test("Email TP draws the plan that shows, and the message begins with it", async () => {
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "EmailSend");
  answers["/api/v1/capabilities"] = canDo("/sheets/Fill", "TreatPlanPaper");
  answers["POST /app/papers/Sheets"] = {};
  await open();
  await waitFor(() => press("Email TP"));
  await waitFor(() => expect(asked.filter(({ address }) => address === "/app/papers/Sheets")).toHaveLength(1));
  await screen.findByRole("complementary", { name: /e-mail/i });
  const papers = asked.filter(({ address }) => address === "/app/papers/Sheets");
  expect(papers.map(({ body }) => body)).toMatchObject([{ PatNum: 912, TreatPlanNum: 50 }]);
});

test("an open panel of a plan that somebody deletes says so and keeps what it shows", async () => {
  await open();
  fireEvent.doubleClick(screen.getByRole("radio", { name: "Active Treatment Plan" }));
  const panel = await panelWith("Current Treatment Plan", "button", "Delete");
  delete answers["/api/v1/patients/912/TreatPlanEdit 50"];
  Stream.last?.say("change", { EventNum: 9, Type: "treatplan.deleted", PatNum: 912, ServerDateTime: "" });
  await panel.findByText("This treatment plan was deleted by someone else.");
  expect(panel.getByRole("grid", { name: "Available Procedures" })).toBeTruthy();
});

test("the panel goes with its patient", async () => {
  await open();
  fireEvent.doubleClick(within(grid()).getByText("Cap"));
  await screen.findByRole("complementary");
  act(() => history.pushState(null, "", "/patients/913/treatment-plan"));
  await screen.findByText("This patient has no treatment plan.");
  expect(screen.queryByRole("complementary")).toBeNull();
  await expectNoAxeFaults();
});

test.each([
  [
    { status: 403, code: "permission_denied", Permissions: ["TPModule"] },
    'You need the permission "TreatmentPlan Module".',
  ],
  [{ status: 403, code: "patient_archived" }, 'You need the permission "Archived Patient Select".'],
  [{ status: 404, code: "not_found" }, /The number in the address may be wrong/],
  [{ status: 500, code: "internal" }, "No"],
])("refused: %o", async (refusal, words) => {
  refused = refusal;
  await open();
  expect(within(screen.getByRole("alert")).getByText(words)).toBeTruthy();
  expect(screen.queryByRole("grid")).toBeNull();
  await expectNoAxeFaults();
  refused = null;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("grid", { name: "Procedures" });
});

test("when it can't be read again, what was read stays and says so; when it may not be, it goes", async () => {
  await open();
  const again = () => Stream.last?.say("change", { EventNum: 5, Type: "fee.updated", ServerDateTime: "" });
  refused = { status: 500, code: "internal" };
  again();
  await screen.findByText(/What you see may have changed since/);
  expect(grid()).toBeTruthy();
  refused = { status: 403, code: "permission_denied", Permissions: ["TPModule"] };
  again();
  await screen.findByText('You need the permission "TreatmentPlan Module".');
  expect(screen.queryByRole("grid")).toBeNull();
});

test("a deleted patient, and no patient", async () => {
  const gone = screenAnswer(912);
  answers[`${screens}912`] = { ...gone, Patient: { ...gone.Patient, PatStatus: "Deleted" } };
  await open();
  expect(screen.getByText("Selected patient has been deleted by another workstation.")).toBeTruthy();
  cleanup();
  await open("/patients/0/treatment-plan");
  expect(screen.getByRole("heading", { name: "No patient is selected" })).toBeTruthy();
});

const predeterminations = "/api/v1/workflow/predeterminations";
const decided = (states: Record<number, string>, more = {}) => ({
  Items: Object.entries(states).map(([ProcNum, State]) => ({
    ProcNum: Number(ProcNum),
    PatNum: 912,
    State,
    Decision: State === "Declined" ? "No" : "Yes",
    ...more,
  })),
  Next: null,
  ServerDateTime: "",
});

test("the marks say where each predetermination is, and change by themselves", async () => {
  const wants = [2, 3, 4].map((ProcNum) => ({ ...crown, ProcNum }));
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "Crowns", { Rows: wants })] });
  const marks = () =>
    column("Procedure")
      .slice(1)
      .map((text) => /PreAuth.*?(?=EX)/.exec(text ?? "")?.[0] ?? "");
  answers[predeterminations] = decided({ 3: "Waiting", 4: "Declined" });
  await open();
  await waitFor(() => expect(marks()).toEqual(["PreAuth", "PreAuth on its way", ""]));
  await expectNoAxeFaults();
  const say = (EventNum: number, Type: string) =>
    Stream.last?.say("change", { EventNum, Type, PatNum: 912, ServerDateTime: "" });
  answers[predeterminations] = decided({ 2: "Declined", 3: "Waiting", 4: "Declined" });
  say(7, "workflow.predetermination.updated");
  await waitFor(() => expect(marks()).toEqual(["", "PreAuth on its way", ""]));
  answers[predeterminations] = decided({ 2: "Declined", 3: "Sent", 4: "Answered" });
  say(8, "claim.updated");
  await waitFor(() => expect(marks()).toEqual(["", "PreAuth sent", "PreAuth answered"]));
});

test("who may not read the decisions sees the marks as before, and no error", async () => {
  // Nothing is under that address here: it is refused.
  await open();
  await waitFor(() => expect(asked.some(({ address }) => address.startsWith(predeterminations))).toBe(true));
  expect(column("Procedure")[3]).toContain("CapPreAuth");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the panel of predeterminations: one switch for each, and what the payer said", async () => {
  answers["/api/v1/auth/me"] = me(...rightsOfAll, "PredeterminationDecide");
  answers[predeterminations] = decided(
    { 1: "Answered" },
    { PlanPays: 660, PatientPays: 340, DateLapses: "2027-06-10" },
  );
  answers[`POST ${predeterminations}/Decide`] = decided({ 2: "Waiting" });
  await open();
  press("Predeterminations");
  const panel = await panelWith("Predeterminations", "checkbox", "14 Cap");
  const crownBox = panel.getByRole("checkbox", { name: "14 Cap" }) as HTMLInputElement;
  expect(panel.getByText("EX002 · the carrier's list names it")).toBeTruthy();
  expect(panel.getByText("$660.00")).toBeTruthy();
  expect(panel.getByText("Lapses on 06/10/2027")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(crownBox);
  await waitFor(() => expect(crownBox.checked).toBe(true));
  expect(saves()[0]?.body).toEqual({ PatNum: 912, ProcNums: [2], Decision: "Yes" });
  // The page says it at once too.
  expect(column("Procedure")[3]).toContain("PreAuth on its way");
});

test("who may not decide sees everything and is told which right is missing", async () => {
  answers[predeterminations] = decided({});
  await open();
  press("Predeterminations");
  const panel = await panelWith("Predeterminations", "checkbox", "14 Cap");
  await panel.findByText('You need the permission "Predetermination Decision".');
  expect((panel.getByRole("checkbox", { name: "14 Cap" }) as HTMLInputElement).disabled).toBe(true);
});

test("another patient begins with today", async () => {
  answers[`${screens}912 2027-02-01`] = anna({ AsOf: "2027-02-01" });
  await open("/patients/912/treatment-plan?asOf=2027-02-01");
  expect(card("Estimate").getByText("As of 02/01/2027, with maximum and deductible")).toBeTruthy();
  act(() => history.pushState(null, "", "/patients/913/treatment-plan"));
  await screen.findByText("This patient has no treatment plan.");
  expect(reads().at(-1)?.address).not.toContain("AsOf");
});

test("each time that somebody opens the patient the API hears of it, also when the answer is in memory", async () => {
  await open();
  const openings = () => reads().filter(({ headers }) => headers.get("Openpms-Background") === null).length;
  expect(openings()).toBe(1);
  act(() => history.pushState(null, "", "/patients/912/family"));
  await screen.findByRole("heading", { level: 1, name: "Family" });
  act(() => history.pushState(null, "", "/patients/912/treatment-plan"));
  // What was read before shows at once.
  await screen.findByRole("grid", { name: "Procedures" });
  await waitFor(() => expect(openings()).toBe(2));
  expect(reads()).toHaveLength(2);

  // The panel of a row reads the same, and opens nobody.
  plan(/Shown in June/);
  fireEvent.doubleClick(await within(grid()).findByText("As it was"));
  await screen.findByRole("complementary", { name: "Edit Treatment Plan Procedure" });
  expect(openings()).toBe(2);
});
