// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a text that has no room: the cases that the page and the web server have in common.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { SheetField } from "./drawing";
import type { Whole } from "./measure";
import { drugsOf, type Person, roomsOf, shorterOf, usedRooms, wholeOf } from "./whole";

const folder = "../crates/web-server/src/papers/filled";
const cases: readonly {
  kind: string;
  drug?: string;
  person?: Person;
  isToSign?: boolean;
  field: SheetField;
  whole: Whole;
}[] = JSON.parse(readFileSync(`${folder}/whole.json`, "utf8"));

test.each(cases)("as the web server: $whole.name on $kind", ({ kind, field, whole, ...about }) => {
  expect(wholeOf(field, kind, about)).toEqual(whole);
});

const tried: readonly { kind: string; field: SheetField; person: Person; tried: readonly string[] }[] = JSON.parse(
  readFileSync(`${folder}/shorter.json`, "utf8"),
);
test.each(tried)("what gives way on $kind: $field.FieldValue, of $person.FName $person.LName", (one) => {
  expect(shorterOf(one.field, one.person, one.kind)).toEqual(one.tried);
});

test("of several prescriptions on a sheet each text has its drug", () => {
  const one = (FieldName: string, FieldValue = ""): SheetField => ({ FieldType: "OutputText", FieldName, FieldValue });
  const fields = [one("Sig"), one("Drug", "Madeupcillin"), one("Sig2"), one("Drug2", " Inventolol "), one("Sig3")];
  expect(drugsOf(fields, "RxMulti")).toEqual(["Madeupcillin", "Madeupcillin", "Inventolol", "Inventolol", undefined]);
  expect(drugsOf(fields, "Rx").every((drug) => drug === undefined)).toBe(true);
});

test("what belongs to a prescription is found as the web server finds it", () => {
  type Row = [NonNullable<SheetField["FieldType"]>, string, number, number, number, number, number];
  const rows: readonly Row[] = JSON.parse(readFileSync(`${folder}/rooms.json`, "utf8"));
  const fields = rows.map(
    ([FieldType, FieldName, XPos, YPos, Width, Height]): SheetField => ({
      FieldType,
      FieldName,
      XPos,
      YPos,
      Width,
      Height,
    }),
  );
  expect(roomsOf(fields, "RxMulti")).toEqual(rows.map((row) => row[6]));
  const drug = (FieldName: string, FieldValue: string): SheetField => ({
    FieldType: "OutputText",
    FieldName,
    FieldValue,
  });
  // A drug in the first place, the word in the second. In the others there is nothing, and no line to sign on.
  const all = [drug("Drug", "Made-up 5 mg"), drug("Drug2", "VOID"), drug("Drug3", " "), ...fields];
  expect([...usedRooms(all, [0, 1, 2, ...roomsOf(fields, "RxMulti")])]).toEqual([0, 1]);
  expect(roomsOf(fields, "Rx")).toEqual(rows.map(() => 0));
  expect(roomsOf(fields, "RxInstruction")).toEqual([]);
});
