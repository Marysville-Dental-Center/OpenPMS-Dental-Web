// SPDX-License-Identifier: AGPL-3.0-or-later
// What shows and what is missing, by the cases that the page and the web server's papers have in common (crates/paper/tests/eform-cases.json).
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { openedOf } from "./draft";
import {
  choicesOf,
  faultsIn,
  hiddenIn,
  medicationsIn,
  medicationsText,
  medicationWords,
  pagesOf,
  unseenIn,
  widthsOf,
} from "./rules";

interface Case {
  name: string;
  day?: string;
  IsMinor?: boolean | null;
  IsMedicationNone?: boolean;
  Signed?: number[];
  Fields: Parameters<typeof openedOf>[0]["Fields"];
  pages: { number: number; rows: number[][] }[];
  missing: { EFormFieldNum: number; page: number; text: string }[];
  unseen: number[];
}
const { cases } = JSON.parse(readFileSync("../crates/paper/tests/eform-cases.json", "utf8")) as { cases: Case[] };

test.each(cases.map((one) => [one.name, one] as const))("%s", (_, one) => {
  const { IsMinor, Fields, Signed = [] } = one;
  const { fields, answers, isMinor } = openedOf(
    { EForm: {}, Fields, Signatures: [], IsAutoImportDue: false, ...(IsMinor !== undefined && { IsMinor }) },
    null,
  );
  const hidden = hiddenIn(fields, answers, { isMinor, day: one.day ?? "2026-12-31" });
  const pages = pagesOf(fields, hidden).map(({ number, rows }) => ({
    number,
    rows: rows.map((row) => row.map(({ EFormFieldNum }) => EFormFieldNum)),
  }));
  expect(pages).toEqual(one.pages);
  const missing = faultsIn(fields, answers, {
    hidden,
    isSigned: (key) => Signed.includes(Number(key)),
    hasNoMedication: one.IsMedicationNone ?? false,
  });
  expect(missing.map(({ key, page, text }) => ({ EFormFieldNum: Number(key), page, text }))).toEqual(one.missing);
  expect(unseenIn(fields, answers, hidden).map(({ EFormFieldNum }) => EFormFieldNum)).toEqual(one.unseen);
});

test("a list of medications, also one that is only a text, and its words", () => {
  expect(medicationsIn('[{"MedName":"A","StrengthFreq":"1 mg"},null]')).toEqual([
    { MedName: "A", StrengthFreq: "1 mg" },
  ]);
  expect(medicationsIn("A\r\nB")).toEqual([{ MedName: "A, B", StrengthFreq: "" }]);
  expect(medicationsIn("")).toEqual([]);
  const lines = [
    { MedName: "A", StrengthFreq: "" },
    { MedName: "", StrengthFreq: "2" },
  ];
  expect(medicationsText(lines)).toBe('[{"MedName":"A","StrengthFreq":""}]');
  expect(medicationWords('{"Title":"Pills","IsCol2Visible":false}')).toMatchObject({
    title: "Pills",
    hasStrength: false,
  });
  expect(medicationWords("My pills")).toMatchObject({ title: "My pills", add: "Add", hasStrength: true });
});

test("what a patient reads and what is stored are two things where the choice has a link", () => {
  const field = { DbLink: "Gender", PickListVis: "Other|Nonbinary", PickListDb: "Other|Other" };
  expect(choicesOf(field as never)).toEqual([
    { text: "Other", stored: "Other" },
    { text: "Nonbinary", stored: "Other" },
  ]);
  // Without a word of the practice's own an answer about an allergy is kept as it reads, and any other as none.
  const open = { PickListVis: "Yes|No", PickListDb: "|" };
  const stored = (DbLink: string) => choicesOf({ ...open, DbLink } as never).map((one) => one.stored);
  expect([stored("allergy:Made-up latex"), stored("Gender")]).toEqual([
    ["Yes", "No"],
    ["", ""],
  ]);
});

test("a field has its part of the whole row, whatever shows of it", () => {
  const field = (EFormFieldNum: number, more: object) => ({ EFormFieldNum, FieldType: "TextField" as const, ...more });
  const beside = { IsHorizStacking: true };
  const part = (Width: number) => ({ IsWidthPercentage: true, Width });
  const { fields } = openedOf(
    {
      EForm: {},
      Fields: [
        field(1, { ...part(50), MinWidth: 115 }),
        field(2, { ...part(30), ...beside }),
        field(3, part(150)),
        field(4, { ...part(50), ...beside }),
        field(5, { Width: 230 }),
        field(6, beside),
        field(7, {}),
      ],
      Signatures: [],
      IsAutoImportDue: false,
    },
    null,
  );
  // Nothing about what is hidden goes into it, so nothing of it changes while somebody fills.
  expect(Object.fromEntries(widthsOf(fields))).toEqual({
    1: { part: 0.5, least: 10 },
    2: { part: 0.3, least: 0 },
    // More than all of the row is made to fit.
    3: { part: 0.75, least: 0 },
    4: { part: 0.25, least: 0 },
    5: { letters: 20 },
    6: { letters: 100 / 11.5 },
    7: { part: 1, least: 0 },
  });
});
