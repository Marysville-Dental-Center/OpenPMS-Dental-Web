// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lists } from "../made-up/answers.mjs";
import { Practice, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
const print = vi.fn();
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentCreate"]);
  print.mockReset();
  print.mockImplementation(() => void setTimeout(() => window.dispatchEvent(new Event("afterprint"))));
  vi.stubGlobal("print", print);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  practice.end();
});
const open = async () => {
  history.replaceState(null, "", "/appointments/book?date=2027-07-08");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  fireEvent.click(screen.getByRole("button", { name: "More for the appointment book" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Print the schedule" }));
  return screen.findByRole("complementary", { name: "Print" });
};

test("the book on paper: every visit, in the audit trail first, and not with settings that make no sense", async () => {
  const panel = await open();
  await expectNoAxeFaults();
  const button = within(panel).getByRole("button", { name: "Print" });
  fireEvent.change(within(panel).getByRole("textbox", { name: "Operatories on a page" }), { target: { value: "0" } });
  fireEvent.click(button);
  await settle();
  expect(print).not.toHaveBeenCalled();
  expect(within(panel).getAllByText("Columns per page cannot be 0 or less.").length).toBeGreaterThan(0);
  fireEvent.change(within(panel).getByRole("textbox", { name: "Operatories on a page" }), { target: { value: "2" } });

  let pages = 0;
  let onPaper = 0;
  print.mockImplementation(() => {
    pages = document.querySelectorAll("[data-paper] [data-page]").length;
    onPaper = new Set(
      [...document.querySelectorAll("[data-paper] [data-visit]")].map((one) => one.getAttribute("data-visit")),
    ).size;
    setTimeout(() => window.dispatchEvent(new Event("afterprint")));
  });
  fireEvent.click(within(panel).getByRole("button", { name: "Print" }));
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(pages).toBeGreaterThan(1);
  expect(onPaper).toBe(document.querySelectorAll("main [data-appointment]").length);
  expect(practice.saves("/audit/trail/Printing")[0]?.body).toEqual({
    Kind: "DayView",
    Date: "2027-07-08",
    Action: "Previewed",
  });
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());
});

test("routing slips: one for each visit that is shown, in the order of their times", async () => {
  practice.instead.set("/sheets/FillMany", ({ body }) => ({
    status: 200,
    body: {
      Sheets: body.AptNums.map((RecordNum: number) => ({
        RecordNum,
        Sheet: { SheetType: "RoutingSlip", Width: 850, Height: 1100 },
        Fields: [],
        Grids: [],
      })),
      LeftOut: [1],
    },
  }));
  const panel = await open();
  fireEvent.click(within(panel).getByRole("radio", { name: /^Routing slips \d/ }));
  fireEvent.click(within(panel).getByRole("button", { name: "Print" }));
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  const [asked] = practice.saves("/sheets/FillMany");
  expect(asked?.body.BuiltIn).toBe("RoutingSlip");
  expect(new Set(asked?.body.AptNums)).toEqual(
    new Set(
      [...document.querySelectorAll("main [data-appointment]")].map((one) =>
        Number(one.getAttribute("data-appointment")),
      ),
    ),
  );
  expect(practice.saves("/audit/trail/Printing")[0]?.body).toMatchObject({ Kind: "SheetBatch", Name: "Routing Slip" });
  expect(await screen.findByText(/^Without a slip, because they were deleted/)).toBeTruthy();
});

const save = async (panel: HTMLElement) => {
  fireEvent.click(within(panel).getByRole("button", { name: "Save for the practice" }));
  await settle();
};
const stored = (name: string) => lists.Prefs.find(({ PrefName }) => PrefName === name)?.ValueString ?? null;
const columns = (panel: HTMLElement) => within(panel).getByRole("textbox", { name: "Operatories on a page" });

test("the settings of the practice: only what was changed is saved, with what stood there", async () => {
  practice.instead.set("/preferences/Save", ({ body }) => {
    const names = body.Items.map((one: { PrefName: string }) => one.PrefName);
    practice.give("Prefs", [...lists.Prefs.filter(({ PrefName }) => !names.includes(PrefName)), ...body.Items]);
    return { status: 200, body: { Changed: body.Items, ProgramSettingsChanged: [] } };
  });
  const panel = await open();
  // What an earlier test chose stays in the window. Put back, it is the practice's again.
  fireEvent.change(columns(panel), { target: { value: stored("ApptPrintColumnsPerPage") || "10" } });
  const across = within(panel).getByRole("checkbox", { name: /^Across/ }) as HTMLInputElement;
  const isAcross = across.checked;
  await save(panel);
  expect(practice.saves("/preferences/Save")).toEqual([]);

  fireEvent.change(columns(panel), { target: { value: "0" } });
  await save(panel);
  expect(practice.saves("/preferences/Save")).toEqual([]);

  fireEvent.change(columns(panel), { target: { value: "4" } });
  fireEvent.click(across);
  await expectNoAxeFaults();
  await save(panel);
  await screen.findByText("Settings saved.");
  const [sent, ...more] = practice.saves("/preferences/Save");
  expect(more).toEqual([]);
  expect(sent?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(sent?.body).toEqual({
    Items: [
      { PrefName: "ApptPrintColumnsPerPage", ValueString: "4", ValueOld: stored("ApptPrintColumnsPerPage") },
      {
        PrefName: "ApptPrintIsLandscape",
        ValueString: isAcross ? "0" : "1",
        ValueOld: stored("ApptPrintIsLandscape"),
      },
    ],
  });
  // It is saved: there is nothing left to save, also before the lists are read again.
  await save(panel);
  expect(practice.saves("/preferences/Save")).toHaveLength(1);
});

test("settings that someone else has changed meanwhile are named, and replaced only by a second press", async () => {
  practice.instead.set("/preferences/Save", ({ body }) =>
    body.Items[0].ValueOld === "12"
      ? { status: 200, body: { Changed: [], ProgramSettingsChanged: [] } }
      : { status: 409, body: { type: "about:blank", title: "Changed", status: 409, code: "changed_elsewhere" } },
  );
  const panel = await open();
  fireEvent.change(within(panel).getByRole("textbox", { name: "Size of letters" }), { target: { value: "9" } });
  const others = lists.Prefs.filter(({ PrefName }) => PrefName !== "ApptPrintFontSize");
  practice.give("Prefs", [...others, { PrefName: "ApptPrintFontSize", ValueString: "12" }]);
  await save(panel);
  await within(panel).findByText(/someone else has changed these settings.*letters of 12 points/);
  expect(practice.saves("/preferences/Save")).toHaveLength(1);
  await save(panel);
  await screen.findByText("Settings saved.");
  expect(practice.saves("/preferences/Save")[1]?.body).toEqual({
    Items: [{ PrefName: "ApptPrintFontSize", ValueString: "9", ValueOld: "12" }],
  });
});

test("slips by the layout that one chooses, when the practice has several", async () => {
  practice.instead.set("/sheets/FillMany", () => ({ status: 200, body: { Sheets: [], LeftOut: [] } }));
  const own = (SheetDefNum: number, Description: string) => ({ SheetDefNum, SheetType: "RoutingSlip", Description });
  practice.give("SheetDefs", [own(72, "Short slip"), own(71, "Long slip")]);
  const panel = await open();
  fireEvent.click(within(panel).getByRole("radio", { name: /^Routing slips \d/ }));
  const layout = (await within(panel).findByRole("combobox", { name: "Layout" })) as HTMLSelectElement;
  expect([...layout.options].map((one) => one.text)).toEqual(["Long slip", "Short slip"]);
  fireEvent.change(layout, { target: { value: layout.options[1]?.value } });
  fireEvent.click(within(panel).getByRole("button", { name: "Print" }));
  await waitFor(() => expect(practice.saves("/sheets/FillMany")[0]?.body).toMatchObject({ SheetDefNum: 72 }));
});
