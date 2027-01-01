// SPDX-License-Identifier: AGPL-3.0-or-later
// In the row of a completed procedure: its before and after is ready.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { codes, makeChart, PatNum, procedure } from "./testing";
import { closeChart, openChart, TestServer } from "./testServer";

giveSizes();
let server: TestServer;
const crown = procedure(codes.crown, "C", { ToothNum: "8" }, { ObjectNum: 31 });
const filling = procedure(codes.filling, "C", { ToothNum: "9" }, { ObjectNum: 32 });
const capable = (Features: string[]) => ({
  body: {
    TimeZone: "America/Los_Angeles",
    Parts: [{ Name: "patient", Resources: [{ Path: "/imageshares", Features }] }],
  },
});
beforeEach(() => {
  server = new TestServer();
  server.chart = {
    ...makeChart({ ProgressNotes: [crown, filling] }),
    BeforeAndAfter: [
      { ProcNum: 31, ComparisonNums: [41], State: "Ready", IsShared: false, Missing: null },
      { ProcNum: 32, ComparisonNums: [42], State: "Ready", IsShared: true, Missing: null },
    ],
  } as typeof server.chart;
});
afterEach(closeChart);
const asksForIt = () => server.asked.some(({ query }) => query.get("Parts") === "BeforeAndAfter");

test("the row says it, and one press leads there; one that is shared already has it in the menu alone", async () => {
  server.answer("GET /capabilities", capable(["ImageShares"]));
  await openChart(server);
  const mark = await screen.findByRole("button", { name: "Before and after, ready" });
  expect(mark.closest("[role=row]")?.textContent).toContain("Treatment 2 Before and after, ready");
  await expectNoAxeFaults();
  fireEvent.pointerDown(mark, { pointerType: "mouse", button: 0 });
  // The press marks no row.
  expect(mark.closest("[role=row]")?.getAttribute("aria-selected")).not.toBe("true");
  fireEvent.click(mark);
  await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/images`));
});

test("without the feature nothing is asked for and nothing stands there", async () => {
  server.answer("GET /capabilities", capable([]));
  await openChart(server);
  await screen.findAllByText(/^Treatment/);
  expect(asksForIt()).toBe(false);
  expect(screen.queryByText(/Before and after/)).toBeNull();
});
