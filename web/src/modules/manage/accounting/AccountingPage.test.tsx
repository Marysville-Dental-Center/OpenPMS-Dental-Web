// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { isPanelGone, Lost, openAt } from "../testing";

giveSizes();
const has = ["Accounting", "AccountingCreate", "AccountingEdit", "SecurityAdmin"];
type Within = ReturnType<typeof within>;
const rowOf = async (text: string | RegExp, grid: string | RegExp) =>
  (await within(await screen.findByRole("grid", { name: grid })).findByText(text)).closest(
    '[role="row"]',
  ) as HTMLElement;
const openRow = async (text: string | RegExp, grid: string | RegExp) =>
  fireEvent.doubleClick((await rowOf(text, grid)).children[1] as Element);
const panel = async (name: string, button = "Save") => {
  await waitFor(() => within(screen.getByRole("complementary", { name })).getByRole("button", { name: button }));
  return within(screen.getByRole("complementary", { name }));
};
const type = (of: Within, name: string | RegExp, value: string) => {
  const field = of.getByRole("textbox", { name });
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const press = (of: Within, name: string) => fireEvent.click(of.getByRole("button", { name }));
const pick = async (of: Within, name: string | RegExp, text: string | RegExp) => {
  fireEvent.click(of.getByRole("combobox", { name }));
  fireEvent.click(await screen.findByRole("option", { name: text }));
};
const answer = async (name: string) => press(within(await screen.findByRole("dialog")), name);
const fromMenu = async (name: string) => {
  press(within(screen.getByRole("main")), "More");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const assets = "Assets, liabilities and equity";
const history = /^Transaction History of/;
const body = () => within(document.body);

test("the chart by type with its sums, and an account leads to its history", async () => {
  openAt("/accounting", { has });
  // 5200 + 2418.60 - 1365 - 318.40 - 500
  expect((await rowOf("Checking Account", assets)).textContent).toContain("5,435.20");
  expect(screen.queryByText("Old Checking Account")).toBeNull();
  await expectNoAxeFaults(document.body);
  await openRow("Checking Account", assets);
  expect((await rowOf("Sample bite", history)).textContent).toMatch(/2071.*Placeholder Lab.*Lab Fees.*1,365\.00/);
  expect(window.location.search).toContain("account=1");
  // The newest first.
  const rows = within(await screen.findByRole("grid", { name: history })).getAllByRole("row");
  expect(rows[1]?.textContent).toContain("Card paid");
  await expectNoAxeFaults(document.body);
  type(body(), "Amt", "318.40");
  await waitFor(() => expect(screen.queryByText("Sample bite")).toBeNull());
  await rowOf("Gloves and masks", history);
});

test("a new entry is saved once, also when its answer was lost", async () => {
  const { of, office, accounting } = openAt("/accounting?account=1", { has });
  await rowOf("Sample bite", history);
  press(body(), "Add Entry");
  const entry = await panel("Add Entry");
  await expectNoAxeFaults(document.body);
  press(entry, "Save");
  await entry.findByText("Please select an account first.");
  type(entry, /Amount/, "-95.50");
  await pick(entry, /Other Account/, /Dental Supplies/);
  type(entry, "Memo", "Paper");
  press(entry, "Next");
  await waitFor(() =>
    expect((entry.getByRole("textbox", { name: "Check Number" }) as HTMLInputElement).value).toBe("2073"),
  );
  office.instead = ({ name }) => {
    if (name === "POST /transactions/Save") throw new Lost(false);
  };
  press(entry, "Save");
  await screen.findByText(/^No answer came, so the transaction may be saved already\./);
  office.instead = () => undefined;
  fireEvent.click(screen.getByRole("button", { name: "Save again" }));
  await screen.findByText("The transaction is saved.");
  await isPanelGone();
  const [first, second] = of("POST /transactions/Save");
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  expect(first?.body).toMatchObject({
    AccountNumOrigin: 1,
    DateDisplayed: "2027-01-12",
    Entries: [
      { AccountNum: 1, DebitAmt: 0, CreditAmt: 95.5, Memo: "Paper", CheckNumber: "2073" },
      { AccountNum: 8, DebitAmt: 95.5, CreditAmt: 0, Memo: "Paper" },
    ],
  });
  expect(accounting.entries().filter(({ Memo }) => Memo === "Paper")).toHaveLength(2);
});

test("splits: they have to balance, and are saved with the version that was read", async () => {
  const { of } = openAt("/accounting?account=1", { has });
  await openRow("Card paid", history);
  const edit = await panel("Edit Transaction");
  await expectNoAxeFaults(document.body);
  const third = within(edit.getByRole("group", { name: "Entry 3" }));
  type(third, /Debit/, "30");
  edit.getByText("Out of balance by 10.00");
  press(edit, "Save");
  await edit.findByText("Debits and Credits must be equal.");
  type(third, /Debit/, "20");
  type(third, "Memo", "Late fee");
  press(edit, "Save");
  await screen.findByText("The transaction is saved.");
  await isPanelGone();
  const [sent] = of("POST /transactions/Save");
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
  expect(sent?.body.Entries.map((one: { Memo: string }) => one.Memo)).toEqual(["Card paid", "Card paid", "Late fee"]);
});

test("what is locked or older than the permission reaches can only be looked at", async () => {
  const { accounting } = openAt("/accounting", { has });
  await rowOf("Checking Account", assets);
  await fromMenu("Lock");
  const lock = await panel("Lock Accounting");
  await expectNoAxeFaults(document.body);
  type(lock, "Lock Date", "01/08/2027");
  press(lock, "Save");
  await screen.findByText("The lock date is saved.");
  await isPanelGone();
  expect(accounting.lock()).toBe("2027-01-08");
  await screen.findByText("Locked up to 01/08/2027");
  await openRow("Checking Account", assets);
  await openRow("Sample bite", history);
  const entry = await panel("Edit Transaction", "Delete");
  expect(entry.getAllByText("Accounting is locked up to 01/08/2027.")).not.toHaveLength(0);
  expect(entry.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a transaction is deleted after a question, with its version", async () => {
  const { asked } = openAt("/accounting?account=1", { has });
  await openRow("Gloves and masks", history);
  press(await panel("Edit Transaction"), "Delete");
  await answer("Delete");
  await waitFor(() => expect(screen.queryByText("Gloves and masks")).toBeNull());
  const gone = asked.filter(({ name }) => name === "DELETE /transactions/104");
  expect(gone).toHaveLength(1);
  expect(gone[0]?.headers.get("If-Match")).toMatch(/^"\d+"$/);
});

test("an invoice goes along only where the practice keeps it in the database", async () => {
  openAt("/accounting?account=1", { has });
  await openRow("Sample bite", history);
  const off = await panel("Edit Transaction");
  expect(off.getByRole("button", { name: "Attach an invoice" }).getAttribute("aria-disabled")).toBe("true");

  const { of } = openAt("/accounting?account=1", { has, prefs: { AccountingInvoiceAttachmentsSaveInDatabase: "1" } });
  await openRow("Sample bite", history);
  const edit = await panel("Edit Transaction");
  fireEvent.change(edit.getByLabelText("File of the invoice"), {
    target: { files: [new File(["abc"], "invoice.pdf")] },
  });
  await edit.findByText("invoice.pdf");
  press(edit, "Save");
  await screen.findByText("The transaction is saved.");
  await isPanelGone();
  expect(of("POST /transactions/Save")[0]?.body.Invoice).toEqual({ FileName: "invoice.pdf", InvoiceData: "YWJj" });
});

test("a reconcile: entries are marked until it fits, and then it can be locked", async () => {
  const { of, accounting } = openAt("/accounting?account=1", { has });
  await rowOf("Sample bite", history);
  press(body(), "Reconcile");
  press(await panel("Reconciles", "Add"), "Add");
  const edit = await panel("Add Reconcile");
  await expectNoAxeFaults(document.body);
  type(edit, "Starting Balance", "5200");
  type(edit, "Ending Balance", "6253.60");
  fireEvent.click(edit.getByRole("checkbox", { name: "Locked" }));
  await edit.findByText("Target change must match sum of transactions.");
  fireEvent.click(edit.getByRole("checkbox", { name: /2,418\.60/ }));
  fireEvent.click(edit.getByRole("checkbox", { name: /2071.*1,365\.00/ }));
  edit.getByText("Difference 0.00");
  fireEvent.click(edit.getByRole("checkbox", { name: "Locked" }));
  await waitFor(() => expect(edit.getAllByRole("row")).toHaveLength(3));
  press(edit, "Save");
  await screen.findByText("The reconcile is saved.");
  await isPanelGone();
  const sent = of("POST /reconciles/Save")[0]?.body;
  expect(sent).toMatchObject({ AccountNum: 1, StartingBal: 5200, EndingBal: 6253.6, IsLocked: true });
  expect(sent.JournalEntryNums).toHaveLength(2);
  expect(accounting.reconciles).toHaveLength(2);
});

test("an entry that somebody else has cleared meanwhile: the entries are read again, and the marks stay", async () => {
  const { accounting } = openAt("/accounting?account=1", { has });
  await rowOf("Sample bite", history);
  press(body(), "Reconcile");
  press(await panel("Reconciles", "Add"), "Add");
  const edit = await panel("Add Reconcile");
  fireEvent.click(edit.getByRole("checkbox", { name: /2071/ }));
  fireEvent.click(edit.getByRole("checkbox", { name: /2072/ }));
  const taken = accounting.entries().find((one) => one.AccountNum === 1 && one.CheckNumber === "2071");
  if (taken) taken.ReconcileNum = 81;
  press(edit, "Save");
  await edit.findByText(/cleared by another reconcile meanwhile/);
  await waitFor(() => expect(edit.queryByRole("checkbox", { name: /2071/ })).toBeNull());
  expect((edit.getByRole("checkbox", { name: /2072/ }) as HTMLInputElement).checked).toBe(true);
});

test("a colleague has changed the same reconcile: theirs comes in, mine stays beside it, and nothing is unlocked unseen", async () => {
  const { accounting, of } = openAt("/accounting?account=1", { has });
  const [one] = accounting.reconciles;
  Object.assign(one ?? {}, { IsLocked: false });
  await rowOf("Sample bite", history);
  press(body(), "Reconcile");
  await panel("Reconciles", "Add");
  await openRow("5,200.00", "Reconciles");
  const edit = await panel("Edit Reconcile");
  type(edit, "Ending Balance", "5300");
  Object.assign(one ?? {}, { StartingBal: 100 });
  press(edit, "Save");
  await waitFor(() => expect(edit.getByLabelText("Starting Balance")).toHaveProperty("value", "100.00"));
  expect(edit.getByLabelText("Ending Balance")).toHaveProperty("value", "5,300.00");
  press(edit, "Save");
  await screen.findByText("The reconcile is saved.");
  expect(of("POST /reconciles/Save").at(-1)?.body).toMatchObject({ StartingBal: 100, EndingBal: 5300 });
});

test("the lock date: a colleague's is said before it is written over, and none is sent unchanged", async () => {
  const { accounting, of } = openAt("/accounting", { has });
  await rowOf("Checking Account", assets);
  await fromMenu("Lock");
  const lock = await panel("Lock Accounting");
  type(lock, "Lock Date", "12/31/2026");
  accounting.routes["POST /transactions/LockDate"]?.({ body: { DateLock: "2026-11-30" } } as never);
  press(lock, "Save");
  await lock.findByText(/Someone else changed this just now\. Stored now: 11\/30\/2026/);
  expect(of("POST /transactions/LockDate")).toHaveLength(0);
  press(lock, "Save");
  await isPanelGone();
  expect(of("POST /transactions/LockDate").map((one) => one.body)).toEqual([{ DateLock: "2026-12-31" }]);
});

test("an account gets another name after a question, and one with entries isn't deleted", async () => {
  const { asked } = openAt("/accounting", { has });
  fireEvent.pointerDown((await rowOf("Savings Account", assets)).children[0] as Element, {
    pointerType: "mouse",
    button: 0,
  });
  await fromMenu("Edit");
  const edit = await panel("Edit Account");
  await expectNoAxeFaults(document.body);
  type(edit, /Description/, "Reserve");
  press(edit, "Save");
  await answer("Change it");
  await rowOf("Reserve", assets);
  const sent = asked.find(({ name }) => name === "PUT /accounts/2");
  expect(sent?.body).toEqual({ Description: "Reserve" });
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
  fireEvent.pointerDown((await rowOf("Checking Account", assets)).children[0] as Element, {
    pointerType: "mouse",
    button: 0,
  });
  await fromMenu("Edit");
  await screen.findByDisplayValue("Checking Account");
  press(await panel("Edit Account"), "Delete");
  await answer("Delete");
  await screen.findByText("Not allowed to delete an account with existing journal entries.");
});

test("the setup: accounts of deposits and of payment types, and what lacks", async () => {
  const { accounting, of } = openAt("/accounting", { has });
  await rowOf("Checking Account", assets);
  await fromMenu("Setup Accounting");
  const setup = await panel("Setup Accounting");
  await expectNoAxeFaults(document.body);
  await pick(setup, "Deposit into this account: add", /Savings Account/);
  press(setup, "Add a payment type");
  press(setup, "Save");
  await setup.findByText("Please select a pay type first.");
  const added = within(setup.getByRole("group", { name: "Payment type 2" }));
  await pick(added, "Payment Type", "Cash");
  await pick(added, "Pick List: add", /Checking Account/);
  press(setup, "Save");
  await screen.findByText("The setup of accounting is saved.");
  await isPanelGone();
  expect(accounting.setup()).toMatchObject({
    DepositAccountNums: [1, 2],
    PayTypes: [
      { PayType: 641, AccountNums: [1, 2] },
      { PayType: 642, AccountNums: [1] },
    ],
  });
  expect(of("POST /preferences/Save")).toHaveLength(0);
});

test("the check has the clinic that is chosen in the header, and at the headquarters none", async () => {
  const clinics = [
    { ClinicNum: 3, Abbr: "North", Description: "North", ItemOrder: 0, IsHidden: false },
    { ClinicNum: 4, Abbr: "South", Description: "South", ItemOrder: 1, IsHidden: false },
  ];
  const printed = async (clinic: string) => {
    const { asked } = openAt("/accounting?account=1", { has, clinics, prefs: { EasyNoClinics: "0" } });
    await rowOf("Sample bite", history);
    fireEvent.click(await screen.findByRole("button", { name: "Clinic: Headquarters" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: clinic }));
    press(body(), "Add Entry");
    const entry = await panel("Add Entry");
    type(entry, /Amount/, "-95.50");
    await pick(entry, /Other Account/, /Dental Supplies/);
    type(entry, "Payee", "Placeholder Lab");
    type(entry, "Check Number", "2073");
    press(entry, "Print Check");
    await (await panel("Check", "Print")).findByTitle("Check on paper");
    return asked.filter(({ name }) => name.startsWith("GET /app/papers/Checks/")).map(({ query }) => query.ClinicNum);
  };
  expect(await printed("South")).toEqual(["4"]);
  expect(await printed("Headquarters")).toEqual([undefined]);
});

test("without the permission the page names it", async () => {
  openAt("/accounting", { has: [] });
  await screen.findByText(/"Accounting"/);
});

test("Print Check saves first, and the paper is of what was stored; what a check needs is asked before", async () => {
  const { of, asked } = openAt("/accounting?account=1", { has });
  await rowOf("Sample bite", history);
  press(body(), "Add Entry");
  const entry = await panel("Add Entry");
  type(entry, /Amount/, "-95.50");
  await pick(entry, /Other Account/, /Dental Supplies/);
  press(entry, "Print Check");
  await entry.findByText("A Payee is required to print a check.");
  type(entry, "Payee", "Placeholder Lab");
  press(entry, "Print Check");
  await entry.findByText("A Check Number is required to print a check.");
  expect(of("POST /transactions/Save")).toHaveLength(0);
  type(entry, "Check Number", "2073");
  press(entry, "Print Check");
  // A paper has nothing to save; the new entry's panel is gone, so that it isn't saved a second time.
  const paper = await panel("Check", "Print");
  await paper.findByTitle("Check on paper");
  expect(screen.queryByRole("complementary", { name: "Add Entry" })).toBeNull();
  expect(of("POST /transactions/Save")).toHaveLength(1);
  const [drawn] = asked.filter(({ name }) => name.startsWith("GET /app/papers/Checks/"));
  expect(drawn?.query.AccountNum).toBe("1");
  await waitFor(() =>
    expect(of("POST /audit/trail/Printing").at(-1)?.body).toMatchObject({ Kind: "Check", Action: "Previewed" }),
  );
});
