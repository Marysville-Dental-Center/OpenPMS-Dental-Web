// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet in its frame, against made-up answers: what comes first, what is saved, and what happens when that goes wrong.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { ApiError, setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { wentWrong } from "./saves";

/** The list of exams is a page of its own. Whether it is there already or not, this is tried as if it were. */
vi.mock("../../../app/places", async (original) => {
  const places = await original<typeof import("../../../app/places")>();
  return { ...places, isBuilt: (id: string) => id === "exam-sheets" || places.isBuilt(id) };
});

/** With what the e-mail's panel was opened. The panel itself has its own tests. */
const emails = vi.hoisted(() => [] as unknown[]);
vi.mock("../../../app/panels", async (original) => {
  const panels = await original<typeof import("../../../app/panels")>();
  return {
    ...panels,
    useOpenPanel: () => {
      const open = panels.useOpenPanel();
      return async (...given: Parameters<typeof open>) => {
        if (given[0] !== "email-compose") return open(...given);
        emails.push(given[1]);
        return true;
      };
    },
  };
});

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
  Defs: [
    { DefNum: 81, Category: "ImageCats", ItemOrder: 1, ItemName: "Forms", ItemValue: "FU", IsHidden: false },
    { DefNum: 82, Category: "ImageCats", ItemOrder: 2, ItemName: "Lab slips", ItemValue: "B", IsHidden: false },
    { DefNum: 83, Category: "ImageCats", ItemOrder: 3, ItemName: "Histories", ItemValue: "", IsHidden: false },
    { DefNum: 84, Category: "ImageCats", ItemOrder: 4, ItemName: "Old", ItemValue: "U", IsHidden: true },
  ],
};
/** As `lists` has it, but each save that changes the sheet puts a copy into the patient's images. */
const copied = { AutoCheckSaveImage: true };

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
let stored: {
  sheet: ReturnType<typeof sheet>;
  isSigned: boolean;
  version: number;
  more: object[];
  laboratory?: string;
};
/** What the next save comes to: lost on the way, or a refusal. */
let next: ("lost" | [status: number, code: string])[];
/** The same for whatever else is asked, by its path. */
let troubles: Record<string, typeof next>;
const saves = () => asked.filter(({ path }) => path === "/sheets/Save");
const wasAsked = (path: string) => asked.filter((one) => one.path.startsWith(path)).length;

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string | FormData; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown, etag?: string) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
    });
  const no = (status: number, code: string) =>
    say(status, {
      type: "about:blank",
      title: "It went wrong",
      status,
      code,
      ...(code === "paper_cut" && { Fields: ["Address"] }),
    });
  const path = address.replace("/api/v1", "");
  const part = body instanceof FormData ? (body.get("Document") as Blob) : null;
  const given = part ? JSON.parse(await textIn(part)) : body ? JSON.parse(body as string) : undefined;
  const sent = new Headers(headers);
  asked.push({ method, path, body: given, key: sent.get("Idempotency-Key"), match: sent.get("If-Match") });
  const [plain = ""] = path.split("?");
  const trouble = troubles[plain]?.shift();
  if (trouble === "lost") throw new TypeError("Failed to fetch");
  if (trouble) return no(...trouble);
  const whole = (SheetNum: number) =>
    say(
      200,
      {
        Sheet: { ...stored.sheet, SheetNum },
        Fields: [...layout(), ...stored.more].map((one, index) => ({ ...one, SheetFieldNum: index + 1, SheetNum })),
        Signatures: [{ SheetFieldNum: 9, IsSigned: stored.isSigned, Valid: stored.isSigned || null }],
        ...(stored.laboratory !== undefined && { LaboratoryEmail: stored.laboratory }),
      },
      `"${stored.version}"`,
    );
  if (plain === "/app/session") return say(200, { ...session, CanHandOver: true });
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search")
    return say(200, {
      Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", Email: "ines@example.com", PatStatus: "Patient" }],
      HasMore: false,
    });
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
  if (plain.startsWith("/audit/trail") || plain === "/sheets/Log") return say(204, undefined);
  if (plain.startsWith("/app/papers/Sheets/"))
    return new Response(new Blob(["%PDF-1.7"]), { headers: { "Content-Type": "application/pdf" } });
  if (plain === "/patients/912/ImagesToChoose")
    return say(200, {
      PatNum: 912,
      Images: [
        {
          DocNum: 61,
          DocCategory: 83,
          Description: "Before",
          DateCreated: "2027-01-10T09:00:00-08:00",
          FileName: "a.jpg",
        },
        {
          DocNum: 62,
          DocCategory: 82,
          Description: "After",
          DateCreated: "2027-01-11T09:00:00-08:00",
          FileName: "b.jpg",
        },
      ],
      Covers: { PatNums: [912] },
    });
  if (/^\/documents\/6[12]\/File$/.test(plain))
    return new Response(new Blob(["a made-up photo"]), { headers: { "Content-Type": "image/jpeg" } });
  if (plain === "/practicefiles/File")
    return new Response(new Blob(["a made-up picture"]), { headers: { "Content-Type": "image/png" } });
  if (plain === "/documents/Files")
    return say(200, { PatNum: 912, FileName: `${given.FileKey}.pdf`, FileKey: given.FileKey, Sha256: given.Sha256 });
  if (plain === "/documents") return say(201, { ...given, DocNum: 61 });
  if (plain === "/referrals/5") return say(200, { ReferralNum: 5, LName: "Sample", EMail: "doctor@example.com" });
  if (plain === "/referrals/6") return say(200, { ReferralNum: 6, LName: "Dummy", EMail: "" });
  if (plain === "/app/hand") return say(200, { ...session, CanHandOver: true, InHand: true });
  if (plain === "/app/signout") return say(204, undefined);
  if (plain === "/app/signin") return say(200, { Ways: ["Form"], IsNameTyped: true, Users: [] });
  return no(404, "not_found");
}

/** jsdom's own Blob has no `text`. */
const textIn = (blob: Blob) =>
  new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });

beforeEach(() => {
  granted = ["AccountModule", "SheetEdit", "SheetDelete", "EmailSend"];
  asked = [];
  next = [];
  troubles = {};
  emails.length = 0;
  stored = { sheet: sheet(), isSigned: false, version: 1, more: [] };
  Object.assign(lists.SheetDefs?.[0] as object, { AutoCheckSaveImage: false, AutoCheckSaveImageDocCategory: null });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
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

const press = (name: string) =>
  act(async () => {
    // The viewer beside the page has a Print of its own.
    const all = name === "Print" ? within(screen.getByRole("main")) : screen;
    fireEvent.click(all.getByRole("button", { name }));
  });
const choose = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "More" }).at(-1) as Element));
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name })));
};
const text = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const type = (name: string, value: string) => act(async () => void fireEvent.change(text(name), { target: { value } }));
async function open(address = "/forms/7?PatNum=912") {
  window.history.replaceState(null, "", address);
  const shown = render(<Frame />);
  await screen.findByRole("button", { name: "Save" }, { timeout: 15_000 });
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
  await waitFor(() => expect(where()).toBe("/patients/912/forms?Selected=31"));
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
  await waitFor(() => expect(where()).toBe("/patients/912/forms?Selected=31"));
  expect(new Set(saves().map(({ key }) => key)).size).toBe(1);
});

test("a no for one try alone says nothing of the one that was lost before", () => {
  const no = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);
  const tries = [no(409, "another_user"), no(404, "operation_not_allowed"), no(401, "session_ended")];
  expect(tries.map((error) => wentWrong(error, true))).toEqual(["look", "look", "look"]);
  expect(tries.map((error) => wentWrong(error, false))).toEqual(["refused", "refused", "refused"]);
  expect(wentWrong(no(412, "precondition_failed"), true)).toBe("refused");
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

const handOver = async () => {
  await press("Hand to patient");
  await screen.findByRole("button", { name: "Give back" });
};
/** Somebody of the staff has signed in after a patient had it. */
const staffIsBack = async () => {
  await act(async () => setSession({ ...session, SessionId: "s2" }));
  localStorage.clear();
  await act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: null })));
};
const handed = () => within(screen.getByRole("dialog", { name: "Registration" }));

test("in a patient's hands there is the paper and nothing of the staff, and Done saves it as theirs", async () => {
  await open();
  await handOver();
  const frame = handed();
  expect(asked.find(({ path }) => path === "/app/hand")?.body).toEqual({
    Saves: [{ Method: "POST", Address: "/sheets/Save", Body: { SheetNum: 7 } }],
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
  // "Thank you" would sound as if it were signed.
  const unsigned = within(await screen.findByRole("dialog", { name: "You haven't signed yet" }));
  expect(document.activeElement).toBe(unsigned.getByRole("button", { name: "Sign" }));
  await act(async () => void fireEvent.click(unsigned.getByRole("button", { name: "Sign" })));
  expect(saves()).toHaveLength(0);
  await waitFor(() => expect(document.activeElement).toBe(frame.getByRole("button", { name: /^Patient:/ })));
  await act(async () => void fireEvent.click(frame.getByRole("button", { name: "Done" })));
  await press("Give it back unsigned");
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.body).toMatchObject({ SheetNum: 7, InKiosk: true });
  expect(saves()[0]?.body.Fields[1]).toEqual({ SheetFieldNum: 2, FieldValue: "Bend" });
  await screen.findByText("Thank you. Please give this back to our staff.");
  await staffIsBack();
  await screen.findByText(/^The patient hasn't signed it, and gave it back so\..* Empty: Patient\.$/);
});

test("an escort's box that stays empty is told and not asked for: the patient is led to their own", async () => {
  stored.more = [
    words(300, "Escort's signature"),
    field("SigBox", 320, { FieldName: "", XPos: 50, Width: 362, Height: 79 }),
  ];
  await open();
  await handOver();
  const city = handed().getByRole("textbox", { name: "City" });
  await act(async () => void fireEvent.change(city, { target: { value: "Bend" } }));
  await act(async () => void fireEvent.click(handed().getByRole("button", { name: "Done" })));
  const question = within(await screen.findByRole("dialog", { name: "You haven't signed yet" }));
  await act(async () => void fireEvent.click(question.getByRole("button", { name: "Sign" })));
  await waitFor(() =>
    expect(document.activeElement).toBe(handed().getByRole("button", { name: "Patient: Sign here" })),
  );
  await act(async () => void fireEvent.click(handed().getByRole("button", { name: "Done" })));
  await press("Give it back unsigned");
  await staffIsBack();
  await screen.findByText(/ Empty: Patient, Escort's signature\.$/);
});

test("a consent that leaves something open is asked about before the patient gets it, and as it is signed here", async () => {
  stored.sheet = sheet({ SheetType: "Consent", Description: "Made-up consent" });
  await open();
  screen.getByText("Not signed by the patient");
  await press("Hand to patient");
  const question = within(await screen.findByRole("dialog", { name: "Empty in this consent" }));
  question.getByText("City: nothing is entered there. Hand over anyway?");
  expect(document.activeElement).toBe(question.getByRole("button", { name: "Go back" }));
  await act(async () => void fireEvent.click(question.getByRole("button", { name: "Go back" })));
  expect(wasAsked("/app/hand")).toBe(0);
  await press("To Kiosk");
  await press("Go back");
  await press("Patient: Sign here");
  await press("Sign electronically");
  await press("Done");
  await press("Save");
  within(screen.getByRole("dialog", { name: "Empty in this consent" })).getByText(/Save anyway\?$/);
  await press("Go back");
  expect(saves()).toHaveLength(0);
  fireEvent.change(text("City"), { target: { value: "Bend" } });
  await press("Hand to patient");
  await screen.findByRole("button", { name: "Give back" });
  expect(wasAsked("/app/hand")).toBe(1);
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
  await staffIsBack();
  await screen.findByText(/gave this back without Done/);
  expect(text("City").value).toBe("Bend");
  expect(saves()).toHaveLength(1);
});

test("a sheet with the number of an auto note is saved with its text before the patient gets it", async () => {
  lists.AutoNotes = [{ AutoNoteNum: 9, AutoNoteName: "Rules", MainText: "Made-up rules", ControlNames: "" }];
  stored.more = [field("InputField", 400, { FieldName: "misc", FieldValue: "AutoNoteNum:9" })];
  await open();
  await handOver();
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.body).toMatchObject({ SheetNum: 7, Sheet: {}, RequiredSkipped: true });
  expect(saves()[0]?.body).not.toHaveProperty("isForHand");
  expect(saves()[0]?.body.Fields.at(-1)).toEqual({ SheetFieldNum: 10, FieldValue: "Made-up rules" });
  // Stored first, handed over then.
  const order = asked.map(({ path }) => path).filter((path) => ["/sheets/Save", "/app/hand"].includes(path));
  expect(order).toEqual(["/sheets/Save", "/app/hand"]);
  delete lists.AutoNotes;
});

const picture = (FieldName: string) => field("Image", 400, { FieldName, XPos: 50, Height: 60 });

test("with the sheet the patient gets its pictures to read, and no other address", async () => {
  stored.more = [picture("rules.png")];
  await open();
  await handOver();
  expect(asked.find(({ path }) => path === "/app/hand")?.body).toEqual({
    Saves: [{ Method: "POST", Address: "/sheets/Save", Body: { SheetNum: 7 } }],
    Reads: ["/practicefiles/File?Folder=SheetImages&Name=rules.png"],
  });
});

test("when the time is over it goes back to the staff unsaved, and what was typed is there for them", async () => {
  await open();
  await handOver();
  const city = handed().getByRole("textbox", { name: "City" });
  await act(async () => void fireEvent.change(city, { target: { value: "Bend" } }));
  vi.setSystemTime(Date.now() + 31 * 60_000);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  await screen.findByText("Thank you. Please give this back to our staff.");
  expect(screen.queryByRole("dialog", { name: "Registration" })).toBeNull();
  expect([wasAsked("/app/signout"), saves().length]).toEqual([1, 0]);
  await staffIsBack();
  await screen.findByText(/gave this back without Done/);
  expect(text("City").value).toBe("Bend");
});

test("a picture that can't be read is said at the signature, and no patient gets the form", async () => {
  stored.more = [picture("rules.png")];
  troubles["/practicefiles/File"] = [[503, "store_unavailable"]];
  await open();
  await screen.findByText("A picture of this form is not shown.", { selector: "p" });
  const hand = screen.getByRole("button", { name: "Hand to patient" });
  expect(hand.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(hand.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "A picture of this form is not shown.",
  );
  // Whoever works here decides by themselves.
  expect(screen.getByRole("button", { name: /^Patient: Sign here/ }).getAttribute("aria-disabled")).toBeNull();
  await expectNoAxeFaults();
});

test("one that fails only in the patient's hands: they can't sign, and are sent to the front desk", async () => {
  stored.more = [picture("rules.png")];
  await open();
  await handOver();
  const shown = await waitFor(() => {
    const found = screen.getByRole("dialog", { name: "Registration" }).querySelector("img");
    expect(found).not.toBeNull();
    return found as Element;
  });
  handed().getByRole("button", { name: /^Patient:/ });
  // The browser can't draw the file that came.
  await act(async () => void fireEvent.error(shown));
  handed().getByText("This form can't be shown right now. Please tell the front desk.");
  expect(handed().queryByRole("button", { name: "Done" })).toBeNull();
  expect(handed().queryByRole("button", { name: /^Patient:/ })).toBeNull();
  handed().getByRole("button", { name: "Give back" });
});

test("a picture that the practice has no more leaves its place empty and stops nobody, as in the Windows app", async () => {
  stored.more = [picture("gone.png")];
  troubles["/practicefiles/File"] = [[404, "file_missing"]];
  await open();
  await screen.findByText("A picture of the layout can't be shown here");
  expect(screen.queryByText("A picture of this form is not shown.")).toBeNull();
  expect(screen.getByRole("button", { name: "Hand to patient" }).getAttribute("aria-disabled")).toBeNull();
});

const onSheet = field("PatImage", 300, { FieldName: "83", FieldValue: "61", XPos: 50, Width: 100, Height: 80 });
const filesRead = () => asked.filter(({ path }) => path.startsWith("/documents/")).map(({ path }) => path);

test("an image of the patient is moved, and taken off the form", async () => {
  stored.more = [onSheet];
  await open();
  await press("Edit Image Field");
  await screen.findByText("01/10/2027 Before");
  await expectNoAxeFaults();
  await type("Y Pos", "990");
  // The page ends at 1040.
  screen.getByText("A whole number from -100 to 959.");
  expect(screen.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).toBe("true");
  await type("Y Pos", "320");
  await press("Apply");
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body.Fields.at(-1)).toEqual({ SheetFieldNum: 10, YPos: 320 });
  cleanup();

  await open();
  await press("Edit Image Field");
  await press("Delete");
  const question = await screen.findByRole("dialog", { name: "Delete this image from the form?" });
  await act(async () => void fireEvent.click(within(question).getByRole("button", { name: "Delete" })));
  expect(screen.queryByRole("button", { name: "Edit Image Field" })).toBeNull();
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]?.body.Fields).toHaveLength(9);
});

test("one more image: chosen from the patient's, seen at once, and stored with the form", async () => {
  await open();
  await choose("Add Patient Image");
  const tree = await screen.findByRole("tree", {}, { timeout: 15_000 });
  const category = within(tree).getByRole("treeitem", { name: /Lab slips/ });
  await act(async () => void fireEvent.click(category.querySelector("[data-toggle]") as Element));
  const row = await within(tree).findByRole("treeitem", { name: /After/ });
  await act(async () => void fireEvent.click(row));
  await press("Choose");
  await screen.findByText("01/11/2027 After");
  await press("Put on the form");
  await waitFor(() => expect(filesRead().at(-1)).toMatch(/^\/documents\/62\/File\?.*For=Sheet/));
  expect(filesRead().at(-1)).toContain("SheetNum=7");
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body.Fields.at(-1)).toEqual({
    FieldType: "PatImage",
    FieldName: "82",
    FieldValue: "62",
    XPos: 0,
    YPos: 0,
    Width: 100,
    Height: 100,
  });
});

test("nothing of it is there on a signed form, nor in a patient's hands", async () => {
  stored.more = [onSheet];
  stored.isSigned = true;
  await open();
  expect(screen.queryByRole("button", { name: "Edit Image Field" })).toBeNull();
  cleanup();
  stored.isSigned = false;
  await open();
  screen.getByRole("button", { name: "Edit Image Field" });
  await handOver();
  expect(handed().queryByRole("button", { name: "Edit Image Field" })).toBeNull();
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

test("a picture that can't be read is said once above the paper, until one closes that", async () => {
  stored.more = [picture("rules.png")];
  troubles["/practicefiles/File"] = [[503, "store_unavailable"]];
  await open();
  const told = "A picture of this form could not be read.";
  const bar = (await screen.findByText(told)).closest("[role]") as HTMLElement;
  await act(async () => void fireEvent.click(within(bar).getByRole("button")));
  expect(screen.queryByText(told)).toBeNull();
  screen.getByText("A picture of this form is not shown.", { selector: "p" });
});

test("a form that is gone isn't called a patient", async () => {
  troubles = { "/sheets/7/Whole": [[404, "not_found"]] };
  window.history.replaceState(null, "", "/forms/7?PatNum=912");
  render(<Frame />);
  await screen.findByText("There is no such form");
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

test("Pre-Fill of a form whose layout is gone: one chooses another one of its kind", async () => {
  const before = lists.SheetDefs as { SheetDefNum: number; SheetType: string }[];
  onTestFinished(() => {
    lists.SheetDefs = before;
  });
  const [def] = before;
  lists.SheetDefs = [
    { ...def, SheetDefNum: 74, Description: "New Registration" },
    { ...def, SheetDefNum: 75, Description: "An Exam", SheetType: "ExamSheet" },
  ];
  window.history.replaceState(null, "", "/forms/0?PatNum=912&From=7&How=prefill");
  render(<Frame />);
  const choices = within(await screen.findByRole("list", { name: "Layouts" }));
  expect(choices.getAllByRole("button").map((one) => one.textContent)).toEqual(["New Registration"]);
  expect(wasAsked("/sheets/Fill")).toBe(0);
  await expectNoAxeFaults();
  fireEvent.click(choices.getByRole("button"));
  await waitFor(() => expect(wasAsked("/sheets/Fill")).toBe(1));
  expect(asked.find(({ path }) => path === "/sheets/Fill")?.body).toEqual({
    SheetDefNum: 74,
    PatNum: 912,
    FromSheetNum: 7,
  });
});

test("a letter whose text was written elsewhere: after a reload the text is gone, and the page says so", async () => {
  window.history.replaceState(null, "", "/forms/0?PatNum=912&BuiltIn=ReferralLetter&ReferralNum=8&Body=3");
  render(<Frame />);
  await screen.findByText("The text of this letter isn't here any more");
  expect(wasAsked("/sheets/Fill")).toBe(0);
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
  screen.getByRole("link", { name: "‹ Exam sheets" });
  await press("Save & Close");
  await waitFor(() => expect(where()).toBe("/patients/912/exam-sheets"));
  expect(saves().map(({ body, match }) => [body.SheetNum, match])).toEqual([
    [undefined, null],
    [31, '"2"'],
  ]);
});

test("a deleted examination leaves the patient's exam sheets, and the page goes there", async () => {
  stored.sheet = sheet({ SheetType: "ExamSheet" });
  await open();
  await choose("Delete");
  const asks = screen.getByRole("dialog", { name: "Delete this sheet?" });
  expect(asks.textContent).toContain("It is taken out of the patient's exam sheets.");
  await act(async () => void fireEvent.click(within(asks).getByRole("button", { name: "Delete" })));
  await waitFor(() => expect(where()).toBe("/patients/912/exam-sheets"));
});

test("without the permission one reads and prints what is stored", async () => {
  granted = ["AccountModule"];
  await open();
  screen.getByText(/This sheet can only be read/);
  expect(text("City").readOnly).toBe(true);
  await press("Print");
  await paper();
  expect(saves()).toEqual([]);
});

// ---- On paper --------------------------------------------------------------------------------------------------------------------------

const papers = () => asked.filter(({ path }) => path.startsWith("/app/papers/")).map(({ path }) => path);
const paper = (title = "Patient form") => screen.findByTitle(`${title} on paper`);
const printed = () => asked.filter(({ path }) => path === "/audit/trail/Printing").map(({ body }) => body);

test("Print saves first, also with something missing, and shows the sheet as it is stored", async () => {
  await open();
  await type("Physician", "Dr. Sample");
  await press("Print");
  await paper();
  expect(saves().map(({ body }) => body.RequiredSkipped)).toEqual([true]);
  expect(papers()).toEqual(["/app/papers/Sheets/7"]);
  expect(asked.findIndex(({ path }) => path === "/sheets/Save")).toBeLessThan(
    asked.findIndex(({ path }) => path.startsWith("/app/papers/")),
  );
  await waitFor(() => expect(printed()).toEqual([{ Kind: "Sheet", SheetNum: 7, Action: "Previewed" }]));
  // The page is still there, and what somebody typed in the description is in no title.
  expect(where()).toBe("/forms/7?PatNum=912");
  expect(screen.queryByTitle(/Registration/)).toBeNull();
  await expectNoAxeFaults();
  // After another change the paper is another one.
  await type("Physician", "Dr. Dummy");
  await choose("Create PDF");
  await waitFor(() => expect(papers()).toHaveLength(2));
  await paper();
  expect(screen.getAllByTitle(/on paper/)).toHaveLength(1);
});

test("an unchanged sheet is printed without a save, and a refused save prints nothing", async () => {
  await open();
  await press("Print");
  await paper();
  expect(saves()).toEqual([]);
  next = [[422, "state_invalid"]];
  await type("Physician", "Dr. Sample");
  await press("Print");
  await screen.findByText(/Not saved\. It went wrong/);
  expect(papers()).toHaveLength(1);
});

test("a new sheet goes on at its own address, and its paper opens there", async () => {
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await press("Print");
  await paper();
  expect(where()).toBe("/forms/31?PatNum=912");
  expect(saves()).toHaveLength(1);
  expect(papers()).toEqual(["/app/papers/Sheets/31"]);
});

test("when the answer of the save is lost, the paper comes with Retry", async () => {
  next = ["lost"];
  await open();
  await type("Physician", "Dr. Sample");
  await press("Print");
  await screen.findByText(/The sheet may be saved already/);
  expect(papers()).toEqual([]);
  await press("Retry");
  await paper();
  expect(new Set(saves().map(({ key }) => key)).size).toBe(1);
});

test("Create PDF enters that one was created", async () => {
  await open();
  await choose("Create PDF");
  await paper();
  expect(wasAsked("/sheets/Log")).toBe(0);
  let name = "";
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    name = this.download;
  });
  await press("Save a copy");
  click.mockRestore();
  expect(name).toBe("Patient form.pdf");
  await waitFor(() => expect(wasAsked("/sheets/Log")).toBe(1));
  expect(asked.find(({ path }) => path === "/sheets/Log")?.body).toEqual({ Kind: "PdfCreated", SheetNum: 7 });
});

// ---- The copies for the patient's images ------------------------------------------------------------------------------------------------

const filed = () => asked.filter(({ path }) => path === "/documents");
const layoutWith = (more: object) => Object.assign(lists.SheetDefs?.[0] as object, more);

test("a save that changes the sheet puts a copy into the patient's images, where the layout wants that", async () => {
  layoutWith(copied);
  await open();
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  const [file] = asked.filter(({ path }) => path === "/documents/Files");
  expect(file?.body).toMatchObject({ PatNum: 912, Extension: ".pdf", Label: "PatientForm", Origin: "Sheet" });
  expect(filed().map(({ body }) => body)).toEqual([
    {
      PatNum: 912,
      DocCategory: 81,
      FileName: `${file?.body.FileKey}.pdf`,
      Sha256: file?.body.Sha256,
      ImgType: "Document",
      Description: "PatientForm{DocNum}",
      FillDocNum: true,
      Origin: "Sheet",
    },
  ]);
});

test("the category of the layout goes before the usual one; printing what is unchanged files nothing, nor does the kiosk", async () => {
  layoutWith({ ...copied, AutoCheckSaveImageDocCategory: 83 });
  await open();
  await press("Print");
  await paper();
  expect(filed()).toEqual([]);
  await type("City", "Salem");
  await press("Print");
  await waitFor(() => expect(filed().map(({ body }) => body.DocCategory)).toEqual([83]));
  await type("City", "Bend");
  await press("To Kiosk");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(filed()).toHaveLength(1);
});

test("a copy whose answer is lost waits for Retry, and is made once", async () => {
  layoutWith(copied);
  troubles = { "/documents": ["lost"] };
  await open();
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/no answer about its copy/);
  expect(where()).toBe("/forms/7?PatNum=912");
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  const [first, second, ...others] = filed();
  expect(others).toEqual([]);
  expect(second).toEqual(first);
  expect([wasAsked("/documents/Files"), saves().length, papers().length]).toEqual([1, 1, 1]);
});

test("a new sheet has its own address while its copy waits for Retry, so that loading the page anew shows it", async () => {
  layoutWith(copied);
  troubles = { "/documents": ["lost"] };
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/no answer about its copy/);
  expect(where()).toMatch(/^\/forms\/[1-9]\d*\?PatNum=912$/);
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms?Selected=31"));
  expect([saves().length, new Set(filed().map(({ key }) => key)).size]).toEqual([1, 1]);
});

test("a copy in question stays so when the next try is refused for itself, and its file isn't taken back", async () => {
  layoutWith(copied);
  troubles = { "/documents": ["lost", [403, "csrf_failed"], [403, "csrf_failed"]] };
  await open();
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/no answer about its copy/);
  await press("Retry");
  await waitFor(() => expect(filed().length).toBeGreaterThan(1));
  await screen.findByText(/no answer about its copy/);
  troubles = {};
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(new Set(filed().map(({ key }) => key)).size).toBe(1);
  expect(wasAsked("/documents/Files")).toBe(1);
});

test("who goes on without the copy closes the bar", async () => {
  layoutWith(copied);
  troubles = { "/documents/Files": [[503, "store_unavailable"]] };
  await open();
  await type("City", "Salem");
  await press("Save");
  // It was refused before it began, so nothing is in question.
  const bar = (await screen.findByText(/its copy isn't in the patient's images yet\. It went wrong/)).closest(
    "[role=alert]",
  ) as HTMLElement;
  // What is in the copy doesn't change any more.
  expect(text("City").readOnly).toBe(true);
  await act(async () => void fireEvent.click(within(bar).getByRole("button", { name: /Close|Dismiss/ })));
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(filed()).toEqual([]);
});

test("what a patient has given in is filed when somebody of the staff is back", async () => {
  layoutWith(copied);
  await open();
  await handOver();
  const city = handed().getByRole("textbox", { name: "City" });
  await act(async () => void fireEvent.change(city, { target: { value: "Bend" } }));
  await act(async () => void fireEvent.click(handed().getByRole("button", { name: "Done" })));
  await press("Give it back unsigned");
  await waitFor(() => expect(wasAsked("/app/signout")).toBe(1));
  expect(filed()).toEqual([]);
  await staffIsBack();
  await waitFor(() => expect(filed()).toHaveLength(1));
});

test("a second save takes the place of a copy that was never sent, so there aren't two alike", async () => {
  layoutWith(copied);
  troubles = { "/app/papers/Sheets/7": [...Array(4)].map(() => [503, "no_fonts"]) };
  await open();
  await type("City", "Salem");
  await press("Print");
  await screen.findByText(/its copy isn't in the patient's images yet/);
  troubles = {};
  await type("City", "Bend");
  await press("Print");
  await waitFor(() => expect(filed()).toHaveLength(1));
  await waitFor(() => expect(screen.queryByText(/isn't in the patient's images yet/)).toBeNull());
  expect(filed()).toHaveLength(1);
});

test("another save doesn't send a copy in question again: that is for Retry", async () => {
  layoutWith(copied);
  troubles = { "/documents": ["lost"] };
  await open();
  await type("City", "Salem");
  await press("Print");
  await screen.findByText(/no answer about its copy/);
  await type("City", "Bend");
  await press("Print");
  await waitFor(() => expect(saves()).toHaveLength(2));
  await paper();
  expect(filed()).toHaveLength(1);
  await press("Retry");
  await waitFor(() => expect(filed()).toHaveLength(3));
  const [first, second, third] = filed();
  expect(second).toEqual(first);
  expect(third?.key).not.toBe(first?.key);
});

test("a copy that is refused is told, and the page goes on", async () => {
  layoutWith(copied);
  troubles = { "/app/papers/Sheets/7": [[422, "paper_picture"]] };
  await open();
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  await screen.findByText(/its copy isn't in the patient's images\. It went wrong/);
  expect(filed()).toEqual([]);
});

test("a copy on which a part of a text would be missing is filed once somebody has said so", async () => {
  layoutWith(copied);
  troubles = { "/app/papers/Sheets/7": [[422, "paper_cut"]] };
  await open();
  await type("City", "Salem");
  await press("Save");
  await screen.findByText(/A part of this text will be missing in the PDF.*: Address\./);
  expect(filed()).toEqual([]);
  await press("Make the PDF");
  await waitFor(() => expect(filed()).toHaveLength(1));
  expect(papers()).toEqual(["/app/papers/Sheets/7", "/app/papers/Sheets/7?Cut=true"]);
});

test("a new examination files its copy from its own address", async () => {
  layoutWith(copied);
  stored.sheet = sheet({ SheetType: "ExamSheet" });
  await open("/forms/0?PatNum=912&SheetDefNum=72");
  await type("City", "Salem");
  await press("Save");
  await waitFor(() => expect(filed()).toHaveLength(1));
  expect(where()).toBe("/forms/31?PatNum=912");
  expect(papers()).toEqual(["/app/papers/Sheets/31"]);
});

test("a lab slip is archived each time that it goes out", async () => {
  stored.sheet = sheet({ SheetType: "LabSlip" });
  await open();
  await press("Print");
  await paper("Lab slip");
  await waitFor(() => expect(filed()).toHaveLength(1));
  await choose("Create PDF");
  await waitFor(() => expect(filed()).toHaveLength(2));
  for (const { body } of filed())
    expect(body).toMatchObject({ DocCategory: 82, Description: "LabSlipArchive{DocNum}" });
});

// ---- By e-mail --------------------------------------------------------------------------------------------------------------------------

const email = async () => {
  await choose("Email");
  await waitFor(() => expect(emails).toHaveLength(1));
  return emails[0];
};

test("Email opens a message to the patient, with the sheet as it is stored", async () => {
  stored.sheet = sheet({ Description: "Registration: 1/2" });
  await open();
  await type("City", "Salem");
  expect(await email()).toEqual({
    PatNum: 912,
    Attach: [{ name: "Registration12.pdf", paper: { kind: "Sheet", SheetNum: 7 } }],
    Subject: "Registration: 1/2",
    MsgType: "Sheet",
  });
  expect(saves()).toHaveLength(1);
});

test.each([
  ["lab@example.com", "lab@example.com"],
  ["", ""],
])("a lab slip goes to its laboratory: '%s'", async (laboratory, To) => {
  stored.sheet = sheet({ SheetType: "LabSlip" });
  stored.laboratory = laboratory;
  await open();
  expect(await email()).toMatchObject({ To, Subject: "Registration" });
  expect(screen.queryByText(/No e-mail address of the laboratory is known/) === null).toBe(To !== "");
});

test.each([
  ["with an address", "5", null, "doctor@example.com"],
  ["without an address", "6", /The referral has no e-mail address/, ""],
  ["that is gone", "9", /The referral isn't there any more/, ""],
  ["of which the sheet has no number", "", /doesn't say to whom the patient is referred/, ""],
])("a referral %s: never the patient's address", async (_, number, words, To) => {
  stored.sheet = sheet({ SheetType: "ReferralLetter" });
  stored.more = number ? [field("Parameter", 0, { FieldName: "ReferralNum", FieldValue: number })] : [];
  await open();
  expect(await email()).toMatchObject({ PatNum: 912, To, Subject: "RE: Demo, Ines" });
  if (words) await screen.findByText(words);
});

test("who may not send e-mail reads which permission is missing", async () => {
  granted = ["AccountModule", "SheetEdit"];
  await open();
  await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "More" }).at(-1) as Element));
  const entry = screen.getByRole("menuitem", { name: /^Email/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(entry);
  expect(emails).toEqual([]);
});

test("Delete asks first", async () => {
  await open();
  await choose("Delete");
  await press("Delete");
  await waitFor(() => expect(where()).toBe("/patients/912/forms"));
  expect(asked.find(({ method }) => method === "DELETE")).toMatchObject({ path: "/sheets/7", match: '"1"' });
});
