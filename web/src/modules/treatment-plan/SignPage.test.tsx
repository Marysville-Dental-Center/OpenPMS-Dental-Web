// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign TP in its frame: on the computer's own screen, and in the patient's hands.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { noteServerTime } from "../../app/clock";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { Plan } from "./answers";
import { listsAnswer, planAnswer, savedAnswer, screenAnswer } from "./invented";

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
const layout = {
  SheetsDefaultTreatmentPlan: "73",
  PracticeTitle: "Example Dental Practice",
  TreatPlanSaveSignedToPdf: "1",
};
const boxes = (more = {}) => ({
  SheetFieldDefs: [
    { FieldType: "SigBox", FieldName: "Patient" },
    { FieldType: "InputField", FieldName: "SignatureText" },
    { FieldType: "SigBoxPractice", FieldName: "Practice", CanElectronicallySign: true, ...more },
  ].map((one) => ({ SheetDefNum: 73, Language: "", ...one })),
});

interface Asked {
  method: string;
  address: string;
  headers: Headers;
  body: Record<string, unknown> | undefined;
}
type Reply = [status: number, body?: unknown];
const asked: Asked[] = [];
let plans: Plan[] = [];
let canHandOver = true;
/** The session: with the staff, with the patient, or ended. */
let held: "no" | "yes" | "ended" = "no";
let lists = listsAnswer(layout, [], boxes());
/** Counts up when somebody changes the plans: "" at first. */
let version = "";
let onSign: () => Reply | "lost" = () => [200, { DeclinedTreatPlanNums: [], ChangedTreatPlanNums: [] }];

const row = (number: number, PatAmt: number, Descript: string) =>
  savedAnswer(number, { FeeAmt: 200, PatAmt, Descript });
const no = (status: number, code: string): Reply => [status, { type: "", title: "", status, code }];

function answer({ method, address }: Asked): Reply | "lost" {
  const [path = ""] = address.split("?");
  if (path === "/app/signin" && method === "GET") return [200, { Ways: ["Form"], IsNameTyped: true, Users: [] }];
  if (path === "/app/signin") {
    held = "no";
    return [200, { ...session, SessionId: "s2", CanHandOver: canHandOver }];
  }
  if (path === "/app/signout") {
    held = "ended";
    return [204];
  }
  if (held === "ended") return no(401, "not_signed_in");
  if (path === "/app/session") return [200, { ...session, CanHandOver: canHandOver, InHand: held === "yes" }];
  if (held === "yes" && !(method === "POST" && path.endsWith("/Sign"))) return no(403, "in_hand");
  if (path === "/app/hand") {
    held = "yes";
    return [200, { ...session, CanHandOver: true, InHand: true }];
  }
  if (path.endsWith("/Sign")) return onSign();
  if (path === "/api/v1/patients/Search")
    return [200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false }];
  if (path === "/api/v1/auth/me")
    return [200, { Permissions: ["TPModule", "TreatPlanSign"].map((PermType) => ({ PermType })) }];
  if (path === "/api/v1/capabilities") return [200, { TimeZone: "America/Los_Angeles" }];
  if (path === "/api/v1/referencedata") return [200, lists];
  if (path === "/api/v1/treatplanmodules/912")
    return [
      200,
      {
        ...screenAnswer(912, {
          TreatPlans: plans,
          ETags: plans.map((one) => ({
            Resource: "treatplans",
            Key: one.TreatPlanNum,
            ETag: `"p${one.TreatPlanNum}${version}"`,
          })),
        }),
        Patient: { PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" },
      },
    ];
  const one = plans.find(({ TreatPlanNum }) => path === `/api/v1/treatplans/${TreatPlanNum}`);
  if (one)
    return [
      200,
      { TreatPlanNum: one.TreatPlanNum, PatNum: 912, Heading: one.Heading, TPStatus: "Saved", DateTP: one.DateTP },
    ];
  if (path === "/api/v1/audit/trail/Printing") return [204];
  return no(404, "not_found");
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
  noteServerTime("2026-12-31T20:00:00Z");
  held = "no";
  version = "";
  canHandOver = true;
  asked.length = 0;
  lists = listsAnswer(layout, [], boxes());
  onSign = () => [200, { DeclinedTreatPlanNums: [5], ChangedTreatPlanNums: [] }];
  plans = [
    planAnswer(4, "Saved", "Crown on 14", { DateTP: "2026-12-31", SavedRows: [row(40, 80, "Sample crown")] }),
    planAnswer(5, "Saved", "Filling on 14", { DateTP: "2026-12-31", SavedRows: [row(50, 30, "Sample filling")] }),
  ];
  vi.stubGlobal("EventSource", Stream);
  vi.stubGlobal("fetch", async (address: string, given: { method?: string; headers: Headers; body?: string }) => {
    const one = { method: "GET", ...given, address, body: given.body ? JSON.parse(given.body) : undefined };
    asked.push(one);
    if (/documents\/\d+\/File/.test(address))
      return new Response("%PDF-1.4 made up", { headers: { "Content-Type": "application/pdf" } });
    const reply = answer(one);
    if (reply === "lost") throw new TypeError("no answer");
    const [status, body] = reply;
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"v1"' },
    });
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  noteServerTime(new Date().toISOString());
  vi.unstubAllGlobals();
});

const open = async (address = "/treatment-plans/4/sign") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await waitFor(() => within(screen.getByRole("main")).getByRole("link", { name: "Demo, Ines" }));
};
const draw = (name: string) => {
  const box = screen.getByRole("img", { name });
  const at = (clientX: number, clientY: number) => ({ pointerId: 1, button: 0, clientX, clientY });
  fireEvent.pointerDown(box, at(10, 20));
  fireEvent.pointerMove(box, at(60, 40));
  fireEvent.pointerUp(box, at(60, 40));
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const signs = () => asked.filter(({ address }) => address.endsWith("/Sign"));
const strokes = {
  Strokes: [
    [
      [10, 20],
      [60, 40],
    ],
  ],
  BoxWidth: 362,
  BoxHeight: 79,
};
const signIn = async () => {
  fireEvent.change(await screen.findByLabelText("Windows account"), { target: { value: "fdummy" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "invented" } });
  press("Sign in");
};
const giveBack = "Thank you. Please give this back to our staff.";

test("on this screen: the rows and sums in the place of the paper, both sign, and it goes back to the plan", async () => {
  canHandOver = false;
  await open();
  const sheet = within(screen.getByRole("article", { name: "What is signed" }));
  expect(sheet.getByText(/comes with a later version of the server/)).toBeTruthy();
  expect(sheet.getByRole("row", { name: /Total/ }).textContent).toContain("80.00");
  await expectNoAxeFaults();
  expect(screen.getByRole("button", { name: /Hand to patient/ }).getAttribute("aria-disabled")).toBe("true");
  draw("Patient sign here");
  fireEvent.change(screen.getByLabelText("Type name here"), { target: { value: "Ines Demo" } });
  press("Sign electronically");
  await screen.findByText("Signed electronically by Fran Dummy, not saved yet");
  press("Save");
  await waitFor(() => expect(location.pathname).toBe("/patients/912/treatment-plan"));
  expect(location.search).toBe("?plan=4");
  await screen.findByText(/Declined: Filling on 14/);
  expect(signs()).toHaveLength(1);
  expect(signs()[0]?.headers.get("If-Match")).toBe('"p4"');
  expect(signs()[0]?.body).toEqual({
    Patient: { SignatureText: "Ines Demo", ...strokes },
    Practice: { Digital: true },
    ExpectedPatAmt: 80,
    ClinicNum: 0,
  });
});

test("another option is another plan: what was drawn isn't taken along", async () => {
  await open();
  fireEvent.click(screen.getByRole("radio", { name: /Filling on 14/ }));
  await waitFor(() => expect(location.pathname).toBe("/treatment-plans/5/sign"));
  await screen.findByText(/^Filling on 14, saved/);
  expect(screen.getByText("When this one is signed, the other is marked as declined.")).toBeTruthy();
});

test("who signs for the practice: only a provider, where the layout says so", async () => {
  lists = listsAnswer(layout, [], boxes({ IsSigProvRestricted: true }));
  await open();
  const box = within(screen.getByRole("region", { name: "Practice sign here" }));
  expect(box.getAllByText(/you are not linked to a provider/).length).toBeGreaterThan(0);
  expect(box.getByRole("button", { name: "Change User" })).toBeTruthy();
  expect(box.getByRole("button", { name: /Sign electronically/ }).getAttribute("aria-disabled")).toBe("true");
});

test("when the plan changes while somebody signs, the signature was for the old one", async () => {
  await open();
  draw("Patient sign here");
  await screen.findByText("Signed here, not saved yet");
  plans = [{ ...(plans[0] as Plan), SavedRows: [row(40, 95, "Sample crown")] }, ...plans.slice(1)];
  Stream.last?.say("change", { Type: "system.changes_unknown", EventNum: 3 });
  await screen.findByText(/Look at it as it is now, and sign again/);
  expect(screen.queryByText("Signed here, not saved yet")).toBeNull();
});

test("any newer version of the plan is another one to sign, though its rows look the same; and the save goes with the one shown", async () => {
  await open();
  draw("Patient sign here");
  await screen.findByText("Signed here, not saved yet");
  version = "b";
  Stream.last?.say("change", { Type: "system.changes_unknown", EventNum: 3 });
  await screen.findByText(/Look at it as it is now, and sign again/);
  expect(screen.queryByText("Signed here, not saved yet")).toBeNull();
  draw("Patient sign here");
  press("Save");
  await waitFor(() => expect(signs()).toHaveLength(1));
  expect(signs()[0]?.headers.get("If-Match")).toBe('"p4b"');
});

test("a refusal says why, and nothing is lost of what was drawn", async () => {
  onSign = () => no(409, "signature_changed");
  await open();
  draw("Patient sign here");
  press("Save");
  await screen.findByText(/Someone else signed or changed this plan just now/);
  expect(screen.getByText("Signed here, not saved yet")).toBeTruthy();
  expect(location.pathname).toBe("/treatment-plans/4/sign");
});

const choice = "Which treatment do you choose?";
const hand = async () => {
  await open();
  press("Hand to patient");
  press("Hand over");
  await screen.findByRole("heading", { name: choice });
};
const saves = (...numbers: number[]) => ({
  Saves: numbers.map((one) => ({ Method: "POST", Address: `/treatplans/${one}/Sign` })),
});
const handed = () => asked.find(({ address }) => address === "/app/hand")?.body;
const pick = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));

test("the patient chooses between the options and signs the one chosen, with its own version", async () => {
  onSign = () => [200, { DeclinedTreatPlanNums: [4], ChangedTreatPlanNums: [] }];
  plans = plans.map((one) => ({ ...one, Note: `Note of ${one.Heading}` }));
  await hand();
  expect(handed()).toEqual(saves(4, 5));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("region", { name: "Crown on 14" }).textContent).toContain("You pay$80.00");
  expect(dialog.getByText(/When you sign, we note that you don't want our other offers/)).toBeTruthy();
  expect(dialog.getByText("Note of Crown on 14")).toBeTruthy();
  await expectNoAxeFaults();
  draw("Patient sign here");
  // What was signed was signed for the other one.
  pick(/Filling on 14/);
  expect(dialog.getByText(/^For: Filling on 14, \$30.00/)).toBeTruthy();
  expect(dialog.getByText("Note of Filling on 14")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Sign/ }).getAttribute("aria-disabled")).toBe("true");
  const before = asked.length;
  draw("Patient sign here");
  press("Sign");
  await screen.findByText(giveBack);
  // The signature, the end of the session, and what the sign-in asks. Nothing else went out but that somebody is there.
  const since = asked.slice(before).map(({ method, address }) => `${method} ${address}`);
  expect(since.filter((one) => one !== "POST /app/active")).toEqual([
    "POST /api/v1/treatplans/5/Sign",
    "POST /app/signout",
    "GET /app/signin",
  ]);
  const { headers, body } = signs()[0] as Asked;
  expect(headers.get("If-Match")).toBe('"p5"');
  expect(headers.get("Openpms-Screen")).toBeNull();
  expect(headers.get("Openpms-Sign-As")).toBeNull();
  expect(body).toEqual({ Patient: strokes, ExpectedPatAmt: 30, ClinicNum: 0 });
  await signIn();
  await screen.findByText("The patient chose Filling on 14.");
  press("Show it");
  await waitFor(() => expect(location.pathname).toBe("/treatment-plans/5/sign"));
});

test("what the patient signs is the version that was handed over, whatever has changed since", async () => {
  await open();
  press("Hand to patient");
  press("Hand over");
  // Told in the moment before the page knows that the patient has it.
  version = "c";
  Stream.last?.say("change", { Type: "system.changes_unknown", EventNum: 3 });
  await screen.findByRole("heading", { name: choice });
  draw("Patient sign here");
  press("Sign");
  await screen.findByText(giveBack);
  expect(signs()[0]?.headers.get("If-Match")).toBe('"p4"');
});

test("the staff says among which plans: five at most, the open one always", async () => {
  plans = [4, 5, 6, 7, 8, 9].map((number) =>
    planAnswer(number, "Saved", `Plan ${number}`, { SavedRows: [row(number * 10, number, "Sample crown")] }),
  );
  await open();
  press("Hand to patient");
  const box = (number: number) =>
    screen.getByRole("checkbox", { name: new RegExp(`Plan ${number}`) }) as HTMLInputElement;
  expect([4, 5, 6, 7, 8, 9].map((number) => box(number).checked)).toEqual([true, true, true, true, true, false]);
  expect([box(4).disabled, box(9).disabled]).toEqual([true, true]);
  await expectNoAxeFaults();
  for (const number of [5, 6, 7]) fireEvent.click(box(number));
  fireEvent.click(box(9));
  press("Hand over");
  await screen.findByRole("heading", { name: choice });
  expect(handed()).toEqual(saves(4, 8, 9));
});

test("one plan alone is handed over at once", async () => {
  plans = plans.slice(0, 1);
  await open();
  press("Hand to patient");
  await screen.findByRole("heading", { name: "Your treatment plan" });
  expect(handed()).toEqual(saves(4));
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByText(/our other offers/)).toBeNull();
});

test("a refusal in the patient's hands: give it back, and nothing is sent again", async () => {
  onSign = () => no(412, "precondition_failed");
  await hand();
  draw("Patient sign here");
  press("Sign");
  await screen.findByText(/isn't signed. Please give this back to our staff/);
  const button = screen.getByRole("button", { name: /^Sign/ });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(button);
  expect(signs()).toHaveLength(1);
  press("Give back");
  await signIn();
  // The staff reads what it was.
  await waitFor(() => expect(within(screen.getByRole("main")).getByRole("alert")).toBeTruthy());
});

test("when nobody knows whether it was signed, just the same can be sent once more, and nothing else", async () => {
  onSign = () => "lost";
  await hand();
  draw("Patient sign here");
  press("Sign");
  await screen.findByText(/We don't know whether your signature was saved. Press Sign once more/);
  expect(signs()).toHaveLength(1);
  const other = screen.getByRole("radio", { name: /Filling on 14/ }) as HTMLInputElement;
  expect(other.disabled).toBe(true);
  expect((within(screen.getByRole("dialog")).getByRole("textbox") as HTMLInputElement).readOnly).toBe(true);
  onSign = () => [200, { DeclinedTreatPlanNums: [5], ChangedTreatPlanNums: [] }];
  press("Sign");
  await screen.findByText(giveBack);
  const [first, second] = signs();
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  expect(second?.body).toEqual(first?.body);
});

test("a signed plan shows the copy that was kept; the audit trail has that once, and each print", async () => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
  plans = [{ ...(plans[0] as Plan), IsSignedByPatient: true, DocNum: 88, IsFileThere: true }];
  await open();
  await screen.findByText(/Document already signed and saved to PDF/);
  await waitFor(() => expect(asked.some(({ address }) => address.endsWith("/documents/88/File"))).toBe(true));
  const lines = () => asked.filter(({ address }) => address.endsWith("/Printing")).map(({ body }) => body?.Action);
  await waitFor(() => expect(lines()).toEqual(["Previewed"]));
  const frame = await waitFor(() => document.querySelector("iframe") as HTMLIFrameElement);
  Object.defineProperty(frame, "contentWindow", { value: { print: () => {}, focus: () => {} } });
  for (const count of [1, 2]) {
    await waitFor(() => fireEvent.click(screen.getByRole("button", { name: "Print" })));
    await waitFor(() => expect(lines()).toHaveLength(1 + count));
  }
  expect(lines()).toEqual(["Previewed", "Printed", "Printed"]);
  expect(asked.find(({ address }) => address.endsWith("/Printing"))?.body).toMatchObject({
    ...{ Kind: "SignedTreatPlan", TreatPlanNum: 4 },
  });
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a plan that isn't saved can't be signed", async () => {
  plans = [planAnswer(4, "Active", "Now", { Rows: [] })];
  await open();
  await screen.findByText(/You may only sign a saved TP/);
  expect(screen.queryByRole("img", { name: "Patient sign here" })).toBeNull();
});

const noFee = (number: number, more = {}) =>
  savedAnswer(number, { FeeAmt: 0, PatAmt: 0, Descript: "Sample guard", ToothNumTP: "", ...more });
const question = async () => within(await screen.findByRole("dialog", { name: "No fee" }));

test("what has no fee is asked about before the patient gets the plan, and not once more when it is signed here", async () => {
  // The same procedure in both plans is named once.
  plans = [
    planAnswer(4, "Saved", "One", { DateTP: "2026-12-31", SavedRows: [noFee(40, { ProcNumOrig: 7 })] }),
    planAnswer(5, "Saved", "Other", { DateTP: "2026-12-31", SavedRows: [noFee(50, { ProcNumOrig: 7 })] }),
  ];
  await open();
  press("Hand to patient");
  press("Hand over");
  const first = await question();
  first.getByText("Sample guard has no fee and would be shown as $0.00. Hand over anyway?");
  expect(document.activeElement).toBe(first.getByRole("button", { name: "Go back" }));
  fireEvent.click(first.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(handed()).toBeUndefined();
  draw("Patient sign here");
  press("Save");
  const second = await question();
  second.getByText("Sample guard has no fee and would be shown as $0.00. Sign anyway?");
  fireEvent.click(second.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(signs()).toHaveLength(0);
  press("Save");
  fireEvent.click((await question()).getByRole("button", { name: "Sign anyway" }));
  await waitFor(() => expect(signs()).toHaveLength(1));
});

test("once somebody has said yes the patient gets the plan, and it is signed without another question", async () => {
  plans = [planAnswer(4, "Saved", "One", { DateTP: "2026-12-31", SavedRows: [noFee(40, { ProcNumOrig: 7 })] })];
  await open();
  press("Hand to patient");
  fireEvent.click((await question()).getByRole("button", { name: "Hand over anyway" }));
  await screen.findByRole("heading", { name: "Your treatment plan" });
  draw("Patient sign here");
  press("Sign");
  await waitFor(() => expect(signs()).toHaveLength(1));
});
