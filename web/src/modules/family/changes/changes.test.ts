// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import { listsOf } from "../testing";
import {
  clinicsOf,
  familyName,
  headsAnother,
  inUseText,
  joinedOf,
  joinFault,
  moveFacts,
  moveFault,
  specialtiesFor,
  syncedOf,
  usedBy,
} from "./changes";

const own = { Guarantor: 1, SuperFamily: 1 };

test("nobody moves into the family that they are in, and a family joins a super family only once", () => {
  expect(moveFault(own, { Guarantor: 1 })).toContain("already");
  expect(moveFault(own, { Guarantor: 2 })).toBeUndefined();
  expect(moveFault(own, undefined)).toBeUndefined();
  expect(joinFault(own, { Guarantor: 2, SuperFamily: 1 })).toContain("already part");
  expect(joinFault(own, { Guarantor: 2, SuperFamily: null })).toBeUndefined();
});

test("it matters whether the family heads another super family with more than itself", () => {
  const guarantors = [2, 3].map((PatNum) => ({
    PatNum,
    LName: "",
    FName: "",
    PatStatus: "Patient" as const,
    Guarantor: PatNum,
  }));
  expect(headsAnother({ Guarantor: 2, SuperFamily: 2, SuperFamilyGuarantors: guarantors })).toBe(true);
  expect(headsAnother({ Guarantor: 2, SuperFamily: 2, SuperFamilyGuarantors: guarantors.slice(1) })).toBe(false);
  expect(headsAnother({ Guarantor: 3, SuperFamily: 2, SuperFamilyGuarantors: guarantors })).toBe(false);
});

test("a move says what becomes of notes and super family", () => {
  const value = (isGuarantor: boolean, way: "existing" | "new", name: string) =>
    moveFacts(isGuarantor, way).find((one) => one.name === name)?.value;
  expect(value(false, "existing", "Financial notes")).toBe("are not transferred");
  expect(value(true, "existing", "Financial notes")).toContain("combined");
  expect(value(false, "new", "Super family")).toBe("stays as it is");
});

test("what has to be deleted first is listed; eForms and images with their number", () => {
  const Kinds = [
    { Kind: "Appointments", Count: 4 },
    { Kind: "Images", Count: 3 },
  ];
  const error = new ApiError({ type: "", title: "In use", status: 409, code: "in_use", Kinds }, null);
  expect(inUseText(error)).toMatch(/following data: Appointments, Images: 3$/);
  const references = [{ kind: "Claim", num: 456, text: "claim #456", name: "the claim of 9/5/2026" } as const];
  const other = {
    type: "",
    title: "In use",
    status: 409,
    code: "in_use",
    detail: "A payment on claim #456",
    references,
  };
  expect(inUseText(new ApiError(other, null))).toMatch(/following data: A payment on the claim of 9\/5\/2026$/);
});

const clinics = [1, 2, 3].map((ClinicNum) => ({ ClinicNum, ItemOrder: 3 - ClinicNum, IsHidden: false })) as never;

test("who is restricted sees only their own clinics", () => {
  const mine = [{ UserNum: 7, ClinicNum: 2 }] as never;
  const numbers = (ClinicIsRestricted: boolean) =>
    clinicsOf({ UserNum: 7, ClinicIsRestricted }, clinics, mine).map((one) => one.ClinicNum);
  expect(numbers(true)).toEqual([2]);
  expect(numbers(false)).toEqual([3, 2, 1]);
});

const defs = [
  { DefNum: 11, Category: "ClinicSpecialty", ItemName: "General", ItemOrder: 1, IsHidden: false },
  { DefNum: 12, Category: "ClinicSpecialty", ItemName: "Ortho", ItemOrder: 0, IsHidden: false },
  { DefNum: 13, Category: "ClinicSpecialty", ItemName: "Old", ItemOrder: 2, IsHidden: true },
  { DefNum: 14, Category: "BillingTypes", ItemName: "Standard", ItemOrder: 0, IsHidden: false },
] as never;
const links = [
  { DefNum: 11, FKey: 1, LinkType: "ClinicSpecialty" },
  { DefNum: 12, FKey: 2, LinkType: "ClinicSpecialty" },
  { DefNum: 12, FKey: 3, LinkType: "Patient" },
] as never;

test("without clinics a clone may be any specialty that no other clone has, or none", () => {
  const names = specialtiesFor([12, null], defs, links, null).map((one) => one.name);
  expect(names).toEqual(["Unspecified", "General"]);
});

test("with clinics a specialty is where a clinic has it, and a clinic that is left without one is unspecified", () => {
  expect(specialtiesFor([], defs, links, clinics)).toEqual([
    { DefNum: 0, name: "Unspecified", ClinicNums: [0, 3] },
    { DefNum: 12, name: "Ortho", ClinicNums: [2] },
    { DefNum: 11, name: "General", ClinicNums: [1] },
  ]);
  // One that a clone has is gone, and its clinic counts as one without.
  expect(specialtiesFor([12], defs, links, clinics)).toEqual([
    { DefNum: 0, name: "Unspecified", ClinicNums: [0, 2, 3] },
    { DefNum: 11, name: "General", ClinicNums: [1] },
  ]);
});

test("the original's own specialty isn't used up", () => {
  const clone = { LName: "", FName: "", MiddleI: "", Preferred: "", PatStatus: "Patient" as const, ClinicNum: null };
  expect(
    usedBy([
      { PatNum: 1, ...clone, Specialty: 11 },
      { PatNum: 2, ...clone, Specialty: 12 },
    ]),
  ).toEqual([12]);
  expect(usedBy(undefined)).toEqual([]);
});

test("what synchronizing did is said with the words of the practice, and only of charts that were changed", () => {
  const lists = listsOf({ Defs: [{ DefNum: 14, ItemName: "Standard" }] });
  const Patients = [
    {
      PatNum: 2,
      Changes: [
        { Field: "BillingType", Was: null, Now: 14 },
        { Field: "HmPhone", Was: "(503)555-0100", Now: "" },
      ],
    },
    { PatNum: 3, Changes: [], Coverage: { Changed: false, Lines: [], Kept: [] } },
    { PatNum: 4, Changes: [], Coverage: { Changed: true, Lines: ["Coverage added"], Kept: [9] } },
  ];
  expect(syncedOf({ Patients }, lists)).toEqual([
    { PatNum: 2, lines: ["Billing Type: none changed to Standard", "Home Phone: (503)555-0100 changed to none"] },
    { PatNum: 4, lines: ["Coverage added", "Insurance with a claim dated today was left as it is."] },
  ]);
});

test("a family has the name of its guarantor", () => {
  expect(familyName({ Guarantor: 1, Members: [{ PatNum: 2 }, { PatNum: 1, FName: "Jay", LName: "Demo" }] })).toBe(
    "the family of Jay Demo",
  );
});

test("with a whole super family each of its families came along, else the chosen one", () => {
  const Members = [{ PatNum: 1, FName: "Eve", LName: "Example" }];
  const SuperFamilyGuarantors = [...Members, { PatNum: 7, FName: "Dan", LName: "Pattern" }];
  const family = { Guarantor: 1, Members, SuperFamilyGuarantors } as never;
  expect(joinedOf(family, "MoveAll").map((one) => one.Guarantor)).toEqual([1, 7]);
  expect(joinedOf(family, "Disband")).toEqual([{ Guarantor: 1, name: "Eve Example" }]);
});
