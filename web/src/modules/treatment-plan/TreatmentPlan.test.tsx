// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame, against made-up answers.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { EditWindow, Screen } from "./answers";
import { coverage, insured, listsAnswer, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";

giveSizes();

/** How wide everything is. A list has room for all its columns unless a test says otherwise. */
let wide = 1200;
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => wide });
const watched = new Set<(entries: []) => void>();
class Resizes {
  constructor(readonly tell: (entries: []) => void) {}
  observe() {
    watched.add(this.tell);
  }
  unobserve() {}
  disconnect() {
    watched.delete(this.tell);
  }
}
const resize = (width: number) =>
  act(() => {
    wide = width;
    for (const tell of [...watched]) tell([]);
  });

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
      FrequencyNote: "Frequency limit 1 per 5 years, last 3/4/2025, per the payer",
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

interface Refused {
  status: number;
  code: string;
  Permissions?: string[];
}
type Answers = Record<string, unknown>;
let answers: Answers = {};
let refused: Refused | null = null;
const asked: { method: string; address: string; headers: Headers }[] = [];

async function serve(address: string, { method = "GET", headers }: { method?: string; headers: Headers }) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  asked.push({ method, address, headers });
  if (address === "/app/session") return say(200, session);
  if (address === "/api/v1/patients/Search") return say(200, { Items: people, HasMore: false, ServerDateTime: "" });
  const [path = "", query = ""] = address.split("?");
  if (refused && path.includes("/treat")) return say(refused.status, { type: "about:blank", title: "No", ...refused });
  const wanted = new URLSearchParams(query);
  const key = [path, wanted.get("AsOf"), wanted.get("TreatPlanNum")].filter(Boolean).join(" ");
  const answer = answers[key];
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
  refused = null;
  asked.length = 0;
  answers = {
    "/api/v1/referencedata": listsAnswer({ InsChecksFrequency: "1" }),
    "/api/v1/capabilities": { TimeZone: "America/Los_Angeles" },
    [`${screens}912`]: anna(),
    [`${screens}913`]: screenAnswer(913),
    "/api/v1/patients/912/TreatPlanEdit 50": window50,
    "/api/v1/treatplans/40": saved40,
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  wide = 1200;
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  delete document.documentElement.dataset.density;
  vi.unstubAllGlobals();
});

// ---- What one sees and does -------------------------------------------------------------------------------------------------------

const open = async (address = "/patients/912/treatment-plan") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Treatment Plan" });
};
const grid = (name: string) => screen.getByRole("grid", { name });
const texts = (name: string) =>
  within(grid(name))
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));
const heads = () => texts("Procedures")[0];
/** One column of the procedures, with subtotals and the total. */
const column = (head: string) => {
  const at = heads()?.indexOf(head) ?? -1;
  return texts("Procedures")
    .slice(1)
    .map((row) => row[at]);
};
const key = (name: string, more = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const selected = () => within(grid("Procedures")).queryAllByRole("row", { selected: true }).length;
const mouse = (name: string, text: string) =>
  fireEvent.pointerDown(within(grid(name)).getByText(text), { pointerType: "mouse", button: 0 });
const reads = () => asked.filter(({ address }) => address.startsWith(screens));

test("a journey: the amounts, another plan, its panel, a row, and back, by keys alone", async () => {
  await open();
  expect(document.title).toBe("Treatment Plan 912");
  expect(heads()).toEqual(
    ["Done", "Priority", "Tth", "Surf", "Code", "Sub", "Description"].concat([
      "Fee",
      "Allowed",
      "Pri Ins",
      "Sec Ins",
      "Discount",
      "Pat",
    ]),
  );
  expect(column("Description")).toEqual([
    "Sample filling\nPri Deduct Applied: $50.00",
    "Subtotal",
    "[PreAuth] Cap - Frequency limit 1 per 5 years",
    "Subtotal",
    "Total",
  ]);
  expect(column("Pat")).toEqual(["80.00", "80.00", "900.00", "900.00", "980.00"]);
  expect(column("Pri Ins")).toEqual(["120.00", "120.00", "0.00", "0.00", "120.00"]);
  await expectNoAxeFaults();

  // Down to the saved plan: what it had then, and its own columns.
  grid("Treatment Plans").focus();
  key("End");
  await screen.findByRole("heading", { level: 2, name: "Shown in June" });
  expect(location.search).toBe("?plan=40");
  expect(column("Description")).toEqual(["As it was", "Subtotal", "Total"]);
  expect(column("Done")[0]).toBe("X");

  key("Enter");
  const panel = await screen.findByRole("complementary", { name: "Shown in June" });
  await within(panel).findByText("June (Unreachable File)");
  expect((within(panel).getByLabelText("Patient") as HTMLInputElement).value).toBe("Anna Sample, 6/14/2026");
  expect((within(panel).getByLabelText("Presenter") as HTMLInputElement).value).toBe("Dr. Example");
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();
  key("Escape");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(document.activeElement).toBe(grid("Treatment Plans"));

  grid("Procedures").focus();
  key("ArrowDown");
  key("Enter");
  const row = await screen.findByRole("complementary", { name: "Treatment Plan Procedure" });
  expect(within(row).getByText("Not allowed to edit signed Treatment Plan Procedures.")).toBeTruthy();
  expect((within(row).getByLabelText("Description") as HTMLTextAreaElement).value).toBe("As it was");
  await expectNoAxeFaults();

  // One opening of the patient, and nothing was sent that changes something.
  expect(reads()).toHaveLength(1);
  const sent = asked.filter(({ method }) => method !== "GET").map(({ address }) => address);
  expect(new Set(sent)).toEqual(new Set(["/api/v1/patients/Search", "/app/active"]));
});

test("the panel of a current plan has its procedures", async () => {
  await open();
  fireEvent.doubleClick(within(grid("Treatment Plans")).getAllByText("Active Treatment Plan")[0] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Active Treatment Plan" });
  await within(panel).findByRole("grid", { name: "Treatment Planned Procedures" });
  expect(texts("Treatment Planned Procedures").slice(1)).toEqual([
    ["TP", "3", "MO", "EX001", "Sample filling", "1", ""],
    ["TP", "14", "", "EX002", "Cap", "1", ""],
  ]);
  fireEvent.change(within(panel).getByRole("searchbox", { name: "Filter Treatment Planned Procedures" }), {
    target: { value: "cap" },
  });
  expect(texts("Treatment Planned Procedures")).toHaveLength(2);
  await expectNoAxeFaults();
});

test("a procedure of a current plan opens the panel of its place, and the whole reason shows from its menu", async () => {
  await open();
  const cell = within(grid("Procedures")).getByText(/Cap - Frequency limit/);
  fireEvent.contextMenu(cell);
  fireEvent.click(screen.getByRole("menuitem", { name: "More about Description" }));
  expect(screen.getByText("Primary: Frequency limit 1 per 5 years, last 3/4/2025, per the payer")).toBeTruthy();
  fireEvent.doubleClick(cell);
  await screen.findByRole("complementary", { name: "Procedure" });
});

test("the boxes change amounts and columns, and stay for the next patient", async () => {
  await open();
  fireEvent.click(box("Use Ins Max and Deduct"));
  expect(column("Pat")).toEqual(["40.00", "40.00", "900.00", "900.00", "940.00"]);
  expect(column("Description")[0]).toBe("Sample filling");
  fireEvent.click(box("Insurance Estimates"));
  expect(heads()).not.toContain("Pri Ins");
  fireEvent.click(box("Subtotals"));
  fireEvent.click(box("Totals"));
  expect(column("Fee")).toEqual(["230.00", "1,000.00"]);
  fireEvent.click(box("Fees"));
  fireEvent.click(box("Fees"));
  // By hand it was switched off, so Fees doesn't bring it back.
  expect(box("Insurance Estimates").checked).toBe(false);
  expect(box("Totals").checked).toBe(true);

  act(() => history.pushState(null, "", "/patients/913/treatment-plan"));
  await screen.findByText("No treatment plans.");
  act(() => history.pushState(null, "", "/patients/912/treatment-plan"));
  await waitFor(() => expect(column("Fee")).toHaveLength(5));
  expect(box("Insurance Estimates").checked).toBe(false);
  expect(box("Use Ins Max and Deduct").checked).toBe(false);
});

test("a head sorts within a priority only, and Tooth within it too", async () => {
  const rows = [
    plannedAnswer(1, { Priority: 11, ToothNum: "9", FeeAmt: 1 }),
    plannedAnswer(2, { Priority: 11, ToothNum: "2", FeeAmt: 2 }),
    plannedAnswer(3, { Priority: 12, ToothNum: "1", FeeAmt: 3 }),
  ];
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "Active", { Rows: rows })] });
  await open();
  fireEvent.click(box("Subtotals"));
  fireEvent.click(box("Totals"));
  expect(column("Tth")).toEqual(["9", "2", "1"]);
  fireEvent.change(screen.getByLabelText("Sort by priority, then"), { target: { value: "0" } });
  expect(column("Tth")).toEqual(["2", "9", "1"]);
  const fee = screen.getByRole("button", { name: "Fee" });
  fireEvent.click(fee);
  fireEvent.click(fee);
  expect(column("Fee")).toEqual(["2.00", "1.00", "3.00"]);
});

test("another day is asked for and stands in the address, and is no second opening of the patient", async () => {
  answers[`${screens}912 2027-02-01`] = anna({
    AsOf: "2027-02-01",
    TreatPlans: [planAnswer(50, "Active", "Next year", { Rows: [] })],
  });
  await open();
  const day = screen.getByLabelText("Estimates as of") as HTMLInputElement;
  expect(day.value).toBe("12/31/2026");
  fireEvent.change(day, { target: { value: "2/1/2027" } });
  fireEvent.keyDown(day, { key: "Enter" });
  await screen.findByRole("heading", { level: 2, name: "Next year" });
  expect(location.search).toBe("?asOf=2027-02-01");
  expect(reads().map(({ headers }) => headers.get("Openpms-Background"))).toEqual([null, "reread"]);
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  await screen.findByRole("heading", { level: 2, name: "Active Treatment Plan" });
  expect(location.search).toBe("");
  expect(reads()).toHaveLength(2);
});

test("where the practice doesn't check frequencies there is no day, also not from an address", async () => {
  answers["/api/v1/referencedata"] = listsAnswer();
  await open("/patients/912/treatment-plan?asOf=2027-02-01");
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
  mouse("Treatment Plans", "Second");
  await within(grid("Procedures")).findByText(/Cap/);
  expect(column("Fee")).toEqual(["1,000.00", "1,000.00", "1,000.00"]);
  expect(reads().at(-1)?.headers.get("Openpms-Background")).toBe("reread");
  mouse("Treatment Plans", "First");
  await waitFor(() => expect(column("Fee")).toEqual(["230.00", "230.00", "230.00"]));
});

test("a click on a preauthorization selects its procedures, and a click on a procedure leaves it", async () => {
  await open();
  mouse("Pre Authorizations", "Sample Insurance");
  expect(selected()).toBe(1);
  expect(screen.getByText("1 selected")).toBeTruthy();
  expect(within(grid("Procedures")).getByRole("row", { selected: true }).textContent).toContain("Cap");
  mouse("Procedures", "3");
  expect(within(grid("Pre Authorizations")).queryByRole("row", { selected: true })).toBeNull();
});

test("what changes elsewhere shows by itself; plan, selection and boxes stay", async () => {
  await open("/patients/912/treatment-plan?plan=51");
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  fireEvent.click(box("Totals"));
  mouse("Procedures", "14");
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
  expect(box("Totals").checked).toBe(false);

  // The plan is gone: the first takes its place.
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "First", { Rows: [filling] })] });
  change(4, "treatplan.deleted", 912);
  await screen.findByRole("heading", { level: 2, name: "First" });
  expect(screen.queryByText("1 selected")).toBeNull();
});

test("an open panel of a plan that somebody deletes says so and keeps what it shows", async () => {
  await open();
  fireEvent.doubleClick(within(grid("Treatment Plans")).getAllByText("Active Treatment Plan")[0] as HTMLElement);
  const panel = await screen.findByRole("complementary");
  await within(panel).findByRole("grid", { name: "Available Procedures" });
  delete answers["/api/v1/patients/912/TreatPlanEdit 50"];
  Stream.last?.say("change", { EventNum: 9, Type: "treatplan.deleted", PatNum: 912, ServerDateTime: "" });
  await within(panel).findByText("This treatment plan was deleted by someone else.");
  expect(within(panel).getByRole("grid", { name: "Available Procedures" })).toBeTruthy();
});

test("the panel goes with its patient", async () => {
  await open();
  fireEvent.doubleClick(within(grid("Procedures")).getByText(/Cap/));
  await screen.findByRole("complementary");
  act(() => history.pushState(null, "", "/patients/913/treatment-plan"));
  await screen.findByText("No treatment plans.");
  expect(screen.queryByRole("complementary")).toBeNull();
  await expectNoAxeFaults();
});

test("what changes something stands in its place and says where it is", async () => {
  await open();
  const buttons = [
    "PreAuthorization",
    "Update Fees",
    "Sign TP",
    "New TP",
    "Save TP",
    "Plan + Release",
    "Schedule",
    "Made Up",
  ];
  for (const name of [...buttons, "no priority"]) {
    const button = within(screen.getByRole("main")).getByRole("button", { name });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "In the Windows app.",
    );
  }
  // A hidden priority can't be set any more, and other programs show only while they are switched on.
  for (const name of ["Old", "Switched Off"]) expect(screen.queryByRole("button", { name })).toBeNull();
  expect((screen.getByLabelText("Note") as HTMLTextAreaElement).readOnly).toBe(true);
  fireEvent.contextMenu(within(grid("Procedures")).getByText(/Cap/));
  const menu = screen.getByRole("menu");
  expect(
    within(menu)
      .getByRole("menuitem", { name: /Set Priority/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  expect(within(menu).getByRole("menuitem", { name: "More about Description" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("a patient without plans, and one whose plan is still to be made", async () => {
  await open("/patients/913/treatment-plan");
  expect(screen.getByText("This patient has no treatment plan.")).toBeTruthy();
  expect(box("Fees").disabled).toBe(true);
  cleanup();
  answers[`${screens}913`] = screenAnswer(913, { IsInStep: false });
  await open("/patients/913/treatment-plan");
  expect(screen.getByText(/the plan is made when Treatment Plan is opened in the Windows app/)).toBeTruthy();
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
  expect(grid("Procedures")).toBeTruthy();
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

test("on a tablet the plans are one field, and an arrow opens the other columns of a row", async () => {
  localStorage.setItem("openpms-density", "touch");
  document.documentElement.dataset.density = "touch";
  await open();
  expect(heads()).toEqual(["", "Priority", "Tth", "Description", "Pat", "More"]);
  expect(column("Tth").slice(0, 3)).toEqual(["#3 MO", "", "#14"]);
  const [arrow] = screen.getAllByRole("button", { name: "The other columns" });
  fireEvent.click(arrow as HTMLElement);
  expect(
    screen.getByText("Code EX001 · Fee 230.00 · Allowed 200.00 · Pri Ins 120.00 · Sec Ins 0.00 · Discount 30.00"),
  ).toBeTruthy();
  expect(selected()).toBe(0);
  fireEvent.click(box("Select all"));
  expect(within(screen.getByRole("region", { name: "Selected procedures" })).getByText("2 selected")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Subtotals" }));
  expect(column("Pat")).toEqual(["80.00", "900.00", "980.00"]);
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText("Treatment plan"), { target: { value: "2" } });
  await waitFor(() => expect(column("Description")).toEqual(["As it was", "Total"]));
});

test("where Pat has no room, Done and Sub make it, the row still says what they said, and they come back", async () => {
  vi.stubGlobal("ResizeObserver", Resizes);
  const copy = savedAnswer(7, { Descript: "As it was", FeeAmt: 90, PatAmt: 90, IsDone: true, HasSubstCode: true });
  const plain = savedAnswer(8, { Descript: "Another", FeeAmt: 10, PatAmt: 10 });
  const plan = planAnswer(40, "Saved", "Shown in June", { DateTP: "2026-06-14", SavedRows: [copy, plain] });
  answers[`${screens}912`] = anna({ TreatPlans: [plan] });
  await open();
  const all = heads();
  expect(all?.slice(0, 1)).toEqual(["Done"]);
  expect(column("Description")[0]).toBe("As it was");

  resize(700);
  expect(heads()).toEqual(all?.filter((head) => head !== "Done" && head !== "Sub"));
  const [told, other] = column("Description");
  expect(told).toContain("Done: the procedure is complete.");
  expect(told).toContain("Sub: one of the patient's plans pays another code for this one.");
  expect(other).toBe("Another");
  // For the eye it is in the hint.
  fireEvent.contextMenu(within(grid("Procedures")).getByText(/As it was/));
  fireEvent.click(screen.getByRole("menuitem", { name: "More about Description" }));
  expect(screen.getAllByText(/Done: the procedure is complete\./)).toHaveLength(2);
  await expectNoAxeFaults();

  // Somebody wants Sub all the same: then it stays, and the row needn't say it.
  fireEvent.contextMenu(screen.getByRole("button", { name: "Code" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Show Sub" }));
  expect(heads()).toEqual(all?.filter((head) => head !== "Done"));
  expect(column("Description")[0]).not.toContain("Sub:");

  resize(1200);
  expect(heads()).toEqual(all);
  expect(column("Description")[0]).toBe("As it was");
});

test("the provider's decision takes the mark away or says that it is on its way", async () => {
  const wants = [2, 3, 4].map((ProcNum) => ({ ...crown, ProcNum }));
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "Crowns", { Rows: wants })] });
  const decided = (states: Record<number, string>) => ({
    Items: Object.entries(states).map(([ProcNum, State]) => ({ ProcNum: Number(ProcNum), PatNum: 912, State })),
    Next: null,
    ServerDateTime: "",
  });
  const marks = () =>
    column("Description")
      .filter((text) => text?.includes("Cap"))
      .map((text) => /^\[.*?\]/.exec(text ?? "")?.[0] ?? "");
  answers["/api/v1/workflow/predeterminations"] = decided({ 3: "Waiting", 4: "Declined" });
  await open();
  await waitFor(() => expect(marks()).toEqual(["[PreAuth]", "[PreAuth on its way]", ""]));
  await expectNoAxeFaults();
  // A decision elsewhere shows by itself, and so does a claim that went out.
  answers["/api/v1/workflow/predeterminations"] = decided({ 2: "Declined", 3: "Waiting", 4: "Declined" });
  Stream.last?.say("change", {
    EventNum: 7,
    Type: "workflow.predetermination.updated",
    PatNum: 912,
    ServerDateTime: "",
  });
  await waitFor(() => expect(marks()).toEqual(["", "[PreAuth on its way]", ""]));
  answers["/api/v1/workflow/predeterminations"] = decided({ 2: "Declined", 3: "Sent", 4: "Declined" });
  Stream.last?.say("change", { EventNum: 8, Type: "claim.updated", PatNum: 912, ServerDateTime: "" });
  await waitFor(() => expect(marks()).toEqual(["", "", ""]));
});

test("who may not read the decisions sees the marks as before, and no error; without a mark nobody asks", async () => {
  const asks = () => asked.filter(({ address }) => address.includes("/workflow/")).length;
  // Nothing is under that address here: it is refused.
  await open();
  await waitFor(() => expect(asks()).toBe(1));
  expect(column("Description")[2]).toContain("[PreAuth] Cap");
  expect(screen.queryByRole("alert")).toBeNull();
  cleanup();
  answers[`${screens}912`] = anna({ TreatPlans: [planAnswer(50, "Active", "No crown", { Rows: [filling] })] });
  await open();
  expect(asks()).toBe(1);
});

test("another patient begins with today", async () => {
  answers[`${screens}912 2027-02-01`] = anna({ AsOf: "2027-02-01" });
  await open("/patients/912/treatment-plan?asOf=2027-02-01");
  const day = () => (screen.getByLabelText("Estimates as of") as HTMLInputElement).value;
  expect(day()).toBe("2/1/2027");
  fireEvent.click(screen.getByRole("button", { name: "Select Patient" }));
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "ben" } });
  fireEvent.doubleClick(await within(panel).findByText("Ben"));
  await screen.findByText("No treatment plans.");
  expect(location.href).toMatch(/\/patients\/913\/treatment-plan$/);
  expect(day()).toBe("12/31/2026");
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
  mouse("Treatment Plans", "Shown in June");
  fireEvent.doubleClick(await within(grid("Procedures")).findByText("As it was"));
  await screen.findByRole("complementary", { name: "Treatment Plan Procedure" });
  expect(openings()).toBe(2);
});
