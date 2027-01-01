// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet in its frame, against made-up answers: what comes first, what is saved, and what happens when that goes wrong.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";

/** Hand to patient isn't offered yet. What is built for it is tried here all the same. */
const handing = vi.hoisted(() => ({ why: undefined as string | undefined }));
vi.mock("../later", async (original) => ({
  ...(await original<typeof import("../later")>()),
  get whyNotHanded() {
    return handing.why;
  },
}));

giveSizes();
// What a browser knows by itself.
document.head.append(Object.assign(document.createElement("style"), { textContent: "[hidden] { display: none }" }));

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const at = "2027-01-11T09:00:00-08:00";
const field = (FieldType: string, YPos: number, more: object) => ({
  FieldType,
  FieldName: "misc",
  FieldValue: "",
  FontSize: 10,
  XPos: 200,
  YPos,
  Width: 200,
  Height: 17,
  ...more,
});
const words = (YPos: number, FieldValue: string) =>
  field("StaticText", YPos, { FieldName: "", XPos: 50, Width: 140, FieldValue });
const layout = () => [
  words(50, "City"),
  field("InputField", 50, { FieldName: "City", TabOrder: 2, IsRequired: true }),
  words(80, "Physician"),
  field("InputField", 80, { FieldValue: "Dr. Model", TabOrder: 1 }),
  field("CheckBox", 110, { RadioButtonGroup: "Smoke", ReportableName: "Yes", TabOrder: 3 }),
  field("CheckBox", 110, { XPos: 300, RadioButtonGroup: "Smoke", ReportableName: "No", FieldValue: "X", TabOrder: 4 }),
  field("ComboBox", 140, { ReportableName: "Contact", FieldValue: ";Phone|Text" }),
  words(170, "Patient"),
  field("SigBox", 190, { FieldName: "", XPos: 50, Width: 362, Height: 79, CanElectronicallySign: true }),
];
const sheet = (more = {}) => ({
  SheetType: "PatientForm",
  PatNum: 912,
  DateTimeSheet: at,
  Description: "Registration",
  Width: 850,
  Height: 1100,
  FontSize: 10,
  SheetDefNum: 72,
  ShowInTerminal: 0,
  ...more,
});
const lists: Record<string, unknown[]> = {
  SheetDefs: [
    { SheetDefNum: 72, Description: "Registration", SheetType: "PatientForm", BypassGlobalLock: "NeverBypass" },
  ],
  Userods: [{ UserNum: 1, UserName: "Fran Dummy", ProvNum: null }],
};

interface Asked {
  method: string;
  path: string;
  // biome-ignore lint/suspicious/noExplicitAny: what was sent, looked at field by field
  body: any;
  key: string | null;
  match: string | null;
}
let granted: string[];
let asked: Asked[];
let stored: { sheet: ReturnType<typeof sheet>; isSigned: boolean; version: number };
/** What the next save comes to: lost on the way, or a refusal. */
let next: ("lost" | [status: number, code: string])[];
const saves = () => asked.filter(({ path }) => path === "/sheets/Save");
const wasAsked = (path: string) => asked.filter((one) => one.path.startsWith(path)).length;

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown, etag?: string) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
    });
  const no = (status: number, code: string) =>
    say(status, { type: "about:blank", title: "It went wrong", status, code });
  const path = address.replace("/api/v1", "");
  const given = body ? JSON.parse(body) : undefined;
  const sent = new Headers(headers);
  asked.push({ method, path, body: given, key: sent.get("Idempotency-Key"), match: sent.get("If-Match") });
  const [plain = ""] = path.split("?");
  const whole = (SheetNum: number) =>
    say(
      200,
      {
        Sheet: { ...stored.sheet, SheetNum },
        Fields: layout().map((one, index) => ({ ...one, SheetFieldNum: index + 1, SheetNum })),
        Signatures: [{ SheetFieldNum: 9, IsSigned: stored.isSigned, Valid: stored.isSigned || null }],
      },
      `"${stored.version}"`,
    );
  if (plain === "/app/session") return say(200, { ...session, CanHandOver: true });
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (plain === "/referencedata") {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (/^\/accountmodules\/\d+$/.test(plain)) return say(200, {});
  if (plain === "/patients/912/Forms") return say(200, { PatNum: 912, Forms: [], Covers: { PatNums: [912] } });
  if (plain === "/sheets/7")
    return method === "DELETE" ? say(204, undefined) : say(200, { ...stored.sheet, SheetNum: 7 });
  if (plain === "/sheets/7/Whole") return whole(7);
  if (plain === "/sheets/Fill") return say(200, { Sheet: stored.sheet, Fields: layout(), Grids: [] });
  if (plain === "/sheets/Save") {
    const now = next.shift();
    if (now === "lost") throw new TypeError("Failed to fetch");
    if (now) return no(...now);
    stored.version += 1;
    return whole(given.SheetNum ?? 31);
  }
  if (plain.startsWith("/audit/trail")) return say(204, undefined);
  if (plain === "/app/hand") return say(200, { ...session, CanHandOver: true, InHand: true });
  if (plain === "/app/signout") return say(204, undefined);
  if (plain === "/app/signin") return say(200, { Ways: ["Form"], IsNameTyped: true, Users: [] });
  return no(404, "not_found");
}

beforeEach(() => {
  granted = ["AccountModule", "SheetEdit", "SheetDelete"];
  asked = [];
  next = [];
  stored = { sheet: sheet(), isSigned: false, version: 1 };
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const choose = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "More" }).at(-1) as Element));
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name })));
};
const text = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const type = (name: string, value: string) => act(async () => void fireEvent.change(text(name), { target: { value } }));
async function open(address = "/forms/7?PatNum=912") {
  window.history.replaceState(null, "", address);
  const shown = render(<Frame />);
  await screen.findByRole("button", { name: "Save" }, { timeout: 5000 });
  return shown;
}
const where = () => window.location.pathname + window.location.search;

test("the patient is opened first and once, then the sheet is read, with its fields in the order of the layout", async () => {
  await open();
  const order = asked.map(({ path }) => path).filter((path) => /accountmodules|sheets/.test(path));
  expect(order).toEqual(["/accountmodules/912?Entries=false", "/sheets/7/Whole"]);
  expect(document.activeElement).toBe(text("Physician"));
  expect(text("Physician").value).toBe("Dr. Model");
  const main = within(screen.getByRole("main"));
  const fields = main.getAllByRole("textbox").map((one) => one.getAttribute("aria-label"));
  expect(fields.slice(0, 2)).toEqual(["Physician", "City"]);
  await expectNoAxeFaults();
});

test("nothing is asked for somebody who may not open the patient", async () => {
  granted = ["AppointmentsModule"];
  window.history.replaceState(null, "", "/forms/7?PatNum=912");
  render(<Frame />);
  await screen.findByText("You may not do this");
  expect([wasAsked("/sheets"), wasAsked("/accountmodules")]).toEqual([0, 0]);
});

test("without a patient in the address the sheet says whose it is, and the address of another is put right", async () => {
  await open("/forms/7");
  expect(wasAsked("/accountmodules/912")).toBe(1);
  cleanup();
  asked = [];
  await open("/forms/7?PatNum=5");
  const order = asked.map(({ path }) => path).filter((path) => /accountmodules|sheets/.test(path));
  expect(order).toEqual([
    "/accountmodules/5?Entries=false",
    "/sheets/7/Whole",
    "/accountmodules/912?Entries=false",
    "/sheets/7/Whole",
  ]);
  expect(where()).toBe("/forms/7?PatNum=912");
});

test("Save sends only what has changed, and goes back to the forms", async () => {
  await open();
  await type("City", "Salem");
  fireEvent.click(screen.getByRole("checkbox", { name: "Smoke: Yes" }));
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Smoke: No" }).checked).toBe(false);
  fireEvent.change(screen.getByRole("combobox", { name: "Contact" }), { target: { value: "Text" } });
  await press("Save");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  const [only, ...others] = saves();
  expect(others).toEqual([]);
  expect(only?.match).toBe('"1"');
  expect(only?.body).toEqual({
    SheetNum: 7,
    Sheet: {},
    Fields: [
      { SheetFieldNum: 1 },
      { SheetFieldNum: 2, FieldValue: "Salem" },
      { SheetFieldNum: 3 },
      { SheetFieldNum: 4 },
      { SheetFieldNum: 5, FieldValue: "X" },
      { SheetFieldNum: 6, FieldValue: "" },
      { SheetFieldNum: 7, FieldValue: "Text;Phone|Text" },
      { SheetFieldNum: 8 },
      { SheetFieldNum: 9 },
    ],
  });
});

test("what is required is asked for, but not for the kiosk", async () => {
  await open();
  await press("Save");
  screen.getByText("You must enter a value for City before continuing.");
  expect(document.activeElement).toBe(text("City"));
  expect(saves()).toEqual([]);
  await press("To Kiosk");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(saves()[0]?.body).toEqual({ SheetNum: 7, Sheet: {}, RequiredSkipped: true, ToKiosk: true });
});

test("a signed sheet is locked; unlocked, a change takes the signature", async () => {
  stored.isSigned = true;
  await open();
  expect(text("City").readOnly).toBe(true);
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Smoke: Yes" }).disabled).toBe(true);
  await press("Unlock");
  screen.getByRole("button", { name: /^Patient: Signed/ });
  await type("City", "Salem");
  screen.getByRole("button", { name: "Patient: The signature goes when you save. Sign here" });
  await press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body.ClearSignatures).toBe(true);
});

test("one signs by a button, and a later change takes it away again", async () => {
  await open();
  await type("City", "Salem");
  await press("Patient: Sign here");
  await press("Sign electronically");
  await expectNoAxeFaults();
  await press("Done");
  screen.getByRole("button", { name: "Patient: Signed electronically by Fran Dummy, not saved yet" });
  await type("City", "Bend");
  screen.getByText(/the signature is gone\. Sign again/);
  await press("Patient: Sign here");
  await press("Sign electronically");
  await press("Done");
  await press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body.Fields[8]).toEqual({ SheetFieldNum: 9, Signature: { Digital: true } });
});

test("while nobody knows whether it was saved nothing changes, and Retry sends the same with the same key", async () => {
  next = ["lost"];
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/The sheet may be saved already/);
  expect(text("City").readOnly).toBe(true);
  expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  const [first, second] = saves();
  expect(second).toEqual(first);
  expect(first?.key).toBeTruthy();
});

test("a server that is still away doesn't open the page again: no second sheet can come of it", async () => {
  next = ["lost", [502, "api_unreachable"]];
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/The sheet may be saved already/);
  await press("Retry");
  await waitFor(() => expect(saves()).toHaveLength(2));
  screen.getByText(/The sheet may be saved already/);
  expect(text("City").readOnly).toBe(true);
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(new Set(saves().map(({ key }) => key)).size).toBe(1);
});

test("when the server can't say it any more, a person looks before a new sheet is saved again", async () => {
  next = ["lost", [409, "save_in_doubt"]];
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/The sheet may be saved already/);
  await press("Retry");
  await screen.findByText(/Look in the patient's Forms/);
  expect(text("City").readOnly).toBe(true);
  await press("It isn't there");
  expect(text("City").readOnly).toBe(false);
  expect(text("City").value).toBe("Salem");
  expect(saves()).toHaveLength(2);
});

test("Hand to patient stands there, and isn't offered yet", async () => {
  const { whyNotHanded } = await vi.importActual<typeof import("../later")>("../later");
  expect(whyNotHanded).toBe("Not here yet: use the Windows app.");
  handing.why = whyNotHanded;
  try {
    await open();
    const button = screen.getByRole("button", { name: "Hand to patient" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(wasAsked("/app/hand")).toBe(0);
    expect(saves()).toEqual([]);
  } finally {
    handing.why = undefined;
  }
});

const handOver = async () => {
  await press("Hand to patient");
  await screen.findByRole("button", { name: "Give back" });
};
const handed = () => within(screen.getByRole("dialog", { name: "Registration" }));

test("in a patient's hands there is the paper and nothing of the staff, and Done saves it as theirs", async () => {
  await open();
  await handOver();
  const frame = handed();
  expect(asked.find(({ path }) => path === "/app/hand")?.body).toEqual({
    Saves: [{ Method: "POST", Address: "/sheets/Save" }],
    Reads: [],
  });
  const buttons = frame.getAllByRole("button").map((one) => one.getAttribute("aria-label") ?? one.textContent);
  expect(buttons).toEqual(["Give back", "Patient: Sign here", "Done"]);
  await act(async () => void fireEvent.click(frame.getByRole("button", { name: "Done" })));
  frame.getByText("You must enter a value for City before continuing.");
  expect(document.activeElement).toBe(frame.getByRole("textbox", { name: "City" }));
  await act(
    async () => void fireEvent.change(frame.getByRole("textbox", { name: "City" }), { target: { value: "Bend" } }),
  );
  await act(async () => void fireEvent.click(frame.getByRole("button", { name: /^Patient:/ })));
  // Nobody of the staff signs here, by a button or by a second sign-in.
  expect(screen.queryByRole("button", { name: "Sign electronically" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Change User" })).toBeNull();
  await expectNoAxeFaults();
  await act(
    async () =>
      void fireEvent.click(
        within(screen.getByRole("dialog", { name: "Patient" })).getByRole("button", { name: "Back to the form" }),
      ),
  );
  await act(async () => void fireEvent.click(frame.getByRole("button", { name: "Done" })));
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.body).toMatchObject({ SheetNum: 7, InKiosk: true });
  expect(saves()[0]?.body.Fields[1]).toEqual({ SheetFieldNum: 2, FieldValue: "Bend" });
  await screen.findByText("Thank you. Please give this back to our staff.");
});

test("a new sheet is stored before the patient gets it, and given back without Done it is still there for the staff", async () => {
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await handOver();
  expect(where()).toBe("/forms/31?PatNum=912");
  expect(saves()[0]?.body.RequiredSkipped).toBe(true);
  const city = handed().getByRole("textbox", { name: "City" });
  await act(async () => void fireEvent.change(city, { target: { value: "Bend" } }));
  await press("Give back");
  // The patient is asked first, as the answer isn't saved.
  await press("Give back anyway");
  await screen.findByText("Thank you. Please give this back to our staff.");
  await act(async () => setSession({ ...session, SessionId: "s2" }));
  localStorage.clear();
  await act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: null })));
  await screen.findByText(/gave this back without Done/);
  expect(text("City").value).toBe("Bend");
  expect(saves()).toHaveLength(1);
});

test("changed by somebody else: one is asked before it is overwritten", async () => {
  next = [[412, "precondition_failed"]];
  await open();
  await type("City", "Salem");
  stored.version = 5;
  await press("Save");
  await screen.findByText(/those changes will be overwritten/);
  await press("Overwrite them");
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves().map(({ match }) => match)).toEqual(['"1"', '"5"']);
});

test("a refusal stays on the page with its words, and what was typed too", async () => {
  next = [[422, "state_invalid"]];
  await open();
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/Not saved\. It went wrong/);
  expect(text("City").value).toBe("Salem");
  expect(text("City").readOnly).toBe(false);
});

test("a copy is a new sheet of now, and the audit trail says from which", async () => {
  await open("/forms/0?PatNum=912&From=7&How=copy");
  expect(wasAsked("/sheets/Fill")).toBe(0);
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(wasAsked("/audit/trail")).toBe(1));
  const [only] = saves();
  expect(only?.body.SheetNum).toBeUndefined();
  expect(only?.body.Sheet.DateTimeSheet).toMatch(/^2027-01-12T09:05/);
  expect(asked.find(({ path }) => path.startsWith("/audit/trail"))?.body).toEqual({
    Lines: [{ Kind: "SheetCopied", SheetNum: 7 }],
  });
});

test("Pre-Fill fills the layout anew with the earlier sheet", async () => {
  await open("/forms/0?PatNum=912&From=7&How=prefill");
  expect(asked.find(({ path }) => path === "/sheets/Fill")?.body).toEqual({
    SheetDefNum: 72,
    PatNum: 912,
    FromSheetNum: 7,
  });
});

test("an examination stays open after Save, and a new one goes on with its number", async () => {
  stored.sheet = sheet({ SheetType: "ExamSheet" });
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(where()).toBe("/forms/31?PatNum=912"));
  expect(wasAsked("/accountmodules/912")).toBe(1);
  // Nothing was read again: the page goes on with what the save has answered.
  expect(wasAsked("/sheets/31")).toBe(0);
  await type("City", "Bend");
  await press("Save & Close");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(saves().map(({ body, match }) => [body.SheetNum, match])).toEqual([
    [undefined, null],
    [31, '"2"'],
  ]);
});

test("without the permission one reads; nothing is printed here yet", async () => {
  granted = ["AccountModule"];
  await open();
  screen.getByText(/This sheet can only be read/);
  expect(text("City").readOnly).toBe(true);
  const print = screen.getByRole("button", { name: "Print" });
  expect(print.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(print.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "Not here yet: use the Windows app.",
  );
  expect(saves()).toEqual([]);
});

test("Delete asks first", async () => {
  await open();
  await choose("Delete");
  await press("Delete");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(asked.find(({ method }) => method === "DELETE")).toMatchObject({ path: "/sheets/7", match: '"1"' });
});
