// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import {
  careWarning,
  changesOf,
  chooseSource,
  creation,
  draftOf,
  faultOf,
  procedureText,
  type Row,
  referring,
  shownRows,
  slipAddress,
} from "./referral";

const lists = listsOf({
  prefs: { ShowFeatureEhr: "1" },
  Referrals: [
    { ReferralNum: 1, IsDoctor: true },
    { ReferralNum: 2, IsDoctor: false },
  ],
  ProcedureCodes: [
    { CodeNum: 1, AbbrDesc: "Comp", TreatArea: "Surf" },
    { CodeNum: 2, AbbrDesc: "SRP", TreatArea: "Quad" },
    { CodeNum: 3, AbbrDesc: "Ex", TreatArea: "Mouth" },
    { CodeNum: 4, AbbrDesc: "Seal", TreatArea: "Sextant" },
  ],
});
const out = draftOf({ RefType: "RefTo", ReferralNum: 1, ProvNum: 91, IsTransitionOfCare: true });

test("the one who refers is the user who is a provider, else the last visit's, else the patient's own", () => {
  const visit = { LastVisitProvNum: 2, PriProv: 3 };
  expect(referring(1, visit)).toBe(1);
  expect(referring(null, visit)).toBe(2);
  expect(referring(0, { ...visit, LastVisitProvNum: null })).toBe(3);
  expect(referring(0, { LastVisitProvNum: null, PriProv: null })).toBeNull();
});

test("a doctor makes a new one a transition of care, but not one that is neither to nor from, nor one that is stored", () => {
  const blank = draftOf({ RefType: "RefFrom" });
  const [doctor, other] = [1, 2].map((ReferralNum) => ({ ReferralNum, IsDoctor: ReferralNum === 1 }));
  expect(chooseSource(blank, doctor, true).IsTransitionOfCare).toBe(true);
  expect(chooseSource(blank, other, true).IsTransitionOfCare).toBe(false);
  expect(chooseSource({ ...blank, RefType: "RefCustom" }, doctor, true).IsTransitionOfCare).toBe(false);
  expect(chooseSource(out, other, false)).toEqual({ ...out, ReferralNum: 2 });
  expect(chooseSource(out, undefined, false).ReferralNum).toBeNull();
});

test("only what was changed is sent, and only a referral out keeps who refers", () => {
  const now = { RefType: "RefTo", ReferralNum: 1, ProvNum: 91, IsTransitionOfCare: true, Note: "" } as const;
  expect(changesOf(out, now)).toEqual({});
  expect(changesOf({ ...out, RefType: "RefFrom" }, now)).toEqual({ RefType: "RefFrom", ProvNum: null });
  expect(draftOf({ ProvNum: -1, RefDate: "0001-01-01" })).toMatchObject({ ProvNum: null, RefDate: null });
});

test("a new one is for the procedure it was opened from, when it goes out", () => {
  expect(creation(out, 912, 31)).toMatchObject({ PatNum: 912, ProcNum: 31, ProvNum: 91 });
  expect(creation({ ...out, RefType: "RefFrom" }, 912, 31)).not.toHaveProperty("ProcNum");
});

test("dates that are no dates come before a source that is missing", () => {
  expect(faultOf({ ...out, ReferralNum: null }, true)).toBe("Please fix data entry errors first.");
  expect(faultOf({ ...out, ReferralNum: null }, false)).toBe("Please select a referral first");
  expect(faultOf(out, false)).toBeUndefined();
});

test("the measure's warning names what is missing, and only for a referral out of a practice that uses it", () => {
  expect(careWarning(out, lists)).toBeUndefined();
  const both = careWarning({ ...out, ProvNum: null, IsTransitionOfCare: false }, lists);
  expect(both).toContain("referring provider set");
  expect(both).toContain("transition of care");
  expect(careWarning({ ...out, ProvNum: null, RefType: "RefFrom" }, lists)).toBeUndefined();
  expect(careWarning({ ...out, ProvNum: null }, listsOf())).toBeUndefined();
});

test("a procedure is written with its tooth and surfaces, or its part of the mouth", () => {
  const text = (CodeNum: number, ToothNum: string, Surf: string) =>
    procedureText({ ProcNum: 1, CodeNum, ToothNum, Surf, ToothRange: "", UnitQty: 1, UnitQtyType: "MultProcs" }, lists);
  expect(text(1, "14", "MOD")).toBe("#14-MOD Comp");
  expect(text(2, "", "UL")).toBe("UL- SRP");
  expect(text(3, "", "")).toBe("Ex");
  expect(text(4, "", "2")).toBe("S2- Seal");
  expect(procedureText(undefined, lists)).toBe("");
});

test("from a procedure one sees its own referrals, and all when one asks", () => {
  const all = [{ ProcNum: 31 }, { ProcNum: null }] as Row[];
  expect(shownRows(all, 31, false)).toHaveLength(1);
  expect(shownRows(all, 31, true)).toHaveLength(2);
  expect(shownRows(all, undefined, false)).toHaveLength(2);
});

test("a referral slip opens on the source's own layout, or on the one that every practice has, with who refers", () => {
  const of = { PatNum: 912, ReferralNum: 8, ProvNum: 3, Slip: null };
  expect(slipAddress(of)).toBe("/forms/0?PatNum=912&BuiltIn=ReferralSlip&ReferralNum=8&ProvNum=3");
  expect(slipAddress({ ...of, ProvNum: null, Slip: 71 })).toBe("/forms/0?PatNum=912&SheetDefNum=71&ReferralNum=8");
});
