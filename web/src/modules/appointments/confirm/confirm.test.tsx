// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { MessageLists } from "../reach/message";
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

test("texts: whom they reach is seen first, each marks only its own visit, and one that fails marks nothing", async () => {
  let count = 0;
  practice.instead.set("/comm/texts", () => {
    count += 1;
    return { status: 201, body: { State: count === 2 ? "Failed" : "Sent", ErrorCode: count === 2 ? "invalid" : null } };
  });
  await start("from=2027-05-04&to=2027-05-04&kind=all");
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
  expect(panel.textContent).toMatch(/Hello Anna, you have an appointment on Tuesday, May 4 at/);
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
