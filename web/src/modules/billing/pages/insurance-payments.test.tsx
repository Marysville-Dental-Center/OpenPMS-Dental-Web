// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open } from "../testing";

giveSizes();
const has = ["InsPayCreate", "InsPayEdit", "ClaimView", "AccountModule"];
const address = "/insurance/payments";
const one = `${address}?payment=88`;

const grid = (name: string) => screen.findByRole("grid", { name });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const button = (name: string | RegExp, where: HTMLElement = document.body) =>
  within(where).getByRole("button", { name });
const press = (name: string | RegExp, where?: HTMLElement) => fireEvent.click(button(name, where));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });
const why = (name: string) => document.getElementById(button(name).getAttribute("aria-describedby") ?? "")?.textContent;

test("the list shows those that don't add up alone, and a new payment leads to its claims", async () => {
  const { of } = open(address, { has });
  await grid("Insurance payments");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Partial 2" }));
  await waitFor(() => expect(screen.queryByText("Paper Plan Ltd.")).toBeNull());
  press("Add");
  const panel = await screen.findByRole("complementary", { name: "Add insurance payment" });
  press("Save", panel);
  await within(panel).findByText("Please enter a carrier.");
  fireEvent.change(within(panel).getByLabelText(/^Carrier Name/), { target: { value: "Sample Insurance" } });
  fireEvent.change(within(panel).getByLabelText(/^Amount/), { target: { value: "344" } });
  await expectNoAxeFaults();
  press("Save", panel);
  await screen.findByRole("heading", { name: "Insurance payment, Sample Insurance" });
  expect(of("POST /claimpayments")[0]?.body).toMatchObject({
    CheckAmt: 344,
    CheckDate: "2026-12-31",
    PayType: 601,
    PayGroup: 611,
  });
});

test("the missing claim is attached, and only then the payment can be saved and is locked", async () => {
  const { of } = open(one, { has, prefs: { AgingCalculateOnBatchClaimReceipt: "1" } });
  await grid("Attached to this Payment");
  await grid("Outstanding claims");
  expect(why("Save")).toBe("Amounts do not match: still 80.00.");
  await expectNoAxeFaults();
  mark("Model, Carla");
  press("Attach 1, 80.00");
  await screen.findByText(/The claims come to the amount/);
  const [attach] = of("POST /claimpayments/88/Attach");
  expect(attach?.body).toEqual({ ClaimNums: [48774] });
  expect(attach?.headers.get("If-Match")).toBe('"1"');
  press("Save");
  await screen.findByText("Locked");
  expect(of("PUT /claimpayments/88")[0]?.body).toEqual({ IsPartial: false });
  await screen.findByText("Model, Carla, 12/16/2026");
  expect(screen.queryByRole("grid", { name: "Outstanding claims" })).toBeNull();
});

test("a claim that isn't received can't be attached, and that is said", async () => {
  open(one, { has });
  await grid("Outstanding claims");
  mark("Blank, Otto");
  press("Attach 1, 0.00");
  await screen.findByText("There are no valid received payments for this claim.");
});

test("a claim whose payment was entered meanwhile is attached when one comes back", async () => {
  const { of } = open(`${one}&enter=48774`, { has });
  await grid("Attached to this Payment");
  await waitFor(() => expect(of("POST /claimpayments/88/Attach")).toHaveLength(1));
  await waitFor(() => expect(location.search).toBe("?payment=88"));
});

test("the order is changed in one save, and a detached claim is outstanding again", async () => {
  const { of } = open(one, { has });
  await grid("Attached to this Payment");
  fireEvent.click(screen.getByText("Trial, Nora"), { detail: 1 });
  press("Up");
  await waitFor(() => expect(of("POST /claimpayments/88/PaymentRows")).toHaveLength(1));
  expect(of("POST /claimpayments/88/PaymentRows")[0]?.body).toEqual({
    Rows: [
      { ClaimNum: 48773, PaymentRow: 2 },
      { ClaimNum: 48772, PaymentRow: 3 },
    ],
  });
  await waitFor(() => expect(button("Up").getAttribute("aria-disabled")).toBeNull());
  fireEvent.contextMenu(screen.getByText("Mock, Hugo"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Detach" }));
  press("Detach", await screen.findByRole("dialog"));
  const outstanding = await grid("Outstanding claims");
  await within(outstanding).findByText("Mock, Hugo");
});

test("of a payment that was just made the data come first, and it can be taken away again", async () => {
  const { of } = open(`${one}&new=1`, { has: ["InsPayCreate"] });
  await screen.findByRole("complementary", { name: "Payment Details" });
  press("Close");
  press("More for this payment");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Cancel: delete this payment" }));
  press("Delete", await screen.findByRole("dialog"));
  await grid("Insurance payments");
  expect(of("DELETE /claimpayments/88")[0]?.query.get("DeleteEobs")).toBe("true");
});

test("an EOB whose answer was lost is asked about, and sent again as the same one", async () => {
  const { of } = open(one, {
    has,
    instead: ({ name }) => {
      if (name !== "POST /eobattaches/Files") return undefined;
      if (of(name).length === 1) throw new TypeError("Failed to fetch");
      return { EobAttachNum: 6, ClaimPaymentNum: 88 };
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: /EOB/ }));
  const input = await screen.findByLabelText("File of the EOB");
  const give = () => fireEvent.change(input, { target: { files: [new File(["made up"], "eob.pdf")] } });
  give();
  await screen.findByText(/^No answer came, so the file may be there already/);
  give();
  await screen.findByRole("heading", { name: "Add this file again?" });
  expect(of("POST /eobattaches/Files")).toHaveLength(1);
  press("Add again", await screen.findByRole("dialog"));
  await screen.findByText("The EOB is added.");
  const keys = await Promise.all(
    of("POST /eobattaches/Files").map(async ({ body }) => JSON.parse(await (body.get("Eob") as Blob).text()).FileKey),
  );
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test("a payer's card is charged for the payment that is entered, and its answer goes into the note", async () => {
  const approved = {
    ...{ CardTransactionNum: 5, Reference: "r5", Kind: "Sale", Source: "EdgeExpressCNP", State: "Approved" },
    ...{ AccountState: "NotOnAccount", RunBy: "Server", ClinicNum: 0, Amount: 344, AmountApproved: 344 },
    ...{
      NoteText: "Made-up answer, approved",
      ComputerName: "",
      UserNum: 1,
      DateTimeStarted: "2026-12-31T09:08:00-08:00",
    },
  };
  const { of } = open(address, {
    has,
    cardFeatures: ["CardCallsByServer", "CardCallsByServer.EdgeExpressCNP", "CardWaitsByServer"],
    instead: ({ name }) => {
      if (name === "GET /payterminals") return { Items: [] };
      if (name === "POST /cardtransactions/Start") return { CardTransaction: { ...approved, State: "Prepared" } };
      return name === "POST /cardtransactions/5/Run" ? approved : undefined;
    },
  });
  await grid("Insurance payments");
  press("Add");
  const panel = await screen.findByRole("complementary", { name: "Add insurance payment" });
  expect(button("Charge card...", panel).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(within(panel).getByLabelText(/^Carrier Name/), { target: { value: "Sample Insurance" } });
  fireEvent.change(within(panel).getByLabelText(/^Amount/), { target: { value: "344" } });
  press("Charge card...", panel);
  await screen.findByText("Card company");
  await expectNoAxeFaults();
  // Nothing is saved for a patient: an insurer's card is never kept.
  expect(screen.queryByLabelText("Save card for later charges")).toBeNull();
  press("Charge $344.00");
  await screen.findByRole("button", { name: "Done" });
  expect(of("POST /cardtransactions/Start")[0]?.body).toMatchObject({
    ...{ Kind: "Sale", Source: "EdgeExpressCNP", PatNum: null, Amount: 344 },
    ...{ ClaimPaymentCarrier: "Sample Insurance", PayDate: "2026-12-31", CanRun: true, CanWait: true },
  });
  press("Done");
  // What was typed is still there, with what the card company said.
  const again = await screen.findByRole("complementary", { name: "Add insurance payment" });
  expect(within(again).getByLabelText(/^Amount/)).toHaveProperty("value", "344");
  expect(within(again).getByLabelText("Note")).toHaveProperty("value", "Made-up answer, approved");
  within(again).getByText(/a charge is not taken back/);
  expect(of("POST /claimpayments")).toHaveLength(0);
  // Once more only by who says so.
  press("Charge card...", again);
  const question = await screen.findByRole("dialog", { name: "Charge a card again?" });
  within(question).getByText(/The payer pays twice then/);
  press("Cancel", question);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByText("Card company")).toBeNull();
  press("Charge card...", again);
  press("Charge again", await screen.findByRole("dialog", { name: "Charge a card again?" }));
  await screen.findByText("Card company");
  expect(of("POST /cardtransactions/Start")).toHaveLength(1);
});

test.each([
  ["a type", { ClaimPaymentPickStatementType: "1" }, ["DepositSlips"], null, "Payment type is required."],
  [
    "the date of its deposit",
    { ShowAutoDeposit: "1" },
    ["DepositSlips"],
    "",
    "Please enter a valid Auto Deposit Date.",
  ],
  ["the right to its deposit", { ShowAutoDeposit: "1" }, [], null, /^You need the permission "[^"]+"\.$/],
] as const)("no card of a payer is charged while Save still needs %s", async (_, prefs, more, depositDate, said) => {
  const { of } = open(address, { has: [...has, ...more], prefs });
  await grid("Insurance payments");
  press("Add");
  const panel = await screen.findByRole("complementary", { name: "Add insurance payment" });
  const type = (label: RegExp, value: string) =>
    fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
  type(/^Carrier Name/, "Sample Insurance");
  type(/^Amount/, "344");
  if (depositDate !== null) type(/^Deposit Date/, depositDate);
  press("Charge card...", panel);
  await within(panel).findByText(said);
  expect(screen.queryByText("Card company")).toBeNull();
  // Save says the same.
  press("Save", panel);
  within(panel).getByText(said);
  expect([...of("POST /cardtransactions/Start"), ...of("POST /claimpayments")]).toEqual([]);
});

test("another amount or clinic of a stored payment is saved before a payer's card is charged", async () => {
  const { of } = open(`${one}&new=1`, {
    has,
    worksIn: 0,
    cardFeatures: ["CardCallsByServer", "CardCallsByServer.EdgeExpressCNP", "CardWaitsByServer"],
    instead: ({ name }) => (name === "GET /payterminals" ? { Items: [] } : undefined),
  });
  const panel = await screen.findByRole("complementary", { name: "Payment Details" });
  const isOff = () => button("Charge card...", panel).getAttribute("aria-disabled") === "true";
  const change = (label: RegExp, value: string) =>
    fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
  expect(isOff()).toBe(false);
  change(/^Amount/, "500");
  expect(isOff()).toBe(true);
  press("Charge card...", panel);
  expect(screen.queryByText("Card company")).toBeNull();
  change(/^Amount/, "540.00");
  expect(isOff()).toBe(false);
  const clinic = within(panel).getByLabelText<HTMLSelectElement>(/^Clinic/);
  const before = clinic.value;
  change(/^Clinic/, within(clinic).getByText<HTMLOptionElement>("South").value);
  expect(isOff()).toBe(true);
  change(/^Clinic/, before);
  // What can't be refused needn't be saved first.
  change(/^Check #/, "77");
  expect(isOff()).toBe(false);
  press("Charge card...", panel);
  await screen.findByText("Card company");
  expect([...of("PUT /claimpayments/88"), ...of("POST /cardtransactions/Start")]).toEqual([]);
});

test("a payer's card whose end nobody knows is said at the payment, and charged again only by who says so", async () => {
  const sent = {
    ...{ CardTransactionNum: 5, Reference: "r5", Kind: "Sale", Source: "EdgeExpressCNP", State: "InDoubt" },
    ...{ AccountState: "NotOnAccount", RunBy: "Server", ClinicNum: 0, Amount: 344, AmountApproved: 0, NoteText: "" },
    ...{ ComputerName: "", UserNum: 1, DateTimeStarted: "2026-12-31T09:08:00-08:00" },
  };
  open(address, {
    has,
    cardFeatures: ["CardCallsByServer", "CardCallsByServer.EdgeExpressCNP", "CardWaitsByServer"],
    instead: ({ name }) => {
      if (name === "GET /payterminals") return { Items: [] };
      if (name === "POST /cardtransactions/Start") return { CardTransaction: { ...sent, State: "Prepared" } };
      return name === "POST /cardtransactions/5/Run" ? sent : undefined;
    },
  });
  await grid("Insurance payments");
  press("Add");
  const panel = await screen.findByRole("complementary", { name: "Add insurance payment" });
  fireEvent.change(within(panel).getByLabelText(/^Carrier Name/), { target: { value: "Sample Insurance" } });
  fireEvent.change(within(panel).getByLabelText(/^Amount/), { target: { value: "344" } });
  press("Charge card...", panel);
  await screen.findByText("Card company");
  press("Charge $344.00");
  fireEvent.click(await screen.findByRole("button", { name: "Done" }));
  const again = await screen.findByRole("complementary", { name: "Add insurance payment" });
  within(again).getByText(/nobody knows yet whether it was charged/);
  press("Charge card...", again);
  await screen.findByRole("dialog", { name: "Charge a card again?" });
});

test.each([
  [4, "South"],
  [0, "Unassigned"],
])(
  "a new payment begins with the clinic one works in (%i) and is saved with it; the list begins with all",
  async (worksIn, shown) => {
    const { of } = open(address, { has, worksIn });
    await grid("Insurance payments");
    expect(of("GET /claimpayments/List")[0]?.query.get("ClinicNum")).toBeNull();
    press("Add");
    const panel = await screen.findByRole("complementary", { name: "Add insurance payment" });
    expect(within(panel).getByRole("combobox", { name: "Clinic" }).textContent).toContain(shown);
    fireEvent.change(within(panel).getByLabelText(/^Amount/), { target: { value: "310" } });
    fireEvent.change(within(panel).getByLabelText(/^Carrier Name/), { target: { value: "Sample Insurance" } });
    press("Save", panel);
    await waitFor(() => expect(of("POST /claimpayments")).toHaveLength(1));
    expect(of("POST /claimpayments")[0]?.body.ClinicNum).toBe(worksIn);
  },
);
