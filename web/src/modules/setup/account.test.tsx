// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of accounts: what the rules say, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  allClinics,
  bodyFault,
  type Dunning,
  dunningFault,
  showsDunning,
  templateDraft,
  templateFault,
  templateOf,
} from "./account/account";
import { draftOf, type Ebill, rowOf } from "./account/ebill";
import { giveFrames, openAt } from "./testing";

giveSizes();

const sieve = {
  BillingType: 0,
  AgeAccount: 0,
  DaysInAdvance: "",
  InsIsPending: "Unknown" as const,
  ClinicNum: null,
};
const message = {
  BillingType: 1,
  AgeAccount: 30,
  DaysInAdvance: 5,
  InsIsPending: "No",
  ClinicNum: allClinics,
  IsSuperFamily: false,
} as Dunning;

test("which dunning messages show", () => {
  const shows = (more: object, one = message, hasSuperFamilies = false) =>
    showsDunning(one, { ...sieve, ...more }, hasSuperFamilies);
  expect(shows({})).toBe(true);
  expect([shows({ BillingType: 2 }), shows({ AgeAccount: 60 }), shows({ DaysInAdvance: "4" })]).toEqual([
    false,
    false,
    false,
  ]);
  expect([shows({ InsIsPending: "Yes" }), shows({ InsIsPending: "No" }), shows({ DaysInAdvance: "5" })]).toEqual([
    false,
    true,
    true,
  ]);
  expect([shows({ ClinicNum: 0 }), shows({ ClinicNum: allClinics })]).toEqual([false, true]);
  const family = { ...message, IsSuperFamily: true };
  expect([shows({}, family), shows({}, family, true)]).toEqual([false, true]);
});

test("a dunning message has words, and HTML that can be read", () => {
  const draft = {
    BillingType: null,
    ClinicNum: 0,
    AgeAccount: 30,
    InsIsPending: "Unknown" as const,
    days: "",
    DunMessage: "",
    MessageBold: "",
    EmailType: "Html" as const,
    EmailSubject: "",
    EmailBody: "",
    IsSuperFamily: false,
  };
  expect(dunningFault(draft)).toMatch(/cannot be blank/);
  expect(dunningFault({ ...draft, MessageBold: "x", days: "a" })).toMatch(/number/);
  expect(dunningFault({ ...draft, EmailBody: "<b>x</b> & more" })).toBeNull();
  expect(dunningFault({ ...draft, EmailBody: "<b>x" })).toMatch(/not valid HTML/);
  expect(bodyFault("<b>x", "RawHtml")).toBeNull();
});

test("a template has an amount or a number of payments, and interest only where there is some", () => {
  const draft = { ...templateDraft({}), PayPlanTemplateName: "A", amount: "1,050.50" };
  expect(templateFault(draft)).toBeNull();
  expect(templateFault({ ...draft, PayPlanTemplateName: "" })).toMatch(/name/);
  expect(templateFault({ ...draft, amount: "" })).toMatch(/either/);
  expect(templateFault({ ...draft, count: "12" })).toMatch(/both/);
  expect(templateFault({ ...draft, amount: "", count: "0" })).toMatch(/1 or more/);
  expect(templateFault({ ...draft, apr: "x" })).toMatch(/data entry/);
  expect(templateOf({ ...draft, delay: "3" })).toMatchObject({ PayAmt: 1050.5, InterestDelay: 0, NumberOfPayments: 0 });
  expect(templateOf({ ...draft, apr: "5", delay: "3" })).toMatchObject({ APR: 5, InterestDelay: 3 });
});

test("a clinic follows the practice's account number", () => {
  const practice = { ClientAcctNumber: "A", RemitAddress: "ClinicBilling", PracticeAddress: "ClinicPhysical" } as Ebill;
  const draft = draftOf(undefined, practice, true);
  expect(draft).toMatchObject({ ClientAcctNumber: "A", RemitAddress: "PracticeBilling" });
  expect(rowOf(draft, 7, practice).ClientAcctNumber).toBe("");
  expect(rowOf(draft, 0, practice).ClientAcctNumber).toBe("A");
  expect(draftOf(practice, practice, false).RemitAddress).toBe("PracticeBilling");
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const savedIn = (body: unknown) =>
  Object.fromEntries(
    (body as { Items: { PrefName: string; ValueString: string }[] }).Items.map((one) => [
      one.PrefName,
      one.ValueString,
    ]),
  );

test("Allocations: one button sets several, and only what changes is saved", async () => {
  const { last } = openAt("/setup/account/allocations");
  const prepay = await screen.findByRole("switch", { name: /^Allow prepayments/ });
  expect(screen.queryByText("TP prepayments are non-refundable")).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(prepay);
  await screen.findByText("TP prepayments are non-refundable");
  press("Simple");
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/preferences/Save")).toBeTruthy());
  expect(savedIn(last("POST /api/v1/preferences/Save")?.body)).toEqual({
    RigorousAccounting: "2",
    RigorousAdjustments: "2",
    ShowIncomeTransferManager: "0",
  });
});

test("Default Procedures go to the cards that are there when one says so", async () => {
  const { last } = openAt("/setup/account/default-cc-procedures");
  fireEvent.click(await screen.findByRole("button", { name: "Remove EX502" }));
  press("Sync Procs");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Change the cards" }));
  await waitFor(() =>
    expect(last("POST /api/v1/creditcards/DefaultProcedures")?.body).toEqual({ ProcCodes: ["EX501"] }),
  );
});

test("Electronic Billing: the fields of the way of sending, and a sign-in that is never shown", async () => {
  const { last } = openAt("/setup/account/electronic-billing", { has: ["Setup", "Billing"] });
  const user = await screen.findByLabelText<HTMLInputElement>("User Name");
  expect(user.value).toBe("");
  await expectNoAxeFaults();
  fireEvent.change(user, { target: { value: "sample" } });
  press("Save the account");
  await screen.findByText("A sign-in needs the user name and the password.");
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "made-up" } });
  press("Save the account");
  await waitFor(() =>
    expect(last("POST /api/v1/ebills/{}/Credentials")?.body).toEqual({ UserName: "sample", Password: "made-up" }),
  );
  expect(last("PUT /api/v1/ebills/{}")).toBeUndefined();
  fireEvent.click(screen.getByRole("checkbox", { name: "Discover" }));
  fireEvent.change(screen.getByLabelText(/^Sent by/), { target: { value: "2" } });
  press("Save");
  await screen.findByText("Please choose a valid Output Path.");
  fireEvent.change(screen.getByLabelText(/^Output Path/), { target: { value: "C:\\Statements" } });
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/preferences/Save")).toBeTruthy());
  expect(savedIn(last("POST /api/v1/preferences/Save")?.body)).toEqual({
    BillingElectCreditCardChoices: "MC,V,D",
    BillingUseElectronic: "2",
    BillingElectStmtOutputPathPos: "C:\\Statements",
  });
});

test("another server for the statements: the stored sign-in is typed again, and goes with the save", async () => {
  const { last, asked } = openAt("/setup/account/electronic-billing", { has: ["Setup", "Billing"] });
  fireEvent.change(await screen.findByLabelText("User Name"), { target: { value: "sample" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "made-up" } });
  press("Save the account");
  await waitFor(() => expect(last("POST /api/v1/ebills/{}/Credentials")).toBeDefined());
  fireEvent.change(screen.getByLabelText(/^URL Override/), { target: { value: "https://statements.example" } });
  press("Save");
  const panel = within(await screen.findByRole("complementary", { name: /Type the sign-in again/ }));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("Each needs the user name and the password.");
  fireEvent.change(panel.getByLabelText("User Name"), { target: { value: "sample" } });
  fireEvent.change(panel.getByLabelText("Password"), { target: { value: "made-up 2" } });
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  const saves = () => asked.filter(({ name }) => name === "POST /api/v1/preferences/Save");
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(last("POST /api/v1/preferences/Save")?.body).toMatchObject({
    Items: [{ PrefName: "BillingElectStmtUploadURL", ValueString: "https://statements.example" }],
    EbillSignIns: [{ UserName: "sample", Password: "made-up 2" }],
  });
  await screen.findByText("The settings are saved.");
});

test("a dunning message is changed, and stands there twice after Duplicate", async () => {
  const { last } = openAt("/setup/account/dunning-messages");
  fireEvent.click((await screen.findAllByRole("button", { name: "Standard Account" }))[0] as HTMLElement);
  const bold = await screen.findByLabelText("Bold Message");
  await expectNoAxeFaults();
  fireEvent.change(bold, { target: { value: "Overdue" } });
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/dunnings/{}")?.body).toEqual({ MessageBold: "Overdue" }));
  fireEvent.click(
    (await screen.findAllByRole("button", { name: /^What can be done with Payment plan/ }))[0] as HTMLElement,
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: "Payment plan" })).toHaveLength(2));
});

test("a template of a payment plan", async () => {
  const { last } = openAt("/setup/account/pay-plan-templates");
  fireEvent.click(await screen.findByRole("button", { name: "Twelve months" }));
  expect(screen.queryByText("Old one")).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Treatment Plan Option", hidden: true })).toBeTruthy();
  fireEvent.change(await screen.findByLabelText("Payment Amount"), { target: { value: "50" } });
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText(/both Payment Amount and Number of Payments/);
  fireEvent.change(screen.getByLabelText(/^Number of Payments/), { target: { value: "" } });
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/payplantemplates/{}")?.body).toEqual({ PayAmt: 50, NumberOfPayments: 0 }),
  );
});

test("a dunning message in HTML has its tools and shows what it becomes", async () => {
  giveFrames();
  const { last } = openAt("/setup/account/dunning-messages");
  const row = (await screen.findByText("Please call us about your account.")).closest("tr") as HTMLElement;
  fireEvent.click(within(row).getAllByRole("button")[0] as HTMLElement);
  const panel = within(await screen.findByRole("complementary"));
  expect(panel.getByLabelText<HTMLTextAreaElement>("Body").value).toMatch(/^Dear/);
  fireEvent.change(panel.getByLabelText("Email type"), { target: { value: "1" } });
  const words = await panel.findByLabelText<HTMLTextAreaElement>("Plain Text/HTML");
  fireEvent.change(words, { target: { value: "[[color:red|Please</b> call]]" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText(/not valid HTML/);
  fireEvent.change(words, { target: { value: "Please <b>call</b>" } });
  const look = () => panel.getByTitle<HTMLIFrameElement>("Preview").contentDocument?.body.innerHTML;
  await waitFor(() => expect(look()).toContain("<b>call</b>"));
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/dunnings/{}")?.body).toEqual({ EmailType: "Html", EmailBody: "Please <b>call</b>" }),
  );
});

test("Electronic Billing: the settings need Billing, and an account Setup", async () => {
  openAt("/setup/account/electronic-billing", { has: ["Billing"] });
  const user = await screen.findByLabelText<HTMLInputElement>("User Name");
  expect(user.readOnly).toBe(true);
  expect(screen.queryByText("You may look at it only.")).toBeNull();
});
