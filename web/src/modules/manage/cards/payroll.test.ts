// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { adpFile, adpRunFile, faultText, fitsInterval, gridFile, type Managed, suffixOf } from "./payroll";

const row = (more: Partial<Managed>): Managed => ({
  EmployeeNum: 1,
  FName: "Fran",
  LName: "Dummy",
  PayrollID: "1234",
  Total: 0,
  Rate1: 0,
  Rate1Overtime: 0,
  Rate2: 0,
  Rate2Overtime: 0,
  Rate3: 0,
  Rate3Overtime: 0,
  Pto: 0,
  ProtectedLeave: 0,
  Errors: [],
  Note: "",
  ...more,
});
const fran = row({ Total: 72.5, Rate1: 68, Rate1Overtime: 2.5, Rate2: 2, Pto: 8 });
const how = {
  company: "EX",
  withNames: false,
  hasPto: true,
  dateStop: "2027-01-16",
  nameOf: () => "Fran  Dummy, Jr",
  count: 0,
};

test("Export ADP: a line for each rate that has hours, and blank for none", () => {
  const { name, text, errors, warnings } = adpFile([fran], how);
  expect(name).toBe("EPIEX_00.CSV");
  expect(text).toBe(
    [
      "Co Code,Batch ID,File #,Rate Code,Reg Hours,O/T Hours,Hours 3 Code,Hours 3 Amount",
      "EX_,20270116,001234,,68.00,2.50,PTO,8.00",
      "EX_,20270116,001234,2,2.00,",
      "",
    ].join("\r\n"),
  );
  expect([errors, warnings]).toEqual([[], []]);
});

test("Export ADP with names and without kinds of paid time off", () => {
  const { text } = adpFile([row({ Rate1: 1.005, Pto: 8 })], { ...how, withNames: true, hasPto: false });
  expect(text.split("\r\n")).toEqual([
    "Co Code,Batch ID,File #,Employee Name,Rate Code,Reg Hours,O/T Hours",
    "EX_,20270116,001234,Fran  Dummy  Jr,,1.01,",
    "",
  ]);
});

test("what ADP won't read is said, and the file is written all the same", () => {
  const { text, errors, warnings } = adpFile(
    [row({ PayrollID: "7", Rate1: 1 }), row({ FName: "Kai", PayrollID: "x" }), row({ PayrollID: "0001234", Rate1: 1 })],
    { ...how, company: "LONG", nameOf: () => "Zoë", withNames: true },
  );
  expect(text.split("\r\n")[1]).toBe("LONG,20270116,7,Zoë,,1.00,,,");
  expect(errors).toEqual([
    "Company code must be two to three alpha numeric characters long. Go to Setup > Manage > Time Cards to edit.",
    "Fran Dummy: Payroll ID must be between 51 and 999999.",
    "Fran Dummy: Invalid character found (ASCII=235): ë.",
    "Kai Dummy: Payroll ID must be between 51 and 999999.",
    "Fran Dummy: Payroll ID must be less than 6 digits long.",
    "Fran Dummy: Invalid character found (ASCII=235): ë.",
  ]);
  expect(warnings).toEqual(["Kai Dummy: No clocked hours."]);
});

test("Export ADP Run: a line for each kind of pay", () => {
  const file = adpRunFile([fran], { iid: "77", interval: 1, from: "2027-01-03", to: "2027-01-16", count: 11 });
  expect(file.name).toBe("BiWeekly-01032027-01162027-0B.CSV");
  expect(file.text.split("\r\n")).toEqual([
    "##GENERIC## V1.0",
    "IID,Pay Frequency,Pay Period Start Date,Pay Period End Date,Employee ID,Earnings Code,Pay Hours,Dollars,Separate Check,Worked In Dept,Rate Code",
    "77,B,01/03/2027,01/16/2027,1234,REG,68.00,,0,,BASE",
    "77,B,01/03/2027,01/16/2027,1234,OVT,2.50,,0,,BASE",
    "77,B,01/03/2027,01/16/2027,1234,REG,2.00,,0,,RATE_2",
    "77,B,01/03/2027,01/16/2027,1234,VAC,8.00,,0,,BASE",
    "",
  ]);
  expect(file.errors).toEqual([]);
  expect(adpRunFile([], { iid: "", interval: 0, from: "2027-01-03", to: "2027-01-16", count: 0 }).errors).toHaveLength(
    2,
  );
});

test("whether the period is as long as its kind", () => {
  expect(fitsInterval("Weekly", "2027-01-03", "2027-01-09")).toBe(true);
  expect(fitsInterval("Monthly", "2027-02-01", "2027-02-28")).toBe(true);
  expect(fitsInterval("Monthly", "2027-02-01", "2027-03-01")).toBe(false);
  expect(fitsInterval("SemiMonthly", "2027-01-01", "2027-01-15")).toBe(true);
});

test("Export Grid has all columns, and why somebody has no hours", () => {
  const Errors = [{ Date: "2027-01-11", Kind: "NoClockOut" as const }];
  const open = row({ Errors, Total: null, Rate1: null, Note: "x" });
  const { text, name } = gridFile(
    [{ ...fran, Note: "Late\twice\r\nAgreed" }, open],
    { isDecimal: false, withSeconds: false },
    "20270112_091204",
  );
  expect(name).toBe("ODPayroll20270112_091204.TXT");
  const [head, first, second] = text.split("\r\n");
  expect(head?.split("\t")).toHaveLength(14);
  expect(first).toBe("1234\t1\tFran\tDummy\t72:30\t68:00\t2:30\t2:00\t\t\t\t8:00\t\tLatewice;  Agreed");
  expect(second).toContain(faultText(open));
});

test("the end of a file's name", () => {
  expect([0, 9, 10, 36, 1295].map(suffixOf)).toEqual(["00", "09", "0A", "10", "ZZ"]);
});
