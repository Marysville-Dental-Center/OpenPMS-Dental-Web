// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { displayReports } from "../invented";
import { refuse, serve } from "../testing";

giveSizes();

let granted: object[];
let isBroken: boolean;

beforeEach(() => {
  cleanup();
  granted = [{ PermType: "Reports" }, { PermType: "UserQuery" }, { PermType: "GraphicalReports" }];
  isBroken = false;
  serve(
    () => granted,
    () => (isBroken ? { "GET /referencedata": () => refuse(400, "internal") } : {}),
  );
});

const start = async (address = "/reports") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Reports" });
};
const report = (name: string) => screen.findByRole("link", { name });
const here = () => location.pathname + location.search;

test("all reports in their groups, each opening with today", async () => {
  await start();
  expect((await report("Aging of A/R")).getAttribute("href")).toBe("/reports/aging?from=2027-01-12&to=2027-01-12");
  const monthly = screen.getByRole("region", { name: "Monthly" });
  expect(within(monthly).getByRole("img", { name: "Favorite" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Lists" }).querySelectorAll("li")).toHaveLength(7);
  // Its old name leads here.
  expect(screen.getByText(/^Measure Calc, .* in the Windows app/)).toBeTruthy();
  // An entry with days of its own takes no period along.
  expect((await report("This Month")).getAttribute("href")).toBe("/reports/this-month");
  await expectNoAxeFaults();
});

test("a report that an old list has twice stands there twice, in the groups and among the favorites", async () => {
  const twice = { ...displayReports[3], DisplayReportNum: 99, Description: "Payments of the day" } as object;
  const star = (row: object) => ({ ...row, IsVisibleInSubMenu: true });
  const rows = { DisplayReports: [...displayReports, twice].map(star) };
  serve(
    () => granted,
    () => ({}),
    rows,
  );
  await start();
  expect(await report("Payments")).toBeTruthy();
  expect(await report("Payments of the day")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Favorites" }));
  const favorites = await screen.findByRole("table", { name: "Favorites" });
  expect(within(favorites).getAllByRole("link", { name: /^Payments/ })).toHaveLength(2);
});

test("the period goes along, stays in the address, and Today takes it out again", async () => {
  await start();
  await report("Payments");
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Last month" }));
  await waitFor(() => expect(here()).toBe("/reports?from=2026-12-01&to=2026-12-31"));
  expect((await report("Payments")).getAttribute("href")).toBe("/reports/payments?from=2026-12-01&to=2026-12-31");
  fireEvent.click(screen.getByRole("button", { name: "Earlier" }));
  await waitFor(() => expect(here()).toBe("/reports?from=2026-11-01&to=2026-11-30"));
  expect(screen.getByRole("button", { name: "Custom" })).toBeTruthy();

  const last = screen.getByLabelText("To");
  fireEvent.change(last, { target: { value: "10/05/2026" } });
  fireEvent.blur(last);
  expect(await screen.findByText("This day is before the first one.")).toBeTruthy();
  expect(here()).toBe("/reports?from=2026-11-01&to=2026-11-30");
  fireEvent.change(last, { target: { value: "11/05/2026" } });
  fireEvent.blur(last);
  await waitFor(() => expect(here()).toBe("/reports?from=2026-11-01&to=2026-11-05"));

  fireEvent.click(screen.getByRole("button", { name: "Custom" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Today" }));
  await waitFor(() => expect(here()).toBe("/reports"));
});

test("typing leaves what fits, and Enter opens the first", async () => {
  await start();
  await report("Payments");
  const field = screen.getByLabelText("Find a report");
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: "raw" } });
  expect(screen.getAllByRole("link", { name: /Raw/ })).toHaveLength(2);
  expect(screen.queryByRole("link", { name: "Payments" })).toBeNull();
  fireEvent.change(field, { target: { value: "zzz" } });
  expect(screen.getByText("No report has these words")).toBeTruthy();
  fireEvent.change(field, { target: { value: "finder" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(here()).toBe("/reports/treatment-finder?from=2027-01-12&to=2027-01-12"));
});

test("the favorites of the practice, and a practice without any", async () => {
  await start("/reports?view=favorites");
  const table = await screen.findByRole("table", { name: "Favorites" });
  expect(
    within(table)
      .getAllByRole("link")
      .map((one) => one.textContent),
  ).toEqual(["Aging of A/R", "Patients - Raw", "This Month", "Today"]);
  await expectNoAxeFaults();
  cleanup();
  granted = [{ PermType: "Reports", FKey: 8 }];
  await start("/reports?view=favorites");
  expect(await screen.findByText("No favorites")).toBeTruthy();
});

test("what one may not open says why", async () => {
  granted = [{ PermType: "Reports", FKey: 13 }];
  await start();
  await report("Aging of A/R");
  expect(screen.queryByRole("link", { name: "Payments" })).toBeNull();
  const locked = screen.getByText("Payments").closest("details");
  expect(locked?.textContent).toContain('You need the permission "Reports: Payments".');
  expect(screen.getByRole("button", { name: "Graphic Reports" }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
});

test("a list that doesn't come can be asked for again", async () => {
  isBroken = true;
  await start();
  const again = await screen.findByRole("button", { name: "Retry" });
  isBroken = false;
  fireEvent.click(again);
  expect(await report("Payments")).toBeTruthy();
});
