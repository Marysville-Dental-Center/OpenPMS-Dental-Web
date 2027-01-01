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

test("the message with a slip goes out from the clinic one works in, not from one's own address", async () => {
  const address = (EmailAddressNum: number, EmailUsername: string, UserNum: number | null) => ({
    ...{ EmailAddressNum, EmailUsername, UserNum },
    ...{ SenderAddress: "", CredentialState: "Stored" },
  });
  open("/deposits?deposit=30", {
    has: [...has, "EmailSend"],
    prefs: { EmailDefaultAddressNum: "1" },
    worksIn: 4,
    rows: {
      Clinics: [{ ClinicNum: 4, Abbr: "South", Description: "South", EmailAddressNum: 2, EmailAliasOverride: "" }],
      EmailAddresses: [
        address(1, "office@example.com", null),
        address(2, "south@example.com", null),
        address(3, "desk@example.com", 1),
      ],
    },
  });
  await more("Email PDF");
  const from = await screen.findByLabelText<HTMLSelectElement>(/^From/);
  expect(from.selectedOptions[0]?.text).toBe("south@example.com");
});

const online = { has, prefs: { AccountingSoftware: "2" } };
const more = async (entry: string) => {
  fireEvent.click(await screen.findByRole("button", { name: "More for this slip" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const answerOf = (State: string, rest: object = {}) => ({
  ...{ DepositNum: 30, State, StartedAt: "2026-12-31T09:08:00-08:00", UserNum: 1, QuickBooksID: null },
  ...{ IsClassMissing: false, IntuitTid: null, Message: null, ...rest },
});

test("Send QBO: the accounts that are offered, and a deposit that was sent already only after a question", async () => {
  let isSent = false;
  const { of } = open("/deposits?deposit=30", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      if (name !== "POST /deposits/30/SendToQuickBooksOnline") return undefined;
      if (isSent) return answerOf("Sent");
      isSent = true;
      throw new Refusal(409, "confirm_required", "It was sent already", { Reason: "already_sent" });
    },
  });
  await more("Send QBO");
  const panel = await screen.findByRole("complementary", { name: "QuickBooks Online" });
  await within(panel).findByLabelText("Deposit Account");
  await expectNoAxeFaults();
  await waitFor(() =>
    expect(within(panel).getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(within(panel).getByRole("button", { name: "Send" }));
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/already been sent/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Send again" }));
  await screen.findByText("Deposit successfully sent to QuickBooks Online.");
  const accounts = { DepositAccountID: "35", IncomeAccountID: "79" };
  const sends = of("POST /deposits/30/SendToQuickBooksOnline");
  expect(sends.map(({ body }) => body)).toEqual([accounts, { ...accounts, Confirm: ["already_sent"] }]);
  expect(sends[0]?.headers.get("If-Match")).toBeTruthy();
});

const notSent = "Not sent to QuickBooks Online yet.";
test("a new slip is saved, and sending it stands there at once; until it is sent the slip and the list say so", async () => {
  let isSent = false;
  const { of } = open("/deposits", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      const Deposit = { DepositNum: 31, DateDeposit: "2026-12-31", Amount: 920, IsSentToQuickBooksOnline: isSent };
      if (name === "GET /deposits/31/Whole")
        return { Deposit, Payments: [], ClaimPayments: [], People: [], IsDraft: false };
      if (name === "GET /deposits/List")
        return { Items: [{ ...Deposit, ClinicNums: [], TransactionNum: null, IsDraft: false }], ItemsNext: null };
      if (name !== "POST /deposits/31/SendToQuickBooksOnline") return undefined;
      isSent = true;
      return answerOf("Sent", { DepositNum: 31 });
    },
  });
  await grid("Patient Payments");
  press("Save", await slip("New deposit slip"));
  const panel = await screen.findByRole("complementary", { name: "QuickBooks Online" });
  await screen.findByText(notSent);
  within(await grid("Deposit slips")).getByRole("gridcell", { name: "Not sent" });
  // Nobody has to: closed it stays as it is, and isn't opened again by itself.
  press("Close", panel);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  screen.getByText(notSent);
  expect(of("POST /deposits/31/SendToQuickBooksOnline")).toHaveLength(0);
  await more("Send QBO");
  const send = () => screen.findByRole("button", { name: "Send" });
  await waitFor(async () => expect((await send()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await send());
  await screen.findByText("Deposit successfully sent to QuickBooks Online.");
  await waitFor(() => expect(screen.queryByText(notSent)).toBeNull());
  await waitFor(() => expect(screen.queryByRole("gridcell", { name: "Not sent" })).toBeNull());
  expect(of("POST /deposits/31/SendToQuickBooksOnline")).toHaveLength(1);
});

test("without QuickBooks Online nothing is said of it", async () => {
  open("/deposits", { has });
  await grid("Patient Payments");
  press("Save", await slip("New deposit slip"));
  await slip("Deposit Slip");
  await screen.findByText("The deposit slip is saved.");
  expect([screen.queryByText(notSent), screen.queryByText("Not sent")]).toEqual([null, null]);
  expect(screen.queryByRole("complementary")).toBeNull();
});

test.each([
  ["2027-01-14T18:00:00Z", 1],
  ["2027-01-15T18:00:00Z", 0],
])("the connection to QuickBooks Online ends on %s: said in the slip two weeks before", async (ExpiresAt, times) => {
  const { of } = open("/deposits", {
    ...online,
    instead: ({ name }) =>
      name === "GET /quickbooksonline"
        ? { State: "Connected", CompanyName: "Sample", Environment: "Production", ExpiresAt }
        : undefined,
  });
  await grid("Patient Payments");
  await waitFor(() => expect(of("GET /quickbooksonline")).toHaveLength(1));
  const said = /^The QuickBooks Online connection expires on 01\/14\/2027\. Reconnect it in Accounting/;
  if (times) return void (await screen.findByText(said));
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.queryByText(/connection expires/)).toBeNull();
});

test("no clear answer: a person looks there and says it, and nothing is sent again by itself", async () => {
  const { of } = open("/deposits?deposit=30", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      if (name === "POST /deposits/30/SendToQuickBooksOnline") return answerOf("InDoubt");
      const there = { ID: "901", CreatedAt: null, TotalAmt: 920, AccountName: "Bank", Memo: "", IsSinceSend: true };
      const before = { ...there, ID: "900", CreatedAt: "2026-12-30T10:00:00-08:00", IsSinceSend: false };
      if (name === "GET /deposits/30/QuickBooksOnlineSend") return answerOf("InDoubt", { Found: [before, there] });
      return name === "POST /deposits/30/ResolveQuickBooksOnlineSend" ? answerOf("Sent") : undefined;
    },
  });
  await more("Send QBO");
  const send = () => screen.findByRole("button", { name: "Send" });
  await waitFor(async () => expect((await send()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await send());
  await screen.findByText(/nobody knows whether QuickBooks Online has it/);
  // It is looked up at once. Only one that was made since can be it, and the other can't be chosen.
  await screen.findByRole("radio", { name: /\$920\.00, Bank, since it was sent/, checked: true });
  screen.getByText(/before it was sent: another one/);
  expect(screen.getAllByRole("radio")).toHaveLength(1);
  expect(of("GET /deposits/30/QuickBooksOnlineSend").map(({ query }) => query.get("Look"))).toEqual(["true"]);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "It is there" }));
  await screen.findByText("The deposit counts as sent to QuickBooks Online.");
  expect(of("POST /deposits/30/SendToQuickBooksOnline")).toHaveLength(1);
  expect(of("POST /deposits/30/ResolveQuickBooksOnlineSend")[0]?.body).toEqual({
    Outcome: "Created",
    QuickBooksID: "901",
  });
});

test("nobody can say whether it is there before QuickBooks Online has answered", async () => {
  let answer = (_: object) => {};
  const looked = new Promise<object>((done) => {
    answer = done;
  });
  const { of } = open("/deposits?deposit=30", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      if (name === "POST /deposits/30/SendToQuickBooksOnline") return answerOf("InDoubt");
      if (name === "GET /deposits/30/QuickBooksOnlineSend") return looked;
      return name === "POST /deposits/30/ResolveQuickBooksOnlineSend" ? answerOf("Refused") : undefined;
    },
  });
  await more("Send QBO");
  const send = () => screen.findByRole("button", { name: "Send" });
  await waitFor(async () => expect((await send()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await send());
  await screen.findByText(/nobody knows whether QuickBooks Online has it/);
  const isOff = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true";
  expect([isOff("It is there"), isOff("It isn't there")]).toEqual([true, true]);
  press("It isn't there");
  answer(answerOf("InDoubt", { Found: [] }));
  await screen.findByText("There is no deposit of this date and amount.");
  await waitFor(() => expect([isOff("It is there"), isOff("It isn't there")]).toEqual([false, false]));
  expect(of("POST /deposits/30/ResolveQuickBooksOnlineSend")).toEqual([]);
  press("It isn't there");
  await screen.findByText("The deposit counts as not sent. It can be sent again.");
});

test("of a deposit there without a time nobody says that it is another one, and a person can choose it", async () => {
  const found = { ID: "901", CreatedAt: null, TotalAmt: 920, AccountName: "Bank", Memo: "", IsSinceSend: false };
  const { of } = open("/deposits?deposit=30", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      if (name === "POST /deposits/30/SendToQuickBooksOnline") return answerOf("InDoubt");
      if (name === "GET /deposits/30/QuickBooksOnlineSend") return answerOf("InDoubt", { Found: [found] });
      return name === "POST /deposits/30/ResolveQuickBooksOnlineSend" ? answerOf("Sent") : undefined;
    },
  });
  await more("Send QBO");
  const send = () => screen.findByRole("button", { name: "Send" });
  await waitFor(async () => expect((await send()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await send());
  // It isn't chosen by itself either.
  const one = await screen.findByRole("radio", { name: /when it was made isn't known/, checked: false });
  expect(screen.queryByText(/another one/)).toBeNull();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "It is there" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(one);
  press("It is there");
  await screen.findByText("The deposit counts as sent to QuickBooks Online.");
  expect(of("POST /deposits/30/ResolveQuickBooksOnlineSend")[0]?.body).toEqual({
    Outcome: "Created",
    QuickBooksID: "901",
  });
});

test("where QuickBooks Online can't be asked a person looks there alone, and still says it", async () => {
  const { of } = open("/deposits?deposit=30", {
    ...online,
    instead: ({ name }) => {
      if (name === "GET /quickbooksonline")
        return { State: "Connected", CompanyName: "Sample", Environment: "Production" };
      if (name === "POST /deposits/30/SendToQuickBooksOnline") return answerOf("InDoubt");
      if (name === "GET /deposits/30/QuickBooksOnlineSend") throw new Refusal(502, "link_unreachable", "Made-up fault");
      return name === "POST /deposits/30/ResolveQuickBooksOnlineSend" ? answerOf("Refused") : undefined;
    },
  });
  await more("Send QBO");
  const send = () => screen.findByRole("button", { name: "Send" });
  await waitFor(async () => expect((await send()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await send());
  await screen.findByText(/^QuickBooks Online could not be asked\. Look there yourself\./);
  expect([screen.queryByRole("radio"), screen.queryByText(/There is no deposit/)]).toEqual([null, null]);
  press("It isn't there");
  await screen.findByText("The deposit counts as not sent. It can be sent again.");
  expect(of("POST /deposits/30/ResolveQuickBooksOnlineSend")[0]?.body).toEqual({ Outcome: "NotCreated" });
});

test.each([
  [4, "4", "South"],
  [0, null, "All clinics"],
])(
  "a new slip begins with the payments of the clinic one works in (%i), at the headquarters with all",
  async (worksIn, ClinicNum, shown) => {
    const { of } = open("/deposits", { has, worksIn });
    await grid("Patient Payments");
    expect(of("GET /deposits/NewEdit").map(({ query }) => query.get("ClinicNum"))).toEqual([ClinicNum]);
    expect(screen.getByRole("combobox", { name: "Clinic" }).textContent).toContain(shown);
  },
);

test("the old slips can be those of other clinics, and the new slip stays as it is", async () => {
  const { of } = open("/deposits", { has, worksIn: 4 });
  await waitFor(() => expect(of("GET /deposits/List")[0]?.query.getAll("ClinicNums")).toEqual(["4"]));
  await waitFor(() => expect(of("GET /deposits/NewEdit")).toHaveLength(1));
  fireEvent.click(await screen.findByRole("combobox", { name: /^Clinics of the slips/ }));
  await expectNoAxeFaults();
  fireEvent.click(
    within(await screen.findByRole("listbox", { name: /^Clinics of the slips/ })).getByRole("option", {
      name: "North",
    }),
  );
  await waitFor(() => expect(of("GET /deposits/List").at(-1)?.query.get("ClinicNums")).toBe("4,3"));
  expect(of("GET /deposits/NewEdit")).toHaveLength(1);
});

test("a practice without clinics has no such filter", async () => {
  const { of } = open("/deposits", { has });
  await screen.findByRole("grid", { name: "Deposit slips" });
  expect(screen.queryByLabelText(/^Clinics of the slips/)).toBeNull();
  expect(of("GET /deposits/List")[0]?.query.getAll("ClinicNums")).toEqual([]);
});
