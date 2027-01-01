// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure codes: which fee counts and what is saved when one types, the filters, the file, and the page against the made-up ones.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { makeSetup } from "./made-up/setup.mjs";
import { draftOf, faultOf, newFault, newOf, requestOf } from "./procedure-codes/code";
import { isYearEnd, planOf, readCodes, textOf } from "./procedure-codes/codeFile";
import { type Fee, feeOf, feeText, indexOf, savingOf, undoOf, whose } from "./procedure-codes/fees";
import { fromFile, toFile } from "./procedure-codes/file";
import { type Code, codesShown, type Def, rowsOf } from "./procedure-codes/list";
import { openAt } from "./testing";

giveSizes();

const made = makeSetup().lists as unknown as { ProcedureCodes: readonly Code[]; Defs: readonly Def[] };
const categories = made.Defs.filter(({ Category }) => Category === "ProcCodeCats");
const [check, , filling] = made.ProcedureCodes as [Code, Code, Code];

const fee = (FeeNum: number, Amount: number, more: Fee = {}): Fee => ({
  FeeNum,
  Amount,
  FeeSched: 1,
  CodeNum: 5,
  ClinicNum: null,
  ProvNum: null,
  DateEffective: "0001-01-01",
  SecDateTEdit: "t",
  ...more,
});
const place = { sched: 1, clinic: 7, provider: 3 };
const how = { code: 5, place, isGlobal: false, day: null };

test("the fee of the clinic and provider counts, then the provider's, the clinic's, everybody's", () => {
  const all = [
    fee(1, 10),
    fee(2, 20, { ClinicNum: 7 }),
    fee(3, 30, { ProvNum: 3 }),
    fee(4, 40, { ClinicNum: 7, ProvNum: 3 }),
  ];
  const amount = (fees: readonly Fee[], isGlobal = false) =>
    feeOf(indexOf(fees, "2027-01-12"), 5, place, isGlobal)?.Amount;
  expect([amount(all), amount(all.slice(0, 3)), amount(all.slice(0, 2)), amount(all.slice(0, 1))]).toEqual([
    40, 30, 20, 10,
  ]);
  expect(amount(all, true)).toBe(10);
  const dated = [fee(1, 10), fee(2, 12, { DateEffective: "2027-01-01" }), fee(3, 14, { DateEffective: "2027-06-01" })];
  expect(amount(dated)).toBe(12);
  expect(all.map(whose)).toEqual(["Default", "Clinic", "Provider", "Provider and Clinic"]);
  expect([feeText(fee(1, 1180)), feeText(fee(1, -1)), feeText(undefined)]).toEqual(["1,180.00", "", ""]);
});

test("what a typed fee saves", () => {
  const own = fee(4, 40, { ClinicNum: 7, ProvNum: 3 });
  const others = fee(1, 10);
  expect(savingOf(4000, own, how)).toBeNull();
  expect(savingOf(null, undefined, how)).toBeNull();
  expect(savingOf(null, fee(1, -1), how)).toBeNull();
  expect(savingOf(4500, own, how)).toEqual({ FeeNum: 4, SecDateTEdit: "t", Amount: 45 });
  expect(savingOf(null, own, how)).toEqual({ FeeNum: 4, SecDateTEdit: "t", Amount: null });
  const fresh = { FeeSched: 1, CodeNum: 5, ClinicNum: 7, ProvNum: 3, DateEffective: null };
  expect(savingOf(4500, others, how)).toEqual({ ...fresh, Amount: 45 });
  // The fee of everybody stays; here there is none.
  expect(savingOf(null, others, how)).toEqual({ ...fresh, Amount: -1 });
  // On another day a fee begins, and the one before stays.
  const later = { ...how, day: "2027-06-01" };
  expect(savingOf(null, own, later)).toEqual({ ...fresh, Amount: -1, DateEffective: "2027-06-01" });
  expect(savingOf(4500, { ...own, DateEffective: "2027-06-01" }, later)).toMatchObject({ FeeNum: 4, Amount: 45 });
  // A global schedule has one fee for all.
  expect(savingOf(4500, others, { ...how, isGlobal: true })).toMatchObject({ FeeNum: 1 });
  expect(savingOf(4500, undefined, { ...how, isGlobal: true })).toMatchObject({ ClinicNum: 0, ProvNum: 0 });
});

test("the way back from a typed fee", () => {
  const own = fee(4, 40, { ClinicNum: 7, ProvNum: 3 });
  const after = { ...own, Amount: 45, SecDateTEdit: "u" };
  expect(undoOf(own, { FeeNum: 4, Amount: 45 }, after)).toEqual({ FeeNum: 4, SecDateTEdit: "u", Amount: 40 });
  expect(undoOf(own, { FeeNum: 4, Amount: null }, undefined)).toMatchObject({ Amount: 40, ClinicNum: 7, ProvNum: 3 });
  expect(undoOf(undefined, { Amount: 45 }, after)).toEqual({ FeeNum: 4, SecDateTEdit: "u", Amount: null });
});

test("the codes by category, and those of hidden ones only when asked", () => {
  const sieve = { typed: "", categories: new Set<number>(), withHidden: false, sort: "Category" } as const;
  const names = (more: object) =>
    codesShown(made.ProcedureCodes, categories, { ...sieve, ...more }).map((one) => one.ProcCode);
  expect(names({})).toEqual(["EX501", "EX502", "EX503", "EX504"]);
  expect(names({ withHidden: true })).toHaveLength(5);
  expect(names({ typed: "small fill" })).toEqual(["EX504"]);
  expect(names({ categories: new Set([3601]) })).toEqual(["EX501", "EX502"]);
  const rows = rowsOf(codesShown(made.ProcedureCodes, categories, sieve), categories, "Category");
  expect(rows.filter((row) => "heading" in row)).toHaveLength(2);
  expect(rowsOf([check], categories, "ProcCode")).toHaveLength(1);
});

test("a code: what can't be saved, and only what was changed is sent", () => {
  const first = draftOf(filling);
  const fault = (more: object) => faultOf({ ...first, ...more }, made.ProcedureCodes);
  expect(fault({})).toBeNull();
  expect(fault({ MedicalCode: "EX999" })).toMatch(/medical code/);
  expect(fault({ SubstitutionCode: "EX999" })).toMatch(/substitution/);
  expect(fault({ baseUnits: "x" })).toMatch(/Base Units/);
  expect(fault({ icds: ["1", "2", "3", "4", "5"] })).toMatch(/4 ICD-10/);
  expect(requestOf(first, first)).toEqual({});
  const next = { ...first, bypasses: true, icds: ["X00.1", "X00.2"], baseUnits: "2" };
  expect(requestOf(next, first)).toEqual({
    BypassGlobalLock: "BypassIfZero",
    DiagnosticCodes: "X00.1,X00.2",
    BaseUnits: 2,
  });
});

test("a new code: its kind fills in the rest", () => {
  expect(newOf(0, categories)).toMatchObject({ ProcCode: "", PaintType: "None", ProcCat: 3601 });
  expect(newOf(5, categories)).toMatchObject({
    ProcCode: "D",
    PaintType: "Sealant",
    TreatArea: "Tooth",
    IsHygiene: true,
  });
  const draft = { ...newOf(5, categories), ProcCode: "EX600" };
  expect(newFault(draft, made.ProcedureCodes)).toBeNull();
  expect(newFault({ ...draft, ProcCode: "EX-1" }, made.ProcedureCodes)).toMatch(/hyphens/);
  expect(newFault({ ...draft, ProcCode: "ex501" }, made.ProcedureCodes)).toMatch(/already exists/);
  expect(newFault({ ...draft, AbbrDesc: "" }, made.ProcedureCodes)).toMatch(/Abbreviation/);
});

test("the file says the same when it is read again", () => {
  const text = toFile([{ ...filling, Descript: "A & <b>", ProvNumDefault: 2 }, check]);
  expect(text).toContain("<ProvNumDefault>0</ProvNumDefault>");
  const read = fromFile(text, categories);
  expect(read?.request.Adds).toHaveLength(2);
  expect(read?.request.Adds?.[0]).toMatchObject({
    CategoryName: "Made-up fillings",
    Code: { ProcCode: "EX503", Descript: "A & <b>", TreatArea: "Surf", IsProsth: false, BaseUnits: 0 },
  });
  expect(read?.request.Adds?.[0]?.Code).not.toHaveProperty("CodeNum");
  const wrong = fromFile(toFile([{ ...check, ProcCode: "EX,1" }, check, check]), categories);
  expect(wrong?.refused).toHaveLength(1);
  expect(wrong?.request.Adds).toHaveLength(1);
  expect(fromFile("<other/>", categories)).toBeNull();
  expect(fromFile("no file", categories)).toBeNull();
});

test("a code file: its columns by their heads or in the usual order, and what can't be read", () => {
  const named = readCodes('Nomenclature\tCDT Code\tStatus\n"Made up, one"\tD0001\t\n# a word\n\nGone\tD0002\tDeleted');
  expect(named.faults).toEqual([]);
  expect(named.rows).toMatchObject([
    { code: "D0001", descript: "Made up, one", isDeleted: false },
    { code: "D0002", isDeleted: true },
  ]);
  const plain = readCodes(
    'D0003,"Says ""yes""",tooth,1,,,13,,/x/,Yes\nD0003,Twice\nD0004,Wrong,elbow\nD0005,Wrong,,,,,,,abc',
  );
  expect(plain.rows).toMatchObject([
    {
      code: "D0003",
      descript: 'Says "yes"',
      area: "Tooth",
      noBillIns: true,
      paint: "Sealant",
      time: "/x/",
      abbr: "Yes",
    },
  ]);
  expect(plain.faults).toEqual([
    "Line 2: code listed twice, skipped: D0003",
    "Line 3: invalid treatment area: elbow",
    "Line 4: invalid time pattern for D0005: abc",
  ]);
  const xml = readCodes(
    "<ArrayOfProcedureCode><ProcedureCode><ProcCode>D0006</ProcCode><ProcCat>77</ProcCat><ProcCatDescript>Obsolete</ProcCatDescript></ProcedureCode></ArrayOfProcedureCode>",
  );
  expect(xml.rows).toMatchObject([{ code: "D0006", category: "Obsolete", isDeleted: true }]);
  expect(readCodes("<no").faults).toHaveLength(1);
  expect(textOf(new Uint8Array([0x45, 0xe9]))).toBe("E\u00e9");
  expect(textOf(new Uint8Array([0xff, 0xfe, 0x45, 0]))).toBe("E");
});

test("what a code file changes: words that differ, abbreviations that are missing, and none is deleted", () => {
  const [category] = categories;
  const codes = [
    { ...check, CodeNum: 1, ProcCode: "D0101", Descript: "Old words", AbbrDesc: "Own", ProcCat: category?.DefNum ?? 0 },
    { ...check, CodeNum: 2, ProcCode: "D0102", Descript: "Same", AbbrDesc: "" },
    { ...check, CodeNum: 3, ProcCode: "D0103", Descript: "Same", AbbrDesc: "S" },
  ];
  const { rows } = readCodes(
    "code,description,abbr,deleted\nD0101,New words,N,\nD0102,Same,S,\nD0103,Same,,yes\nD0104,Fresh,F,\nD0999,Gone,,yes\nEX001,Other,,",
  );
  const plan = planOf(rows, codes, categories);
  expect(plan).toMatchObject({
    adds: 1,
    descriptions: 1,
    abbreviations: 1,
    obsolete: 1,
    unchanged: 0,
    others: 1,
    gone: 1,
  });
  expect(plan.request.Changes).toEqual([
    { CodeNum: 1, Descript: "New words" },
    { CodeNum: 2, AbbrDesc: "S" },
    { CodeNum: 3, MoveToObsolete: true },
  ]);
  expect(plan.request.Adds?.[0]).toMatchObject({ CategoryName: category?.ItemName, Code: { ProcCode: "D0104" } });
  expect(planOf(readCodes("D7777,Alone").rows, codes, categories).request.Adds?.[0]?.CategoryName).toBe(
    "Imported Codes",
  );
  expect([isYearEnd("2026-10-29"), isYearEnd("2026-10-30"), isYearEnd("2027-01-01")]).toEqual([false, true, false]);
});

test("the time units of a code file go with new codes; what is no number leaves only them out", () => {
  const { rows, faults, notes } = readCodes(
    "code,description,time units\nD0201,One,1.5\nD0202,Two,long\nD0203,Three,-1\nD0204,Four,\nD0205,Five,0",
  );
  expect(faults).toEqual([]);
  expect(notes).toEqual([
    "Line 3: the time units of this row were left as they are: long",
    "Line 4: the time units of this row were left as they are: -1",
  ]);
  const added = planOf(rows, [], categories).request.Adds?.map(({ Code }) => Code);
  expect(added?.map(({ ProcCode }) => ProcCode)).toEqual(["D0201", "D0202", "D0203", "D0204", "D0205"]);
  expect(added?.map(({ CanadaTimeUnits }) => CanadaTimeUnits)).toEqual([
    1.5,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  // In the usual order they stand before the mark of a removed code.
  expect(readCodes("D0206,Six,,,,,,,,,2,yes").rows).toMatchObject([{ timeUnits: 2, isDeleted: true }]);
  // A code that is here already keeps its own, and a row that is skipped has no second word.
  const here = [{ ...check, CodeNum: 1, ProcCode: "D0201", Descript: "One", AbbrDesc: "" }];
  expect(planOf(rows.slice(0, 1), here, categories)).toMatchObject({ unchanged: 1, request: { Changes: [] } });
  expect(readCodes("D0207,Seven,elbow,,,,,,,,long")).toMatchObject({ rows: [], notes: [] });
});

const has = ["Setup", "DefEdit", "ProcCodeEdit", "FeeSchedEdit", "ProviderFeeEdit"];
const feeField = (name: string) => screen.findByRole<HTMLInputElement>("textbox", { name });
const typeFee = async (name: string, text: string) => {
  const field = await feeField(name);
  await waitFor(() => expect(field.value).not.toBe(""));
  act(() => field.focus());
  fireEvent.change(field, { target: { value: text } });
  act(() => field.blur());
  return field;
};

test("a fee is typed in the list, and taken back", async () => {
  const { last, asked } = openAt("/lists/procedure-codes", { has });
  const field = await typeFee("EX503, Standard", "185");
  await screen.findByText("EX503, Standard: the new fee is saved.");
  expect(last("POST /api/v1/fees/Save")?.body).toEqual({
    Fees: [{ FeeNum: 3, SecDateTEdit: "2027-01-02T08:00:00Z", Amount: 185 }],
  });
  await waitFor(() => expect(field.value).toBe("185.00"));
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(field.value).toBe("180.00"));
  await typeFee("EX503, Standard", "much");
  await screen.findByText(/"much" is no amount/);
  await waitFor(() => expect(field.value).toBe("180.00"));
  expect(asked.filter(({ name }) => name === "POST /api/v1/fees/Save")).toHaveLength(2);
  await expectNoAxeFaults();
});

test("without the permission the fees are only read", async () => {
  openAt("/lists/procedure-codes", { has: ["Setup"] });
  const field = await feeField("EX501, Standard");
  expect(field.readOnly).toBe(true);
  expect(field.getAttribute("aria-description")).toMatch(/Needs the permission/);
});

test("the fee of a provider: a new one is made, that of everybody stays", async () => {
  const { last } = openAt("/lists/procedure-codes", { has });
  await feeField("EX501, Standard");
  fireEvent.click(screen.getByRole("button", { name: "Fee 1, Provider: None" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Provider/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "GRAY" }).catch(() => screen.getByText("GRAY")));
  await typeFee("EX501, Standard", "70");
  await waitFor(() =>
    expect(last("POST /api/v1/fees/Save")?.body).toEqual({
      Fees: [{ Amount: 70, FeeSched: 51, CodeNum: 5501, ClinicNum: 0, ProvNum: 1, DateEffective: null }],
    }),
  );
});

test("a code is edited, with the note of a provider and its fees", async () => {
  const { last } = openAt("/lists/procedure-codes", { has });
  const row = await screen.findByText("Made-up filling");
  fireEvent.doubleClick(row);
  await screen.findByText("Edit Procedure Code");
  fireEvent.change(screen.getByLabelText("Layman's Term"), { target: { value: "Filling" } });
  expect(screen.getByText("Filled in one visit.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Note for one provider" }));
  fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
  await screen.findByText("Please select a provider first.");
  fireEvent.click(screen.getByRole("button", { name: "Cancel the note" }));
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Insurance" }));
  expect(screen.getByLabelText<HTMLInputElement>("Ins. Subst Code").value).toBe("EX504");
  fireEvent.click(screen.getByRole("radio", { name: "Fees" }));
  const more = await screen.findByRole("table", { name: /More Fees/ });
  expect(within(more).getByRole("textbox")).toHaveProperty("value", "190.00");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("PUT /api/v1/procedurecodes/{}")?.body).toEqual({ LaymanTerm: "Filling" }));
  await waitFor(() => expect(screen.queryByText("Edit Procedure Code")).toBeNull());
});

test("the audit trail of a code comes over its panel, which keeps what was typed", async () => {
  const { last, routes } = openAt("/lists/procedure-codes", { has });
  const line = { SecurityLogNum: 1, LogDateTime: "2027-01-11T10:00:00-08:00", PermType: "ProcFeeEdit", FKey: 5502 };
  const nobody = { UserNum: 1, UserName: "Fran Dummy", PatNum: null, PatientName: null, CompName: "FRONT-1" };
  const LogText = "Fee changed from $180.00 to $190.00";
  Object.assign(routes, {
    "GET /api/v1/audit/trail/Record": () => ({
      Items: [{ ...line, ...nobody, LogText, LogSource: "None", DateTPrevious: null, DateService: null }],
      Next: null,
    }),
  });
  fireEvent.doubleClick(await screen.findByText("Made-up filling"));
  await screen.findByText("Edit Procedure Code");
  fireEvent.click(screen.getByRole("radio", { name: "Procedure" }));
  fireEvent.change(screen.getByLabelText("Layman's Term"), { target: { value: "Filling" } });
  fireEvent.click(screen.getByRole("button", { name: "Audit Trail" }));
  await screen.findByText("All changes of this code's fees");
  await screen.findByText(LogText);
  expect(last("GET /api/v1/audit/trail/Record")?.query).toMatchObject({ Kind: "ProcedureCode" });
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  expect((await screen.findByLabelText<HTMLInputElement>("Layman's Term")).value).toBe("Filling");
});

test("the menu says which permission its entries need", async () => {
  openAt("/lists/procedure-codes", { has: ["Setup", "DefEdit", "SecurityAdmin", "FeeSchedEdit"] });
  await feeField("EX501, Standard");
  fireEvent.click(screen.getByRole("button", { name: "More for procedure codes" }));
  for (const name of [/^Import/, /^Export/, /^D Codes from a file/, /^Add the N codes/, /^Delete the T codes/])
    expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
});

test("new codes, one after the other", async () => {
  const { last } = openAt("/lists/procedure-codes", { has });
  await feeField("EX501, Standard");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.change(await screen.findByLabelText("Type"), { target: { value: "5" } });
  const code = screen.getByLabelText<HTMLInputElement>(/^Code/);
  expect(code.value).toBe("D");
  fireEvent.change(code, { target: { value: "EX610" } });
  fireEvent.click(screen.getByRole("button", { name: "Save and add another" }));
  await screen.findByText("Code previous: EX610");
  expect(last("POST /api/v1/procedurecodes")?.body).toMatchObject({ ProcCode: "EX610", PaintType: "Sealant" });
  expect(code.value).toBe("D");
});

test("the tools: a code file says what it will do, and the N codes are added", async () => {
  const { last } = openAt("/lists/procedure-codes", { has: [...has, "SecurityAdmin"] });
  const more = async (entry: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "More for procedure codes" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
  };
  await more("D Codes from a file");
  const file = new File(["D0001,Made up one,,,,,,,,,long\nD0002,Wrong,elbow"], "codes.csv");
  fireEvent.change(await screen.findByLabelText("Code file"), { target: { files: [file] } });
  await screen.findByText("Codes to add: 1");
  await screen.findByText("Line 2: invalid treatment area: elbow");
  await screen.findByText("Line 1: the time units of this row were left as they are: long");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Import" }));
  await waitFor(() => expect(last("POST /api/v1/procedurecodes/ApplyImport")?.body).toMatchObject({ Source: "Cdt" }));
  await more("Add the N codes");
  fireEvent.click(await screen.findByRole("button", { name: "Add them" }));
  await waitFor(() =>
    expect(last("POST /api/v1/procedurecodes/ApplyImport")?.body).toMatchObject({ Source: "NCodes" }),
  );
  await screen.findByText("Procedure codes inserted: 27");
});
