// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { forgetUnsure } from "../reach/unsure";
import { Practice, Stream, settle } from "../testing";
import { type MailLists, mailBody, mailsFor, type One, reminderNote } from "./mail";
import {
  addressFor,
  columnNames,
  contactOf,
  countOf,
  filterOf,
  intervalText,
  isProphyOrPerio,
  queryDue,
  queryLost,
  queryReminded,
  wayText,
} from "./rows";

giveSizes();

const today = "2027-01-12";
const prefsOf = (own: Record<string, string>) =>
  Object.entries(own).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as unknown as Parameters<
    typeof filterOf
  >[2];
const prefs = prefsOf({
  RecallDaysPast: "45",
  RecallDaysFuture: "-1",
  RecallGroupByFamily: "1",
  ReactivationDaysPast: "365",
  ReactivationCountContactMax: "3",
  RecallTypeSpecialPerio: "3",
});

test("each part begins with the practice's days", () => {
  expect(filterOf("due", {}, prefs, today)).toMatchObject({ from: "2026-11-28", to: null, isGrouped: true });
  expect(filterOf("reminded", {}, prefs, today)).toMatchObject({ from: "2026-12-13", to: today });
  expect(filterOf("reactivation", {}, prefs, today)).toMatchObject({ from: null, to: "2026-01-12", isGrouped: false });
  // Without an end it is said, as left out it would be the practice's own range.
  expect(queryDue(filterOf("due", {}, prefs, today))).toMatchObject({
    DateStart: "2026-11-28",
    DateEnd: "9999-12-31",
    Order: "DueDate",
    GroupByFamily: true,
  });
});

test("the address says what is different, and gives it back", () => {
  const filter = {
    ...filterOf("due", {}, prefs, today),
    from: null,
    types: [1, 3],
    count: 6,
    isGrouped: false,
    hasMore: true,
  };
  const address = addressFor("due", filter, prefs, today);
  expect(address).toMatchObject({ from: "none", types: "1,3", count: "6", families: "0", more: "1" });
  expect(address.to).toBeUndefined();
  expect(filterOf("due", address, prefs, today)).toEqual(filter);
  expect(countOf("due", filter, prefs, today)).toBe(5);
  expect(queryDue(filter)).toMatchObject({ RecallTypeNums: [1, 3], NumReminders: 6, IncludeReminded: true });
});

test("nobody is asked for who was contacted more often than the practice allows", () => {
  const filter = { ...filterOf("reactivation", {}, prefs, today), count: 5 };
  expect(queryLost(filter, prefs)).toMatchObject({ NumContacts: 3, DateLastSeenBefore: "2026-01-12" });
  expect(queryLost({ ...filter, count: 6 }, prefs).NumContacts).toBe(6);
  expect(queryReminded(filterOf("reminded", { clinic: "2" }, prefs, today))).toMatchObject({ ClinicNums: [2] });
});

test("the words of the old list", () => {
  expect(intervalText({ Years: 1, Months: 6, Days: 1 })).toBe("1y6m1d");
  const one = { HmPhone: "1", WkPhone: "2", WirelessPhone: "3", Email: "own@example.com" };
  const text = (
    PreferRecallMethod: Parameters<typeof contactOf>[0]["PreferRecallMethod"] & string,
    isGrouped = false,
  ) => contactOf({ ...one, PreferRecallMethod }, "family@example.com", isGrouped);
  expect([text("None"), text("TextMessage"), text("Email"), text("Email", true)]).toEqual([
    "Hm:1",
    "Text:3",
    "own@example.com",
    "family@example.com",
  ]);
  expect(wayText({ Way: "OnlineByHand", Mode_: "None" })).toBe("Online scheduling by hand");
  expect([1, 3].map((number) => isProphyOrPerio(number, prefs))).toEqual([false, true]);
  const field = (InternalName: string, ItemOrder: number) => ({ InternalName, ItemOrder, Category: "RecallList" });
  expect(columnNames([field("Age", 2), field("WebSched", 0), field("Patient", 1)] as never)).toEqual([
    "Patient",
    "Age",
  ]);
});

const address = (Language: string) => ({
  Address: "",
  Address2: "",
  City: "",
  State: "",
  Zip: "",
  ClinicNum: null,
  Language,
});
const person = (key: number, more: Partial<One> = {}): One => ({
  key,
  PatNum: 900 + key,
  Guarantor: 901,
  FName: `Name${key}`,
  MiddleI: "",
  LName: "Sample",
  Preferred: "",
  Email: `own${key}@example.com`,
  GuarantorEmail: "family@example.com",
  GuarantorLName: "Sample",
  DateDue: "2027-02-03",
  count: 0,
  status: null,
  isScheduled: false,
  ClinicNum: null,
  own: address(""),
  guarantor: address(""),
  ...more,
});
const mailLists = {
  Prefs: [
    ...prefsOf({
      EasyNoClinics: "1",
      PracticeTitle: "Sample [NameF] Dental",
      RecallEmailSubject: "First",
      RecallEmailSubject2: "Second",
      RecallEmailSubject3: "Third",
      RecallEmailMessage: "Hello [NameF] ([NameFL]), due [DueDate], [namef] [URL]. [PracticeName]",
      RecallEmailFamMsg3: "Due:\n[FamilyList]",
      ReactivationEmailSubject: "Back",
      ReactivationEmailFamMsg: "See [FamilyList] again",
    }),
  ],
  LanguagePats: [{ PrefName: "RecallEmailMessage", Language: "spa", Translation: "Hola [NameF]" }],
  Clinics: [],
  Providers: [],
} as unknown as MailLists;

test("each reminder has its own text, in the patient's language where the practice has it", () => {
  const rows = [
    person(1),
    person(2, { own: address("spa"), Preferred: "Nina" }),
    person(3, { own: address("fra") }),
    person(4, { Email: " " }),
    person(5, { count: 7 }),
  ];
  const { mails, texts, left } = mailsFor(true, rows, false, mailLists);
  expect(texts.map(({ label, subject }) => [label, subject])).toEqual([
    ["First reminder", "First"],
    ["First reminder, Spanish", "First"],
    ["Third reminder and later", "Third"],
  ]);
  expect(left).toEqual([{ key: "4", name: "Name4 Sample", why: "No email address" }]);
  const body = (at: number) => {
    const mail = mails[at] as (typeof mails)[number];
    const text = texts.find(({ id }) => id === mail.textId)?.body ?? "";
    return mailBody(true, mail, text, false, mailLists, null);
  };
  // A field that is none stays, and what is filled in isn't looked through again.
  expect(body(0)).toBe("Hello Name1 (Name1 Sample), due 2/3/2027, [namef] [URL]. Sample [NameF] Dental");
  expect(body(1)).toBe("Hola Nina");
});

test("a family gets one email, to the guarantor, with the text of the one who was reminded most", () => {
  const rows = [person(1), person(2, { count: 2 }), person(3, { Guarantor: 999 })];
  const { mails, texts } = mailsFor(true, rows, true, mailLists);
  expect(mails.map(({ key, PatNum, to }) => [key, PatNum, to])).toEqual([
    ["1,2", 901, "family@example.com"],
    ["3", 999, "family@example.com"],
  ]);
  const family = mails[0] as (typeof mails)[number];
  const text = texts.find(({ id }) => id === family.textId);
  expect(text).toMatchObject({ label: "Third reminder and later to a family", subject: "Third" });
  expect(mailBody(true, family, text?.body ?? "", true, mailLists, null)).toBe(
    "Due:\nName1:  2/3/2027\r\nName2:  2/3/2027",
  );
  const back = mailsFor(false, rows.slice(0, 2), true, mailLists);
  expect(back.texts).toMatchObject([{ label: "Email", subject: "Back" }]);
  expect(mailBody(false, back.mails[0] as never, back.texts[0]?.body ?? "", true, mailLists, null)).toBe(
    "See Name1, Name2 again",
  );
});

test("the commlog counts the reminders", () => {
  expect([0, 1, 2, 3].map((count) => reminderNote(true, count, "Emailed"))).toEqual([
    "Recall reminder.  Emailed",
    "Second Recall reminder.  Emailed",
    "Third Recall reminder.  Emailed",
    "Recall reminder: 4  Emailed",
  ]);
  expect(reminderNote(false, 0, "")).toBe("Reactivation reminder.  Status None");
});

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

let practice: Practice;
beforeEach(() => {
  forgetUnsure();
  practice = new Practice([
    "AppointmentsModule",
    "AppointmentCreate",
    "CommlogCreate",
    "FamilyModule",
    "EmailSend",
    "SecurityAdmin",
  ]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
const start = async (address = "") => {
  history.replaceState(null, "", `/appointments/recall${address}`);
  render(<Frame />);
  return screen.findByRole("grid");
};
const rowsOf = (list: HTMLElement) => within(list).getAllByRole("row").slice(1);
const mark = (one: HTMLElement | undefined) =>
  fireEvent.pointerDown(within(one as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement, {
    pointerType: "mouse",
    button: 0,
    ctrlKey: true,
  });

test("a status and a commlog for all that are marked; who is gone gets neither", async () => {
  const list = await start();
  await expectNoAxeFaults();
  mark(rowsOf(list)[0]);
  mark(rowsOf(list)[1]);
  const bar = await screen.findByRole("region", { name: "Selected rows" });
  fireEvent.click(within(bar).getByRole("button", { name: "Set Status" }));
  const panel = await screen.findByRole("complementary", { name: "Status for 2 patients" });
  fireEvent.click(within(panel).getByRole("combobox", { name: "Status" }));
  fireEvent.click(await screen.findByRole("option", { name: "Left message" }));
  await expectNoAxeFaults();
  practice.instead.set("/recalls/SetStatus", ({ body }) => ({
    status: 200,
    body: {
      Set: [body.RecallNums[1]],
      Unchanged: [],
      NotSet: [{ RecallNum: body.RecallNums[0], Reason: "not_found" }],
    },
  }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save for 2" }));
  await screen.findByText(
    /^Left message: 1 of 2, a commlog is written, no status for .+, .+, as their recall was deleted meanwhile$/,
  );
  const [commlogs] = practice.saves("/commlogs/Batch");
  expect(commlogs?.body.Items).toHaveLength(1);
  expect(commlogs?.body.Items[0]).toMatchObject({
    TypeAuto: "RECALL",
    Mode_: "Phone",
    SentOrReceived: "Sent",
    Note: "Recall reminder. Left message",
  });
});

test("whoever is due can be called from the row", async () => {
  const list = await start();
  fireEvent.contextMenu(rowsOf(list)[0] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Call Home Phone/ }));
  await screen.findByRole("complementary", { name: "Call" });
  await settle();
});

test("when only the commlogs fail, saving again writes them alone", async () => {
  const list = await start();
  mark(rowsOf(list)[0]);
  fireEvent.contextMenu(rowsOf(list)[0] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Set Status" }));
  const panel = await screen.findByRole("complementary", { name: "Status for 1 patient" });
  practice.instead.set("/commlogs/Batch", () => ({ status: 409, body: { code: "no", title: "No", status: 409 } }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save for 1" }));
  await within(panel).findByText(/^The status is saved, but the commlogs weren't/);
  practice.instead.clear();
  fireEvent.click(within(panel).getByRole("button", { name: "Save for 1" }));
  await waitFor(() => expect(practice.saves("/commlogs/Batch")).toHaveLength(2));
  expect(practice.saves("/recalls/SetStatus")).toHaveLength(1);
  await settle();
});

test("a family is scheduled only from a prophy or perio recall, and who was skipped is said", async () => {
  const list = await start("?types=2");
  fireEvent.contextMenu(rowsOf(list)[0] as HTMLElement);
  const entry = await screen.findByRole("menuitem", { name: /^Schedule Family/ });
  expect(entry.textContent).toContain("Only recall types of Prophy or Perio");
  cleanup();
  const other = await start("?types=1");
  fireEvent.contextMenu(rowsOf(other)[0] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Schedule Family" }));
  await screen.findByText(/^Family members skipped: 1\. Not allowed due to patient restriction/);
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  await settle();
  // A time is looked for at once, and the panel for it stays.
  expect(await screen.findByRole("complementary", { name: "Find a time" })).toBeTruthy();
});

test("reminded ones and those to win back, as far as the practice has that", async () => {
  await start("?list=reminded");
  await screen.findByRole("grid", { name: "Patients who were reminded" });
  cleanup();
  practice.set({ ShowFeatureReactivations: "0" });
  await start("?list=reactivation");
  await screen.findByRole("grid", { name: "Recalls that are due" });
  expect(screen.queryByRole("radio", { name: /^Reactivation/ })).toBeNull();
});

test("emails: each has its commlog and its status at once, one that fails has neither", async () => {
  let count = 0;
  practice.instead.set("/emailmessages/Send", () => {
    count += 1;
    return count === 2
      ? { status: 409, body: { code: "opted_out", title: "No", status: 409 } }
      : { status: 201, body: { EmailMessageNum: count } };
  });
  await start("?families=0&from=none&to=none");
  fireEvent.click(await screen.findByRole("button", { name: /^Email: [1-9]/ }));
  const panel = await screen.findByRole("complementary", { name: /^Email to \d+ patients?$/ });
  await waitFor(() =>
    expect(
      within(panel)
        .getByRole("button", { name: /^Send to [2-9]/ })
        .getAttribute("aria-disabled"),
    ).toBeNull(),
  );
  await expectNoAxeFaults();
  expect(practice.saves("/emailmessages/Send")).toHaveLength(0);
  fireEvent.click(within(panel).getByRole("button", { name: /^Send to / }));
  await within(panel).findByText(/^\d+ sent, 1 not sent$/);
  const sent = practice.saves("/emailmessages/Send");
  expect(sent[0]?.body).toMatchObject({ Purpose: "Recall", MsgType: "Recall" });
  expect(sent[0]?.body.BodyText).toMatch(/^Hello Anna,/);
  const commlogs = practice.saves("/commlogs/Batch");
  expect(commlogs).toHaveLength(sent.length - 1);
  expect(commlogs[0]?.body).toMatchObject({
    Origin: "RecallList",
    Items: [{ Mode_: "Email", SentOrReceived: "Sent" }],
  });
  expect(commlogs[0]?.body.Items[0].Note).toMatch(/Recall reminder\. {2}Emailed$/);
  expect(practice.saves("/recalls/SetStatus")).toHaveLength(sent.length - 1);
  await waitFor(() =>
    expect(practice.saves("/audit/trail/Lines")[0]?.body).toEqual({
      Lines: [{ Kind: "EmailsSent", List: "Recall", Count: sent.length - 1 }],
    }),
  );
  await settle();
});

test("an email that the mail service didn't take is no sent one: it halts, and trying again sends the stored one", async () => {
  const answers: object[] = [
    { EmailMessageNum: 71, SentOrReceived: "SendFailed", FailReason: "The mailbox is full" },
    { EmailMessageNum: 71, SentOrReceived: "Sent" },
  ];
  practice.instead.set("/emailmessages/Send", () => ({
    status: 200,
    body: answers.shift() ?? { EmailMessageNum: 72 },
  }));
  await start("?families=0&from=none&to=none");
  fireEvent.click(await screen.findByRole("button", { name: /^Email: [1-9]/ }));
  const panel = await screen.findByRole("complementary", { name: /^Email to \d+ patients?$/ });
  await waitFor(() =>
    expect(
      within(panel)
        .getByRole("button", { name: /^Send to [1-9]/ })
        .getAttribute("aria-disabled"),
    ).toBeNull(),
  );
  fireEvent.click(within(panel).getByRole("button", { name: /^Send to / }));
  await within(panel).findByText(/^The mail service didn't take the last one\. The mailbox is full/);
  expect(practice.saves("/emailmessages/Send")).toHaveLength(1);
  expect(practice.saves("/commlogs/Batch")).toHaveLength(0);
  practice.instead.set("/commlogs/Batch", () => ({
    status: 500,
    body: { code: "internal", title: "No", status: 500 },
  }));
  fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
  await within(panel).findByText("Sent, but not saved: the commlog");
  expect(practice.saves("/emailmessages/Send")[1]?.body.EmailMessageNum).toBe(71);
  practice.instead.delete("/commlogs/Batch");
  fireEvent.click(within(panel).getByRole("button", { name: "Save the commlog again" }));
  await within(panel).findByText("Sent");
  await settle();
});

test("a reactivation is written down; with a new status comes its commlog", async () => {
  const list = await start("?list=reactivation");
  fireEvent.doubleClick(within(rowsOf(list)[0] as HTMLElement).getAllByRole("gridcell")[1] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Edit Reactivation" });
  await expectNoAxeFaults();
  fireEvent.click(within(panel).getByRole("combobox", { name: "Status" }));
  fireEvent.click(await screen.findByRole("option", { name: "Left message" }));
  fireEvent.change(within(panel).getByRole("textbox", { name: "Administrative Note" }), {
    target: { value: "Moved, may come back" },
  });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  const commlog = await screen.findByRole("complementary", { name: "Commlog for 1 patient" });
  expect(practice.saves("/reactivations")[0]?.body).toMatchObject({
    ReactivationStatus: 602,
    ReactivationNote: "Moved, may come back",
    DoNotContact: false,
  });
  expect((within(commlog).getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value).toBe(
    "Reactivation reminder. Left message",
  );
  await settle();
});

test("the reminders of a day are taken back only as many as were counted", async () => {
  await start();
  fireEvent.click(await screen.findByRole("button", { name: "More for the recall list" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Undo/ }));
  const dialog = await screen.findByRole("dialog", { name: "Undo recall reminders" });
  await expectNoAxeFaults();
  fireEvent.click(await within(dialog).findByRole("button", { name: "Delete 3 commlogs" }));
  await screen.findByText("3 commlogs are deleted");
  expect(practice.saves("/commlogs/UndoRecall")[0]?.body).toMatchObject({ ExpectedCount: 3 });
});

test("postcards: nothing is written down before somebody says that they came out well, and then once", async () => {
  const print = vi.fn(() => void setTimeout(() => window.dispatchEvent(new Event("afterprint"))));
  vi.stubGlobal("print", print);
  await start();
  fireEvent.click(screen.getByRole("button", { name: /^Mail: \d/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Postcards" }));
  const panel = await screen.findByRole("complementary", { name: "Postcards" });
  await expectNoAxeFaults();
  const press = (name: string) => fireEvent.click(within(panel).getByRole("button", { name }));
  press("Print");
  await within(panel).findByText(/^Did all the postcards finish printing correctly\?/);
  expect(print).toHaveBeenCalledTimes(1);
  // The X and the Close below both ask, as they would be sent a second time.
  const closes = within(panel).getAllByRole("button", { name: "Close" });
  expect(closes).toHaveLength(2);
  for (const close of closes) {
    fireEvent.click(close);
    const question = await screen.findByRole("dialog", { name: "Leave without an answer?" });
    fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  expect(practice.saves("/audit/trail/Printing")[0]?.body).toEqual({ Kind: "RecallPostcards", Action: "Previewed" });
  expect(practice.saves("/commlogs/Batch")).toHaveLength(0);
  expect(practice.saves("/recalls/SetStatus")).toHaveLength(0);

  // The commlogs are made and the status isn't: trying again sets only the status.
  let fails = true;
  const end = "/recalls/SetStatus";
  practice.instead.set(end, () => {
    if (!fails) return undefined;
    fails = false;
    return { status: 500, body: { type: "about:blank", title: "No", status: 500, code: "internal" } };
  });
  press("Yes, write it down");
  await within(panel).findByText(/^The commlogs were made, but the status was not set/);
  press("Yes, write it down");
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Postcards" })).toBeNull());
  expect(practice.saves("/commlogs/Batch")).toHaveLength(1);
  const logged = practice.saves("/commlogs/Batch")[0]?.body as { Origin: string; Items: { Mode_: string }[] };
  expect(logged.Origin).toBe("RecallList");
  expect(logged.Items.length).toBeGreaterThan(0);
  expect(logged.Items.every(({ Mode_ }) => Mode_ === "Mail")).toBe(true);
  expect(practice.saves(end)).toHaveLength(2);
});

test("a practice that has set no status for mailed ones can't print them, and reads why", async () => {
  practice.set({ RecallStatusMailed: "0" });
  await start();
  fireEvent.click(screen.getByRole("button", { name: /^Mail: \d/ }));
  const entry = await screen.findByRole("menuitem", { name: /^Labels/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  expect(entry.textContent).toContain("You need to set a status first in the Recall Setup window.");
});

test("somebody to win back is scheduled from the list, one at a time", async () => {
  practice.set({ ShowFeatureReactivations: "1" });
  const list = await start("?list=reactivation");
  await settle();
  const [first, second] = rowsOf(list);
  fireEvent.contextMenu(first as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Schedule Patient" }));
  await screen.findByRole("heading", { name: "Procedures" });
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
  cleanup();

  const again = await start("?list=reactivation");
  await settle();
  const two = rowsOf(again);
  mark(two[0]);
  mark(two[1]);
  expect(second).toBeTruthy();
  fireEvent.contextMenu(two[1] as HTMLElement);
  const entry = await screen.findByRole("menuitem", { name: /^Schedule Patient/ });
  expect(entry.textContent).toContain("Please select only one patient first.");
});

test("Report: of the marked ones, or of all that are due, where somebody may", async () => {
  practice.has = [...practice.has, "UserQuery"];
  practice.instead.set("/reports", () => ({ status: 200, body: { Items: [] } }));
  const list = await start();
  fireEvent.contextMenu(rowsOf(list)[0] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Report/ }));
  const beside = await screen.findByRole("complementary", { name: "Recall Report" });
  fireEvent.click(within(beside).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "More for the recall list" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Report/ }));
  await screen.findByRole("complementary", { name: "Recall Report" });
});
