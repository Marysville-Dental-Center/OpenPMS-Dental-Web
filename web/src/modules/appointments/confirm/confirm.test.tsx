// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { MessageLists } from "../reach/message";
import { forgetUnsure } from "../reach/unsure";
import { Practice, Stream, settle } from "../testing";
import {
  bodyOf,
  contactOf,
  doneStatuses,
  filterOf,
  messagesFor,
  queryFor,
  type Row,
  usualFor,
  type Who,
  workDay,
} from "./rows";

giveSizes();

const prefsOf = (own: Record<string, string>) =>
  Object.entries(own).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as unknown as Parameters<
    typeof filterOf
  >[1];
const prefs = prefsOf({ ConfirmStatusTextMessaged: "7", ConfirmStatusEmailed: "8" });
const who = (PatNum: number, more: Partial<Who> = {}) =>
  ({
    PatNum,
    Guarantor: 1,
    FName: `Name${PatNum}`,
    LName: "Sample",
    HmPhone: "555-0101",
    WkPhone: "",
    WirelessPhone: `555-010${PatNum}`,
    Email: "",
    TxtMsgOk: "Yes",
    PreferConfirmMethod: "TextMessage",
    ...more,
  }) as Who;
const row = (AptNum: number, PatNum: number, more: Partial<Row> = {}) =>
  ({ AptNum, PatNum, AptDateTime: "2027-01-12T09:00:00-08:00", Confirmed: 1, ...more }) as Row;
const among =
  (...all: Who[]) =>
  (PatNum: number) =>
    all.find((one) => one.PatNum === PatNum);
const name = (one: Who) => one.FName;

test("the next two working days, whatever day it is", () => {
  expect(workDay("2027-01-15", 1)).toBe("2027-01-18");
  expect(filterOf({}, prefs, "2027-01-14")).toMatchObject({ from: "2027-01-15", to: "2027-01-18", kind: "todo" });
  expect(filterOf({ from: "2027-03-01" }, prefs, "2027-01-14").to).toBe("2027-03-01");
  const filter = filterOf({ kind: "other", status: "3", families: "1" }, prefs, "2027-01-14");
  expect(queryFor(filter)).toMatchObject({ Kind: "NotRecall", Confirmed: 3, IsGroupedByFamily: true });
  expect(queryFor(filterOf({}, prefs, "2027-01-14"))).not.toHaveProperty("Kind");
});

test("nobody has to be reached who has confirmed or is here", () => {
  const Defs = [
    { DefNum: 1, ItemName: "Unconfirmed", Category: "ApptConfirmed", ItemOrder: 0 },
    { DefNum: 2, ItemName: "Confirmed by phone", Category: "ApptConfirmed", ItemOrder: 1 },
  ] as unknown as Parameters<typeof doneStatuses>[0]["Defs"];
  expect([...doneStatuses({ Prefs: prefsOf({ AppointmentTimeArrivedTrigger: "5" }), Defs })]).toEqual([5, 2]);
  expect([...doneStatuses({ Prefs: prefsOf({ ApptEConfirmStatusAccepted: "9" }), Defs })]).toEqual([9]);
});

test("how to reach somebody, and with families together by the guarantor", () => {
  const child = who(2, { PreferConfirmMethod: "None" });
  const parent = who(1, { PreferConfirmMethod: "Email", Email: "parent@example.com" });
  expect(contactOf(child, parent, false)).toEqual({ way: "None", text: "Hm:555-0101" });
  expect(contactOf(child, parent, true)).toEqual({ way: "Email", text: "parent@example.com" });
  expect(contactOf(who(2), who(1, { PreferConfirmMethod: "Mail" }), true).text).toBe("Text:555-0102");
});

test("whom a text reaches with nothing marked, and who gets none and why", () => {
  const whoOf = among(
    who(1),
    who(2, { PreferConfirmMethod: "Mail" }),
    who(3, { TxtMsgOk: "No" }),
    who(4, { WirelessPhone: "" }),
  );
  const rows = [row(10, 1), row(11, 2), row(12, 1, { Confirmed: 7 }), row(13, 3), row(14, 4)];
  expect(usualFor("text", rows, whoOf, false, prefs).map((one) => one.AptNum)).toEqual([10, 13, 14]);
  const { messages, left } = messagesFor("text", rows, whoOf, false, name, prefs);
  expect(messages.map((one) => one.AptNums)).toEqual([[10], [11], [12]]);
  expect(left.map((one) => one.why)).toEqual(["555-0103: not OK to text", "No wireless phone number"]);
  const unsure = among(who(1, { TxtMsgOk: "Unknown" }));
  expect(messagesFor("text", [row(10, 1)], unsure, false, name, prefs).messages).toHaveLength(1);
  const strict = prefsOf({ TextMsgOkStatusTreatAsNo: "1" });
  expect(messagesFor("text", [row(10, 1)], unsure, false, name, strict).left).toHaveLength(1);
});

test("a family gets one message with all its visits, to the guarantor", () => {
  const whoOf = among(who(1), who(2), who(3, { Guarantor: 3 }));
  const rows = [row(10, 1), row(11, 2), row(12, 3)];
  const { messages } = messagesFor("text", rows, whoOf, true, name, prefs);
  expect(messages.map(({ PatNum, AptNums, isFamily }) => [PatNum, AptNums, isFamily])).toEqual([
    [1, [10, 11], true],
    [3, [12], false],
  ]);
  const lists = { Prefs: prefs, Clinics: [], Providers: [] } as unknown as MessageLists;
  const texts = [
    { id: "one", body: "Hello [NameF]" },
    { id: "family", body: "Your visits:\n[FamilyApptList]" },
  ];
  expect(messages.map((message) => bodyOf("text", message, texts, whoOf, lists))).toEqual([
    "Your visits:\nName1:  1/12/2027 at 9:00 AM\r\nName2:  1/12/2027 at 9:00 AM",
    "Hello Name3",
  ]);
});

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

let practice: Practice;
beforeEach(() => {
  forgetUnsure();
  practice = new Practice([
    "AppointmentsModule",
    "ApptConfirmStatusEdit",
    "TextMessageSend",
    "EmailSend",
    "AppointmentMove",
  ]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
const start = async (address: string) => {
  history.replaceState(null, "", `/appointments/confirmations?${address}`);
  render(<Frame />);
  return screen.findByRole("grid", { name: "Confirmations" });
};
const mark = (one: HTMLElement) =>
  fireEvent.pointerDown(within(one).getAllByRole("gridcell")[1] as HTMLElement, {
    pointerType: "mouse",
    button: 0,
    ctrlKey: true,
  });
const ofPatients = (list: HTMLElement) =>
  within(list)
    .getAllByRole("row")
    .filter((one) => /\d:\d\d [AP]M/.test(one.textContent ?? ""));

test("a status for several at once; those that are gone are counted", async () => {
  const list = await start("from=2027-05-03&to=2027-05-03&kind=all");
  await expectNoAxeFaults();
  const [first, second] = ofPatients(list);
  mark(first as HTMLElement);
  mark(second as HTMLElement);
  practice.instead.set("/ConfirmMany", ({ body }) => ({
    status: 200,
    body: { Items: [], AptNumsGone: [body.AptNums[0]] },
  }));
  const bar = await screen.findByRole("region", { name: "Selected rows" });
  fireEvent.click(within(bar).getByRole("button", { name: "Status" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Left message" }));
  await screen.findByText("Left message: 1 of 2 appointments. Deleted meanwhile: 1");
  expect(practice.saves("/ConfirmMany")[0]?.body).toMatchObject({ Confirmed: 506, Source: "ConfirmationList" });
});

test("marking a row moves none of them, and its status is one press away", async () => {
  const list = await start("from=2027-05-03&to=2027-05-03&kind=all");
  const all = screen.getByRole("button", { name: /^Text: \d+$/ });
  const place = all.parentElement as HTMLElement;
  mark(ofPatients(list)[0] as HTMLElement);
  const tools = within(place.parentElement as HTMLElement);
  await tools.findByRole("button", { name: "Status" });
  // Its room stays, so the list below stays where it was: the second press of a double click meets the same row.
  expect(place.isConnected).toBe(true);
  expect(place.style.visibility).toBe("hidden");
  expect(screen.queryByRole("button", { name: /^Text: \d+$/ })).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(tools.getByRole("button", { name: "Status" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Left message" }));
  await waitFor(() => expect(practice.saves("/ConfirmMany")).toHaveLength(1));
  expect(practice.saves("/ConfirmMany")[0]?.body.AptNums).toHaveLength(1);
});

test("each of the patient's numbers can be called from the row", async () => {
  const list = await start("from=2027-05-03&to=2027-05-03&kind=all");
  const both = ofPatients(list).find((one) => /\(503\)555-01\d\d/.test(one.textContent ?? "")) as HTMLElement;
  fireEvent.contextMenu(within(both).getAllByRole("gridcell")[1] as HTMLElement);
  await screen.findByRole("menuitem", { name: /^Call Wireless Phone/ });
  fireEvent.click(screen.getByRole("menuitem", { name: /^Call Home Phone/ }));
  await waitFor(() =>
    expect(screen.getByRole("complementary", { name: "Call" }).textContent).toContain("(503)555-0101"),
  );
  await settle();
});

test("texts: whom they reach is seen first, each marks only its own visit, and one that fails marks nothing", async () => {
  let count = 0;
  practice.instead.set("/comm/texts", ({ name: asked }) => {
    if (asked.startsWith("GET")) return undefined;
    count += 1;
    return { status: 201, body: { State: count === 2 ? "Failed" : "Sent", ErrorCode: count === 2 ? "invalid" : null } };
  });
  await start("from=2027-04-01&to=2027-04-28");
  fireEvent.click(await screen.findByRole("button", { name: /^Text: \d+$/ }));
  const panel = await screen.findByRole("complementary", { name: /^Text to \d+ patients$/ });
  await waitFor(() =>
    expect(
      within(panel)
        .getByRole("button", { name: /^Send to [1-9]/ })
        .getAttribute("aria-disabled"),
    ).toBeNull(),
  );
  await expectNoAxeFaults();
  // Nothing goes out before that.
  expect(practice.saves("/comm/texts")).toHaveLength(0);
  fireEvent.click(within(panel).getAllByRole("button", { name: "Read it" })[0] as HTMLElement);
  expect(panel.textContent).toMatch(/Hello Anna, you have an appointment on \w+, April \d+ at/);
  // Only the first three.
  const boxes = within(within(panel).getByRole("list", { name: "Who gets it" })).getAllByRole("checkbox");
  for (const box of boxes.slice(3)) fireEvent.click(box);
  fireEvent.click(within(panel).getByRole("button", { name: "Send to 3" }));
  await within(panel).findByText("2 sent, 1 not sent");
  expect(panel.textContent).toContain("The provider refused it: invalid");
  expect(practice.saves("/comm/texts")).toHaveLength(3);
  const marked = practice.saves("/ConfirmMany");
  expect(marked).toHaveLength(2);
  expect(marked[0]?.body).toMatchObject({ Confirmed: 507, Source: "ConfirmationListMessage" });
  expect(marked[0]?.body.AptNums).toHaveLength(1);
  await settle();
});

test("without a status for it nothing can be sent, and it says why", async () => {
  practice.set({ ConfirmStatusTextMessaged: "0" });
  await start("from=2027-05-05&to=2027-05-05");
  const text = await screen.findByRole("button", { name: /^Text: / });
  expect(text.getAttribute("aria-disabled")).toBe("true");
});

// ---- What goes wrong among many ---------------------------------------------------------------------------------------------------------

/** Opens the panel for everybody of a month who is still to be reached by text. Each test has a month of its own, as what is saved stays. */
const everybody = async (month: string) => {
  await start(`from=${month}-01&to=${month}-28`);
  fireEvent.click(await screen.findByRole("button", { name: /^Text: \d+$/ }));
  const panel = await screen.findByRole("complementary", { name: /^Text to \d+ patients$/ });
  await ready(panel, /^Send to [1-9]/);
  return panel;
};
const boxes = (panel: HTMLElement) =>
  within(within(panel).getByRole("list", { name: "Who gets it" })).getAllByRole<HTMLInputElement>("checkbox");
/** And leaves the first three in it. */
const three = async (month: string) => {
  const panel = await everybody(month);
  for (const box of boxes(panel).slice(3)) fireEvent.click(box);
  await ready(panel, "Send to 3");
  return panel;
};
const ready = (panel: HTMLElement, name: string | RegExp) =>
  waitFor(() => expect(within(panel).getByRole("button", { name }).getAttribute("aria-disabled")).toBeNull());
/** The answers to one text after the other. What is no list is thrown: then no answer came. */
interface TextAnswer {
  State?: string;
  ErrorCode?: string;
  status?: number;
  code?: string;
}
const texts = (...answers: (TextAnswer | "lost")[]) =>
  practice.instead.set("/comm/texts", ({ name: asked }) => {
    if (asked.startsWith("GET")) return undefined;
    const answer: TextAnswer | "lost" = answers.shift() ?? { State: "Sent" };
    if (answer === "lost") throw new TypeError("Failed to fetch");
    return { status: answer.status ?? 201, body: { title: "No", ...answer } };
  });
const sent = () => practice.saves("/comm/texts");
/** The one in the foot, where the head of the panel has one too. */
const again = (panel: HTMLElement, name: string) =>
  fireEvent.click(within(panel).getAllByRole("button", { name }).at(-1) as HTMLElement);

test("a fault that is everybody's halts the others, until somebody lets them go on", async () => {
  const panel = await three("2027-06");
  texts({ State: "Sent" }, { status: 429, code: "daily_limit" });
  again(panel, "Send to 3");
  await within(panel).findByText(/The practice has sent the most texts.* 2 still wait\./);
  expect(sent()).toHaveLength(2);
  await expectNoAxeFaults();
  again(panel, "Go on");
  await within(panel).findByText("3 sent");
  expect(sent()).toHaveLength(4);
  await settle();
});

test("quiet hours that begin meanwhile halt everybody, and the others go on only when somebody says so", async () => {
  const panel = await three("2027-12");
  texts({ State: "Sent" }, { status: 409, code: "quiet_hours" });
  again(panel, "Send to 3");
  await within(panel).findByText(/^From now on patients are left alone.* 2 still wait\./);
  const goOn = () => within(panel).getByRole("button", { name: "Go on" });
  expect(goOn().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(within(panel).getByRole("checkbox", { name: /^Send now, although/ }));
  await waitFor(() => expect(goOn().getAttribute("aria-disabled")).toBeNull());
  fireEvent.click(goOn());
  await within(panel).findByText("3 sent");
  expect(sent().map(({ body }) => body.AllowQuietHours)).toEqual([undefined, undefined, true, true]);
  await settle();
});

test("no answer halts too; the same once more has the same key, and closing names who may have got one", async () => {
  const panel = await three("2027-07");
  texts("lost");
  again(panel, "Send to 3");
  await within(panel).findByText(/^No answer came to the last one/);
  expect(sent()).toHaveLength(1);
  again(panel, "Close");
  const dialog = await screen.findByRole("dialog", { name: "Close all the same?" });
  expect(dialog.textContent).toMatch(/Nobody knows whether these got theirs: Sample\d+, Anna/);
  again(dialog, "Stay");
  again(panel, "Send again");
  await within(panel).findByText("1 sent");
  const [first, second] = sent();
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  await settle();
});

test("whoever may have got one gets no other without a question, also when the panel was closed", async () => {
  const panel = await three("2027-08");
  texts({ State: "Unknown" });
  again(panel, "Send to 3");
  await within(panel).findByText("2 sent, 1 not known");
  again(panel, "Send again");
  again(await screen.findByRole("dialog", { name: /^Send one more to / }), "Don't send");
  expect(sent()).toHaveLength(3);
  again(panel, "Close");
  again(await screen.findByRole("dialog", { name: "Close all the same?" }), "Close");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await settle();
  cleanup();
  const other = await everybody("2027-08");
  // The two who got theirs are off the list, and the one in doubt isn't taken along.
  const count = boxes(other).length;
  expect(boxes(other)[0]?.checked).toBe(false);
  await ready(other, `Send to ${count - 1}`);
  fireEvent.click(boxes(other)[0] as HTMLElement);
  again(await screen.findByRole("dialog", { name: /^Send one more to / }), "Send one more");
  await ready(other, `Send to ${count}`);
  await settle();
});

test("a text of today that another computer has sent, and nobody knows its outcome, counts as well", async () => {
  const first = await everybody("2027-09");
  const number = /\(503\)555-\d{4}/.exec(first.textContent ?? "")?.[0] ?? "";
  cleanup();
  practice.instead.set("/comm/texts", ({ name: asked, query }) =>
    asked.startsWith("GET")
      ? {
          status: 200,
          body: {
            Items: query.get("State") === "Unknown" ? [{ Phone: `+1${number.replace(/\D/g, "")}` }] : [],
            Next: null,
            ServerDateTime: new Date().toISOString(),
          },
        }
      : undefined,
  );
  const panel = await everybody("2027-09");
  expect(boxes(panel)[0]?.checked).toBe(false);
  expect(within(panel).getAllByText(/^One of today to them/).length).toBeGreaterThan(0);
  await settle();
});

test("a visit that has changed gets none, and nobody who has confirmed is set back", async () => {
  const panel = await three("2027-10");
  texts();
  const list = await practice.fetch("/api/v1/appointments/Confirmations?DateFrom=2027-10-01&DateTo=2027-10-28", {
    headers: new Headers(),
  });
  const { Items: all } = (await list.json()) as { Items: Row[] };
  let asked = 0;
  practice.instead.set("/appointments/Confirmations", ({ query }) => {
    const one = all.find(({ AptNum }) => AptNum === Number(query.get("AptNums")));
    if (!one) return undefined;
    asked += 1;
    // The first was moved; the second confirmed between the text and its status; the third was broken.
    const changes = [{ AptDateTime: "2027-10-29T09:00:00-07:00" }, {}, { Confirmed: 502 }, { AptStatus: "Broken" }];
    return { status: 200, body: { Items: [{ ...one, ...changes[asked - 1] }], Patients: [], Count: 1 } };
  });
  again(panel, "Send to 3");
  await within(panel).findByText("The appointment was moved to another day meanwhile");
  await within(panel).findByText("Sent. The status stays: Confirmed");
  await within(panel).findByText("The appointment was broken meanwhile");
  expect(sent()).toHaveLength(1);
  expect(practice.saves("/ConfirmMany")).toHaveLength(0);
  expect(within(panel).queryByRole("button", { name: "Try again" })).toBeNull();
  await settle();
});

test("one that went without its status says so, and the status is saved again; who was refused can be tried again", async () => {
  const panel = await three("2027-11");
  texts({ State: "Sent" }, { State: "Failed", ErrorCode: "invalid" });
  let isBroken = true;
  practice.instead.set("/ConfirmMany", () =>
    isBroken ? { status: 500, body: { code: "internal", title: "No", status: 500 } } : undefined,
  );
  again(panel, "Send to 3");
  await within(panel).findByText("2 sent, 1 not sent");
  const [open] = within(panel).getAllByRole("button", { name: "Save the status again" });
  isBroken = false;
  fireEvent.click(open as HTMLElement);
  await within(panel).findByText("Sent");
  expect(sent()).toHaveLength(3);
  again(panel, "Close");
  expect((await screen.findByRole("dialog", { name: "Close all the same?" })).textContent).toContain(
    "These got theirs, but the list doesn't know it yet",
  );
  again(screen.getByRole("dialog"), "Stay");
  again(panel, "Save the status again");
  await waitFor(() => expect(within(panel).getAllByText("Sent")).toHaveLength(2));
  again(panel, "Try again");
  await within(panel).findByText("3 sent");
  await settle();
});
