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
let onSign: () => Reply = () => [200, { DeclinedTreatPlanNums: [], ChangedTreatPlanNums: [] }];

const row = (number: number, PatAmt: number, Descript: string) =>
  savedAnswer(number, { FeeAmt: 200, PatAmt, Descript });
const no = (status: number, code: string): Reply => [status, { type: "", title: "", status, code }];

function answer({ method, address }: Asked): Reply {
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
  if (held === "yes" && !(method === "POST" && path === "/api/v1/treatplans/4/Sign")) return no(403, "in_hand");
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
        ...screenAnswer(912, { TreatPlans: plans }),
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
    const [status, body] = answer(one);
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
  fireEvent.change(await screen.findByLabelText("User"), { target: { value: "fdummy" } });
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
  expect(signs()[0]?.headers.get("If-Match")).toBe('"v1"');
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

test("a refusal says why, and nothing is lost of what was drawn", async () => {
  onSign = () => no(409, "signature_changed");
  await open();
  draw("Patient sign here");
  press("Save");
  await screen.findByText(/Someone else signed or changed this plan just now/);
  expect(screen.getByText("Signed here, not saved yet")).toBeTruthy();
  expect(location.pathname).toBe("/treatment-plans/4/sign");
});

const hand = async () => {
  await open();
  press("Hand to patient");
  await screen.findByRole("heading", { name: "Your treatment plan" });
};

test("in the patient's hands: one plan to sign, the others to compare, and the session ends with the signature", async () => {
  await hand();
  expect(asked.find(({ address }) => address === "/app/hand")?.body).toEqual({
    Save: { Method: "POST", Address: "/treatplans/4/Sign" },
    Reads: [],
  });
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("region", { name: "Crown on 14" }).textContent).toContain("You pay$80.00");
  expect(dialog.getByRole("region", { name: "Filling on 14" })).toBeTruthy();
  expect(dialog.getByText(/the other is marked as declined. To choose another one, give this back/)).toBeTruthy();
  await expectNoAxeFaults();
  const before = asked.length;
  draw("Patient sign here");
  press("Sign");
  await screen.findByText(giveBack);
  // The signature, the end of the session, and what the sign-in asks. Nothing else went out.
  const since = asked.slice(before).map(({ method, address }) => `${method} ${address}`);
  expect(since).toEqual(["POST /api/v1/treatplans/4/Sign", "POST /app/signout", "GET /app/signin"]);
  expect(signs()[0]?.headers.get("Openpms-Screen")).toBeNull();
  expect(signs()[0]?.headers.get("Openpms-Sign-As")).toBeNull();
  expect(signs()[0]?.body).toEqual({ Patient: strokes, ExpectedPatAmt: 80, ClinicNum: 0 });
  await signIn();
  await screen.findByText(/Declined: Filling on 14/);
  expect(screen.getByRole("heading", { level: 1, name: "Sign TP" })).toBeTruthy();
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

test("a signed plan shows the copy that was kept, and the audit trail has it", async () => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
  plans = [{ ...(plans[0] as Plan), IsSignedByPatient: true, DocNum: 88, IsFileThere: true }];
  await open();
  await screen.findByText(/Document already signed and saved to PDF/);
  await waitFor(() => expect(asked.some(({ address }) => address.endsWith("/documents/88/File"))).toBe(true));
  await waitFor(() =>
    expect(asked.find(({ address }) => address.endsWith("/Printing"))?.body).toEqual({
      ...{ Kind: "SignedTreatPlan", TreatPlanNum: 4, Action: "Previewed" },
    }),
  );
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a plan that isn't saved can't be signed", async () => {
  plans = [planAnswer(4, "Active", "Now", { Rows: [] })];
  await open();
  await screen.findByText(/You may only sign a saved TP/);
  expect(screen.queryByRole("img", { name: "Patient sign here" })).toBeNull();
});
