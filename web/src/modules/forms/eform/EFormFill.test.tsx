// SPDX-License-Identifier: AGPL-3.0-or-later
// An eForm in its frame, against the made-up ones: what is asked, what is saved, and what a patient holds.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { backWithStaff } from "../../../app/hand";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { eFormAnswers } from "../made-up/eforms.mjs";

giveSizes();
document.head.append(Object.assign(document.createElement("style"), { textContent: "[hidden] { display: none }" }));

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2030-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const names = (PatNum: number, FName: string) => ({ PatNum, LName: "Demo", FName, MiddleI: "Q", Preferred: "Private" });
/** As the API says it: with more than a patient may see. */
const family = {
  PatNum: 912,
  PatPlans: [],
  Family: [names(911, "Jon"), names(912, "Ines")],
  InsSubs: [
    {
      InsSubNum: 7641,
      PlanNum: 7642,
      CarrierName: "Invented Dental Insurance",
      SubscriberName: names(911, "Jon"),
      SubscriberID: "ID-004417",
      DateEffective: "2019-02-03",
      IsPlanGone: false,
      IsPlanHidden: false,
    },
  ],
  InsPendings: [],
};

interface Asked {
  method: string;
  path: string;
  // biome-ignore lint/suspicious/noExplicitAny: what was sent, looked at member by member
  body: any;
  key: string | null;
  match: string | null;
}
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
  ) {
    super(title);
  }
}
let granted: string[];
let features: string[];
let asked: Asked[];
let answer: ReturnType<typeof eFormAnswers>;
/** What the next save comes to: lost on the way, or a refusal. */
let next: ("lost" | [status: number, code: string])[];
const saves = () => asked.filter(({ path }) => path === "/eforms/Save");
const wasAsked = (path: string) => asked.filter((one) => one.path.startsWith(path)).length;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, given?: unknown, etag?: string) =>
    new Response(given === undefined ? null : JSON.stringify(given), {
      status,
      headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
    });
  const no = (status: number, code: string, title = "It went wrong") =>
    say(status, { type: "about:blank", title, status, code });
  const { pathname, search, searchParams } = new URL(address, "http://x");
  const path = pathname.replace("/api/v1", "");
  const given = body ? JSON.parse(String(body)) : undefined;
  const sent = new Headers(headers);
  asked.push({
    method,
    path: path + search.replace(/^\?$/, ""),
    body: given,
    key: sent.get("Idempotency-Key"),
    match: sent.get("If-Match"),
  });
  if (path === "/app/session") return say(200, { ...session, CanHandOver: true });
  if (path === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities")
    return say(200, {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "forms", Resources: [{ Path: "/eforms", Since: "1.0", Features: features }] }],
    });
  if (path === "/patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (path === "/referencedata")
    return say(200, {
      Items: (searchParams.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (/^\/accountmodules\/\d+$/.test(path)) return say(200, {});
  if (path === "/patients/912/Forms") return say(200, { PatNum: 912, Forms: [], Covers: { PatNums: [912] } });
  if (path === "/patients/912/InsPlansToChoose") return say(200, family);
  if (path === "/app/hand") return say(200, { ...session, CanHandOver: true, InHand: true });
  if (path === "/app/signout") return say(204);
  if (path === "/app/signin") return say(200, { Ways: ["Form"], IsNameTyped: true, Users: [] });
  const now = path === "/eforms/Save" ? next.shift() : undefined;
  if (now === "lost") throw new TypeError("Failed to fetch");
  if (now) return no(...now);
  try {
    const request = { headers: Object.fromEntries([...sent].map(([name, value]) => [name.toLowerCase(), value])) };
    const made = answer({ method, path, given, request });
    return made ? say(made.body === undefined ? 204 : 200, made.body, made.etag) : no(404, "not_found");
  } catch (fault) {
    if (!(fault instanceof Refusal)) throw fault;
    return no(fault.status, fault.code, fault.message);
  }
}

beforeEach(() => {
  granted = ["AccountModule", "EFormEdit", "EFormDelete", "PatientEdit"];
  features = ["UnfinishedForms", "SignatureStrokes"];
  asked = [];
  next = [];
  answer = eFormAnswers({
    refuse: (status, code, title) => new Refusal(status, code, title),
    tell: () => {},
    now: () => "2026-12-31T10:00:00-08:00",
  });
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-31T17:05:30Z") });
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

async function open(address: string) {
  window.history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("button", { name: "Save" }, { timeout: 5000 });
}
const stored = "/forms/761?Is=eForm&PatNum=912";
const fresh = "/forms/0?Is=eForm&PatNum=912&EFormDefNum=752";
const where = () => window.location.pathname + window.location.search;
type Place = Pick<typeof screen, "getByRole" | "getByLabelText">;
const press = (name: string | RegExp, at: Place = screen) =>
  act(async () => void fireEvent.click(at.getByRole("button", { name })));
const tick = (name: string | RegExp, at: Place = screen) =>
  act(async () => void fireEvent.click(at.getByLabelText(name)));
const type = (name: string, value: string, at: Place = screen) =>
  act(async () => void fireEvent.change(at.getByRole("textbox", { name }), { target: { value } }));
/** A line across the box. */
const draw = (at: HTMLElement) =>
  act(async () => {
    const box = [...at.querySelectorAll("svg[role=img]")].at(-1) as SVGSVGElement;
    fireEvent.pointerDown(box, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(box, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(box, { pointerId: 1, clientX: 60, clientY: 40 });
  });

test("the patient is opened first, then the form is read; page by page, with what is asked there", async () => {
  await open(stored);
  const order = asked.map(({ path }) => path).filter((path) => /accountmodules|eforms/.test(path));
  expect(order).toEqual(["/accountmodules/912?Entries=false", "/eforms/761/Whole"]);
  screen.getByText("Page 1 of 3");
  screen.getByRole("textbox", { name: "First Name" });
  // Somebody of 42 has no guardian.
  expect(screen.queryByRole("textbox", { name: "Guardian" })).toBeNull();
  await expectNoAxeFaults();
  await press("Next page");
  screen.getByText("Page 2 of 3");
  expect(screen.queryByText(/Pick insurance/)).toBeNull();
  await tick("Existing");
  await tick(/^Invented Dental Insurance - subscriber: Jon Demo - ID: ID-004417/);
  await press("Next page");
  screen.getByRole("group", { name: "Your medications *" });
  await expectNoAxeFaults();
});

test("what is missing is named, each with a way to it, and nothing is sent", async () => {
  await open(stored);
  await type("First Name", "");
  await press("Save");
  expect(saves()).toEqual([]);
  screen.getByText(/4 answers are missing/);
  await press("If you do not have any allergies, you must check 'I have no allergies'");
  await screen.findByText("Page 3 of 3");
  await tick("I have no allergies *");
  await tick("None");
  await press("First Name is a required field");
  await screen.findByText("Page 1 of 3");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "First Name" })));
});

test("a new one: signed and saved whole, once, and then back to the list", async () => {
  await open(fresh);
  await tick("I have read this *");
  await draw(screen.getByRole("main"));
  await press("Save");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(saves()).toHaveLength(1);
  const [{ body }] = saves() as [Asked];
  expect(body).not.toHaveProperty("EFormNum");
  expect(body.EForm).toMatchObject({ PatNum: 912, EFormDefNum: 752 });
  expect(body.Fields).toHaveLength(3);
  expect(body.Fields[1].ValueString).toBe("X");
  expect(body.Fields[2].Signature.Strokes).toHaveLength(1);
});

test("an answer that is changed after the signature takes it away, and the page says so", async () => {
  await open(fresh);
  await draw(screen.getByRole("main"));
  await tick("I have read this *");
  screen.getByText(/The signature that was just drawn is gone/);
  await press("Save");
  screen.getByText(/One answer is missing/);
  expect(saves()).toEqual([]);
});

test("a stored signature shows as it was drawn; cleared, one signs anew", async () => {
  await open("/forms/762?Is=eForm&PatNum=912");
  const drawn = { name: "Signature *, as it was signed" };
  expect(screen.getByRole("img", drawn).querySelectorAll("path")).toHaveLength(2);
  screen.getByText(/^Signed 11\/17\/2025/);
  await expectNoAxeFaults();
  await press("Unlock");
  await press("Clear");
  expect(screen.queryByRole("img", drawn)).toBeNull();
  screen.getByText("Nothing is signed");
});

test("a form that is being filled says so, can't be printed, and Save finishes it, without the permission too", async () => {
  // As the staff stored it, before somebody else of them opens it.
  const post = (path: string, given: object) => answer({ method: "POST", path, given, request: { headers: {} } })?.body;
  const { EForm, Fields } = post("/eforms/Fill", { PatNum: 912, EFormDefNum: 752 }) as Record<string, object>;
  post("/eforms/Save", { EForm, Fields, RequiredSkipped: true });
  granted = ["AccountModule"];
  await open("/forms/791?Is=eForm&PatNum=912");
  screen.getByText(/This form is being filled/);
  expect(screen.queryByText(/can only be read/)).toBeNull();
  await press("Save");
  screen.getByText(/One answer is missing/);
  await tick("I have read this *");
  await draw(screen.getByRole("main"));
  await press("Save");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(saves().at(-1)?.body).not.toHaveProperty("RequiredSkipped");
});

test("a signed form is locked; after Unlock its signatures go with the first changed answer", async () => {
  await open("/forms/762?Is=eForm&PatNum=912");
  expect((screen.getByLabelText("I have read this *") as HTMLInputElement).disabled).toBe(true);
  await press("Unlock");
  await tick("I have read this *");
  screen.getByText(/This signature goes when the form is saved/);
  await tick("I have read this *");
  // As it was: nothing of it goes.
  expect(screen.queryByText(/This signature goes/)).toBeNull();
});

test("an answer whose question is hidden stays, is named, and can be cleared", async () => {
  await open(stored);
  await press("Next page");
  await press("Next page");
  await tick("I smoke");
  screen.getByText(/One answer stays in the form.*How much\?: Rarely/);
  await tick("I smoke");
  expect((screen.getByRole("textbox", { name: "How much?" }) as HTMLTextAreaElement).value).toBe("Rarely");
  await tick("I smoke");
  await press("Clear it");
  expect(screen.queryByText(/stays in the form/)).toBeNull();
});

test("a form that somebody else has saved meanwhile is overwritten only after a question", async () => {
  const post = (path: string, given: object, headers = {}) =>
    answer({ method: "POST", path, given, request: { headers } });
  const filled = post("/eforms/Fill", { PatNum: 912, EFormDefNum: 752 })?.body as { EForm: object; Fields: object[] };
  const first = post("/eforms/Save", { EForm: filled.EForm, Fields: filled.Fields, RequiredSkipped: true });
  const whole = first?.body as { Fields: { EFormFieldNum: number }[] };
  await open("/forms/791?Is=eForm&PatNum=912");
  await tick("I have read this *");
  await draw(screen.getByRole("main"));
  const same = whole.Fields.map(({ EFormFieldNum }) => ({ EFormFieldNum }));
  const theirs = { EFormNum: 791, EForm: { Description: "Theirs" }, Fields: same, RequiredSkipped: true };
  post("/eforms/Save", theirs, { "if-match": first?.etag });
  await press("Save");
  const question = await screen.findByRole("dialog", { name: "Changed meanwhile" });
  expect(saves().map(({ match }) => match)).toEqual([first?.etag]);
  await press("Cancel", within(question));
  expect(saves()).toHaveLength(1);
  expect((screen.getByLabelText("I have read this *") as HTMLInputElement).checked).toBe(true);
});

test("after a lost answer the very same goes again, with the same key, and nothing else before", async () => {
  next = ["lost"];
  await open(fresh);
  await tick("I have read this *");
  await draw(screen.getByRole("main"));
  await press("Save");
  await screen.findByText(/hasn't answered/);
  expect((screen.getByLabelText("I have read this *") as HTMLInputElement).disabled).toBe(true);
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  const [one, other] = saves();
  expect(saves()).toHaveLength(2);
  expect(other?.key).toBe(one?.key);
  expect(other?.body).toEqual(one?.body);
});

test("without the permission one reads", async () => {
  granted = ["AccountModule"];
  await open(stored);
  screen.getByText(/This form can only be read/);
  expect((screen.getByRole("textbox", { name: "First Name" }) as HTMLInputElement).readOnly).toBe(true);
  expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
});

test("what waits for the server says so at once", async () => {
  await open(stored);
  for (const name of ["Print", "Save to Images"])
    expect(screen.getByRole("button", { name }).getAttribute("aria-disabled"), name).toBe("true");
});

test("a server that keeps no unfinished form gives none to a patient, and the button says so", async () => {
  features = [];
  await open(stored);
  expect(screen.getByRole("button", { name: "Hand to patient" }).getAttribute("aria-disabled")).toBe("true");
  await press("Hand to patient");
  expect(saves()).toEqual([]);
});

test("a choice that is none of the family's any more is refused in words", async () => {
  next = [[422, "not_of_family"]];
  await open(fresh);
  await tick("I have read this *");
  await draw(screen.getByRole("main"));
  await press("Save");
  await screen.findByText(/no longer belongs to the patient's family/);
});

// ---- In a patient's hands ----

const handed = () => within(screen.getByRole("dialog", { name: "Registration and insurance" }));
const handOver = async () => {
  await press("Hand to patient");
  await screen.findByRole("button", { name: "Give back" });
};

test("a text with a picture, which the page can't show: it is said at the signature, and no patient gets the form", async () => {
  const before = answer;
  answer = (question) => {
    const made = before(question);
    // biome-ignore lint/suspicious/noExplicitAny: the made-up answer, of which one text is changed
    const body = structuredClone(made?.body) as any;
    const first = body?.Fields?.find((one: { FieldType: string }) => one.FieldType === "Label");
    if (!made || !first) return made;
    first.ValueLabel = first.ValueLabel.replace(
      "</Paragraph>",
      "<InlineUIContainer><Image /></InlineUIContainer></Paragraph>",
    );
    return { ...made, body };
  };
  await open(stored);
  const hand = screen.getByRole("button", { name: "Hand to patient" });
  expect(hand.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(hand.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "A picture of this form is not shown.",
  );
  await press("Next page");
  await press("Next page");
  screen.getByText("A picture of this form is not shown.", { selector: "p" });
  await expectNoAxeFaults();
});

test("a patient sees the questions and nothing of the practice, reads nothing, and gives in exactly what was agreed", async () => {
  await open(stored);
  const before = asked.length;
  await handOver();
  expect(asked.find(({ path }) => path === "/app/hand")?.body).toEqual({
    Saves: [{ Method: "POST", Address: "/eforms/Save", Body: { EFormNum: 761 } }],
  });
  const frame = handed();
  const whole = screen.getByRole("dialog", { name: "Registration and insurance" });
  for (const words of ["Category", "Submitted", "Change Pat", "Delete", "Save", "Forms", "Private", "2019"])
    expect(whole.textContent, words).not.toContain(words);
  // What the practice has locked can be read.
  expect((frame.getByRole("textbox", { name: "Office use" }) as HTMLInputElement).readOnly).toBe(true);
  await type("Last Name", "Sample", frame);
  await press("Next page", frame);
  expect(frame.queryByRole("button", { name: "Add family member" })).toBeNull();
  await press("Next page", frame);
  await press("Done", frame);
  frame.getByText(/answers are missing/);
  await tick("I have no allergies *", frame);
  await tick("None", frame);
  await draw(whole);
  await expectNoAxeFaults();
  await press("Done", frame);
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  expect(saves()).toHaveLength(1);
  const [{ body, match }] = saves() as [Asked];
  expect(match).toBe('"761-1"');
  expect(Object.keys(body).sort()).toEqual(["EForm", "EFormNum", "Fields", "IsMedicationNone"]);
  expect(Object.keys(body.EForm)).toEqual(["DateTimeSubmitted"]);
  for (const one of body.Fields)
    expect(Object.keys(one).sort()).toEqual(["EFormFieldNum", "Signature" in one ? "Signature" : "ValueString"]);
  expect(asked.slice(before).filter(({ method, path }) => method === "GET" && /eforms|patients/.test(path))).toEqual(
    [],
  );
  await screen.findByText("Thank you. Please give this back to our staff.");
});

test("what goes into the chart by itself is asked for only once somebody of the staff has signed in again", async () => {
  features = [...features, "ImportsByItself"];
  const own = answer;
  answer = (request) => {
    if (request.path === "/patients/912/ImportForm") return { body: { Filled: ["Email"], IsImported: true } };
    const made = own(request);
    const isSaved = request.path === "/eforms/Save" && made?.body;
    return isSaved ? { ...made, body: { ...(made.body as object), IsAutoImportDue: true } } : made;
  };
  await open(stored);
  await handOver();
  const frame = handed();
  await press("Next page", frame);
  await press("Next page", frame);
  await tick("I have no allergies *", frame);
  await tick("None", frame);
  await draw(screen.getByRole("dialog", { name: "Registration and insurance" }));
  await press("Done", frame);
  await screen.findByText("Thank you. Please give this back to our staff.");
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  // Nobody is signed in: it would be refused, and nobody would ask again.
  await act(async () => void (await new Promise((done) => setTimeout(done, 50))));
  expect(wasAsked("/patients/912/ImportForm")).toBe(0);
  act(() => {
    backWithStaff();
    setSession({ ...session, CanHandOver: true });
  });
  await waitFor(() => expect(wasAsked("/patients/912/ImportForm")).toBe(1));
  expect(await screen.findByText(/^Registration and insurance\. /)).toBeTruthy();
});

test("a new form is stored first, though what is required is missing, and goes on under its number", async () => {
  await open(fresh);
  await press("Hand to patient");
  await screen.findByRole("button", { name: "Give back" });
  expect(where()).toBe("/forms/791?Is=eForm&PatNum=912");
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.body.RequiredSkipped).toBe(true);
  expect(wasAsked("/eforms/791/Whole")).toBe(0);
});

test("a form of nobody: whose it is is said and saved with its version, and then it opens for that patient", async () => {
  const post = (path: string, given: object) => answer({ method: "POST", path, given, request: { headers: {} } });
  const filled = post("/eforms/Fill", { PatNum: 912, EFormDefNum: 752 });
  const { EForm, Fields } = (filled?.body ?? {}) as Record<string, object>;
  const first = post("/eforms/Save", { EForm: { ...EForm, PatNum: null }, Fields, RequiredSkipped: true });
  window.history.replaceState(null, "", "/forms/791?Is=eForm");
  render(<Frame />);
  await screen.findByText("This form is nobody's yet");
  // Nothing of its answers shows before.
  expect(screen.queryByLabelText("I have read this *")).toBeNull();
  const attach = () => screen.getByRole("button", { name: "Attach to this patient" });
  expect(attach().getAttribute("aria-disabled")).toBe("true");
  const field = screen.getByRole("combobox", { name: "Patient" });
  await act(async () => void fireEvent.click(field));
  const search = await screen.findByRole("combobox", { name: "Search Patient" });
  await act(async () => void fireEvent.change(search, { target: { value: "Demo" } }));
  const found = await screen.findByRole("option", { name: /Demo, Ines/ });
  await act(async () => void fireEvent.click(found));
  await press("Attach to this patient");
  await waitFor(() => expect(where()).toBe("/forms/791?Is=eForm&PatNum=912"));
  const sent = saves().at(-1);
  expect(sent?.match).toBe(first?.etag);
  expect(sent?.body).toMatchObject({ EFormNum: 791, EForm: { PatNum: 912 } });
  expect(sent?.body.Fields).toBeUndefined();
  await screen.findByLabelText("I have read this *");
});

// ---- Unsigned -------------------------------------------------------------------------------------------------------------------------------

/** The same form as a practice may have it: a consent in which nothing is required. */
const asConsent = () => {
  const before = answer;
  answer = (question) => {
    const isSave = question.path === "/eforms/Save";
    const made = before(
      isSave ? { ...question, given: { ...(question.given as object), RequiredSkipped: true } } : question,
    );
    const given = made?.body as { EForm?: object; Fields?: { ValueLabel?: string }[] } | undefined;
    if (!given?.EForm || !given.Fields) return made;
    const body = {
      ...given,
      EForm: { ...given.EForm, FormType: "Consent" },
      Fields: given.Fields.map((one) => ({
        ...one,
        IsRequired: false,
        ...(/Last Name/.test(one.ValueLabel ?? "") && { ValueString: "" }),
      })),
    };
    return { ...made, body } as typeof made;
  };
};
test("a patient who presses Done without signing is asked, and the staff reads that it isn't signed", async () => {
  asConsent();
  await open(stored);
  screen.getByText("Not signed by the patient");
  await press("Hand to patient");
  // What a consent leaves open is named, and nobody gets it before somebody has said so.
  const empty = within(screen.getByRole("dialog", { name: "Empty in this consent" }));
  empty.getByText(/Last Name.*: nothing is entered there\. Hand over anyway\?$/);
  await press("Go back", empty);
  expect(wasAsked("/app/hand")).toBe(0);
  await press("Hand to patient");
  await press("Hand over anyway");
  await screen.findByRole("button", { name: "Give back" });
  const frame = handed();
  await press("Next page", frame);
  await press("Next page", frame);
  await press("Done", frame);
  const question = within(await screen.findByRole("dialog", { name: "You haven't signed yet" }));
  expect(document.activeElement).toBe(question.getByRole("button", { name: "Sign" }));
  await press("Sign", question);
  // The box is on this page, and there the patient is.
  expect(document.activeElement?.closest("[id^=handed-eform]")).toBeTruthy();
  expect(saves()).toHaveLength(0);
  expect(wasAsked("/app/signout")).toBe(0);
  await press("Done", frame);
  await press("Give it back unsigned");
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  expect(saves()).toHaveLength(1);
  act(() => {
    backWithStaff();
    setSession({ ...session, CanHandOver: true });
  });
  await screen.findByText(
    /^The patient hasn't signed it, and gave it back so\. What they filled in is saved\. Empty: /,
  );
  screen.getByText("Not signed by the patient");
});
