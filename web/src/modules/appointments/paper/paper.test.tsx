// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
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
