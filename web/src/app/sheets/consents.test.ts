// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { consentEntry, consentForms } from "./consents";

test("the practice's consent forms by name; without any, the one that every practice has", () => {
  const layout = (SheetDefNum: number, SheetType: "Consent" | "ExamSheet", Description: string) => ({
    SheetDefNum,
    SheetType,
    Description,
  });
  expect(consentForms([layout(1, "Consent", "b"), layout(2, "ExamSheet", "x"), layout(3, "Consent", "A")])).toEqual([
    { SheetDefNum: 3, name: "A" },
    { SheetDefNum: 1, name: "b" },
  ]);
  const usual = consentForms([layout(2, "ExamSheet", "x")]);
  expect(usual).toEqual([{ SheetDefNum: null, name: "Extraction Consent" }]);
  const opened: (number | null)[] = [];
  const one = consentEntry(usual, (number) => opened.push(number));
  if ("onSelect" in one) one.onSelect();
  expect(one).toMatchObject({ text: "Consent", note: "Extraction Consent" });
  expect(opened).toEqual([null]);
  const several = consentEntry(consentForms([layout(1, "Consent", "b"), layout(3, "Consent", "A")]), () => {});
  expect(several).toMatchObject({ text: "Consent", entries: [{ text: "A" }, { text: "b" }] });
});
