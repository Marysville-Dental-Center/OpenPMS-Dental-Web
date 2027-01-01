// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { fillOf, forKiosk, layoutsToAdd, newSheetAddress } from "./layouts";

type Given = Parameters<typeof layoutsToAdd>[0];
const given = ({
  consents = "0",
  defs = [],
  fields = [],
}: {
  consents?: string;
  defs?: unknown[];
  fields?: unknown[];
}) =>
  ({
    Prefs: [{ PrefNum: 1, PrefName: "PatientFormsShowConsent", ValueString: consents }],
    SheetDefs: defs,
    SheetFieldDefs: fields,
  }) as unknown as Given;
const consent = { SheetDefNum: 9, Description: "Consent", SheetType: "Consent" };

test("the practice's layouts by name; of a kind without any the built-in ones; consents only where wanted", () => {
  const names = (lists: Given) => layoutsToAdd(lists).map(({ name }) => name);
  expect(names(given({}))).toEqual([
    "Dental Patient Screening Form",
    "Financial Agreement",
    "HIPAA",
    "Medical History",
    "Registration Form",
  ]);
  const own = { SheetDefNum: 8, Description: "Who we are", SheetType: "PatientForm" };
  const slip = { SheetDefNum: 7, Description: "Slip", SheetType: "LabSlip" };
  expect(names(given({ defs: [own, consent, slip] }))).toEqual(["Medical History", "Who we are"]);
  expect(names(given({ consents: "1", defs: [own, consent] }))).toEqual(["Consent", "Medical History", "Who we are"]);
});

test("what a layout asks for is given only to that layout", () => {
  const fields = [
    { SheetDefNum: 9, FieldType: "Grid", FieldName: "ProcsWithFee", FieldValue: "" },
    { SheetDefNum: 9, FieldType: "StaticText", FieldName: "", FieldValue: "On [apptDateMonthSpelled]" },
  ];
  const choice = { ProcNums: [3, 4], AptNum: 5 };
  const [asking, plain] = layoutsToAdd(given({ consents: "1", defs: [consent], fields }));
  if (!asking || !plain) throw new Error("There are several.");
  expect(fillOf(asking, 912, choice)).toEqual({ SheetDefNum: 9, PatNum: 912, ProcNums: [3, 4], AptNum: 5 });
  expect(newSheetAddress(asking, 912, choice)).toBe("/forms/0?SheetDefNum=9&PatNum=912&AptNum=5&ProcNums=3.4");
  expect(fillOf(plain, 912, choice)).toEqual({ BuiltIn: "COVID19", PatNum: 912 });
});

test("for the kiosk: no numbers, no place in the queue, and an empty signature box", () => {
  const filled = {
    Sheet: { SheetNum: 0, PatNum: 912, ShowInTerminal: 0, DateTSheetEdited: null, Description: "Consent" },
    Fields: [
      { SheetFieldNum: 0, SheetNum: 0, FieldType: "SigBox", FieldValue: "", DateTimeSig: null, UserSigned: null },
      { FieldType: "InputField", FieldName: "FName", FieldValue: "Ines" },
    ],
  } as unknown as Schemas["SheetFilled"];
  expect(forKiosk(filled)).toEqual({
    Sheet: { PatNum: 912, Description: "Consent", InternalNote: "" },
    Fields: [{ FieldType: "SigBox" }, { FieldType: "InputField", FieldName: "FName", FieldValue: "Ines" }],
    ToKiosk: true,
  });
});
