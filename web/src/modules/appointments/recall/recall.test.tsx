// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";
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

// ---- Through the page -------------------------------------------------------------------------------------------------------------------

let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentCreate", "CommlogCreate", "FamilyModule"]);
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
  await screen.findByText("Left message: 1 of 2, a commlog is written, Deleted meanwhile: 1");
  const [commlogs] = practice.saves("/commlogs/Batch");
  expect(commlogs?.body.Items).toHaveLength(1);
  expect(commlogs?.body.Items[0]).toMatchObject({
    TypeAuto: "RECALL",
    Mode_: "Phone",
    SentOrReceived: "Sent",
    Note: "Recall reminder. Left message",
  });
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
