// SPDX-License-Identifier: AGPL-3.0-or-later
// The inbox in the frame: what it asks for, what one sees, and when a message counts as read.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { Body, Row } from "./question";

giveSizes();

const office = "office@example.com";
const ServerDateTime = "2027-01-12T09:05:00-08:00";
const names = (PatNum: number, LName: string, FName: string) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" });
const row = (EmailMessageNum: number, more: Partial<Row> = {}): Row => ({
  EmailMessageNum,
  PatNum: null,
  PatNumSubj: null,
  FromAddress: "finn@example.com",
  ToAddress: office,
  RecipientAddress: office,
  Subject: `Subject ${EmailMessageNum}`,
  BodyStart: "",
  MsgDateTime: "2027-01-11T10:05:00-08:00",
  SentOrReceived: "Received",
  HideIn: [],
  MsgType: "Manual",
  FailReason: "",
  Attachments: [],
  PatientName: null,
  Signature: "None",
  ETag: `"${EmailMessageNum}"`,
  ...more,
});

interface Asked {
  name: string;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  url: string;
  headers: Headers;
}
let asked: Asked[];
let granted: string[];
let mailboxes: number[];
let rows: Row[];
let hasMore: boolean;
let text: string;
/** May answer before the made-up practice does: a body, or a status and its code. */
let instead: (one: Asked) => object | [number, string] | undefined | Promise<object | undefined>;
let stream: EventTarget | undefined;
const of = (name: string) => asked.filter((one) => one.name === name);
const searches = (): Body[] => of("POST /emailmessages/Search").map(({ body }) => body);
const reads = () => asked.filter(({ name }) => name.endsWith("/Read"));

const address = (EmailAddressNum: number, EmailUsername: string, more = {}) => ({
  EmailAddressNum,
  EmailUsername,
  SenderAddress: "",
  UserNum: null,
  CredentialState: "Stored",
  CanReceive: false,
  ...more,
});
const lists: Record<string, object[]> = {
  EmailAddresses: [
    address(1, office),
    address(2, "fran@example.com", { UserNum: 1, CanReceive: true }),
    address(3, "lab@example.com"),
  ],
  Prefs: [{ PrefName: "EmailDefaultAddressNum", ValueString: "1" }],
  Userods: [{ UserNum: 1, UserName: "Fran Dummy" }],
};
const User = { UserNum: 1, UserName: "Fran Dummy" };

async function answer(one: Asked): Promise<object | [number, string]> {
  const { name, url } = one;
  const own = await instead(one);
  if (own) return own;
  const number = Number(/\/emailmessages\/(\d+)/.exec(name)?.[1]);
  const found = rows.find(({ EmailMessageNum }) => EmailMessageNum === number);
  if (name === "GET /app/session")
    return {
      ...{ SessionId: "s1", CsrfToken: "c", User, EndsAt: "2030-01-01T00:00:00Z", IdleMinutes: 20, Version: "0" },
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
    };
  if (name === "GET /auth/me") return { User, Permissions: granted.map((PermType) => ({ PermType })) };
  if (name === "GET /capabilities") return { TimeZone: "America/Los_Angeles" };
  if (name === "GET /referencedata") {
    const wanted = new URL(url, "http://x").searchParams.get("Lists") ?? "";
    return {
      Items: wanted.split(",").map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
      ServerDateTime,
    };
  }
  if (name === "POST /emailmessages/Search")
    return {
      EmailAddressNum: one.body.EmailAddressNum ?? mailboxes[0] ?? null,
      EmailAddressNums: mailboxes,
      Items: rows.slice(0, one.body.Limit),
      HasMore: hasMore,
      Covers: {},
      ServerDateTime,
    };
  if (name === "POST /emailmessages/Receive") return { EmailAddressNum: 2, Status: "Done", Received: 0 };
  if (name.endsWith("/Read") && found) {
    found.SentOrReceived = one.body.Read ? "Read" : "Received";
    return found;
  }
  if (name.endsWith("/Patient") && found) {
    Object.assign(found, { PatNum: one.body.PatNum, PatientName: names(one.body.PatNum, "Model", "Carla") });
    return found;
  }
  if (name.startsWith("PUT /emailmessages/") && found) return Object.assign(found, one.body);
  if (name.startsWith("DELETE /emailmessages/") && found) {
    rows = rows.filter((other) => other !== found);
    return {};
  }
  if (name === "POST /patients/Search") {
    const wanted: number[] = one.body.PatNums ?? [912];
    return { Items: wanted.map((number) => names(number, "Demo", "Ines")), HasMore: false, ServerDateTime };
  }
  if (name === "GET /emailattaches") return { Items: found?.Attachments ?? files, Next: null };
  if (name.startsWith("GET /emailmessages/") && found)
    return { ...found, BodyText: text, HtmlType: "Regular", CcAddress: "", BccAddress: "", UserNum: null };
  return [404, "not_found"];
}
let files: object[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(ServerDateTime) });
  asked = [];
  granted = ["EmailSend", "ChartModule"];
  mailboxes = [1];
  hasMore = false;
  text = "Here are the photos.";
  files = [];
  instead = () => undefined;
  rows = [
    row(5, { Subject: "Photos", Attachments: [{ EmailAttachNum: 1, DisplayedFileName: "<b>a</b>.jpg" }] }),
    row(4, { Subject: "Question", SentOrReceived: "Read", PatNum: 912, PatientName: names(912, "Demo", "Ines") }),
    row(3, {
      Subject: "Crown",
      FromAddress: "lab@example.com",
      SentOrReceived: "ReadDirect",
      Attachments: [{ EmailAttachNum: 2, DisplayedFileName: "smime.p7s" }],
      Signature: "NotTrusted",
    }),
  ];
  vi.stubGlobal("fetch", async (url: string, { method = "GET", headers, body }: RequestInit = {}) => {
    const path = new URL(url, "http://x").pathname.replace(/^\/api\/v1/, "");
    const one = {
      name: `${method} ${path}`,
      body: body ? JSON.parse(String(body)) : undefined,
      url,
      headers: new Headers(headers),
    };
    asked.push(one);
    const given = await answer(one);
    if (given instanceof Response) return given;
    const [status, said] = Array.isArray(given)
      ? [given[0], { type: "about:blank", title: "No", status: given[0], code: given[1] }]
      : [200, given];
    return new Response(JSON.stringify(said), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  });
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
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(at = "/email") {
  history.replaceState(null, "", at);
  act(() => void render(<Frame />));
  if (mailboxes.length > 0) await screen.findByRole("grid", { name: at.includes("sent") ? "Sent" : "Inbox" });
}
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (words: string, more = {}) =>
  act(async () => {
    const cell = screen.getAllByText(words)[0] as HTMLElement;
    fireEvent.pointerDown(cell, { pointerType: "mouse", button: 0, ...more });
    fireEvent.pointerUp(window);
  });
const list = () => screen.getByRole("grid");
const lineOf = (words: string) => screen.getByText(words).closest("[data-row]") as HTMLElement;
const panel = () => screen.findByRole("complementary", { name: /./ });
/** What was told: its words, and the button that closes it. */
const barOf = (words: string) => {
  let one: HTMLElement | null = screen.getByText(words);
  while (one && !one.querySelector("button")) one = one.parentElement;
  return one as HTMLElement;
};
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  return field;
};

test("the inbox of one's first address, of the last month, with what each message is", async () => {
  await open();
  expect(searches()).toEqual([{ Box: "Inbox", DateStart: "2026-12-12", WithoutHidden: true, Limit: 200 }]);
  expect(screen.getByText(`Default <${office}>`)).toBeTruthy();
  expect(within(lineOf("Photos")).getByText("1 file")).toBeTruthy();
  expect(within(lineOf("Question")).getByText("Demo, Ines")).toBeTruthy();
  const signed = within(lineOf("Crown"));
  expect(signed.getByText("Encrypted")).toBeTruthy();
  expect(signed.getByText("Signed, sender not trusted")).toBeTruthy();
  // A signature is no file for people.
  expect(signed.queryByText(/file/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  // An address that isn't set up to receive is asked for nothing.
  expect(of("POST /emailmessages/Receive")).toEqual([]);
  await expectNoAxeFaults();
});

test("a click shows the message beside the list, and only then it is read; the cursor stays in the list", async () => {
  let come = () => {};
  const held = new Promise<undefined>((done) => {
    come = () => done(undefined);
  });
  instead = ({ name }) => (name === "GET /emailmessages/5" ? held : undefined);
  text = '<p>Look: <a href="https://example.com/x">here</a><img src="https://example.com/seen.png"></p>';
  files = [{ EmailAttachNum: 1, EmailMessageNum: 5, DisplayedFileName: "<b>a</b>.jpg" }];
  await open();
  list().focus();
  await press("Photos");
  await panel();
  expect(reads()).toEqual([]);
  await act(async () => come());
  await waitFor(() =>
    expect(reads().map(({ name, body }) => [name, body])).toEqual([["POST /emailmessages/5/Read", { Read: true }]]),
  );
  const beside = await screen.findByRole("complementary", { name: "Photos" });
  expect(document.activeElement).toBe(list());
  // Nothing of it loads or opens by itself, its look stands in a frame of its own, and the name of a file is text.
  expect(beside.querySelectorAll("img, a[href], iframe[src], iframe[srcdoc], b")).toHaveLength(0);
  expect(within(beside).getByText("<b>a</b>.jpg")).toBeTruthy();
  expect(asked.every(({ url }) => !url.includes("example.com"))).toBe(true);
  expect(document.title).not.toContain("Photos");
  expect(location.href).not.toContain("Photos");
  await expectNoAxeFaults();
});

test("what couldn't be shown stays unread, and one that is gone says so", async () => {
  instead = ({ name }) => (name === "GET /emailmessages/5" ? [404, "not_found"] : undefined);
  await open();
  await press("Photos");
  expect(await screen.findByText("This e-mail has been deleted by another user.")).toBeTruthy();
  expect(reads()).toEqual([]);
});

test("the attachments belong to what is shown: without them it stays unread", async () => {
  instead = ({ name }) => (name === "GET /emailattaches" ? [403, "permission_denied"] : undefined);
  await open();
  await press("Photos");
  await panel();
  await waitFor(() => expect(of("GET /emailattaches").length).toBeGreaterThan(0));
  await act(async () => {});
  expect(reads()).toEqual([]);
});

test("the arrow keys show a message when they rest on it, and Enter goes into it", async () => {
  await open();
  list().focus();
  await act(async () => void fireEvent.keyDown(list(), { key: "ArrowDown" }));
  await act(async () => void fireEvent.keyDown(list(), { key: "ArrowDown" }));
  expect(screen.queryByRole("complementary")).toBeNull();
  await screen.findByRole("complementary", { name: "Question" });
  expect(of("GET /emailmessages/5")).toEqual([]);
  expect(document.activeElement).toBe(list());
  await act(async () => void fireEvent.keyDown(list(), { key: "Enter" }));
  await waitFor(() => expect(document.activeElement?.textContent).toBe("Question"));
  expect(document.activeElement?.tagName).toBe("H2");
  // It was read already.
  expect(reads()).toEqual([]);
});

test("marking several shows none and reads none, nor does a right click; new mail leaves the marks where they are", async () => {
  await open();
  await press("Photos", { ctrlKey: true });
  await press("Crown", { ctrlKey: true });
  rows = [row(6, { Subject: "New one" }), ...rows];
  act(() => {
    const data = JSON.stringify({ EventNum: 1, Type: "emailmessage.received", Key: 6, PatNum: null, ServerDateTime });
    stream?.dispatchEvent(new MessageEvent("change", { data }));
  });
  await screen.findByText("New one");
  expect(screen.getAllByRole("row", { selected: true }).map((one) => one.textContent)).toEqual([
    expect.stringContaining("Photos"),
    expect.stringContaining("Crown"),
  ]);
  await act(async () => {
    const cell = screen.getByText("New one");
    fireEvent.pointerDown(cell, { pointerType: "mouse", button: 2 });
    fireEvent.contextMenu(cell);
  });
  expect(screen.getByRole("menu")).toBeTruthy();
  expect(screen.queryByRole("complementary")).toBeNull();
  expect(asked.some(({ name }) => /^GET \/emailmessages\//.test(name))).toBe(false);
  expect(reads()).toEqual([]);
});

test("searched for with Enter, in both boxes; it stands in no address, and Clear leaves no limit", async () => {
  await open();
  type("Address", "finn@");
  fireEvent.keyDown(type("Subject or text", "secret words"), { key: "Enter" });
  await screen.findByText(/only the e-mails that fit the search/);
  const wanted = { Text: "secret words", Address: "finn@", DateStart: "2026-12-12" };
  await waitFor(() => expect(searches().at(-1)).toMatchObject({ Box: "Inbox", ...wanted }));
  await click(screen.getByRole("radio", { name: "Sent" }));
  await waitFor(() => expect(searches().at(-1)).toMatchObject({ Box: "Sent", ...wanted }));
  await screen.findByRole("grid", { name: "Sent" });
  expect(location.search).toBe("?box=sent");
  expect(document.title).not.toContain("secret");
  expect(asked.every(({ url }) => !/secret|finn/.test(url))).toBe(true);
  await click(screen.getByRole("button", { name: "Clear" }));
  await waitFor(() =>
    expect(searches().at(-1)).toEqual({ Box: "Sent", WithoutHidden: true, WithoutFailed: true, Limit: 200 }),
  );
  expect((screen.getByLabelText("Subject or text") as HTMLInputElement).value).toBe("");
  const before = searches().length;
  await click(screen.getByRole("button", { name: "Search" }));
  expect(screen.getByText("Please specify some search criteria before searching.")).toBeTruthy();
  expect(searches()).toHaveLength(before);
});

test("a list that was searched by words isn't asked for with a save, as the API can't bring it", async () => {
  await open();
  await press("Photos");
  await waitFor(() => expect(reads()).toHaveLength(1));
  expect(reads()[0]?.headers.get("Openpms-Screen")).toContain("searchEmailMessages");
  rows = [row(9, { Subject: "Another" }), ...rows];
  fireEvent.keyDown(type("Subject or text", "secret"), { key: "Enter" });
  await screen.findByText("Another");
  await press("Another");
  await waitFor(() => expect(reads()).toHaveLength(2));
  expect(reads()[1]?.headers.get("Openpms-Screen")).toBeNull();
});

test("Sent leaves out the hidden and the failed ones, and takes the sources one chooses", async () => {
  rows = [row(8, { SentOrReceived: "SendFailed", FailReason: "No such address.", Subject: "Sent one" })];
  await open("/email?box=sent");
  expect(screen.queryByText("No such address.")).toBeNull();
  await click(screen.getByLabelText("Failed"));
  await screen.findByText("No such address.");
  await click(screen.getByLabelText("Hidden"));
  await waitFor(() => expect(searches().at(-1)).toEqual({ Box: "Sent", DateStart: "2026-12-12", Limit: 200 }));
  await click(screen.getByRole("button", { name: "Source: All sources" }));
  await click(screen.getByRole("menuitem", { name: "None manual" }));
  await waitFor(() => expect(searches().at(-1)?.MsgTypes).toHaveLength(8));
  expect(searches().at(-1)?.MsgTypes).toContain("EReminder");
  await click(screen.getByRole("menuitem", { name: "None automated" }));
  // Nothing is chosen, so nothing is asked: without types the API would give all of them.
  expect(screen.getByText("No source is chosen.")).toBeTruthy();
  expect(searches().every(({ MsgTypes }) => MsgTypes === undefined || MsgTypes === null || MsgTypes.length > 0)).toBe(
    true,
  );
});

test("200 at once, 200 more with Show more, and 1,000 at the most", async () => {
  hasMore = true;
  rows = Array.from({ length: 1200 }, (_, index) => row(5000 - index));
  await open();
  await screen.findByText("The newest 200.");
  for (const count of ["400", "600", "800", "1,000"]) {
    await click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText(`The newest ${count}.`);
  }
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  expect(screen.getByText("Search to see older ones.")).toBeTruthy();
});

test("new mail is fetched on opening and with Refresh; a failure is told once, until it works again", async () => {
  mailboxes = [2, 1, 3];
  let status: object = { Status: "Failed", Error: "password_refused" };
  instead = ({ name }) =>
    name === "POST /emailmessages/Receive" ? { EmailAddressNum: 2, Received: 0, ...status } : undefined;
  await open();
  const words = "New email could not be downloaded for fran@example.com: the password was refused.";
  const refresh = () => click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText(words);
  expect(of("POST /emailmessages/Receive").map(({ body }) => body.EmailAddressNum)).toEqual([2]);
  await click(within(barOf(words)).getByRole("button"));
  await refresh();
  await waitFor(() => expect(of("POST /emailmessages/Receive")).toHaveLength(2));
  await act(async () => {});
  expect(screen.queryByText(words)).toBeNull();
  status = { Status: "Done" };
  await refresh();
  await waitFor(() => expect(of("POST /emailmessages/Receive")).toHaveLength(3));
  status = { Status: "Failed", Error: "password_refused" };
  await waitFor(() => expect(screen.queryByText("Fetching new mail…")).toBeNull());
  await refresh();
  await screen.findByText(words);
  // Each is an act of its own.
  expect(new Set(of("POST /emailmessages/Receive").map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(4);
});

test("Refresh of an address that isn't set up to receive says so", async () => {
  await open("/email?address=1");
  await click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByText(`${office} isn't set up to receive e-mail here.`)).toBeTruthy();
  expect(of("POST /emailmessages/Receive")).toEqual([]);
});

test("another address is chosen by its name, and its number stands in the page's address", async () => {
  mailboxes = [2, 1, 3];
  await open();
  await click(screen.getByRole("combobox", { name: "E-mail address" }));
  expect(screen.getByRole("option", { name: "Me <fran@example.com>" })).toBeTruthy();
  await click(screen.getByRole("option", { name: "lab@example.com" }));
  await waitFor(() => expect(searches().at(-1)).toMatchObject({ EmailAddressNum: 3, Box: "Inbox" }));
  expect(location.search).toBe("?address=3");
});

test("without a mailbox it says so, and another's mailbox isn't shown", async () => {
  mailboxes = [];
  await open();
  expect(await screen.findByText("No email addresses available for current user.")).toBeTruthy();
  cleanup();
  mailboxes = [1];
  instead = ({ name, body }) =>
    name === "POST /emailmessages/Search" && body.EmailAddressNum === 3 ? [403, "another_mailbox"] : undefined;
  history.replaceState(null, "", "/email?address=3");
  act(() => void render(<Frame />));
  await screen.findByText("This mailbox isn't one of yours.");
  await click(screen.getByRole("button", { name: "Show my own" }));
  await screen.findByText("Photos");
  expect(location.search).toBe("");
});

test("who may not read messages sees the list, and the panel says what is missing", async () => {
  granted = [];
  mailboxes = [2];
  await open();
  await press("Photos");
  expect(within(await panel()).getByText(/You need the permission/)).toBeTruthy();
  expect(reads()).toEqual([]);
  // Nor is new mail fetched, which needs the same.
  expect(of("POST /emailmessages/Receive")).toEqual([]);
});

// ---- Several at once -------------------------------------------------------------------------------------------------------------------

const saves = () => asked.filter(({ name }) => /^(PUT|DELETE) |\/(Read|Patient)$/.test(name));
const markAll = async () => {
  list().focus();
  await act(async () => void fireEvent.keyDown(list(), { key: "a", ctrlKey: true }));
};
const bar = () => within(screen.getByRole("region", { name: "Selected rows" }));
const inDialog = () => within(screen.getByRole("dialog"));
const marked = () => screen.queryAllByRole("row", { selected: true }).map((one) => one.textContent);

test("Ctrl+A marks what is shown, and Delete says how many it deletes and how many it only hides", async () => {
  granted = ["EmailSend", "EmailMessageDelete"];
  Object.assign(rows[1] as Row, { HideIn: ["AccountCommLog"] });
  await open();
  await markAll();
  expect(bar().getByText("3 selected")).toBeTruthy();
  await expectNoAxeFaults();
  await click(bar().getByRole("button", { name: "Delete" }));
  const question = inDialog();
  expect(question.getByText("Permanently delete or hide selected email(s)?")).toBeTruthy();
  expect(question.getByText(/2 e-mails without a patient will be deleted\. It can't be undone\./)).toBeTruthy();
  expect(question.getByText(/1 e-mail filed under a patient will only be hidden/)).toBeTruthy();
  expect(saves()).toEqual([]);
  await click(question.getByRole("button", { name: "Delete 2, hide 1" }));
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(saves().map(({ name, body, headers }) => [name, body?.HideIn, headers.get("If-Match")])).toEqual([
    ["DELETE /emailmessages/5", undefined, '"5"'],
    // What hid it in the account stays.
    ["PUT /emailmessages/4", ["EmailInbox", "ApptEdit", "AccountCommLog"], '"4"'],
    ["DELETE /emailmessages/3", undefined, '"3"'],
  ]);
  await waitFor(() => expect(screen.queryByText("Photos")).toBeNull());
  // Only the last one brings the list.
  expect(saves().map(({ headers }) => headers.has("Openpms-Screen"))).toEqual([false, false, true]);
});

test("without the right to delete one may still hide what belongs to a patient", async () => {
  await open();
  await markAll();
  expect(bar().getByText(/You need the permission/)).toBeTruthy();
  await press("Question");
  await act(async () => void fireEvent.contextMenu(screen.getAllByText("Question")[0] as HTMLElement));
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  await click(inDialog().getByRole("button", { name: "Hide 1" }));
  await waitFor(() => expect(saves().map(({ name }) => name)).toEqual(["PUT /emailmessages/4"]));
});

test("Delete in the panel beside the inbox only hides what belongs to a patient too, and needs no right to delete", async () => {
  await open();
  await press("Question");
  const beside = within(await screen.findByRole("complementary", { name: "Question" }));
  await click(beside.getByRole("button", { name: "Delete" }));
  expect(inDialog().getByText("Hide this email from the inbox?")).toBeTruthy();
  await expectNoAxeFaults();
  await click(inDialog().getByRole("button", { name: "Hide" }));
  await screen.findByText("E-mail hidden");
  const [hidden, ...others] = saves().filter(({ name }) => !name.endsWith("/Read"));
  expect(hidden).toMatchObject({ name: "PUT /emailmessages/4", body: { HideIn: ["EmailInbox", "ApptEdit"] } });
  expect(others).toEqual([]);
});

test("the first that is refused stops the others, which stay marked", async () => {
  granted = ["EmailSend", "EmailMessageDelete"];
  Object.assign(rows[1] as Row, { PatNum: null, PatientName: null });
  instead = ({ name }) => (name === "DELETE /emailmessages/4" ? [412, "precondition_failed"] : undefined);
  await open();
  await markAll();
  await click(bar().getByRole("button", { name: "Delete" }));
  await click(inDialog().getByRole("button", { name: "Delete 3" }));
  await screen.findByText(/^1 of 3 are done\. "Question" was refused: .* The others are still selected\.$/);
  expect(saves().map(({ name }) => name)).toEqual(["DELETE /emailmessages/5", "DELETE /emailmessages/4"]);
  await waitFor(() => expect(screen.queryByText("Photos")).toBeNull());
  expect(marked()).toEqual([expect.stringContaining("Question"), expect.stringContaining("Crown")]);
});

test("Mark Unread and Mark Read go to those that it changes, in Inbox only", async () => {
  await open();
  await markAll();
  await click(bar().getByRole("button", { name: "Mark Unread" }));
  await waitFor(() =>
    expect(saves().map(({ name, body }) => [name, body])).toEqual([
      ["POST /emailmessages/4/Read", { Read: false }],
      ["POST /emailmessages/3/Read", { Read: false }],
    ]),
  );
  expect(marked()).toHaveLength(3);
  cleanup();
  await open("/email?box=sent");
  await markAll();
  expect(bar().queryByRole("button", { name: /^Mark/ })).toBeNull();
  await press("Photos");
  await act(async () => void fireEvent.contextMenu(screen.getAllByText("Photos")[0] as HTMLElement));
  expect(screen.queryByRole("menuitem", { name: "Reply" })).toBeNull();
});

test("one that somebody marks as unread while it shows stays unread", async () => {
  await open();
  await press("Photos");
  await waitFor(() => expect(reads()).toHaveLength(1));
  await act(async () => void fireEvent.contextMenu(screen.getAllByText("Photos")[0] as HTMLElement));
  await click(screen.getByRole("menuitem", { name: "Mark Unread" }));
  await waitFor(() => expect(reads().map(({ body }) => body.Read)).toEqual([true, false]));
  await act(async () => {});
  expect(reads()).toHaveLength(2);
});

test("Show in saves only the place that one changes, and says for how many it shows", async () => {
  Object.assign(rows[0] as Row, { HideIn: ["ChartProgNotes"] });
  Object.assign(rows[1] as Row, { HideIn: ["ApptEdit"] });
  await open();
  await markAll();
  await click(bar().getByRole("button", { name: "Show in" }));
  const half = inDialog().getByRole("checkbox", { name: "Appointment Edit (2 of 3)" }) as HTMLInputElement;
  expect(half.indeterminate).toBe(true);
  expect((inDialog().getByRole("checkbox", { name: "Email Inbox" }) as HTMLInputElement).checked).toBe(true);
  await expectNoAxeFaults();
  const account = inDialog().getByRole("checkbox", { name: "Account Commlog" });
  await click(account);
  await click(inDialog().getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(saves().map(({ body }) => body)).toEqual([
    { HideIn: ["ChartProgNotes", "AccountCommLog"] },
    { HideIn: ["ApptEdit", "AccountCommLog"] },
    { HideIn: ["AccountCommLog"] },
  ]);
});

test("Change Patient files the marked ones under one patient and says how many", async () => {
  await open();
  await markAll();
  await click(bar().getByRole("button", { name: "Change Patient" }));
  expect(inDialog().getByText("Choose a patient first.")).toBeTruthy();
  await click(inDialog().getByRole("combobox", { name: "Patient" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search Patient" }), { target: { value: "Demo" } });
  await click(await screen.findByRole("option", { name: /Demo, Ines/ }));
  await click(inDialog().getByRole("button", { name: "Change Patient" }));
  await screen.findByText("Email messages moved successfully: 3");
  expect(saves().map(({ name, body }) => [name, body.PatNum])).toEqual([
    ["POST /emailmessages/5/Patient", 912],
    ["POST /emailmessages/4/Patient", 912],
    ["POST /emailmessages/3/Patient", 912],
  ]);
});

test("the message in the panel names its patient, and is filed under another one there", async () => {
  await open();
  await press("Photos");
  const beside = within(await screen.findByRole("complementary", { name: "Photos" }));
  expect(beside.getByText("None")).toBeTruthy();
  await click(beside.getByRole("button", { name: "More for this e-mail" }));
  await click(screen.getByRole("menuitem", { name: "Change Patient" }));
  await click(inDialog().getByRole("combobox", { name: "Patient" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search Patient" }), { target: { value: "Demo" } });
  await click(await screen.findByRole("option", { name: /Demo, Ines/ }));
  await click(inDialog().getByRole("button", { name: "Change Patient" }));
  await screen.findByText("Email messages moved successfully: 1");
  expect(saves().at(-1)).toMatchObject({ name: "POST /emailmessages/5/Patient", body: { PatNum: 912 } });
});

test("Reply from the menu of a row goes to who wrote it, a secure e-mail to all, from the address that is open", async () => {
  Object.assign(rows[2] as Row, {
    SentOrReceived: "SecureEmailReceivedRead",
    ToAddress: `${office}, other@example.com`,
  });
  await open();
  await act(async () => void fireEvent.contextMenu(screen.getAllByText("Crown")[0] as HTMLElement));
  await click(screen.getByRole("menuitem", { name: "Reply" }));
  expect(((await screen.findByLabelText("Subject")) as HTMLInputElement).value).toBe("RE: Crown");
  const beside = within(screen.getByRole("complementary", { name: /./ }));
  expect(beside.getAllByText("lab@example.com").length).toBeGreaterThan(0);
  expect(beside.getByText("other@example.com")).toBeTruthy();
});

test("New E-mail is to nobody yet, from the address that is open", async () => {
  mailboxes = [2, 1, 3];
  await open("/email?address=3");
  await click(await screen.findByRole("button", { name: "New E-mail" }));
  expect(((await screen.findByLabelText("Subject")) as HTMLInputElement).value).toBe("");
  const beside = within(screen.getByRole("complementary", { name: /./ }));
  expect(beside.getByText(/lab@example\.com/)).toBeTruthy();
  // No patient is asked for, as there is none.
  expect(asked.some(({ name }) => /^GET \/patients\//.test(name))).toBe(false);
});

test("the files of one without a patient go on to the images of whom one chooses, and the message is filed there", async () => {
  granted = ["EmailSend", "ImageCreate"];
  files = [
    { EmailAttachNum: 1, DisplayedFileName: "Smile.jpg" },
    { EmailAttachNum: 2, DisplayedFileName: "smime.p7s" },
  ];
  instead = ({ name }) =>
    name === "GET /emailattaches/1/File"
      ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0]), { headers: { "Content-Type": "image/jpeg" } })
      : name === "GET /documents/Store"
        ? { Kind: "Folder", AcceptsFiles: true, IsAvailable: true }
        : undefined;
  await open();
  await press("Photos");
  const beside = within(await screen.findByRole("complementary", { name: "Photos" }));
  await click(await beside.findByRole("button", { name: "Save to Images" }));
  await click(beside.getByRole("combobox", { name: "Patient" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search Patient" }), { target: { value: "Demo" } });
  await click(await screen.findByRole("option", { name: /Demo, Ines/ }));
  await click(beside.getByRole("button", { name: "Continue" }));
  // The message comes anew with its patient, and what was begun stays.
  expect(await beside.findByText("Demo, Ines")).toBeTruthy();
  expect(await beside.findByText(/^For Demo, Ines/, undefined, { timeout: 15_000 })).toBeTruthy();
  expect(saves().at(-1)).toMatchObject({ name: "POST /emailmessages/5/Patient", body: { PatNum: 912 } });
  expect(await beside.findByRole("button", { name: "Import 1 file" })).toBeTruthy();
  expect(asked.filter(({ name }) => name.endsWith("/File")).map(({ name }) => name)).toEqual([
    "GET /emailattaches/1/File",
  ]);
}, 30_000);

test("a signature alone is nothing for the images", async () => {
  files = [{ EmailAttachNum: 2, DisplayedFileName: "smime.p7s" }];
  await open();
  await press("Crown");
  const beside = within(await screen.findByRole("complementary", { name: "Crown" }));
  await beside.findByRole("button", { name: "Reply" });
  expect(of("GET /emailattaches")).toHaveLength(1);
  expect(beside.queryByRole("button", { name: "Save to Images" })).toBeNull();
});

test("the files of one message never stand under the next one, nor go to its patient", async () => {
  granted = ["EmailSend", "ImageCreate"];
  const jpeg = () =>
    new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0]), { headers: { "Content-Type": "image/jpeg" } });
  Object.assign(rows[0] as Row, { PatNum: 911, PatientName: names(911, "Model", "Carla") });
  const fileOf: Record<string, object> = {
    5: { EmailAttachNum: 1, DisplayedFileName: "Of Carla.jpg" },
    4: { EmailAttachNum: 2, DisplayedFileName: "Of Ines.jpg" },
  };
  instead = ({ name, url, body }) => {
    if (name === "GET /emailattaches")
      return { Items: [fileOf[new URL(url, "http://x").searchParams.get("EmailMessageNum") ?? ""]], Next: null };
    if (name === "POST /patients/Search" && body.PatNums?.[0] === 911)
      return { Items: [names(911, "Model", "Carla")], HasMore: false, ServerDateTime };
    if (name === "GET /documents/Store") return { Kind: "Folder", AcceptsFiles: true, IsAvailable: true };
    return name.endsWith("/File") ? jpeg() : undefined;
  };
  await open();
  const begin = async (words: string) => {
    await press(words);
    const beside = within(await screen.findByRole("complementary", { name: words }));
    await click(await beside.findByRole("button", { name: "Save to Images" }));
    await beside.findByRole("button", { name: "Import 1 file" }, { timeout: 15_000 });
    return beside;
  };
  const first = await begin("Photos");
  expect(first.getByText(/^For Model, Carla/)).toBeTruthy();
  expect(first.getByRole("checkbox", { name: "Of Carla.jpg" })).toBeTruthy();

  await press("Question");
  const next = within(await screen.findByRole("complementary", { name: "Question" }));
  // It begins closed again, and with nothing of the first.
  expect(await next.findByRole("button", { name: "Save to Images" })).toBeTruthy();
  expect(next.queryByRole("button", { name: /^Import/ })).toBeNull();
  expect(next.queryByText(/Carla/)).toBeNull();

  const second = await begin("Question");
  expect(second.getByText(/^For Demo, Ines/)).toBeTruthy();
  expect(second.getByRole("checkbox", { name: "Of Ines.jpg" })).toBeTruthy();
  expect(second.queryByText(/Carla/)).toBeNull();
}, 60_000);
