// SPDX-License-Identifier: AGPL-3.0-or-later
// What a preview doesn't show, though the paper has it.
import { expect, test } from "vitest";
import { coveredSheet, coveredValues } from "./covered";

test("birth dates and Social Security numbers of a letter's values", () => {
  const values = new Map([
    ["birthdate", "4/3/1984"],
    ["ssn", "000-00-1234"],
    ["refssn", "000001234"],
    ["datefirstvisit", "1/2/2020"],
    ["age", "42"],
  ]);
  expect([...coveredValues(values).values()]).toEqual(["x/x/xxxx", "xxx-xx-xxxx", "xxxxxxxxx", "1/2/2020", "42"]);
});

test("those on a label, also in a text of the practice's own", () => {
  const sheet = {
    Fields: [
      { FieldType: "OutputText", FieldName: "birthdate", FieldValue: "BD: 04/03/1984" },
      { FieldType: "OutputText", FieldName: "dateTime.Today", FieldValue: "12/31/2026" },
      { FieldType: "StaticText", FieldName: "", FieldValue: "Born 4/3/1984, 12 Example Street" },
    ],
  } as never;
  const shown = (texts: string[]) =>
    coveredSheet(sheet as { Fields: never[] }, texts).Fields.map(({ FieldValue }) => FieldValue);
  expect(shown(["Born [birthdate], [address]"])).toEqual([
    "BD: xx/xx/xxxx",
    "12/31/2026",
    "Born x/x/xxxx, 12 Example Street",
  ]);
  // Without such a word a date in a text is another one.
  expect(shown(["Born to be [nameFL]"])[2]).toBe("Born 4/3/1984, 12 Example Street");
});
