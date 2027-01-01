// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import type { Rights } from "../../../app/rights";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, Stream, settle } from "../testing";
import { hourFrom, keep, lastDay, timeOf, weekFrom, whyNone, whyNot, whyNotPaste } from "./rules";

giveSizes();

const has = (...rights: string[]) =>
  ((name: string) => (rights.includes(name) ? {} : { needs: name })) as unknown as Rights["missing"];

test("a type that blocks or is never copied has a right of its own, whatever is done", () => {
  const plain = { ItemValue: "" };
  const flagged = { ItemValue: "DC,NS" };
  expect(whyNot("add", plain, has("BlockoutAdd"))).toEqual({});
  expect(whyNot("delete", plain, has("BlockoutAdd"))).toEqual({ needs: "BlockoutDelete" });
  expect(whyNot("edit", flagged, has("Blockouts"))).toEqual({ needs: "BlockoutsFlagged" });
  expect(whyNone("delete", has("BlockoutsFlagged"))).toEqual({});
  expect(whyNone("delete", has("Blockouts"))).toEqual({ needs: "BlockoutDelete" });
});

test("a new one has an hour from the line below the click, and the last hour at the end of the day", () => {
  expect(hourFrom(9 * 60 + 17, 10)).toEqual({ start: 550, stop: 610 });
  expect(hourFrom(23 * 60 + 20, 10)).toEqual({ start: 1380, stop: 1439 });
  expect(timeOf(550)).toBe("09:10:00");
});

test("a week goes from its Monday on, and a day repeated leaves out the weekends", () => {
  expect(weekFrom("2027-01-10", false)).toEqual({ from: "2027-01-04", to: "2027-01-08" });
  const week = weekFrom("2027-01-06", true);
  expect(week).toEqual({ from: "2027-01-04", to: "2027-01-10" });
  expect(lastDay(week, "2027-01-13", 3, true)).toBe("2027-01-31");
  const day = { from: "2027-01-05", to: "2027-01-05" };
  expect(lastDay(day, "2027-01-07", 3, false)).toBe("2027-01-11");
  expect(lastDay(day, "2027-01-07", 3, true)).toBe("2027-01-09");
  expect(whyNotPaste(null, "2027-01-07", 1, false)).toMatch(/copy a selection/);
  expect(whyNotPaste(day, "2027-01-09", 1, false)).toMatch(/Include Weekends/);
  expect(whyNotPaste(week, "2027-01-08", 1, false)).toMatch(/back onto the same date/);
  expect(whyNotPaste(week, "2027-01-08", 2, false)).toBeNull();
});

// ---- In the book ------------------------------------------------------------------------------------------------------------------------

let practice: Practice;
beforeEach(() => {
  keep({ one: null, days: null });
  practice = new Practice([
    "AppointmentsModule",
    "BlockoutAdd",
    "Blockouts",
    "BlockoutDelete",
    "BlockoutsFlagged",
    "DefEdit",
  ]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
/** Each test has a day of its own, as what is saved stays in the made-up practice. */
const start = async (date: string) => {
  history.replaceState(null, "", `/appointments/book?date=${date}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  await waitFor(() => expect(document.querySelector("[data-blockout]")).not.toBeNull());
};
/** Here a day is as high as it has minutes. */
const rightClick = async (operatory: number, minutes: number) => {
  const column = document.querySelector(`[data-operatory="${operatory}"]`) as HTMLElement;
  column.getBoundingClientRect = () => ({ top: 0, bottom: 1440, height: 1440, left: 0, width: 100 }) as DOMRect;
  fireEvent.contextMenu(column, { clientX: 20, clientY: minutes });
  return await screen.findByRole("menu");
};
const panelOf = async (name: string) =>
  (await screen.findByRole("heading", { name })).closest("[data-panel]") as HTMLElement;
const entry = (menu: HTMLElement, name: RegExp) => within(menu).getByRole("menuitem", { name });

test("the menu of a free time adds one there; one in the way is refused, and what was typed stays", async () => {
  await start("2027-06-01");
  const menu = await rightClick(5, 9 * 60 + 17);
  await expectNoAxeFaults();
  expect(entry(menu, /^Edit Blockout There is no blockout/).getAttribute("aria-disabled")).toBe("true");
  expect(entry(menu, /^Paste Blockout/).textContent).toContain("No blockout was copied yet.");
  fireEvent.click(entry(menu, /^Add Blockout/));
  const panel = await panelOf("Add Blockout");
  await expectNoAxeFaults();
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await within(panel).findByText("Please choose a type.");
  fireEvent.click(within(panel).getByRole("combobox", { name: "Blockout Type" }));
  fireEvent.click(await screen.findByRole("option", { name: "Emergencies" }));
  const stop = within(panel).getByRole("textbox", { name: "Stop Time" });
  fireEvent.change(stop, { target: { value: "12:30p" } });
  fireEvent.blur(stop);
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await within(panel).findByText(/Blockouts not allowed to overlap/);
  fireEvent.change(stop, { target: { value: "11a" } });
  fireEvent.blur(stop);
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await screen.findByText("Emergencies is added");
  expect(practice.saves("/schedules/Blockout").at(-1)?.body).toMatchObject({
    SchedDate: "2027-06-01",
    StopTime: "11:00:00",
    BlockoutType: 452,
    OperatoryNums: [5],
  });
  await settle();
});

test("a click opens one, and only what was changed is saved", async () => {
  await start("2027-06-02");
  const blockouts = [...document.querySelectorAll<HTMLElement>("[data-blockout]")];
  fireEvent.click(blockouts.find((one) => one.textContent?.includes("Emergencies")) as HTMLElement);
  // It is read first.
  fireEvent.click(await screen.findByRole("checkbox", { name: "Op 1" }));
  const panel = await panelOf("Edit Blockout");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await screen.findByText("Emergencies is saved");
  const [saved] = practice.saves("/Blockout");
  expect(saved?.body).toEqual({ OperatoryNums: [1, 6], Answers: {} });
  await settle();
});

test("copied and pasted at another time; over midnight it isn't", async () => {
  await start("2027-06-03");
  fireEvent.click(entry(await rightClick(6, 14 * 60 + 5), /^Copy Blockout/));
  await screen.findByText(/^Emergencies is copied/);
  fireEvent.click(entry(await rightClick(5, 23 * 60 + 30), /^Paste Blockout/));
  await screen.findByText("This Blockout would go past midnight.");
  fireEvent.click(entry(await rightClick(5, 10 * 60 + 4), /^Paste Blockout Emergencies, 60 min/));
  await waitFor(() =>
    expect(practice.saves("/schedules/Blockout")[0]?.body).toMatchObject({
      StartTime: "10:00:00",
      StopTime: "11:00:00",
      OperatoryNums: [5],
      Source: "Paste",
    }),
  );
  await settle();
});

test("without the mouse: every blockout of the day, and a day copied to another", async () => {
  await start("2027-06-04");
  fireEvent.click(screen.getByRole("button", { name: "More for the appointment book" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Blockouts/ }));
  await screen.findByRole("menuitem", { name: /^Lunch, 12:00 PM to 1:00 PM/ });
  fireEvent.click(screen.getByRole("menuitem", { name: "Blockout Cut-Copy-Paste" }));
  const panel = await panelOf("Blockout Cut-Copy-Paste");
  await expectNoAxeFaults();
  fireEvent.click(within(panel).getByRole("button", { name: "Copy Day" }));
  expect(within(panel).getByText("06/04/2027")).toBeTruthy();
  const paste = () => within(panel).getByRole("button", { name: /^Paste/ });
  expect(paste().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: / back$/ }));
  await waitFor(() => expect(paste().getAttribute("aria-disabled")).toBeNull());
  fireEvent.click(paste());
  await waitFor(() => expect(practice.saves("/CopyBlockouts")).toHaveLength(1));
  expect(practice.saves("/CopyBlockouts")[0]?.body).toMatchObject({
    DateStart: "2027-06-04",
    DateEnd: "2027-06-04",
    Repeat: 1,
  });
  await settle();
});

/** North has the first two operatories, South the next three, and the last one is headquarters'. Each has a blockout of its own on the day. */
const withClinics = (day: string) => {
  made.lists.Clinics = ["North", "South"].map((Abbr, at) => ({
    ClinicNum: at + 1,
    Abbr,
    Description: Abbr,
    ItemOrder: at,
    IsHidden: false,
  }));
  for (const one of made.lists.Operatories) one.ClinicNum = one.OperatoryNum < 3 ? 1 : one.OperatoryNum < 6 ? 2 : null;
  for (const [Note, OperatoryNum] of [
    ["of North", 1],
    ["of South", 3],
    ["of headquarters", 6],
  ] as const)
    made.saveBlockout(null, {
      SchedDate: day,
      BlockoutType: 452,
      StartTime: "10:00:00",
      StopTime: "11:00:00",
      OperatoryNums: [OperatoryNum],
      Note,
    });
};
afterEach(() => {
  delete made.lists.Clinics;
  for (const one of made.lists.Operatories) one.ClinicNum = null;
});
/** Whose blockouts the book shows. */
const left = () => {
  const text = [...document.querySelectorAll("[data-blockout]")].map((one) => one.textContent ?? "").join(" ");
  return ["of North", "of South", "of headquarters"].filter((one) => text.includes(one));
};
const openCopyPanel = async () => {
  fireEvent.click(screen.getByRole("button", { name: "More for the appointment book" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Blockouts/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Blockout Cut-Copy-Paste/ }));
  return await panelOf("Blockout Cut-Copy-Paste");
};

test("Clear Day takes the blockouts of one clinic, which the question names, and leaves those of the others", async () => {
  practice.set({ EasyNoClinics: "0" });
  withClinics("2027-06-09");
  await start("2027-06-09");
  const panel = await openCopyPanel();
  await waitFor(() => expect(left()).toEqual(["of North", "of South", "of headquarters"]));
  const clear = async (name: string) => {
    fireEvent.click(await within(panel).findByRole("button", { name: `Clear Day, ${name}` }));
    const question = await screen.findByRole("dialog");
    expect(question.textContent).toContain(`Clear all blockouts for day for clinic: ${name}?`);
    expect(question.textContent).toContain("This may include blockouts not shown in the current appointment view.");
    fireEvent.click(within(question).getByRole("button", { name: "Clear" }));
  };
  await clear("South");
  await waitFor(() => expect(left()).toEqual(["of North", "of headquarters"]));
  await clear("Headquarters");
  await waitFor(() => expect(left()).toEqual(["of North"]));
  expect(practice.saves("/ClearBlockouts").map((one) => one.body)).toEqual([
    { SchedDate: "2027-06-09", ClinicNum: 2 },
    { SchedDate: "2027-06-09", ClinicNum: 0 },
  ]);
  await settle();
});

test("Clear Day takes the whole day where clinics are turned off", async () => {
  practice.set({ EasyNoClinics: "1" });
  withClinics("2027-06-10");
  await start("2027-06-10");
  const panel = await openCopyPanel();
  const clear = within(panel).getByRole("button", { name: /^Clear Day/ });
  await waitFor(() => expect(clear.getAttribute("aria-disabled")).toBeNull());
  await waitFor(() => expect(left()).toHaveLength(3));
  fireEvent.click(within(panel).getByRole("button", { name: "Clear Day" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Clear all blockouts for day?");
  fireEvent.click(within(question).getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(left()).toEqual([]));
  expect(practice.saves("/ClearBlockouts").map((one) => one.body)).toEqual([{ SchedDate: "2027-06-10" }]);
  await settle();
});

test("dragged to another time and operatory, longer by its edge, and back", async () => {
  await start("2027-06-08");
  for (const column of document.querySelectorAll<HTMLElement>("[data-operatory]")) {
    const left = (Number(column.dataset.operatory) - 1) * 100;
    column.getBoundingClientRect = () =>
      ({ top: 0, bottom: 1440, height: 1440, left, right: left + 100, width: 100 }) as DOMRect;
  }
  const emergency = () => {
    const one = [...document.querySelectorAll<HTMLElement>("[data-blockout]")].find((each) =>
      each.textContent?.includes("Emergencies"),
    ) as HTMLElement;
    one.getBoundingClientRect = () => ({ top: 840, bottom: 900, height: 60, left: 500, width: 100 }) as DOMRect;
    return one;
  };
  const drag = (target: Element, [fromX, fromY]: [number, number], [toX, toY]: [number, number]) => {
    const how = { pointerType: "mouse", button: 0, buttons: 1, pointerId: 1 };
    fireEvent.pointerDown(target, { ...how, clientX: fromX, clientY: fromY });
    fireEvent.pointerMove(target, { ...how, clientX: toX, clientY: toY });
    fireEvent.pointerUp(target, { ...how, buttons: 0, clientX: toX, clientY: toY });
  };
  drag(emergency(), [550, 850], [450, 970]);
  await screen.findByText("Emergencies: 4:00 PM, Hygiene 2");
  expect(practice.saves("/Move")[0]?.body).toEqual({
    Kind: "Move",
    SchedDate: "2027-06-08",
    StartTime: "16:00:00",
    OperatoryNumFrom: 6,
    OperatoryNumTo: 5,
    Answers: {},
  });
  await settle();
  drag(emergency().querySelector("[data-edge]") as Element, [450, 1019], [450, 1050]);
  await screen.findByText("Emergencies: until 5:30 PM");
  expect(practice.saves("/Move")[1]?.body).toEqual({ Kind: "Resize", StopTime: "17:30:00", Answers: {} });
  await settle();
});
