// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["DepositSlips", "AccountModule"];

const grid = (name: string) => screen.findByRole("grid", { name });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });
const slip = (name: string) => screen.findByRole("region", { name });

test("a new slip begins with all payments, and its sum follows the marks", async () => {
  const { of } = open("/deposits", { has });
  await grid("Patient Payments");
  const card = await slip("New deposit slip");
  within(card).getByText("$2,912.50");
  await expectNoAxeFaults();
  mark("Test, Gina");
  await within(card).findByText("$2,762.50");
  screen.getByText("5 of 6");
  fireEvent.change(within(card).getByLabelText("Batch #"), { target: { value: "1231" } });
  press("Save", card);
  await screen.findByText("The deposit slip is saved.");
  const [saved] = of("POST /deposits/Save");
  expect(saved?.body).toMatchObject({ DateDeposit: "2026-12-31", Batch: "1231", AccountNum: 101 });
  expect(saved?.body.Payments).toHaveLength(5);
  expect(saved?.body.ClaimPayments).toHaveLength(4);
  expect(saved?.headers.get("Idempotency-Key")).toBeTruthy();
  await waitFor(() => expect(location.search).toBe("?deposit=31"));
});

test("without a payment nothing is saved, and a full slip is asked about", async () => {
  let isAsked = false;
  const { of } = open("/deposits", {
    has,
    instead: ({ name, body }) => {
      if (name !== "POST /deposits/Save" || body.Answers) return undefined;
      isAsked = true;
      const choices = ["Yes", "No"].map((value) => ({ value, label: value }));
      const question = { code: "slip_full", text: "No more than 32 items will fit on a deposit slip.", choices };
      throw new Refusal(409, "question", "A question", { question });
    },
  });
  await grid("Patient Payments");
  press("Save", await slip("New deposit slip"));
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/No more than 32 items/);
  press("Yes", dialog);
  await screen.findByText("The deposit slip is saved.");
  expect(isAsked).toBe(true);
  expect(of("POST /deposits/Save").at(-1)?.body.Answers).toEqual({ slip_full: "Yes" });
});

test("of a stored slip the payments stay, and its text may change", async () => {
  const { of } = open("/deposits?deposit=30", { has });
  const card = await slip("Deposit Slip");
  within(card).getByText("$920.00");
  await expectNoAxeFaults();
  expect(screen.getByRole("grid", { name: "Patient Payments" }).querySelector("[data-check]")).toBeNull();
  fireEvent.change(within(card).getByLabelText("Memo"), { target: { value: "Two bags" } });
  press("Save", card);
  await screen.findByText("The deposit slip is saved.");
  const [saved] = of("POST /deposits/Save");
  expect(saved?.body).toMatchObject({ DepositNum: 30, Memo: "Two bags" });
  expect(saved?.body).not.toHaveProperty("Payments");
  expect(saved?.headers.get("If-Match")).toBe('"1"');
});

test("a colleague saves the same slip meanwhile: nothing typed is lost, and nothing of theirs is written over unseen", async () => {
  let theirs: object | null = null;
  const { of } = open("/deposits?deposit=30", {
    has,
    instead: ({ name, headers }) => {
      if (name === "GET /deposits/30/Whole" && theirs) return theirs;
      if (name === "POST /deposits/Save" && theirs && headers.get("If-Match") === '"1"')
        throw new Refusal(412, "changed_elsewhere", "Changed");
      return undefined;
    },
  });
  const card = await slip("Deposit Slip");
  const memo = within(card).getByLabelText("Memo");
  fireEvent.change(memo, { target: { value: "Two bags" } });
  const Deposit = { DepositNum: 30, DateDeposit: "2026-12-24", Amount: 920, Batch: "77", Memo: "Theirs" };
  theirs = { Deposit, Payments: [], ClaimPayments: [], People: [], IsDraft: false };
  press("Save", card);
  await waitFor(() => expect(within(card).getByLabelText("Batch #")).toHaveProperty("value", "77"));
  expect(memo).toHaveProperty("value", "Two bags");
  expect(of("POST /deposits/Save")[0]?.headers.get("If-Match")).toBe('"1"');
});

test("a deleted slip leaves the list", async () => {
  const { of } = open("/deposits?deposit=30", { has });
  const card = await slip("Deposit Slip");
  press("More for this slip", card);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  press("Delete", await screen.findByRole("dialog"));
  await screen.findByText("The deposit slip is deleted.");
  expect(of("DELETE /deposits/30")).toHaveLength(1);
  await slip("New deposit slip");
});

test("a stored slip is shown on paper, a new one only once it is made", async () => {
  const { asked } = open("/deposits?deposit=30", { has });
  fireEvent.click(await screen.findByRole("button", { name: "More for this slip" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Print" }));
  const panel = await screen.findByRole("complementary", { name: "Deposit slip" });
  await within(panel).findByTitle("Deposit slip on paper");
  expect(asked.some(({ name }) => name === "GET /app/papers/Deposits/30")).toBe(true);
});

test("Email PDF opens a message about nobody, with the slip; without the permission it names it", async () => {
  const entry = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "More for this slip" }));
    return await screen.findByRole("menuitem", { name: /^Email PDF/ });
  };
  open("/deposits?deposit=30", { has });
  expect((await entry()).getAttribute("aria-disabled")).toBe("true");
  open("/deposits?deposit=30", { has: [...has, "EmailSend"] });
  fireEvent.click(await entry());
  await screen.findByRole("complementary", { name: /e-mail/i });
});
