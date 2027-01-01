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

test("whether a card was charged: no answer is filled, and the keyboard begins at Cancel", async () => {
  const { of } = open("/billing/recurring-cards", { has });
  await list();
  press(/^Charge 7 cards/);
  const question = within(await screen.findByRole("dialog", { name: "Was this card charged?" }));
  const [charged, notCharged, cancel] = question.getAllByRole("button");
  expect([charged, notCharged, cancel].map((one) => one?.textContent)).toEqual([
    "It was charged",
    "It was not charged",
    "Cancel",
  ]);
  expect(document.activeElement).toBe(cancel);
  expect(new Set([charged, notCharged, cancel].map((one) => one?.className)).size).toBe(1);
  await answer(/Was this card charged/, "Cancel");
  expect(of("POST /workflow/billingcharges/recurringcharges/61/Resolve")).toHaveLength(0);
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

test.each([
  ["an answer", 504, "save_in_doubt", "No answer came"],
  ["a good answer", 500, "internal", "Something went wrong"],
])("without %s only the very same start goes again, and the page follows the run", async (_, status, code, words) => {
  let isLost = true;
  const { of } = open("/billing/recurring-cards", {
    has,
    instead: ({ name }) => {
      if (name !== charge || !isLost) return undefined;
      isLost = false;
      throw new Refusal(status, code, "Made-up fault");
    },
  });
  await list();
  mark("Mock, Hugo");
  press(/^Charge 6 cards/);
  await answer(/^Charge 5 cards/, "Charge 5 cards");
  const question = await screen.findByRole("dialog", { name: "Try again?" });
  expect(question.textContent).toContain(`${words}, so the run may be started already.`);
  expect(of(charge)).toHaveLength(1);
  press("Try again", question);
  await screen.findByText(/Done charging cards/, {}, slow);
  const [first, second, ...more] = of(charge);
  expect(more).toEqual([]);
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
});

test("a run that goes already, from another window or from before one left: nothing more is started", async () => {
  const title = "The cards are being charged now.";
  const { of } = open("/billing/recurring-cards", {
    has,
    instead: ({ name }) => {
      if (name !== charge) return undefined;
      throw new Refusal(409, "run_in_progress", title);
    },
  });
  await list();
  mark("Mock, Hugo");
  press(/^Charge 6 cards/);
  await answer(/^Charge 5 cards/, "Charge 5 cards");
  await screen.findByText(new RegExp(title));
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
