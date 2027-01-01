// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame, against made-up answers: one list out of many, what is missing in it, and a text that goes once.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";

giveSizes();

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const everything = [
  "AccountModule",
  "ChartModule",
  "FamilyModule",
  "CommlogCreate",
  "CommContacts",
  "TextMessageView",
  "TextMessageSend",
  "CallRecordingListen",
];
const contact = { ContactNum: 301, Phone: "+15035550142", DisplayName: "Ines Demo", PatNum: 912 };
const text = {
  TextNum: 602,
  ContactNum: 301,
  PatNum: 912,
  Phone: "+15035550142",
  Direction: "Inbound",
  Channel: "Sms",
  Body: "Could I come in the morning?",
  State: "Received",
  DateTime: "2027-01-11T16:26:00-08:00",
};

let stream: EventTarget | undefined;
let granted: string[];
let status: string;
/** What the API says when the patient is opened. */
let opened: (path: string, say: (code: number, answer: unknown) => Response) => Response | Promise<Response>;
let answers: Record<string, unknown>;
let sends: { status: number; body: unknown }[];
let asked: {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  key: string | null;
  isByItself: boolean;
}[];
const sent = () => asked.filter(({ method, path }) => method === "POST" && path === "/comm/texts");
/** The patient was opened: by which module, and not by the page itself. */
const openings = () =>
  asked
    .filter(({ path, isByItself }) => !isByItself && /^\/(account|family|chart)modules\/\d+(\?|$)/.test(path))
    .map(({ path }) => path);
/** What the page asks about a patient, in order: the name, alerts, popups, tasks, the inbox's count and who is calling are asked by the frame for every page. */
const ofPatients = () =>
  asked
    .map(({ path }) => path)
    .filter(
      (path) =>
        !/^\/(app|auth|capabilities|referencedata|events|tasks|popups|comm\/inbox\/Count|comm\/calls\/Live|patients\/Search|chartmodules\/\d+\/HealthHistory)/.test(
          path,
        ),
    );
const wasAsked = (path: string) => asked.some((one) => one.path.startsWith(path));

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (code: number, answer: unknown) =>
    new Response(JSON.stringify(answer), { status: code, headers: { "Content-Type": "application/json" } });
  const path = address.replace("/api/v1", "");
  const key = new Headers(headers).get("Idempotency-Key");
  const isByItself = new Headers(headers).has("Openpms-Background");
  asked.push({ method, path, body: body ? JSON.parse(body) : undefined, key, isByItself });
  const [plain = ""] = path.split("?");
  if (method === "POST" && plain === "/comm/texts") {
    const next = sends.shift();
    if (!next) throw new TypeError("Failed to fetch");
    return say(next.status, next.body);
  }
  if (plain === "/app/session") return say(200, session);
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/patients/Search")
    return say(200, {
      Items: status
        ? [912, 913].map((PatNum) => ({
            PatNum,
            LName: "Demo",
            FName: PatNum === 912 ? "Ines" : "Leo",
            PatStatus: status,
          }))
        : [],
      HasMore: false,
    });
  if (plain === "/referencedata") {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    const rows: Record<string, unknown[]> = {
      Defs: [
        { DefNum: 5, Category: "CommLogTypes", ItemOrder: 0, ItemName: "Insurance", ItemValue: "", IsHidden: false },
      ],
      Userods: [{ UserNum: 2, UserName: "R. Muster" }],
    };
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (/^\/(account|family|chart)modules\/\d+$/.test(plain)) return opened(plain, say);
  const answer = answers[plain];
  if (answer === undefined) return say(404, { type: "about:blank", title: "", status: 404, code: "not_found" });
  return answer instanceof Error
    ? say(500, { type: "about:blank", title: "It went wrong", status: 500, code: "internal" })
    : say(200, answer);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  granted = everything;
  status = "Patient";
  opened = (_, say) => say(200, {});
  asked = [];
  sends = [{ status: 201, body: { ...text, TextNum: 603, Direction: "Outbound", State: "Sent" } }];
  const list = (...Items: unknown[]) => ({ Items, Next: null });
  answers = {
    "/patients/912": { PatNum: 912, FName: "Ines", LName: "Demo", WirelessPhone: "(503)555-0142", TxtMsgOk: "Yes" },
    "/commlogs": list({
      CommlogNum: 6100,
      PatNum: 912,
      CommDateTime: "2027-01-12T08:08:00-08:00",
      CommType: 5,
      Note: "Asked for the new card.",
      UserNum: 2,
    }),
    "/comm/contacts": list(contact),
    "/comm/calls": list({
      ...contact,
      CallNum: 402,
      Direction: "Inbound",
      State: "Ended",
      Outcome: "MenuVoicemail",
      DateTimeStart: "2027-01-10T17:40:00-08:00",
      VoicemailNum: 501,
    }),
    "/comm/voicemails": list({
      VoicemailNum: 501,
      CallNum: 402,
      Duration: "00:00:18",
      Transcript: "Call me back.",
      DateTimeLeft: "2027-01-10T17:41:00-08:00",
    }),
    "/comm/texts": list(text),
    "/comm/faxes": list(),
    "/comm/notes": list(),
    "/comm/texts/Check": { Allowed: true, RemainingToday: 180 },
    "/emailmessages": list(),
    "/documents/ChartLetters": { Items: [] },
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream = this;
      }
      close() {}
    },
  );
  history.replaceState(null, "", "/patients/912/communication");
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Communication" });
}
const titles = () =>
  within(screen.getByRole("list", { name: /^Communication/ }))
    .getAllByRole("listitem")
    .map((line) => line.querySelector("strong, button")?.textContent);
const write = async (words: string) => {
  const field = (await screen.findByLabelText("Text", { selector: "textarea" })) as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: words } });
  return field;
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("one list out of many, the newest first; a voicemail stands for its call; the filter", async () => {
  await open();
  await screen.findByText("18 s: Call me back.");
  await waitFor(() => expect(titles()).toEqual(["Commlog · Insurance", "Text received", "Voicemail"]));
  screen.getByText("Today, 8:08 AM");
  await screen.findByText(/Text OK: Yes/);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Texts" }));
  expect(titles()).toEqual(["Text received"]);
  fireEvent.click(screen.getByRole("radio", { name: "Letters" }));
  await screen.findByText("Nothing of this kind since 01/12/2026.");
  press("Show what was before 01/12/2026");
  await waitFor(() => expect(wasAsked("/commlogs?PatNum=912&DateStart=2025-01-12")).toBe(true));
});

test("a recording is fetched when one wants to hear it, and let go when another begins or one leaves", async () => {
  const sounds: string[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${sounds.push("made")}`);
  const freed = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const stopped = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const voicemail = (VoicemailNum: number) => ({
    VoicemailNum,
    CallNum: VoicemailNum,
    DateTimeLeft: "2027-01-10T17:41:00-08:00",
  });
  answers["/comm/voicemails"] = { Items: [voicemail(501), voicemail(502)], Next: null };
  answers["/comm/voicemails/501/audio"] = {};
  answers["/comm/voicemails/502/audio"] = {};
  await open();
  const [first, second] = await screen.findAllByRole("button", { name: "Listen" });
  if (!first || !second) throw new Error("There are two.");
  expect(wasAsked("/comm/voicemails/50")).toBe(false);
  const heard = async (address: string) => {
    await waitFor(() => expect(document.querySelector("audio")?.getAttribute("src")).toBe(address));
    expect(document.querySelectorAll("audio")).toHaveLength(1);
  };
  fireEvent.click(first);
  await heard("blob:1");
  expect([freed.mock.calls.length, stopped.mock.calls.length]).toEqual([0, 0]);
  const before = document.querySelector("audio");
  fireEvent.click(second);
  await heard("blob:2");
  expect(freed.mock.calls).toEqual([["blob:1"]]);
  expect(stopped.mock.contexts).toEqual([before]);
  expect(before?.hasAttribute("src")).toBe(false);
  cleanup();
  expect(freed.mock.calls).toEqual([["blob:1"], ["blob:2"]]);
  expect(stopped).toHaveBeenCalledTimes(2);
});

test("a recording that can't be played says so", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:1");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  answers["/comm/voicemails/501/audio"] = {};
  await open();
  fireEvent.click(await screen.findByRole("button", { name: "Listen" }));
  fireEvent.error(await screen.findByLabelText("Voicemail", { selector: "audio" }));
  await screen.findByText("This browser couldn't play it.");
});

test("without a permission its part isn't asked for and is named; what fails can be tried again", async () => {
  granted = ["ChartModule"];
  answers["/documents/ChartLetters"] = new Error();
  await open();
  await screen.findByText(/^Texts: not shown to you\. You need the permission "Text Message View"/);
  screen.getByText(/^Calls, faxes and notes: not shown to you/);
  await waitFor(() => expect(titles()).toEqual(["Commlog · Insurance", "Voicemail"]));
  expect(wasAsked("/comm/texts")).toBe(false);
  expect(wasAsked("/comm/calls")).toBe(false);
  screen.getByText(/Not shown to you\. You need the permission "Text Message Send"/);
  await screen.findByText("Letters: It went wrong");
  await expectNoAxeFaults();
  answers["/documents/ChartLetters"] = {
    Items: [{ DocNum: 9, Description: "Referral", DateCreated: "2027-01-09T14:30:00-08:00" }],
  };
  press("Retry");
  await screen.findByText("Letter · Referral");
});

test("nobody is shown for an archived patient without the right, or a number that is nobody's", async () => {
  status = "Archived";
  await open();
  await screen.findByText("This patient is archived");
  expect(wasAsked("/commlogs")).toBe(false);
  cleanup();
  status = "";
  await open();
  await screen.findByText("There is no such patient");
  expect(ofPatients().filter((path) => path.startsWith("/comm/"))).toEqual([]);
});

test("a text goes to the linked contact, and the field is empty again", async () => {
  await open();
  await screen.findByText("Ines Demo, (503)555-0142");
  const field = await write("  You can come at 8.  ");
  press("Send");
  await screen.findByText("Text sent");
  expect(field.value).toBe("");
  expect(sent().map(({ body }) => body)).toEqual([{ ContactNum: 301, Body: "You can come at 8." }]);
});

test("a template comes filled in for the patient, below what was written; the contact opens in the CRM", async () => {
  answers["/workflow/templates"] = {
    Items: [
      { TemplateNum: 8, Name: "Running late", Channel: "Text", Language: "en", Body: "{NameF}, we run late." },
      { TemplateNum: 9, Name: "Directions", Channel: "Text", Language: "en", Body: "It is the blue door." },
    ],
  };
  answers["/workflow/templates/8/Preview"] = { Body: "Ines, we run late." };
  await open();
  const field = await write("Hello");
  fireEvent.click(await screen.findByRole("button", { name: "Template" }));
  expect(screen.getAllByRole("menuitem").map(({ textContent }) => textContent)).toEqual(["Directions", "Running late"]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Running late" }));
  await waitFor(() => expect(field.value).toBe("Hello\nInes, we run late."));
  expect(asked.find(({ path }) => path === "/workflow/templates/8/Preview")?.body).toEqual({ PatNum: 912 });
  expect(sent()).toEqual([]);
  // One that can't be filled in changes nothing.
  press("Template");
  fireEvent.click(screen.getByRole("menuitem", { name: "Directions" }));
  await screen.findByText(/^The template couldn't be filled in\./);
  expect(field.value).toBe("Hello\nInes, we run late.");
  expect(screen.getByRole("link", { name: "Open contact" }).getAttribute("href")).toBe("/crm?contact=301");
  expect(screen.getByRole("link", { name: "Text another person" }).getAttribute("href")).toBe("/crm?tab=All");
  await expectNoAxeFaults();
});

test("without the right to contacts both ways to the CRM stay, and name the permission", async () => {
  granted = everything.filter((one) => one !== "CommContacts");
  await open();
  await write("Hello");
  for (const name of ["Open contact", "Text another person"]) {
    const way = screen.getByRole("button", { name });
    expect(way.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(way.getAttribute("aria-describedby") ?? "")?.textContent).toMatch(
      /^You need the permission ".+"\.$/,
    );
    fireEvent.click(way);
  }
  expect(location.pathname).toBe("/patients/912/communication");
  expect(screen.queryByRole("link", { name: "Text another person" })).toBeNull();
  await expectNoAxeFaults();
});

test("without a linked contact it goes to the chart's number, and the list has it all the same", async () => {
  answers["/comm/contacts"] = { Items: [], Next: null };
  sends = [{ status: 201, body: { ...text, TextNum: 603, State: "Sent", PatNum: null, ContactNum: 399 } }];
  await open();
  await write("Hello");
  press("Send");
  await screen.findByText("Text sent");
  expect(sent()[0]?.body).toEqual({ PatNum: 912, Body: "Hello" });
  await waitFor(() => expect(wasAsked("/comm/texts?ContactNum=399")).toBe(true));
});

test("an answer that was lost: what one wrote stays, and sent again it is the same text", async () => {
  const done = sends;
  sends = [];
  await open();
  const field = await write("Hello");
  press("Send");
  await screen.findByText(/the text may have gone/);
  expect(field.value).toBe("Hello");
  sends = done;
  press("Send");
  await screen.findByText("Text sent");
  const [first, second] = sent();
  expect(first?.key).toBeTruthy();
  expect(second?.key).toBe(first?.key);
});

test("another text after a lost answer is asked about, and the first one after it is still the same", async () => {
  const done = sends;
  sends = [];
  await open();
  const field = await write("Hello");
  press("Send");
  await screen.findByText(/the text may have gone/);
  fireEvent.change(field, { target: { value: "Hello Ines" } });
  press("Send");
  await screen.findByRole("dialog", { name: "Send this one too?" });
  press("Don't send");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent()).toHaveLength(1);
  // The other one is refused, and one goes back to the first.
  sends = [{ status: 422, body: { type: "about:blank", title: "", status: 422, code: "daily_limit" } }];
  press("Send");
  fireEvent.click(await screen.findByRole("button", { name: "Send this one too" }));
  await screen.findByText(/the most texts it sends in a day/);
  sends = done;
  fireEvent.change(field, { target: { value: "Hello" } });
  press("Send");
  await screen.findByText("Text sent");
  const [first, other, again] = sent();
  expect(again?.key).toBe(first?.key);
  expect(other?.key).not.toBe(first?.key);
});

test("quiet hours are asked about, also when a lost answer comes between", async () => {
  sends = [{ status: 409, body: { type: "about:blank", title: "", status: 409, code: "quiet_hours" } }];
  await open();
  await write("Hello");
  press("Send");
  fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
  expect(sent()).toHaveLength(1);
  sends = [{ status: 409, body: { type: "about:blank", title: "", status: 409, code: "quiet_hours" } }];
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-busy")).toBeNull());
  press("Send");
  fireEvent.click(await screen.findByRole("button", { name: "Send anyway" }));
  await screen.findByText(/the text may have gone/);
  sends = [{ status: 201, body: { ...text, TextNum: 603, State: "Sent" } }];
  press("Send");
  await screen.findByText("Text sent");
  const [, , lost, again] = sent();
  expect(lost?.body).toEqual({ ContactNum: 301, Body: "Hello", AllowQuietHours: true });
  expect([again?.body, again?.key]).toEqual([lost?.body, lost?.key]);
});

test("quiet hours that begin after a lost answer: the same text goes as it was first, and only once", async () => {
  const done = sends;
  sends = [];
  await open();
  await write("Hello");
  press("Send");
  await screen.findByText(/the text may have gone/);
  answers["/comm/texts/Check"] = { Allowed: true, NeedsQuietHoursConfirmation: true };
  const checks = () => asked.filter(({ path }) => path.startsWith("/comm/texts/Check")).length;
  const before = checks();
  const change = { EventNum: 7, Type: "comm.settings.changed", ServerDateTime: "2027-01-12T17:05:30Z" };
  act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
  await waitFor(() => expect(checks()).toBeGreaterThan(before));
  sends = done;
  press("Send");
  await screen.findByText("Text sent");
  const [first, again] = sent();
  expect(first?.body).toEqual({ ContactNum: 301, Body: "Hello" });
  expect([again?.body, again?.key]).toEqual([first?.body, first?.key]);
});

test("who replied STOP gets none, and a text that failed stays in the field", async () => {
  answers["/comm/texts/Check"] = { Allowed: false, Code: "opted_out" };
  await open();
  await screen.findByText(/They replied STOP/);
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  cleanup();
  answers["/comm/texts/Check"] = { Allowed: true };
  sends = [{ status: 201, body: { ...text, State: "Failed", ErrorCode: "no_connection" } }];
  await open();
  const field = await write("Hello");
  press("Send");
  await screen.findByText("Not sent: the text service could not be reached.");
  expect(field.value).toBe("Hello");
});

test("the patient is opened first and once, and for another patient anew", async () => {
  let answer = (_: Response) => {};
  let done = new Response();
  opened = (_, say) => {
    done = say(200, {});
    return new Promise((resolve) => {
      answer = resolve;
    });
  };
  answers["/patients/913"] = { PatNum: 913, FName: "Leo", LName: "Demo" };
  await open();
  await waitFor(() => expect(openings()).toEqual(["/accountmodules/912?Entries=false"]));
  // The bar at the top names the patient by itself.
  await act(() => vi.waitFor(() => wasAsked("/patients/Search")));
  expect(ofPatients()).toEqual(openings());
  await act(async () => answer(done));
  await screen.findByText(/Text OK: Yes/);
  await waitFor(() => expect(titles()).toHaveLength(3));
  expect(openings()).toHaveLength(1);

  opened = (_, say) => say(200, {});
  act(() => history.pushState(null, "", "/patients/913/communication"));
  await waitFor(() => expect(wasAsked("/commlogs?PatNum=913")).toBe(true));
  expect(openings()).toEqual(["/accountmodules/912?Entries=false", "/accountmodules/913?Entries=false"]);
});

test("without the account it is the family, then the chart; with none the page says what is needed", async () => {
  granted = ["FamilyModule", "ChartModule"];
  await open();
  await screen.findByText("Commlog · Insurance");
  expect(openings()).toEqual(["/familymodules/912?Parts=DiscountPlan"]);
  cleanup();
  asked = [];
  granted = ["ChartModule"];
  await open();
  await screen.findByText("Commlog · Insurance");
  expect(openings()).toEqual(["/chartmodules/912?Parts=Specialty"]);
  cleanup();
  asked = [];
  granted = ["AppointmentsModule", "TPModule", "TextMessageView"];
  await open();
  await screen.findByText("You may not do this");
  screen.getByText(/"Account Module" or "Family Module" or "Chart Module"/);
  expect(ofPatients()).toEqual([]);
  await expectNoAxeFaults();
});

test("when opening is refused or fails, nothing else of the patient is asked; Retry opens", async () => {
  const no = (code: number, word: string): typeof opened => {
    return (_, say) => say(code, { type: "about:blank", title: "It went wrong", status: code, code: word });
  };
  const others = () => ofPatients().filter((path) => !path.startsWith("/accountmodules/"));
  opened = no(403, "patient_archived");
  await open();
  await screen.findByText("This patient is archived");
  expect(others()).toEqual([]);
  cleanup();
  opened = no(500, "internal");
  await open();
  await screen.findByText("It went wrong");
  expect(others()).toEqual([]);
  opened = (_, say) => say(200, {});
  press("Retry");
  await screen.findByText(/Text OK: Yes/);
});

// ---- Beside another page -----------------------------------------------------------------------------------------------------------------

const panel = () => document.querySelector<HTMLElement>("[data-panel]");
const openPanel = async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Message" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Text" }));
  await waitFor(() => expect(panel()?.querySelector("textarea")).toBeTruthy());
  return within(panel() as HTMLElement);
};

test("from the patient's header: what was sent closes the panel, and what was written isn't lost unasked", async () => {
  const box = await openPanel();
  await expectNoAxeFaults();
  expect(box.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(box.getByLabelText("Text"), { target: { value: "You can come at 8." } });
  fireEvent.click(box.getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(box.getByRole("button", { name: "Send" }));
  await screen.findByText("Text sent");
  await waitFor(() => expect(panel()).toBeNull());
  expect(sent().map(({ body }) => body)).toEqual([{ ContactNum: 301, Body: "You can come at 8." }]);
});

test("there, a text that nobody knows the outcome of stays, and one of today is told before", async () => {
  answers["/comm/texts"] = { Items: [{ ...text, Direction: "Outbound", State: "Unknown" }], Next: null };
  sends = [{ status: 201, body: { ...text, State: "Unknown" } }];
  const box = await openPanel();
  await box.findByText(/may have arrived or not: no answer came/);
  fireEvent.change(box.getByLabelText("Text"), { target: { value: "Hello" } });
  fireEvent.click(box.getByRole("button", { name: "Send" }));
  await box.findByText(/The text service didn't answer, so the text may have gone/);
  expect(panel()).toBeTruthy();
});

test("there, who replied STOP gets none", async () => {
  answers["/comm/texts/Check"] = { Allowed: false, Code: "opted_out" };
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Message" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Text" }));
  await waitFor(() => expect(panel()?.textContent).toContain("They replied STOP"));
  expect(within(panel() as HTMLElement).queryByRole("button", { name: "Send" })).toBeNull();
});
