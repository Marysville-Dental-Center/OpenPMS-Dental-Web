// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type ArizonaFile, files, makeFile, whole } from "./arizona";
import { definitionList, run } from "./made-up/runs.mjs";
import { faultsIn, fileName, filled, missing6A, readLines, storedOf, table6A, visitsFile } from "./uds";

const day = "2027-01-12";
/** The table of a made-up run, with some values changed in its first row. */
function tableOf(report: string, key: string, change: Readonly<Record<string, unknown>> = {}) {
  const made = run(report, { DateFrom: day, DateTo: day, Options: { IncludeVisits: true } }, day);
  const table = made?.Tables.find(({ Key }) => Key === key);
  if (!table) throw new Error(`no ${key}`);
  const [first = [], ...others] = table.Rows;
  const changed = table.Columns.map(({ Key }, at) => (Key in change ? change[Key] : first[at]));
  return { ...table, Rows: [changed, ...others] };
}
const line = (text: string, codes = "") => ({ line: text, service: "Exams", codes });

test("the definitions of the made-up server have the reports that become files", () => {
  const names = definitionList().Items.map(({ Report }) => Report);
  expect(names).toEqual(expect.arrayContaining(["EligibilityFile", "EncounterFile", "UdsPlus"]));
});

test("the lines are read in each form in which they were ever kept, and written in one", () => {
  const lines = [line("28", "EX1*")];
  const stored = '{"Lines":[{"Line":"28","Description":"Exams","Codes":"EX1*"}]}';
  expect(readLines(stored)).toEqual(lines);
  expect(readLines('[{"line":28,"description":" Exams ","codes":"EX1*"}]')).toEqual(lines);
  expect(storedOf(lines)).toBe(stored);
  expect([readLines(""), readLines("{}"), readLines('{"Lines":null}')]).toEqual([[], [], []]);
  expect([readLines("{"), readLines("3"), readLines('{"Lines":3}'), readLines("[3]")]).toEqual([
    null,
    null,
    null,
    null,
  ]);
  expect(storedOf([])).toBe("");
  expect(filled([line(" 28 "), { line: " ", service: "", codes: "" }])).toEqual([line("28")]);
});

test("what is wrong in a line", () => {
  expect(faultsIn([line("a", "EX1, EX2*; EX10-EX19"), line("A"), line("")])).toEqual([
    {},
    { line: "This line is listed twice." },
    { line: "Enter the line." },
  ]);
  const wrong = (codes: string) => faultsIn([line("1", codes)])[0]?.codes;
  expect(wrong("*")).toMatch("needs the start");
  expect(wrong("E*1")).toMatch("only allowed at the end");
  expect(wrong("EX9-EX1")).toMatch("starts after it ends");
  // Two codes of different length are no range, and one code with a hyphen is a code.
  expect(wrong("EX10-EX9 EX-")).toBeUndefined();
  expect(missing6A([line("28")]).map(({ line }) => line)).toEqual(
    table6A.map(({ line }) => line).filter((one) => one !== "28"),
  );
});

test("the file of UDS+ has a row for each patient, visit and line", () => {
  const rows = visitsFile(
    tableOf("UdsPlus", "Visits", {
      Races: ["White", "", ""],
      RaceCodes: ["2106-3", "ASKU-RACE", "2028-9"],
      Service: 'Exams, "all"',
      InsuranceType: "MedicareAndMedicaid",
      PatientBirthdate: null,
    }),
  ).split("\r\n");
  expect(rows[0]).toMatch(/^PatNum,DateOfBirth,Sex,Zip,Race,.*,UdsLine,UdsService$/);
  expect(rows[1]).toBe(
    '912,,Female,97000,White; Declined to specify; Asian,2106-3; ASKU-RACE; 2028-9,Not Hispanic or Latino,2186-5,,Dually Eligible (Medicare and Medicaid),MC,2027-01-12,EX001,28,"Exams, ""all"""',
  );
  expect(rows[2]).toContain("Medicaid/CHIP,MC,2027-01-12,EX110;EX111,29,Cleanings");
  expect(rows).toHaveLength(5);
  expect(fileName("2026-01-01", "2026-12-31")).toBe("UdsPlusDental_20260101_20261231.csv");
});

test("whole dollars, a half to the even one", () => {
  expect([0.5, 1.5, 2.5, 2.51, -0.4, -1.5, 62.5].map(whole)).toEqual(["0", "2", "2", "3", "0", "-2", "62"]);
});

const eligibility = files["eligibility-file"];
const encounter = files["encounter-file"];
const first = (file: ArizonaFile, change: Readonly<Record<string, unknown>> = {}) => {
  const made = makeFile(file, tableOf(file.report, file.table, change));
  const of = made.said.filter(({ patNum }) => patNum === 912);
  return { line: made.lines[0] ?? "", faults: of.filter((one) => one.isLeftOut), changes: of };
};

test("a line of the eligibility file has each value at its place", () => {
  const { line, changes } = first(eligibility);
  expect(line).toBe(
    `000000${"123456789"}1234505021984${"2W"}${"66 Sample Street".padEnd(29)}${"Sampletown".padEnd(15)}AZ85000${"0025000"}150020${"01012026"}A`,
  );
  expect(line).toHaveLength(103);
  expect(changes).toEqual([]);
});

test("what is wrong keeps a line out of the file, and what was changed is said", () => {
  const { lines, said, leftOut } = makeFile(eligibility, tableOf("EligibilityFile", "Patients"));
  expect([lines.length, leftOut]).toEqual([1, 2]);
  const of = (patNum: number) => said.filter((one) => one.patNum === patNum).map(({ text }) => text);
  expect(of(913)).toEqual([
    'The patient field SPID# is "1234". It needs at least 9 characters.',
    'The Household Gross Income is written "$18,400.50". In the file it is 18400.',
    'The Household % of Poverty is written "95%". In the file it is 95.',
  ]);
  expect(of(914)).toEqual([
    "The description of the clinic must end with _ and the 5 digits of its Site ID, as in ClinicName_12345.",
    "The Eligibility Status must be A, B, C or D, and is empty.",
    "The last copay of the type NOAH is 140. In the file it is 100.",
  ]);
  expect(first(eligibility, { Address: "A street with a name of many letters" }).line.slice(30, 59)).toBe(
    "A street with a name of many ",
  );
  expect(first(eligibility, { HouseholdIncome: "none" }).faults[0]?.text).toMatch("is no amount");
  expect(first(eligibility, { PercentOfPoverty: "201" }).faults[0]?.text).toMatch("between 0 and 200");
  expect(first(eligibility, { DateEffective: null }).line.slice(-9)).toBe("01010001A");
});

test("a line of the encounter file", () => {
  const { line, changes } = first(encounter);
  const person = `000000${"123456789"}05021984F${"66 Sample Street".padEnd(29)}${"Sampletown".padEnd(15)}AZ85000`;
  const plan = `1213${"ADHS PCP".padEnd(25)}${" ".repeat(32)}V72200${"0".repeat(18)}`;
  const procedures = `01122027EX00100000000000062${"0".repeat(95)}`;
  const sums = "000018000000200000000";
  const provider = `12345${"0000000L0001"}${"Dana Q".padEnd(12)}${"Example".padEnd(20)}`;
  expect(line).toBe(person + plan + procedures + sums + provider);
  expect(changes).toEqual([]);
  const other = makeFile(encounter, tableOf("EncounterFile", "Visits"));
  expect(other.said.map(({ text }) => text)).toEqual([
    "The patient isn't the subscriber of the program's plan.",
    'The last name of the provider is longer than 20 characters. In the file it is "Example-Specimen-Sam".',
  ]);
  expect(first(encounter, { State: "or" }).faults[0]?.text).toBe("The state of the address must be AZ.");
  const short = first(encounter, { Zip: "8500" });
  expect(short.changes[0]?.text).toMatch("shorter than 5");
  expect(short.line).toContain("AZ08500");
});
