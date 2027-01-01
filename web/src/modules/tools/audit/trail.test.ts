// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { filterFault, filterIn, type Line, permissionChoices, queryOf, recordOf, textInList, userText } from "./trail";

const line = (more: Partial<Line>): Line => ({
  SecurityLogNum: 1,
  LogDateTime: null,
  PermType: "Setup",
  LogText: "",
  UserNum: null,
  UserName: null,
  PatNum: null,
  PatientName: null,
  CompName: "",
  FKey: 0,
  LogSource: "None",
  DateTPrevious: null,
  DateService: null,
  ...more,
});

test("without anything in the address it begins as the window: the last ten days, all, as many as the practice wants", () => {
  const filter = filterIn({}, "2026-12-31", 500);
  expect(filter).toMatchObject({ from: "2026-12-21", to: "2026-12-31", rows: 500 });
  expect(queryOf(filter)).toEqual({ DateFrom: "2026-12-21", DateTo: "2026-12-31" });
});

test("what the address says, and nothing that makes no sense", () => {
  const address = {
    from: "2026-01-01",
    to: "2026-02-30",
    permission: "PatientMerge",
    user: "0",
    patient: "912",
    source: "Nowhere",
    editedFrom: "2025-12-01",
    rows: "100000",
  };
  const filter = filterIn(address, "2026-12-31", 500);
  expect(filter.rows).toBe(500);
  expect(queryOf(filter)).toEqual({
    DateFrom: "2026-01-01",
    DateTo: "2026-12-31",
    DatePreviousFrom: "2025-12-01",
    PatNum: 912,
    PermType: "PatientMerge",
    UserNum: 0,
  });
  expect(filterFault(filterIn({ from: "2027-01-02" }, "2026-12-31", 500))).toBe("This is before the From Date.");
});

test("the permissions are those under which something is entered, each once, in words", () => {
  const words = permissionChoices.map(({ text }) => text);
  expect(new Set(words).size).toBe(words.length);
  expect(words).toContain("Chart Module Viewed");
  const values = permissionChoices.map(({ value }) => value);
  expect(values).toEqual(expect.arrayContaining(["AppointmentEdit", "PatientMerge", "PatientSelected"]));
  for (const never of ["AppointmentsModule", "TextMessageView", "Zoom"]) expect(values).not.toContain(never);
});

test("who did it: a name, a number for one who is gone, nobody", () => {
  expect(userText(line({ UserNum: 1, UserName: "pfront" }))).toBe("pfront");
  expect(userText(line({ UserNum: 77 }))).toBe("Unknown (77)");
  expect(userText(line({}))).toBe("");
});

test("only a query is cut in the list", () => {
  const LogText = "x".repeat(300);
  expect(textInList(line({ PermType: "UserQuery", LogText }))).toHaveLength(200);
  expect(textInList(line({ LogText }))).toBe(LogText);
});

test("the record behind a line, only where its number is surely known", () => {
  expect(recordOf(line({ PermType: "AppointmentMove", PatNum: 912, FKey: 5 }))).toEqual({
    Kind: "Appointment",
    PatNum: 912,
    Key: 5,
  });
  expect(recordOf(line({ PermType: "ProcFeeEdit", FKey: 3 }))).toEqual({ Kind: "ProcedureCode", Key: 3 });
  for (const none of [
    { PermType: "AppointmentMove", PatNum: 912 },
    { PermType: "ImageEdit", PatNum: 912, FKey: 5 },
  ])
    expect(recordOf(line(none))).toBeNull();
});
