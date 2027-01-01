// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists of Billing on paper: the line for the audit trail goes first, then the browser's print window opens over what stands on the page.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { giveSizes } from "../../ui/testing";
import { open } from "./testing";

giveSizes();
const has = ["Billing", "AccountModule", "PaymentCreate"];
const print = vi.fn();
beforeEach(() => {
  print.mockClear();
  vi.stubGlobal("print", print);
});

test.each([
  ["/billing/statements", "Statements", "More for Billing", "Print List", "BillingList", /^Billing ListUnsent/],
  [
    "/billing/recurring-cards",
    "Recurring charges that are due",
    "More in CC Recurring Charges",
    "Print List",
    "RecurringCharges",
    /^Recurring Charges\d+ cards? due on 12\/31\/2026/,
  ],
  [
    "/collections",
    "Accounts not sent to the agency",
    "More in Collections",
    "Print",
    "CollectionsUnsent",
    /^Accounts ReceivableAccounts not sent to the agencyRun on 12\/31\/2026/,
  ],
  [
    "/collections?view=excluded",
    "Accounts that are not to be sent",
    "More in Collections",
    "Print",
    "CollectionsExcluded",
    /^Accounts ReceivableAccounts that are not to be sent/,
  ],
] as const)("%s", async (address, grid, menu, entry, Kind, begins) => {
  const { of } = open(address, {
    has,
    instead: ({ name }) => (name === "POST /audit/trail/Printing" ? {} : undefined),
  });
  await screen.findByRole("grid", { name: grid });
  fireEvent.click(screen.getByRole("button", { name: menu }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(document.querySelector("body > [data-paper]")?.textContent).toMatch(begins);
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([{ Kind, Action: "Previewed" }]);
});

test("the lists of X-Charge, by their names", async () => {
  const { of } = open("/billing/card-transactions?view=xcharge", {
    has: [...has, "Accounting"],
    instead: ({ name }) => (name === "POST /audit/trail/Printing" ? {} : undefined),
  });
  await screen.findByRole("grid", { name: "X-Charge" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Print" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(document.querySelector("body > [data-paper]")?.textContent).toMatch(/^XCharge Missing Payments12\/31\/2026/);
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "CustomReport", Name: "XCharge Missing Payments", Action: "Previewed" },
  ]);
});
