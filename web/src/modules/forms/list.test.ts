// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  addressOf,
  awaitsImport,
  type FormRow,
  hasKioskForms,
  keyOf,
  readView,
  shownOf,
  statusOf,
  viewText,
  whyNoCopy,
  whyNoImport,
} from "./list";

const row = (more: Partial<FormRow>): FormRow =>
  ({
    DateTime: "2026-12-31T09:00:00-08:00",
    Description: "",
    DateTEdited: "2026-12-31T09:00:00-08:00",
    ...more,
  }) as FormRow;
const sheet = (more: Partial<FormRow> = {}) => row({ SheetNum: 5, SheetType: "PatientForm", ...more });
const eForm = (more: Partial<FormRow> = {}) => row({ EFormNum: 5, Status: "None", ...more });

test("the three kinds number their records by themselves and lead to their own pages", () => {
  const rows = [sheet(), eForm(), row({ DocNum: 5 })];
  expect(new Set(rows.map(keyOf)).size).toBe(3);
  expect(rows.map((one) => addressOf(one, 912))).toEqual([
    "/forms/5?PatNum=912",
    "/forms/5?Is=eForm&PatNum=912",
    "/patients/912/images?document=5",
  ]);
});

test("the status, and what awaits import", () => {
  const said = (one: FormRow) => {
    const status = statusOf(one);
    return status && [status.text, status.kind];
  };
  expect(said(sheet())).toBeNull();
  expect(said(row({ DocNum: 5 }))).toBeNull();
  expect(said(sheet({ ShowInTerminal: 2, IsWebForm: true }))).toEqual(["Kiosk, Submitted online", "accent"]);
  expect(said(sheet({ IsWebForm: true }))).toEqual(["Submitted online", "attention"]);
  expect(said(sheet({ IsWebForm: true, IsImported: true }))).toEqual(["Submitted online, Imported", "good"]);
  expect(said(eForm())).toEqual(["None", "plain"]);
  expect(said(eForm({ Status: "ShowInEClipboard" }))).toEqual(["Waiting for patient", "accent"]);
  expect(said(eForm({ Status: "Filled" }))).toEqual(["Filled", "attention"]);
  const unfinished = eForm({ Status: "Filled", IsUnfinished: true });
  expect(said(unfinished)).toEqual(["Being filled", "accent"]);
  expect([awaitsImport(unfinished), whyNoImport(unfinished)]).toEqual([false, "It is still being filled."]);

  expect(awaitsImport(sheet({ DateTimeSubmitted: "2026-12-30T09:00:00-08:00" }))).toBe(true);
  expect(awaitsImport(sheet({ SheetType: "Consent", IsWebForm: true }))).toBe(false);
  expect(awaitsImport(sheet({ ShowInTerminal: 1, IsWebForm: true }))).toBe(false);
  expect(whyNoImport(sheet())).toBeUndefined();
  expect(whyNoImport(sheet({ SheetType: "Consent" }))).toBeTruthy();
  expect(whyNoImport(row({ DocNum: 5 }))).toBeTruthy();
  expect([sheet(), eForm(), row({ DocNum: 5 })].map((one) => Boolean(whyNoCopy(one)))).toEqual([false, true, true]);
  expect([hasKioskForms([sheet()]), hasKioskForms([sheet(), sheet({ ShowInTerminal: 1 })])]).toEqual([false, true]);
});

test("the filter and the order, and how both are kept for a person", () => {
  const rows = [
    sheet({ SheetNum: 1, Description: "b", DateTime: "2026-01-01T09:00:00-08:00" }),
    eForm({ EFormNum: 2, Description: "A", DateTime: "2026-01-02T09:00:00-08:00" }),
    row({ DocNum: 3, Description: "a", DateTime: "2026-01-03T09:00:00-08:00" }),
  ];
  const keys = (view: Parameters<typeof shownOf>[1]) => shownOf(rows, view).map(keyOf);
  expect(keys({ show: "Both", sort: "Date and Time" })).toEqual(["document 3", "eform 2", "sheet 1"]);
  expect(keys({ show: "Both", sort: "Description, Date and Time" })).toEqual(["document 3", "eform 2", "sheet 1"]);
  expect(keys({ show: "Sheets", sort: "Date and Time" })).toEqual(["document 3", "sheet 1"]);
  expect(keys({ show: "eForms", sort: "Date and Time" })).toEqual(["eform 2"]);
  const view = { show: "eForms", sort: "Description, Date and Time" } as const;
  expect(readView(viewText(view))).toEqual(view);
  for (const nothing of [undefined, "", "Show=9;Sort=x"])
    expect(readView(nothing)).toEqual({ show: "Both", sort: "Date and Time" });
});
