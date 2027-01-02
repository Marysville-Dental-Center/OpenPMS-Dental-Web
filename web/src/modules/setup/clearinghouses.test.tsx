// SPDX-License-Identifier: AGPL-3.0-or-later
// Clearinghouses, their payers and predeterminations: what the rules say, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  carrierNotes,
  clearingFault,
  clinicOf,
  clinicRow,
  type Draft,
  draftOf,
  followUpFault,
  followUpOf,
  followUpTo,
  idsIn,
  lostWith,
  orderOf,
  type Payer,
  payerBody,
  payerChange,
  payerDraft,
  payerFault,
  savingOf,
  sourcesOf,
  withBridge,
} from "./insurance/clearing";
import { madeClinics } from "./made-up/clinics.mjs";
import { openAt } from "./testing";

giveSizes();

const x12 = draftOf({
  Description: "A",
  Eformat: "x837D_5010_dental",
  ISA05: "ZZ",
  ISA07: "30",
  ISA08: "AB",
  ISA15: "P",
  GS03: "AB",
  LoginID: "me",
});

test("the fields of X12 are checked in the order of the window", () => {
  const fault = (more: object, senders = {}) => clearingFault({ ...x12, ...more }, senders);
  expect(fault({})).toBeNull();
  expect(fault({ Description: "" })).toMatch(/Description/);
  expect(fault({ ISA05: "99" })).toMatch(/ISA05 is not valid/);
  expect(fault({ ISA15: "X" })).toMatch(/ISA15/);
  expect(fault({ ISA16: "3G" })).toMatch(/Component element/);
  expect(fault({ Eformat: "Renaissance", ISA05: "" })).toBeNull();
  expect(fault({ CommBridge: "OpenPmsApi", Eformat: "x837D_4010" })).toMatch(/no longer supported/);
  expect(fault({ CommBridge: "OpenPmsApi", Eformat: "Renaissance" })).toMatch(/5010 claims only/);
  expect(fault({}, { "0": true })).toMatch(/Sender TIN/);
  const sender = { SenderTIN: "000000001", SenderName: "A", SenderTelephone: "555-555-0100" };
  expect(fault(sender, { "0": true })).toMatch(/10 digits/);
  expect(fault({ clinics: { 7: { ...clinicOf(x12, 7), ...sender } } }, { 7: true })).toMatch(/10 digits/);
});

test("a clinic is saved though something of the practice's is wrong", () => {
  const old: Draft = { ...x12, Eformat: "x837D_4010" };
  const sender = { SenderTIN: "000000001", SenderName: "A", SenderTelephone: "5555550100" };
  const own = (more: object) => ({ ...old, clinics: { 7: { ...clinicOf(old, 7), ...sender, ...more } } });
  expect(clearingFault(old, {}, old)).toBeNull();
  expect(clearingFault(own({}), { 7: true }, old)).toBeNull();
  expect(clearingFault(own({ SenderName: "" }), { 7: true }, old)).toMatch(/Sender Name/);
  expect(clearingFault({ ...old, Payors: "1" }, {}, old)).toMatch(/no longer supported/);
  expect(clearingFault(x12, { "0": true }, x12)).toMatch(/Sender TIN/);
});

test("only what was changed is sent, and a secret only when somebody touched it", () => {
  expect(savingOf({ ...x12, ISA08: "CD" }, x12, 5)).toEqual({
    ClearinghouseNum: 5,
    Description: "A",
    Eformat: "x837D_5010_dental",
    ISA08: "CD",
  });
  expect(savingOf({ ...x12, Password: "" }, x12, 5)).toMatchObject({ Password: "" });
  const fresh = savingOf(x12, draftOf({}), null);
  expect(fresh).toMatchObject({ LoginID: "me", ModemPort: 0 });
  expect(fresh).not.toHaveProperty("Password");
  expect(fresh).not.toHaveProperty("ClearinghouseNum");
  const own = { ...clinicOf(x12, 7), LoginID: "other" };
  expect(savingOf({ ...x12, clinics: { 7: own } }, x12, 5).Clinics).toMatchObject([{ ClinicNum: 7, LoginID: "other" }]);
});

test("a clinic's word that is the practice's follows it, also in the same edit", () => {
  const first = draftOf({
    Description: "A",
    LoginID: "me",
    ExportPath: "C:\\A",
    Clinics: [{ ClinicNum: 7, LoginID: "own", ExportPath: "", HasPassword: false }],
  } as unknown as Parameters<typeof draftOf>[0]);
  expect(clinicOf(first, 7)).toMatchObject({ LoginID: "own", ExportPath: "C:\\A" });
  const moved = { ...first, ExportPath: "C:\\B" };
  expect(clinicOf(moved, 7).ExportPath).toBe("C:\\B");
  // Nothing of the clinic was touched, and so nothing of it is sent.
  expect(savingOf(moved, first, 5)).not.toHaveProperty("Clinics");
  const touched = { ...moved, clinics: { 7: { ...clinicRow(moved, 7), LoginID: "new" } } };
  const [sent] = savingOf(touched, first, 5).Clinics ?? [];
  expect(sent).toMatchObject({ ClinicNum: 7, LoginID: "new" });
  expect(sent).not.toHaveProperty("ExportPath");
});

test("the connection to the API brings its own values", () => {
  expect(withBridge({ ...x12, Eformat: "None", ISA05: "" }, "OpenPmsApi")).toMatchObject({
    Eformat: "x837D_5010_dental",
    ISA05: "ZZ",
    ISA08: "OPENPMSAPI",
    LoginID: "",
    Password: "",
  });
  expect(withBridge(x12, "EDS")).toEqual({ ...x12, CommBridge: "EDS" });
});

const payer = {
  PayerNum: 1,
  Name: "A",
  PayerIds: ["X1"],
  CarrierNums: [],
  Channels: [
    { Channel: "Fax", State: "Ok", Transactions: [], FaxNumber: "+15555550123" },
    { Channel: "Electronic", State: "Ok", Transactions: [] },
  ],
} as unknown as Payer;

test("a payer can be reached, and with carriers the address is theirs", () => {
  const first = payerDraft(payer, false);
  expect(first).toMatchObject({ fax: "555-555-0123", isAutomatic: true, order: ["Electronic", "Fax"] });
  expect(orderOf({ ...payer, ChannelOrder: ["Fax"] })).toEqual(["Fax", "Electronic"]);
  expect([idsIn("a1, b2"), idsIn("a1,A1"), idsIn("a-1")]).toEqual([["a1", "b2"], null, null]);
  const fresh = { ...payerDraft(undefined, false), Name: "B", ids: "X2" };
  expect(payerFault(fresh, true)).toMatch(/needs a claims fax number/);
  expect(payerFault({ ...fresh, fax: "555 555 0100" }, true)).toBeNull();
  expect(payerFault({ ...fresh, Address: "1 Way" }, true)).toMatch(/mailing address/);
  expect(payerFault({ ...fresh, CarrierNums: [3], Address: "1 Way" }, true)).toBeNull();
  expect(payerBody({ ...fresh, CarrierNums: [3], Address: "1 Way", tax: "000000001" })).toMatchObject({
    Address: null,
    TaxId: null,
  });
  expect(payerChange({ ...first, isAutomatic: false, order: ["Fax", "Electronic"] }, first)).toEqual({
    ElectronicClaims: "Held",
    ChannelOrder: ["Fax", "Electronic"],
  });
});

test("a payer's carriers: where the address comes from, which claims go elsewhere, and what is lost", () => {
  const carriers = [
    { CarrierNum: 9, CarrierName: "Later", ElectID: "x1", NoSendElect: "NoSendElect" },
    { CarrierNum: 3, CarrierName: "First", ElectID: "Q7", NoSendElect: "SendElect" },
  ] as const;
  const [about, ...notes] = carrierNotes(carriers, ["X1"]);
  expect(about).toMatch(/^Claims follow the electronic ID/);
  expect(notes).toEqual([
    "First: its claims go by its electronic ID Q7 to the payer that holds it.",
    "Later: claims printed in the office (Edit Carrier: Don't Send Claims Electronically)",
  ]);
  const nameOf = (key: number) => carriers.find(({ CarrierNum }) => CarrierNum === key)?.CarrierName;
  const AddressInUse = { Name: "A", Address: "1 Way", City: "Sampletown", State: "WA", Zip: "00000" };
  const used = { ...payer, AddressInUse, AddressCarrierNum: 3, AddressesDiffer: true, TaxIdInUse: null } as Payer;
  expect(sourcesOf(used, nameOf).address).toMatch(/^From First; the carriers' addresses differ/);
  expect(sourcesOf(used, nameOf).tax).toMatch(/^No carrier of this payer has a tax ID/);
  const typed = { ...payerDraft(payer, false), Address: "1 Way", City: "Sampletown", State: "WA", Zip: "00000" };
  expect(lostWith({ ...typed, tax: "00-0000001" }, [3])).toBe(
    "Address: 1 Way, Sampletown, WA 00000. Tax ID: 00-0000001",
  );
  expect([lostWith(payerDraft(payer, false), [3]), lostWith({ ...typed, CarrierNums: [3] }, [3, 9])]).toEqual(["", ""]);
});

test("the follow-up keeps what the job has beside it", () => {
  const settings = { PortionRiseTolerance: 25, Other: 1, Task: { TaskListNum: 4, PriorityDefNum: 9 } };
  const draft = followUpOf(settings);
  expect(draft).toMatchObject({ PortionRiseTolerance: "25.00", DaysBeforeAppointment: "2", TaskListNum: 4 });
  expect(followUpTo(draft, settings)).toMatchObject({ Other: 1, Task: { TaskListNum: 4, PriorityDefNum: 9 } });
  expect(followUpTo({ ...draft, TaskListNum: 0 }, settings).Task).toBeNull();
  expect(followUpFault(draft)).toBeNull();
  expect(followUpFault({ ...draft, AnswersNeeded: "0" })).toMatch(/1 to 200/);
  expect(followUpFault({ ...draft, PortionRiseTolerance: "x" })).toMatch(/amount/);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const yes = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("a clearinghouse: the password is never shown, and is replaced when one types", async () => {
  const { last } = openAt("/setup/insurance/clearinghouses");
  fireEvent.click(await screen.findByRole("button", { name: "Example Clearing" }));
  const password = await screen.findByLabelText<HTMLInputElement>("Password");
  expect(password.value).toBe("");
  await screen.findByText("Saved, and never shown. Blank keeps it.");
  await expectNoAxeFaults();
  fireEvent.change(password, { target: { value: "made-up" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/clearinghouses/Save")?.body).toEqual({
      ClearinghouseNum: 5901,
      Description: "Example Clearing",
      Eformat: "x837D_5010_dental",
      Password: "made-up",
    }),
  );
});

test("the clinic above the list: its folder, and the panel begins with it", async () => {
  openAt("/setup/insurance/clearinghouses", {
    lists: { Clinics: madeClinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
  });
  await screen.findByRole("button", { name: "Example Clearing" });
  const box = screen.getByLabelText<HTMLSelectElement>("Clinic");
  const main = within(box).getByRole<HTMLOptionElement>("option", { name: "MAIN" });
  fireEvent.change(box, { target: { value: main.value } });
  await screen.findByText("C:\\Own\\");
  fireEvent.click(screen.getByRole("button", { name: "Example Clearing" }));
  const folder = await screen.findByLabelText<HTMLInputElement>(/^Claim Export Path/);
  expect(folder.value).toBe("C:\\Own\\");
  // The practice's sign-in holds for it.
  expect(screen.getByLabelText<HTMLInputElement>("Login ID").value).toBe("sample-login");
  await screen.findByText("The practice's is used.");
  await expectNoAxeFaults();
});

test("who is limited to a clinic changes only what is that clinic's", async () => {
  openAt("/setup/insurance/clearinghouses", {
    lists: { Clinics: madeClinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
    clinics: { Enabled: true, IsRestricted: true, ClinicNums: [madeClinics[0]?.ClinicNum ?? 0] },
  });
  await screen.findByText("C:\\Own\\");
  fireEvent.click(await screen.findByRole("button", { name: "Example Clearing" }));
  expect((await screen.findByLabelText<HTMLInputElement>(/^Description/)).readOnly).toBe(true);
  for (const box of screen.getAllByLabelText<HTMLSelectElement>("Clinic"))
    expect([...box.options].map(({ text }) => text)).toEqual(["MAIN"]);
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
});

test("the practice's folder is changed, and then a clinic: the old folder isn't sent as the clinic's own", async () => {
  const { last } = openAt("/setup/insurance/clearinghouses", {
    lists: { Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Example Clearing" }));
  await screen.findByLabelText(/^Claim Export Path/);
  // The first is the list's, the other one the panel's.
  const box = screen.getAllByLabelText<HTMLSelectElement>("Clinic")[1] as HTMLSelectElement;
  const choose = (value: string) => fireEvent.change(box, { target: { value } });
  const north = within(box).getByRole<HTMLOptionElement>("option", { name: "North" }).value;
  choose(north);
  fireEvent.change(screen.getByLabelText("Login ID"), { target: { value: "north-login" } });
  choose("0");
  fireEvent.change(screen.getByLabelText(/^Claim Export Path/), { target: { value: "C:\\New\\" } });
  choose(north);
  expect(screen.getByLabelText<HTMLInputElement>(/^Claim Export Path/).value).toBe("C:\\New\\");
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/clearinghouses/Save")).toBeDefined());
  const sent = last("POST /api/v1/clearinghouses/Save")?.body as { ExportPath: string; Clinics: object[] };
  expect(sent.ExportPath).toBe("C:\\New\\");
  expect(sent.Clinics).toMatchObject([{ ClinicNum: 71, LoginID: "north-login" }]);
  expect(sent.Clinics[0]).not.toHaveProperty("ExportPath");
});

test("the usual clearinghouse has the right format, and the API can take the claims", async () => {
  const { last } = openAt("/setup/insurance/clearinghouses");
  fireEvent.click(await screen.findByRole("button", { name: "What can be done with Sample Exchange" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Set Default: Dental" }));
  await screen.findByText(/must first be set to a dental e-claim format/);
  expect(last("POST /api/v1/preferences/Save")).toBeUndefined();
  fireEvent.click(await screen.findByRole("switch", { name: /^Legacy Open Dental claims/ }));
  await yes("Change it");
  await waitFor(() => expect(last("PUT /api/v1/claims/Owner")?.body).toEqual({ LegacyProgram: false }));
  expect(last("PUT /api/v1/claims/Owner")?.ifMatch).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Automatic Report Settings")).toBeNull());
  expect(screen.getByText("Claims")).toBeTruthy();
});

test("payers: claims are held again, and a new one needs a way", async () => {
  const { last } = openAt("/setup/insurance/clearinghouse-payers", { has: ["CarrierEdit"] });
  fireEvent.click(await screen.findByRole("switch", { name: "Send claims automatically: Sample Insurance" }));
  await waitFor(() => expect(last("PUT /api/v1/clearinghouse/payers/{}")?.body).toEqual({ ElectronicClaims: "Held" }));
  press("Add");
  fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Trial Union" } });
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText(/needs a claims fax number or a claims mailing address/);
  fireEvent.change(screen.getByLabelText(/^Payer IDs/), { target: { value: "TU1" } });
  fireEvent.change(screen.getByLabelText(/^Claims fax number/), { target: { value: "555-555-0177" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/clearinghouse/payers")?.body).toMatchObject({
      Name: "Trial Union",
      PayerIds: ["TU1"],
      FaxNumber: "+15555550177",
    }),
  );
});

test("predeterminations: the settings of the practice, and those of the server by their own right", async () => {
  const { last } = openAt("/setup/insurance/predeterminations", { has: ["Setup", "WorkflowSetup"] });
  const days = await screen.findByLabelText("Answers needed to measure");
  await expectNoAxeFaults();
  fireEvent.change(days, { target: { value: "6" } });
  press("Save the follow-up");
  await waitFor(() =>
    expect(last("PUT /api/v1/workflow/jobs/{}")?.body).toMatchObject({
      Settings: { AnswersNeeded: 6, Other: "stays" },
    }),
  );
  fireEvent.change(screen.getByLabelText(/^Candidate procedure codes/), { target: { value: "EX501,EX999" } });
  await screen.findByText("These procedure codes do not exist yet: EX999.");
  fireEvent.click(screen.getByRole("combobox", { name: "Add a candidate procedure code" }));
  fireEvent.click(await screen.findByRole("option", { name: /EX504/ }));
  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>(/^Candidate procedure codes/).value).toBe("EX501,EX999,EX504"),
  );
  openAt("/setup/insurance/predeterminations", { has: ["Setup"] });
  await screen.findByText(/need the Workflow Setup permission/);
});

test("predeterminations: an archived task list keeps its name, one that is gone is called deleted", async () => {
  const { routes } = openAt("/setup/insurance/predeterminations", { has: ["Setup", "WorkflowSetup"] });
  routes["PUT /api/v1/workflow/jobs/{}"]?.(0, { Settings: { Task: { TaskListNum: 8804 } } });
  await screen.findByRole("option", { name: "Made-up old list" });
  expect(screen.queryByText("A deleted task list")).toBeNull();
});
