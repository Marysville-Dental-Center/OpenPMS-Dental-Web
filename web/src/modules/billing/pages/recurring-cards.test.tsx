// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["AccountModule", "PaymentCreate"];
const charge = "POST /workflow/billingcharges/RecurringCharges";
const slow = { timeout: 8_000 };

const list = () => screen.findByRole("grid", { name: "Recurring charges that are due" });
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const answer = async (title: RegExp, button: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  press(button, await screen.findByRole("dialog"));
  await waitFor(() => expect(heading.isConnected).toBe(false));
};
const mark = (name: string) => {
  const row = screen.getByRole("gridcell", { name }).closest('[role="row"]');
  fireEvent.click(row?.querySelector("[data-check]") as HTMLElement, { detail: 1 });
};

test("one in doubt is settled first, then it says how many cards and how much, and only then they are charged", async () => {
  const { of } = open("/billing/recurring-cards", { has });
  await list();
  screen.getByText(/1 in doubt \(highlighted\)/);
  await expectNoAxeFaults();
  mark("Dummy, Paul");
  press("Charge 6 cards, $486.00");
  await screen.findByText(/its reference begins RC61-/);
  await answer(/Was this card charged/, "It was not charged");
  await screen.findByRole("heading", { name: "Charge 5 cards, $454.00?" });
  within(await screen.findByRole("dialog")).getByText(/1 card left out: the card processor is not set up/);
  expect(of(charge)).toHaveLength(0);
  await answer(/^Charge 5 cards/, "Charge 5 cards");
  await screen.findByText(/^5 charged, \$454.00\./, {}, slow);
  await screen.findByText(/Done charging cards/, {}, slow);
  expect(of(charge).map(({ body }) => body)).toEqual([
    { CreditCardNums: [501, 503, 505, 506, 504], ForceDuplicates: false },
  ]);
  expect(of("POST /workflow/billingcharges/recurringcharges/61/Resolve")[0]?.body).toEqual({ Outcome: "NotCharged" });
});

test("a mistyped date in the filter charges nothing: the list would be another one than the date says", async () => {
  const { of } = open("/billing/recurring-cards", { has });
  await list();
  const from = screen.getByLabelText("Due on or after");
  fireEvent.change(from, { target: { value: "13/45/2026" } });
  press(/^Charge 7 cards/);
  await screen.findByText("Please enter a valid date in the 'Date Filter', or leave it blank.");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.change(from, { target: { value: "" } });
  press(/^Charge 7 cards/);
  await answer(/Was this card charged/, "Cancel");
  expect(of(charge)).toHaveLength(0);
});

test("one that was charged needs the processor's number, and is not charged again", async () => {
  const { of } = open("/billing/recurring-cards", { has });
  await list();
  press(/^Charge 7 cards/);
  await answer(/Was this card charged/, "It was charged");
  fireEvent.change(await screen.findByLabelText("Transaction number"), { target: { value: " T-100 " } });
  press("Settle", await screen.findByRole("dialog"));
  await answer(/^Charge 5 cards/, "Cancel");
  expect(of("POST /workflow/billingcharges/recurringcharges/61/Resolve")[0]?.body).toEqual({
    Outcome: "Charged",
    TransactionId: "T-100",
  });
  expect(of(charge)).toHaveLength(0);
});

test("without an answer nobody is charged twice from here", async () => {
  const { of } = open("/billing/recurring-cards", {
    has,
    instead: ({ name }) => {
      if (name !== charge) return undefined;
      throw new Refusal(409, "save_in_doubt", "It may have been saved. Look before you save again.");
    },
  });
  await list();
  mark("Mock, Hugo");
  press(/^Charge 6 cards/);
  await answer(/^Charge 5 cards/, "Charge 5 cards");
  await screen.findByText(/the cards may be being charged now/);
  expect(of(charge)).toHaveLength(1);
});

test("who may not make payments sees the list and can't charge", async () => {
  const { of } = open("/billing/recurring-cards", { has: ["AccountModule"] });
  await list();
  fireEvent.click(screen.getByRole("button", { name: /^Charge 7 cards/ }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(of(charge)).toHaveLength(0);
});

test("the history says why one failed, and a pending one is deleted after a question", async () => {
  const { of } = open("/billing/recurring-cards?view=history", { has });
  const past = await screen.findByRole("grid", { name: "Recurring charges of these days" });
  within(past).getByText("Declined: the card has expired");
  await expectNoAxeFaults();
  expect(of("GET /workflow/billingcharges/RecurringChargeHistory")[0]?.query.get("DateFrom")).toBe("2026-11-30");
  fireEvent.contextMenu(within(past).getByRole("gridcell", { name: "Model, Carla" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Delete Pending Charge/ }));
  await answer(/Delete this pending/, "Delete");
  await screen.findByText("The pending charge is deleted.");
  await waitFor(() => expect(screen.queryByRole("gridcell", { name: "Model, Carla" })).toBeNull());
});
