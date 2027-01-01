// SPDX-License-Identifier: AGPL-3.0-or-later
// A group note that is half typed: every way out of it asks first, and with nothing typed none does.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { giveSizes } from "../../../ui/testing";
import { codes, makeChart, procedure } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";

giveSizes();

let server: TestServer;
beforeEach(async () => {
  server = new TestServer();
  server.permissions = ["ChartModule", "ProcCompleteNote", "ProcedureNoteFull", "RxCreate"].map(
    (PermType) => ({ PermType }) as never,
  );
  server.chart = makeChart({ ProgressNotes: [procedure(codes.filling, "C", { ToothNum: "3" }, { ObjectNum: 11 })] });
  await openChart(server);
  fireEvent.click(screen.getByRole("button", { name: "More for the progress notes" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "New Group Note" }));
  await note();
});
afterEach(closeChart);

const note = () => screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });
const type = async () => fireEvent.change(await note(), { target: { value: "Half a note" } });
const closing = () => {
  const event = new Event("beforeunload", { cancelable: true });
  act(() => void window.dispatchEvent(event));
  return event.defaultPrevented;
};

const ways: readonly (readonly [string, () => void])[] = [
  ["another module of the patient", () => fireEvent.click(screen.getByRole("link", { name: "Forms" }))],
  ["another way in the header", () => fireEvent.click(screen.getByRole("link", { name: "Tasks" }))],
  ["another patient", () => fireEvent.keyDown(document.body, { key: "F2" })],
  ["another panel", () => fireEvent.click(screen.getByRole("button", { name: "New Rx" }))],
  [
    "the browser's Back",
    () => {
      // This made-up browser has no way back of its own: the address is the other one, and the page hears of it.
      const at = (history.state?.__TSR_index ?? 0) - 1;
      const before = { __TSR_index: at, __TSR_key: "before", key: "before" };
      // The router listens to its own, and would take this for a way that the page goes.
      History.prototype.replaceState.call(history, before, "", "/patients/912/family");
      act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    },
  ],
  [
    "logging off",
    () => {
      fireEvent.click(screen.getByRole("button", { name: /^Front Desk/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Log Off" }));
    },
  ],
];

test.each(ways)("%s asks once, and who stays has the text", async (_, leave) => {
  await type();
  leave();
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await note()).value).toBe("Half a note");
  expect(screen.getByRole("heading", { name: "Chart", level: 1 })).toBeTruthy();
});

test("closing the tab asks with something typed, and not without", async () => {
  expect(closing()).toBe(false);
  await type();
  expect(closing()).toBe(true);
  await act(async () => void fireEvent.change(await note(), { target: { value: "" } }));
});

test("with nothing typed another module opens without a question", async () => {
  fireEvent.click(screen.getByRole("link", { name: "Forms" }));
  await waitFor(() => expect(location.pathname).toBe("/patients/912/forms"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a note typed in its row stays from page to page, and only the end of the page asks", async () => {
  closeChart();
  server = new TestServer();
  server.permissions = ["ChartModule", "ProcCompleteNote", "ProcedureNoteFull", "ProcedureNoteUser"].map(
    (PermType) => ({ PermType }) as never,
  );
  const Notes = [{ ProcNoteNum: 501, EntryDateTime: "2026-05-04T10:00:00", UserNum: 1, Note: "One visit" }];
  const group = procedure(codes.group, "EC", { Notes, GroupProcNums: [] }, { ObjectNum: 14 });
  server.chart = makeChart({ ProgressNotes: [group] });
  server.answer("GET /procedurelogs/14/GroupNote", {
    body: {
      ...{ ProcNum: 14, PatNum: 912, ProcNums: [], ProcDate: "2026-05-04", ProvNum: 1, IsLocked: false },
      ...{ Note: "One visit", ProcNoteNum: 501, UserNum: 1, EntryDateTime: "2026-05-04T10:00:00", IsSigned: false },
      ...{ IsSigned2: false, ETag: '"g1"', ProcStatus: "EC", DateEntryC: "2026-05-04", Procedures: [] },
    },
  });
  await openChart(server);
  const grid = screen.getByRole("treegrid", { name: "Progress Notes" });
  fireEvent.click(grid.querySelector("[data-opens]") as HTMLElement);
  const field = (await within(grid).findByRole("textbox")) as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: "One visit, half a note" } });
  await screen.findByText("1 draft not saved");
  fireEvent.click(screen.getByRole("link", { name: "Forms" }));
  await waitFor(() => expect(location.pathname).toBe("/patients/912/forms"));
  expect(screen.queryByRole("dialog")).toBeNull();
  // On any page.
  expect(closing()).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /^Front Desk/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Log Off" }));
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  expect(question.textContent).toContain("A note that you typed in a chart isn't saved yet.");
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("link", { name: "Chart" }));
  await screen.findByText("1 draft not saved");
});
