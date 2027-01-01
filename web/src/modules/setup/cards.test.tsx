// SPDX-License-Identifier: AGPL-3.0-or-later
// Card Processors: what each needs, what goes to clinics as well, and that a key is never shown.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import {
  changesOf,
  conflictOf,
  type Draft,
  faultIn,
  followersOf,
  processors,
  storedOf,
  type Whole,
  writtenTo,
} from "./cards/processors";
import { madeClinics } from "./made-up/clinics.mjs";
import { openAt } from "./testing";

const processor = (id: string) => {
  const found = processors.find((one) => one.id === id);
  if (!found) throw new Error(id);
  return found;
};
type Setting = NonNullable<Whole["Properties"]>[number];
const plain = (PropertyDesc: string, Value: string, ClinicNum = 0): Setting => ({
  PropertyDesc,
  ClinicNum,
  Value,
  IsSet: Value !== "",
  IsMasked: false,
  IsHighSecurity: false,
});
const secret = (PropertyDesc: string, IsSet: boolean, ClinicNum = 0, IsSameAsPractice?: boolean): Setting => ({
  ...plain(PropertyDesc, "", ClinicNum),
  Value: null,
  IsSet,
  IsMasked: true,
  ...(IsSameAsPractice !== undefined && { IsSameAsPractice }),
});
const whole = (...Properties: Setting[]): Whole => ({ Properties }) as Whole;
const practice = [{ clinic: 0, name: "Practice" }];

test("one of three processors can be on", () => {
  expect(conflictOf("EdgeExpress", ["MeetInTheCloud", "PaySimple"])).toMatch(/Turn off Global Payments V2 first/);
  expect(conflictOf("PaySimple", ["MeetInTheCloud"])).toBeNull();
});

test("each has what it needs before it is on", () => {
  const fault = (id: string, draft: Draft, of: Whole = whole(), isOn = true) =>
    faultIn(of, processor(id), draft, isOn, practice);
  expect(fault("MeetInTheCloud", {})).toMatch(/App ID and App Key/);
  expect(fault("MeetInTheCloud", {}, whole(), false)).toBeNull();
  expect(fault("MeetInTheCloud", { "0|GlobalPaymentsV2AppId": "a", "0|GlobalPaymentsV2AppKey": "b" })).toMatch(
    /payment type/,
  );
  expect(fault("EdgeExpress", { "0|EdgeExpressXWebID": "12" })).toBe("XWeb ID must be 12 digits.");
  expect(fault("EdgeExpress", { "0|EdgeExpressXWebID": "123456789012" })).toMatch(/Auth Key/);
  expect(fault("PaySimple", {})).toMatch(/username and key/);
  expect(fault("PayConnect", {}, whole(secret("API Key", true)))).toMatch(/Secret/);
  // One that is saved counts, though nobody is told it.
  const saved = whole(secret("API Key", true), secret("API Secret", true), plain("PaymentType", "5"));
  expect(fault("PayConnect", {}, saved)).toMatch(/default processing method/);
  expect(fault("PayConnect", { "0|DefaultProcessingMethod": "1" }, saved)).toBeNull();
  expect(fault("PayConnect", { "0|API Secret": "" }, saved)).toMatch(/Secret/);
  for (const url of ["http://pay.example.com", "pay.example.com", "https://pay.example.com/#done"])
    expect(fault("EdgeExpress", { "0|EdgeExpressReturnUrl": url })).toMatch(/full https address/);
  for (const url of ["https://pay.example.com/done?a=1", "http://127.0.0.1:8080/done"])
    expect(fault("EdgeExpress", { "0|EdgeExpressReturnUrl": url })).toBeNull();
  const care = { "0|CareCreditMerchantNumber": "x1234567890123456", "0|CareCreditPaymentType": "5" };
  expect(fault("CareCredit", { "0|CareCreditMerchantNumber": "12" })).toMatch(/16-digit/);
  expect(fault("CareCredit", care)).toMatch(/Approval Status/);
  expect(fault("CareCredit", { ...care, "0|CareCreditPatField": "7", "0|QSBatchEnabled": "1" })).toMatch(/days out/);
  expect(fault("CareCredit", { ...care, "0|CareCreditPatField": "7" })).toBeNull();
});

test("a clinic without a row of its own shows the practice's", () => {
  const of = whole(plain("PaymentType", "5"), plain("PaymentType", "6", 2));
  const [, , , type] = processor("MeetInTheCloud").fields;
  if (!type) throw new Error("no field");
  expect([storedOf(of, type, 1), storedOf(of, type, 2)]).toEqual(["5", "6"]);
});

test("a clinic with the practice's account gets what is changed there", () => {
  const same = whole(
    plain("PaySimple API User Name", "u"),
    secret("PaySimple API Key", true),
    plain("PaySimple Payment Type CC", "5"),
    plain("PaySimple API User Name", "u", 1),
    secret("PaySimple API Key", true, 1, true),
    plain("PaySimple Payment Type CC", "5", 1),
    plain("PaySimple API User Name", "other", 2),
    secret("PaySimple API Key", true, 2, false),
  );
  const simple = processor("PaySimple");
  expect(followersOf(same, simple)).toEqual([1]);
  const { Properties, Secrets } = changesOf(same, simple, {
    "0|PaySimple API User Name": "new",
    "0|PaySimple API Key": "key",
    "0|PaySimple Payment Type CC": "6",
    "0|PaySimplePrintReceipt": "1",
  });
  expect(Secrets).toEqual([0, 1].map((ClinicNum) => ({ PropertyDesc: "PaySimple API Key", ClinicNum, Value: "key" })));
  expect(Properties.map((one) => `${one.ClinicNum} ${one.PropertyDesc}`)).toEqual([
    "0 PaySimple API User Name",
    "1 PaySimple API User Name",
    "0 PaySimple Payment Type CC",
    "1 PaySimple Payment Type CC",
    "0 PaySimplePrintReceipt",
  ]);
  expect(changesOf(same, simple, { "0|PaySimple API User Name": "u" }).Properties).toEqual([]);
});

const all = ["Setup", "ManageHighSecurityProgProperties"];

test("a new key is sent once, and the page never shows one", async () => {
  const { last } = openAt("/setup/cards", { has: all });
  const key = await screen.findByLabelText<HTMLInputElement>("App Key");
  expect(key.type).toBe("password");
  expect(key.value).toBe("");
  expect(screen.getByText(/One is saved, and never shown/)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(key, { target: { value: "made-up-key" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/programs/Save")?.body).toEqual({
      ProgramNum: 7001,
      Secrets: [{ PropertyDesc: "GlobalPaymentsV2AppKey", ClinicNum: 0, Value: "made-up-key" }],
    }),
  );
  expect(last("POST /api/v1/programs/Save")?.ifMatch).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("App Key").value).toBe(""));
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
  expect(await screen.findByText("Connected. example_main")).toBeTruthy();
});

test("a second one can't be turned on beside the first", async () => {
  const { last } = openAt("/setup/cards", { has: all });
  fireEvent.click(await screen.findByRole("button", { name: "Global Payments V1" }));
  await screen.findByRole("heading", { name: "Global Payments V1 Setup" });
  fireEvent.click(await screen.findByRole("switch", { name: "Enabled" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText(/Turn off Global Payments V2 first/)).toBeTruthy();
  expect(last("POST /api/v1/programs/Save")).toBeUndefined();
});

test("online payments go from one processor to another after a question", async () => {
  const { last } = openAt("/setup/cards?link=6957", { has: all });
  fireEvent.click(await screen.findByRole("switch", { name: "Payment Portal Payments" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(/Global Payments V1/);
  fireEvent.click(within(question).getByRole("button", { name: "Take them here" }));
  await waitFor(() =>
    expect(last("POST /api/v1/programs/Save")?.body).toMatchObject({
      TurnOffOnlinePayments: [{ ProgramNum: 7002, ClinicNum: 0 }],
    }),
  );
});

test("what is for all clinics is changed by those who see all clinics", async () => {
  const clinic = madeClinics[0]?.ClinicNum ?? 0;
  const { last } = openAt("/setup/cards", {
    has: all,
    clinics: { Enabled: true, IsRestricted: true, ClinicNums: [clinic] },
    lists: { Clinics: madeClinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
  });
  const enabled = await screen.findByRole("switch", { name: /^Enabled \(affects all clinics\)/ });
  for (const one of [enabled, screen.getByRole("switch", { name: /^Use the sandbox/ })]) {
    const was = one.getAttribute("aria-checked");
    fireEvent.click(one);
    expect(one.getAttribute("aria-checked")).toBe(was);
  }
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getAllByText(/Only users without clinic restrictions can change it/)).toHaveLength(2);
  // What is the clinic's own is open, and so is the turning on of one that is off.
  fireEvent.click(screen.getByRole("switch", { name: "Print receipts by default" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/programs/Save")?.body).toEqual({
      ProgramNum: 7001,
      Properties: [{ PropertyDesc: "GlobalPaymentsV2PrintReceipt", ClinicNum: clinic, Value: "1" }],
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "PaySimple" }));
  await screen.findByRole("heading", { name: "PaySimple Setup" });
  for (const name of [/^Enabled \(affects/, /^Check ACH payment statuses/]) {
    const one = await screen.findByRole("switch", { name });
    const was = one.getAttribute("aria-checked");
    fireEvent.click(one);
    await waitFor(() => expect(one.getAttribute("aria-checked")).not.toBe(was));
  }
});

test("a clinic that still has PayConnect's first version gets the second", () => {
  const of = whole(plain("Program Version", "1"), plain("Program Version", "2", 1), plain("Program Version", "1", 2));
  const rows = writtenTo(of, processor("PayConnect"), [0, 1]);
  expect(rows).toEqual([{ PropertyDesc: "Program Version", ClinicNum: 0, Value: "2" }]);
});

test("a terminal is tried, and those of the processor are fetched", async () => {
  const { last } = openAt("/setup/cards", { has: all });
  const row = (await screen.findByText("Front desk left")).closest("tr") as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: /^What can be done/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Test terminal" }));
  expect(await screen.findByText("Answered: ONLINE")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "PayConnect" }));
  fireEvent.click(await screen.findByRole("button", { name: "Import Terminals" }));
  expect(await screen.findByText("Terminals added: 1")).toBeTruthy();
  expect(last("POST /api/v1/payterminals")?.body).toEqual({
    Name: "Checkout",
    TerminalID: "T-000-009",
    ClinicNum: null,
    CCIntegration: "PayConnect",
  });
});

test("PaySimple: where its payment events go is looked up, and one is taken away after a question", async () => {
  const { last } = openAt("/setup/cards", { has: all });
  fireEvent.click(await screen.findByRole("button", { name: "PaySimple" }));
  // It isn't turned on.
  const check = await screen.findByRole("button", { name: "Check ACH statuses now" });
  expect(check.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Webhook subscriptions" }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove https://old.example.com/payments" }));
  await expectNoAxeFaults();
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/stop sending payment events to https:\/\/old\.example\.com/)).toBeTruthy();
  fireEvent.click(question.getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("This PaySimple account has no webhook subscriptions.")).toBeTruthy();
  expect(last("POST /api/v1/paysimple/webhooks/Delete")?.body).toEqual({ ClinicNum: 0, Id: "h-1" });
});
