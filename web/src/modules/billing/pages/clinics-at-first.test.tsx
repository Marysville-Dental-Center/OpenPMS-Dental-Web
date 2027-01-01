// SPDX-License-Identifier: AGPL-3.0-or-later
// With which clinic the lists of Billing begin: the one where one works, and what each does at the headquarters.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { giveSizes } from "../../../ui/testing";
import { open } from "../testing";

giveSizes();
const has = [
  "Billing",
  "PaymentCreate",
  "InsPayCreate",
  "ClaimView",
  "ClaimSend",
  "DepositSlips",
  "AccountModule",
  "Setup",
];
const all: string[] = [];

// The address, what it asks, and the clinics that go with it in the clinic South (4) and at the headquarters (0).
test.each([
  ["/billing/statements", "/statements/BillingList", ["4"], all],
  ["/collections", "/accountmodules/Receivables", ["4"], ["0"]],
  ["/collections?view=history", "/transworld/history", ["4"], ["0"]],
  ["/insurance/ortho-claims", "/patplans/OrthoDue", ["4"], all],
  ["/deposits", "/deposits/List", ["4"], ["0"]],
  ["/billing/card-transactions?view=online", "/payments/Online", ["4"], all],
  ["/billing/card-transactions?view=carecredit", "/carecredit/responses", ["4"], ["0"]],
  ["/billing/recurring-cards?view=history", "/workflow/billingcharges/RecurringChargeHistory", ["4"], ["0"]],
  // These windows begin with all.
  ["/billing/recurring-cards", "/workflow/billingcharges/DueRecurringCharges", all, all],
  ["/billing/card-transactions?view=all", "/cardtransactions", all, all],
])("%s", async (address, path, inSouth, atHeadquarters) => {
  for (const [worksIn, clinics] of [
    [4, inSouth],
    [0, atHeadquarters],
  ] as const) {
    const { of } = open(address, { has, worksIn });
    await waitFor(() => expect(of(`GET ${path}`).length).toBeGreaterThan(0));
    expect(of(`GET ${path}`)[0]?.query.getAll("ClinicNums")).toEqual(clinics);
  }
});

test("statements are made of the clinic one works in, and the list then shows those of whom they were made", async () => {
  const { of } = open("/billing/statements?view=options", { has, worksIn: 4 });
  fireEvent.click(await screen.findByRole("button", { name: "Create List" }));
  await waitFor(() => expect(of("POST /workflow/statements/Create")).toHaveLength(1));
  expect(of("POST /workflow/statements/Create")[0]?.body.ClinicNums).toEqual([4]);
  await waitFor(() => expect(of("GET /statements/BillingList").at(-1)?.query.getAll("ClinicNums")).toEqual(["4"]));
});

test("at the headquarters they are made of all clinics", async () => {
  const { of } = open("/billing/statements?view=options", { has, worksIn: 0 });
  fireEvent.click(await screen.findByRole("button", { name: "Create List" }));
  await waitFor(() => expect(of("POST /workflow/statements/Create")).toHaveLength(1));
  expect(of("POST /workflow/statements/Create")[0]?.body.ClinicNums).toEqual([]);
  await waitFor(() => expect(of("GET /statements/BillingList").at(-1)?.query.getAll("ClinicNums")).toEqual([]));
});

test.each([
  [4, "South"],
  [0, "Unassigned"],
])("Send Claims begins with the claims of the clinic one works in (%i)", async (worksIn, shown) => {
  open("/insurance/claims", { has, worksIn });
  const field = await screen.findByLabelText("Clinics");
  const withoutCount = (one: Element) => one.textContent?.replace(/ \(\d+\)$/, "");
  expect(withoutCount(field)).toBe(shown);
  fireEvent.click(field);
  const entries = within(await screen.findByRole("listbox")).getAllByRole("option");
  expect(entries.map(withoutCount)).toEqual(["Unassigned", "North", "South"]);
  expect(entries.filter((one) => one.getAttribute("aria-selected") === "true")).toHaveLength(1);
});
