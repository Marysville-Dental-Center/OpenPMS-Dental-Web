// SPDX-License-Identifier: AGPL-3.0-or-later
// The page as a person meets it, within the whole frame: reading, going to a member of the family and back, and what it says without an answer.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
// The frame loads it when it is needed; here it is there from the beginning, so that no test waits for it.
import "./pages/family";
import { familyOf, person, rowsOf } from "./testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: {
    RecallTypeSpecialProphy: "1",
    ShowFeatureSuperfamilies: "1",
    ShowFeaturePatientClone: "1",
  },
  RecallTypes: [{ RecallTypeNum: 1, Description: "Prophy" }],
  PatFieldDefs: [
    { PatFieldDefNum: 1, FieldName: "Parking", FieldType: "Text", ItemOrder: 0 },
    { PatFieldDefNum: 2, FieldName: "Newsletter", FieldType: "Checkbox", ItemOrder: 1 },
    { PatFieldDefNum: 3, FieldName: "Member since", FieldType: "Date", ItemOrder: 2 },
  ],
  Sops: [
    { SopCode: "EX001", Description: "Private insurance" },
    { SopCode: "EX002", Description: "Self-pay" },
    { SopCode: "EX003", Description: "EX003" },
  ],
  Programs: [
    { ProgramNum: 1, ProgName: "", Enabled: true, Path: "C:\\made\\up.exe" },
    { ProgramNum: 2, ProgName: "", Enabled: true, Path: "https://example.com/[PatNum]" },
  ],
  ToolButItems: [
    { ToolButItemNum: 1, ProgramNum: 1, ToolBar: "FamilyModule", ButtonText: "Sample Viewer" },
    { ToolButItemNum: 2, ProgramNum: 2, ToolBar: "FamilyModule", ButtonText: "Example Portal" },
  ],
});
const members = [person(912, "Anna", { SSN: "xxxxx0001" }), person(913, "Ben")];
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

type Say = (status: number, body?: unknown) => Response;
/** What the module's own request answers. */
let module: (PatNum: number, say: Say) => Response;
let asked: { name: string; query: URLSearchParams; body?: unknown; headers: Headers }[] = [];
/** What any other request answers, by its name, before all the usual. */
let others: Record<string, (say: Say) => Response>;
let granted: string[];

const family = (PatNum: number) =>
  familyOf(
    {
      PatNum,
      Recalls: [{ RecallNum: 1, PatNum: 912, RecallTypeNum: 1, DateDue: "2020-01-01", Note: "Prefers mornings" }],
    },
    members,
  );

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname}`;
  asked.push({
    name,
    query: url.searchParams,
    headers: new Headers(sent),
    ...(body && { body: JSON.parse(body) }),
  });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const other = others[name];
  if (other) return other(say);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /api/v1/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /api/v1/referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "POST /api/v1/patients/Search") {
    const { PatNums, LName = "" } = JSON.parse(body ?? "{}");
    const Items = members
      .filter((one) =>
        PatNums ? PatNums.includes(one.PatNum) : one.LName?.toLowerCase().startsWith(LName.toLowerCase()),
      )
      .map((one) => ({ ...one, Guarantor: 912, Age: 40 }));
    return say(200, { Items, HasMore: false, ServerDateTime: new Date().toISOString() });
  }
  if (name === "GET /api/v1/patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name === "GET /api/v1/payortypes") return say(200, { Items: [] });
  const PatNum = /familymodules\/(\d+)$/.exec(name)?.[1];
  return PatNum ? module(Number(PatNum), say) : say(204);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

beforeEach(() => {
  asked = [];
  others = {};
  granted = ["FamilyModule", "PatientEdit"];
  module = (PatNum, say) => say(200, family(PatNum));
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const card = (name: string) => screen.findByRole("region", { name });
const more = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name }));
  return screen.findByRole("menu");
};
const problem = (status: number, code: string, more = {}) => ({
  type: "about:blank",
  title: "No",
  status,
  code,
  ...more,
});
const reads = () => asked.filter(({ name }) => name.includes("familymodules"));
const pause = () => act(() => new Promise((done) => setTimeout(done, 50)));
const change = (PatNum: number, EventNum = 9) =>
  Stream.last?.say("change", {
    EventNum,
    Type: "patient.updated",
    PatNum,
    ServerDateTime: "2027-03-10T10:00:00Z",
  });

const hides = { HL7DefNum: 1, IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Hide" };
test("where the other program has the families too, recall and payor types are shown and not changed", async () => {
  const first = { PayorTypeNum: 1, PatNum: 912, DateStart: "2019-04-02", SopCode: "EX002", Note: "" };
  const second = { ...first, PayorTypeNum: 2, DateStart: "2018-04-02", SopCode: "EX003" };
  others["GET /api/v1/payortypes"] = (say) => say(200, { Items: [first, second] });
  rows.HL7Defs = [hides] as never;
  try {
    open("/patients/912/family");
    const recall = within(await card("Recall"));
    expect(recall.getByRole("button", { name: "Open" }).getAttribute("aria-disabled")).toBe("true");
    const payors = within(await card("Payor types"));
    expect(payors.getByRole("button", { name: "Add" }).getAttribute("aria-disabled")).toBe("true");
    expect(await payors.findByText("EX003")).toBeTruthy();
    fireEvent.doubleClick(payors.getByText("EX002 - Self-pay"));
    expect(screen.queryByRole("heading", { name: "Edit payor type" })).toBeNull();
    // Referrals are opened from the Chart too, in the Windows app.
    const referrals = within(await card("Referrals"));
    expect(referrals.getByRole("button", { name: "Open" }).getAttribute("aria-disabled")).toBeNull();
    await expectNoAxeFaults();
  } finally {
    delete rows.HL7Defs;
  }
});

test("axe finds nothing in the whole page, nor while something is changed or a menu is open", async () => {
  open("/patients/912/family");
  await card("Recall");
  await screen.findByText("No insurance.");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: /^Change Parking/ }));
  await more("More for Anna Sample");
  await expectNoAxeFaults();
});

test("one selects a patient, reads, goes to a member of the family and back", async () => {
  open("/patients/913/family");
  await card("Recall");
  fireEvent.keyDown(document.body, { key: "p", ctrlKey: true });
  // The first time its code has to come.
  const field = await screen.findByRole("searchbox", {}, { timeout: 10_000 });
  const panel = screen.getByRole("complementary", { name: "Select Patient" });
  fireEvent.change(field, { target: { value: "samp" } });
  fireEvent.doubleClick(await within(panel).findByRole("gridcell", { name: "Anna" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  expect(await screen.findByText("Prefers mornings")).toBeTruthy();
  const information = await card("Patient information");
  expect(within(information).getByText("912")).toBeTruthy();
  expect(within(information).getByText("xxx-xx-0001")).toBeTruthy();
  expect(screen.getByText("This patient is in no super family.")).toBeTruthy();

  const family = await card("Family members");
  expect(within(family).queryByRole("link", { name: "Anna Sample" })).toBeNull();
  fireEvent.click(within(family).getByRole("link", { name: "Ben Sample" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/913/family"));
  expect(within(await card("Patient information")).getByText("913")).toBeTruthy();
  expect(await screen.findByText("No recalls.")).toBeTruthy();

  act(() => window.history.back());
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  expect(await screen.findByRole("link", { name: "Ben Sample" })).toBeTruthy();
  // Nothing but reading, and no name in the address or the title.
  const isReading = ({ name }: { name: string }) => /^GET|\/Search$|^POST \/app\/active$/.test(name);
  expect(asked.filter((one) => !isReading(one))).toEqual([]);
  expect(window.location.href + document.title).not.toMatch(/sample|anna|ben/i);
});

test("the menu of a member goes by keyboard, and says what comes later or which permission is missing (34)", async () => {
  granted = ["FamilyModule"];
  open("/patients/912/family");
  const menu = await more("More for Ben Sample");
  const entries = within(menu).getAllByRole("menuitem");
  expect(entries.map((one) => one.textContent)).toHaveLength(5);
  expect(document.activeElement).toBe(entries[0]);
  fireEvent.keyDown(menu, { key: "ArrowDown" });
  expect(document.activeElement).toBe(entries[1]);
  expect(within(menu).getByRole("menuitem", { name: /Set Guarantor/ }).textContent).toContain("Patient Edit");
  fireEvent.keyDown(menu, { key: "Escape" });

  // Without the permission a button stands in the "..." of its card.
  expect(within(await card("Contact")).queryByRole("button", { name: "Edit" })).toBeNull();
  const history = within(await more("More for patient information")).getByRole("menuitem", {
    name: /Workflow history/,
  });
  expect(history.textContent).not.toContain("Not here yet");
  fireEvent.keyDown(history, { key: "Escape" });
  const remove = within(await more("More for the super family")).getByRole("menuitem", { name: /Remove/ });
  expect(remove.textContent).toContain("Patient Edit");
});

test("a program link opens when it is a web address; any other one says where it opens (16)", async () => {
  const opened = vi.fn();
  vi.stubGlobal("open", opened);
  open("/patients/912/family");
  let menu = await more("More for this page");
  const viewer = within(menu).getByRole("menuitem", { name: /Sample Viewer/ });
  expect(viewer.textContent).toContain("Opens only from the Windows app");
  fireEvent.click(viewer);
  expect(opened).not.toHaveBeenCalled();
  menu = screen.getByRole("menu");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Example Portal" }));
  expect(opened).toHaveBeenCalledWith("https://example.com/912", "_blank", "noopener,noreferrer");
});

test("the patient's numbers are called from Contact, the emergency contact's from the information's menu (26, 27)", async () => {
  module = (PatNum, say) =>
    say(200, {
      ...familyOf({ PatNum }, [person(912, "Anna", { WirelessPhone: "(503)555-0101" }), person(913, "Ben")]),
      PatientNote: { PatNum, ICEName: "Mona Model", ICEPhone: "(503)555-0177" },
    });
  open("/patients/912/family");
  fireEvent.click(within(await card("Contact")).getByRole("button", { name: "Call" }));
  const menu = await screen.findByRole("menu");
  const entries = within(menu).getAllByRole("menuitem");
  expect(entries.map((one) => one.textContent)).toEqual(["Home: (503)555-0100", "Wireless: (503)555-0101"]);
  fireEvent.keyDown(menu, { key: "Escape" });
  fireEvent.click(
    within(await more("More for patient information")).getByRole("menuitem", {
      name: "Call Emergency contact (503)555-0177",
    }),
  );
  expect(await screen.findByRole("heading", { name: "Call" })).toBeTruthy();
});

test("the number shows only on request, and only to who may (5, 24)", async () => {
  granted = ["FamilyModule", "PatientSSNView"];
  others["POST /api/v1/patients/912/ShowField"] = (say) => say(200, { SSN: "900000001" });
  open("/patients/912/family");
  const information = await card("Patient information");
  fireEvent.click(await within(information).findByRole("button", { name: /^View/ }));
  expect(await within(information).findByText("900-00-0001")).toBeTruthy();
  const sent = asked.find(({ name }) => name.endsWith("/ShowField"));
  expect(sent?.body).toEqual({ Field: "SSN", Place: "FamilyModule" });
  fireEvent.click(within(information).getByRole("button", { name: /^Hide/ }));
  expect(within(information).queryByText("900-00-0001")).toBeNull();
  cleanup();

  granted = ["FamilyModule"];
  open("/patients/912/family");
  const menu = await more("More for patient information");
  expect(
    within(menu)
      .getByRole("menuitem", { name: /View SS#/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  expect(screen.queryByRole("button", { name: /^View/ })).toBeNull();
});

test("a patient field is changed where it stands: Enter saves, Esc leaves it as it was (21)", async () => {
  const field = (FieldValue: string): Partial<Schemas["FamilyModule"]> => ({
    PatFields: [{ PatFieldNum: 7, FieldName: "Parking", FieldValue }],
    ETags: [{ Resource: "patfields", Key: 7, ETag: `"${FieldValue}"` }],
  });
  module = (PatNum, say) => say(200, { ...family(PatNum), ...field("Blue garage") });
  const after = { Operation: "getFamilyModule", Result: "There", Body: { ...family(912), ...field("Yard") } };
  others["PUT /api/v1/patfields/7"] = (say) => say(200, { PatFieldNum: 7, FieldValue: "Yard", Screen: after });
  open("/patients/912/family");
  const button = await screen.findByRole("button", { name: "Change Parking: Blue garage" });
  fireEvent.click(button);
  let box = screen.getByRole("textbox", { name: "Parking" });
  expect(document.activeElement).toBe(box);
  fireEvent.change(box, { target: { value: "Yard" } });
  fireEvent.keyDown(box, { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change Parking: Blue garage" }));
  expect(asked.some(({ name }) => name.startsWith("PUT"))).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: /^Change Parking/ }));
  box = screen.getByRole("textbox", { name: "Parking" });
  fireEvent.change(box, { target: { value: "Yard" } });
  const count = reads().length;
  fireEvent.keyDown(box, { key: "Enter" });
  expect(await screen.findByRole("button", { name: "Change Parking: Yard" })).toBeTruthy();
  const sent = asked.find(({ name }) => name.startsWith("PUT"));
  expect(sent?.body).toEqual({ FieldValue: "Yard" });
  expect(sent?.headers.get("If-Match")).toBe('"Blue garage"');
  expect(sent?.headers.get("Openpms-Screen")).toContain("getFamilyModule?PatNum=912");
  // The save's answer has brought the page.
  expect(reads()).toHaveLength(count);
});

test("a field that a colleague has changed meanwhile shows both, and a date that is none isn't sent (22)", async () => {
  let now = "Blue garage";
  module = (PatNum, say) =>
    say(200, { ...family(PatNum), PatFields: [{ PatFieldNum: 7, FieldName: "Parking", FieldValue: now }] });
  others["PUT /api/v1/patfields/7"] = (say) => say(412, problem(412, "precondition_failed"));
  open("/patients/912/family");
  fireEvent.click(await screen.findByRole("button", { name: /^Change Parking/ }));
  const box = screen.getByRole("textbox", { name: "Parking" });
  fireEvent.change(box, { target: { value: "Yard" } });
  now = "Street";
  fireEvent.click(screen.getByRole("button", { name: "Save Parking" }));
  expect(await screen.findByText("Stored now: Street")).toBeTruthy();
  expect(screen.getByText(/Someone else changed this just now/)).toBeTruthy();
  expect((screen.getByRole("textbox", { name: "Parking" }) as HTMLInputElement).value).toBe("Yard");

  fireEvent.click(screen.getByRole("button", { name: /^Change Member since/ }));
  const date = screen.getByRole("textbox", { name: "Member since" });
  fireEvent.change(date, { target: { value: "13/45" } });
  fireEvent.keyDown(date, { key: "Enter" });
  await pause();
  expect(asked.some(({ name }) => name.startsWith("POST /api/v1/patfields"))).toBe(false);
  expect(date.getAttribute("aria-invalid")).toBe("true");

  fireEvent.click(screen.getByRole("checkbox", { name: "Newsletter" }));
  await waitFor(() =>
    expect(asked.find(({ name }) => name === "POST /api/v1/patfields")?.body).toEqual({
      PatNum: 912,
      FieldName: "Newsletter",
      FieldValue: "1",
    }),
  );
});

test("a patient field that can't be read holds up nothing else on the page, and never goes out itself (22)", async () => {
  granted = ["FamilyModule", "PatientEdit", "PatientSSNView"];
  others["POST /api/v1/patients/912/ShowField"] = (say) => say(200, { SSN: "900000001" });
  others["POST /api/v1/patients/913/SetGuarantor"] = (say) => say(200, { Guarantor: 913, Members: [] });
  open("/patients/912/family");
  fireEvent.click(await screen.findByRole("button", { name: /^Change Member since/ }));
  const date = screen.getByRole("textbox", { name: "Member since" });
  fireEvent.change(date, { target: { value: "13/45" } });

  fireEvent.click(within(await card("Patient information")).getByRole("button", { name: /^View/ }));
  expect(await screen.findByText("900-00-0001")).toBeTruthy();
  fireEvent.click(within(await more("More for Ben Sample")).getByRole("menuitem", { name: /Set Guarantor/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Set Guarantor" }));
  await waitFor(() =>
    expect(asked.filter(({ name }) => name === "POST /api/v1/patients/913/SetGuarantor")).toHaveLength(1),
  );

  fireEvent.keyDown(date, { key: "Enter" });
  await pause();
  expect(asked.some(({ name }) => name.includes("/patfields"))).toBe(false);
  expect((date as HTMLInputElement).value).toBe("13/45");
});

test("payor types: one is added beside the page, and one with the day of another isn't sent (33)", async () => {
  const first = { PayorTypeNum: 1, PatNum: 912, DateStart: "2019-04-02", SopCode: "EX002", Note: "" };
  let all = [first];
  others["GET /api/v1/payortypes"] = (say) => say(200, { Items: all });
  others["POST /api/v1/payortypes"] = (say) => {
    all = [first, { ...first, PayorTypeNum: 2, DateStart: "2024-01-01", SopCode: "EX001" }];
    return say(201, all[1]);
  };
  open("/patients/912/family");
  const list = await card("Payor types");
  expect(await within(list).findByText("EX002 - Self-pay")).toBeTruthy();
  fireEvent.click(within(list).getByRole("button", { name: "Add" }));
  const panel = await screen.findByRole("complementary", { name: "Add payor type" });
  await expectNoAxeFaults();
  const save = () => fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  save();
  expect(await within(panel).findByText("Please select an Sop Code.")).toBeTruthy();
  fireEvent.change(within(panel).getByRole("combobox", { name: "Payor Type" }), { target: { value: "0" } });
  const start = within(panel).getByRole("textbox", { name: "Start Date" });
  fireEvent.change(start, { target: { value: "04/02/2019" } });
  save();
  expect(await within(panel).findByText(/There is already a payor type/)).toBeTruthy();
  fireEvent.change(start, { target: { value: "01/01/2024" } });
  save();
  expect(await within(list).findByText("EX001 - Private insurance")).toBeTruthy();
  expect(screen.queryByRole("complementary", { name: "Add payor type" })).toBeNull();
  expect(asked.filter(({ name }) => name === "POST /api/v1/payortypes").map(({ body }) => body)).toEqual([
    { PatNum: 912, DateStart: "2024-01-01", SopCode: "EX001", Note: "" },
  ]);
});

test("a payor type opens by double click, and is deleted only after a question, as it was read (33)", async () => {
  const first = { PayorTypeNum: 1, PatNum: 912, DateStart: "2019-04-02", SopCode: "EX002", Note: "" };
  let all = [first];
  others["GET /api/v1/payortypes"] = (say) => say(200, { Items: all });
  others["GET /api/v1/payortypes/1"] = () =>
    new Response(JSON.stringify(first), { headers: { "Content-Type": "application/json", ETag: '"one"' } });
  others["DELETE /api/v1/payortypes/1"] = (say) => {
    all = [];
    return say(204);
  };
  const deleted = () => asked.filter(({ name }) => name.startsWith("DELETE"));
  open("/patients/912/family");
  const list = await card("Payor types");
  fireEvent.doubleClick(await within(list).findByText("EX002 - Self-pay"));
  const ask = async (answer: string) => {
    const button = await screen.findByRole("button", { name: "Delete" });
    expect(screen.getByRole("complementary", { name: "Edit payor type" }).contains(button)).toBe(true);
    fireEvent.click(button);
    const question = await screen.findByRole("dialog");
    fireEvent.click(within(question).getByRole("button", { name: answer }));
  };
  await ask("Cancel");
  await pause();
  expect(deleted()).toEqual([]);
  await ask("Delete");
  await waitFor(() => expect(within(list).queryByText("EX002 - Self-pay")).toBeNull());
  expect(deleted()[0]?.headers.get("If-Match")).toBe('"one"');
});

test("a colleague's change of a payor type leaves what one types, and nothing of theirs is written over unseen", async () => {
  const row = (Note: string) => ({ PayorTypeNum: 1, PatNum: 912, DateStart: "2019-04-02", SopCode: "EX002", Note });
  let now = row("");
  let etag = '"one"';
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ETag: etag } });
  const puts = () => asked.filter(({ name }) => name === "PUT /api/v1/payortypes/1");
  others["GET /api/v1/payortypes"] = (say) => say(200, { Items: [now] });
  others["GET /api/v1/payortypes/1"] = () => answer(200, now);
  others["PUT /api/v1/payortypes/1"] = () => {
    if (puts().at(-1)?.headers.get("If-Match") === etag) return answer(200, now);
    const title = "It changed since you read it";
    return answer(412, { ...problem(412, "precondition_failed"), type: "/problems/precondition-failed", title });
  };
  open("/patients/912/family");
  const list = await card("Payor types");
  fireEvent.doubleClick(await within(list).findByText("EX002 - Self-pay"));
  const note = await screen.findByRole("textbox", { name: "Note" });
  const panel = screen.getByRole("complementary", { name: "Edit payor type" });
  fireEvent.change(note, { target: { value: "Mine" } });
  now = { ...row(""), DateStart: "2019-05-01" };
  etag = '"two"';
  Stream.last?.say("change", { EventNum: 9, Type: "payortype.updated", PatNum: 912, Objects: [], Data: {} });
  await pause();
  const typed = () => (within(panel).getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value;
  expect(typed()).toBe("Mine");
  const save = () => fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  save();
  expect(await within(panel).findByText(/Someone else changed this just now/)).toBeTruthy();
  expect(typed()).toBe("Mine");
  save();
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit payor type" })).toBeNull());
  expect(puts().map(({ body }) => body)).toEqual([
    { DateStart: "2019-04-02", SopCode: "EX002", Note: "Mine" },
    { DateStart: "2019-05-01", SopCode: "EX002", Note: "Mine" },
  ]);
});

test("insurance that can't be read leaves the rest of the page as it is, and Retry reads it", async () => {
  let isAway = true;
  const item = {
    PatPlan: { PatPlanNum: 1, Ordinal: 1, Relationship: "Spouse" },
    InsSub: { SubscriberID: "SI-004417" },
    InsPlan: { GroupName: "Sample PPO" },
    Carrier: { CarrierName: "Sample Insurance" },
    SubscriberName: "Jon Demo",
    IsTerminated: true,
    AnnualMax: 1500,
    Remaining: 1177.4,
    RemainingAfterPending: 1050,
  };
  others["GET /api/v1/patplans/Summary"] = (say) =>
    isAway ? say(400, problem(400, "made_up")) : say(200, { PatNum: 912, Items: [item] });
  open("/patients/912/family");
  const insurance = await card("Insurance");
  const retry = await within(insurance).findByRole("button", { name: "Retry" });
  expect(await card("Recall")).toBeTruthy();
  isAway = false;
  fireEvent.click(retry);
  expect(await within(insurance).findByText("$1,050 of $1,500 left")).toBeTruthy();
  for (const mark of ["Primary", "Ended"]) expect(within(insurance).getByText(mark)).toBeTruthy();
});

test("a colleague's change of the family is read again by itself; another family's isn't", async () => {
  open("/patients/912/family");
  await card("Recall");
  const count = reads().length;
  change(5000);
  await pause();
  expect(reads()).toHaveLength(count);
  module = (_, say) => say(200, { ...family(912), Recalls: [] });
  change(913, 10);
  expect(await screen.findByText("No recalls.")).toBeTruthy();
});

test("who was deleted meanwhile, who is archived, and a module one may not open (37, 38)", async () => {
  module = (_, say) => say(404, problem(404, "not_found"));
  open("/patients/912/family");
  expect(await screen.findByText("Selected patient has been deleted by another workstation.")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Family" })).toBeTruthy();
  await expectNoAxeFaults();
  cleanup();

  module = (_, say) => say(403, problem(403, "patient_archived"));
  open("/patients/912/family");
  expect(await screen.findByText(/"Archived Patient Select"/)).toBeTruthy();
  cleanup();

  module = (_, say) => say(403, problem(403, "not_granted", { Permissions: ["FamilyModule"] }));
  open("/patients/912/family");
  expect(await screen.findByText('You need the permission "Family Module".')).toBeTruthy();
});

test("without the permission for the module, and while it isn't known, nothing of the patient is asked for", async () => {
  granted = ["PatientEdit"];
  open("/patients/912/family");
  expect(await screen.findByText('You need the permission "Family Module".')).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "Not authorized" })).toBeTruthy();
  expect(reads()).toEqual([]);
  await expectNoAxeFaults();
  cleanup();

  // Permissions that can't be read keep nobody from the page: the API decides.
  others["GET /api/v1/auth/me"] = (say) => say(400, problem(400, "made_up"));
  open("/patients/912/family");
  await waitFor(() => expect(reads()).toHaveLength(1));
});

test("without an answer it says so, tries again by itself, and keeps what is there (39)", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let isAway = true;
  module = (PatNum, say) => (isAway ? say(503, problem(503, "api_unreachable")) : say(200, family(PatNum)));
  open("/patients/912/family");
  await waitFor(() => expect(reads()).toHaveLength(1));
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  expect(await screen.findByText("The patient cannot be shown now.")).toBeTruthy();
  expect(screen.getByText(/Open PMS keeps trying/)).toBeTruthy();
  isAway = false;
  await act(() => vi.advanceTimersByTimeAsync(11_000));
  await card("Recall");

  isAway = true;
  change(912, 11);
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  expect(await screen.findByText(/What you see may have changed since/)).toBeTruthy();
  expect(screen.getByRole("region", { name: "Recall" })).toBeTruthy();
  isAway = false;
  await act(() => vi.advanceTimersByTimeAsync(11_000));
  await waitFor(() => expect(screen.queryByText(/What you see may have changed since/)).toBeNull());
});

test("an answer for the patient before that comes late isn't shown (40)", async () => {
  let late: ((answer: Response) => void) | undefined;
  const now = module;
  vi.stubGlobal("fetch", (address: string, how: object) =>
    address.includes("familymodules/912") ? new Promise<Response>((done) => (late = done)) : serve(address, how),
  );
  open("/patients/912/family");
  await waitFor(() => expect(late).toBeTruthy());
  act(() => {
    window.history.pushState(null, "", "/patients/913/family");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const information = await card("Patient information");
  expect(within(information).getByText("913")).toBeTruthy();
  const headers = { "Content-Type": "application/json" };
  late?.(now(912, (status, body) => new Response(JSON.stringify(body), { status, headers })));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(within(await card("Patient information")).queryByText("912")).toBeNull();
});

test("Workflow history leads to what the workflow has sent this patient (25)", async () => {
  open("/patients/912/family");
  fireEvent.click(
    within(await more("More for patient information")).getByRole("menuitem", { name: /Workflow history/ }),
  );
  await waitFor(() =>
    expect(window.location.pathname + window.location.search).toBe("/workflow?tab=history&patient=912"),
  );
});
