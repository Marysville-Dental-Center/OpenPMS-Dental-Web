// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { labelsFor, referralsOf } from "./labels";

const ines = { PatNum: 912, name: "Ines Demo" };
const def = (SheetDefNum: number, SheetType: string, Description: string) => ({ SheetDefNum, SheetType, Description });
const listsWith = (SheetDefs: object[], chosen = "") =>
  ({ SheetDefs, Prefs: [{ PrefName: "LabelPatientDefaultSheetDefNum", ValueString: chosen }] }) as never;

test("without layouts of its own a practice has those of the old menu", () => {
  const all = labelsFor(ines, listsWith([]), [], []);
  expect(all.map(({ name }) => name)).toEqual([
    "FName LName, Address",
    "LName, FName, Address",
    "Name, PatNum",
    "Radiograph",
  ]);
  expect(all[3]?.fill).toEqual({ BuiltIn: "LabelPatientRadiograph", PatNum: 912 });
  expect(all[3]?.log).toEqual({ Name: "Label Patient Radiograph" });
});

test("its own ones take their place, and the one it chose for the button comes first", () => {
  const own = [def(1, "LabelPatient", "Chart"), def(2, "LabelPatient", "Mail"), def(3, "LabelCarrier", "Carrier")];
  const all = labelsFor(
    ines,
    listsWith(own, "2"),
    // Both plans of a patient may be with one carrier.
    [
      { CarrierNum: 7, CarrierName: "Invented Dental" },
      { CarrierNum: 7, CarrierName: "Invented Dental" },
    ],
    [{ key: "referral 4", ReferralNum: 8, name: "Dana Pattern, DDS", how: "Referred from" }],
  );
  expect(all.map(({ name, about }) => `${name}: ${about}`)).toEqual([
    "Mail: Ines Demo",
    "Chart: Ines Demo",
    "Invented Dental: Insurance",
    "Dana Pattern, DDS: Referred from",
  ]);
  expect(all.map(({ fill }) => fill)).toEqual([
    { SheetDefNum: 2, PatNum: 912 },
    { SheetDefNum: 1, PatNum: 912 },
    { SheetDefNum: 3, CarrierNum: 7 },
    { BuiltIn: "LabelReferral", ReferralNum: 8 },
  ]);
});

test("a referral that is gone from the list has no entry", () => {
  const list = [{ ReferralNum: 8, LName: "Pattern", FName: "Dana", MName: "", Title: "DDS" }] as never;
  const attached = [
    { RefAttachNum: 4, ReferralNum: 8, RefType: "RefTo", ETag: "" },
    { RefAttachNum: 5, ReferralNum: 9, RefType: "RefFrom", ETag: "" },
  ] as const;
  expect(referralsOf(attached, list)).toEqual([
    { key: "referral 4", ReferralNum: 8, name: "Dana Pattern, DDS", how: "Referred to" },
  ]);
});
