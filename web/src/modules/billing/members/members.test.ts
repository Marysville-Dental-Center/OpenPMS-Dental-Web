// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { memberFile, otherFile } from "../made-up/members.mjs";
import { dayOf, type Member, readMembers } from "./file";
import {
  addCoverages,
  changesFor,
  countLines,
  employerFor,
  keyOf,
  newPatient,
  noCounts,
  ssnText,
  whoIs,
} from "./match";

const read = (text: string = memberFile): Member[] => {
  const found = readMembers(text);
  if ("fault" in found) throw new Error(found.fault);
  return found.members;
};
const at = (index: number, members = read()): Member => {
  const one = members[index];
  if (!one) throw new Error("not there");
  return one;
};

test("a file that is none is refused with the reason", () => {
  expect(readMembers("Name,Birthdate\nDemo,1979")).toEqual({ fault: "This file is not in X12 format." });
  expect(readMembers(otherFile)).toEqual({ fault: "This file is in X12 format, but it is not an 834 document." });
});

test("its members, with payer, relation, numbers and dates", () => {
  expect(readMembers(memberFile)).toMatchObject({ plans: 5 });
  expect(at(0)).toMatchObject({
    payer: "Sample Insurance",
    tin: "000000001",
    relation: "Self",
    subscriberId: "TEST0912",
    groupNum: "G-100",
    isReleaseInfo: true,
    person: { LName: "Demo", FName: "Ines", Birthdate: "1979-03-14", Gender: "Female", HmPhone: "5555550112" },
    coverages: [{ from: "2027-01-01", to: null, isDropped: false }],
  });
  expect(at(1).relation).toBe("Child");
  expect(at(2).coverages).toEqual([{ from: null, to: "2026-12-31", isDropped: true }]);
  // The employer's phone and address are not the member's.
  expect(at(3).employer).toMatchObject({ EmpName: "Sample Employer", Phone: "5555550100", Address: "2 Sample Street" });
  expect(at(3).person.Address).toBeUndefined();
  expect(dayOf("20270230")).toBeNull();
});

test("the characters that divide it are those of its first line", () => {
  const other = memberFile.replaceAll("*", "|").replaceAll("~", "!");
  expect(read(other)).toEqual(read());
});

test("where mail goes stands before where one lives", () => {
  const text = memberFile.replace("N4*Sampletown*WA*00000~", "N4*Sampletown*WA*00000~NM1*31*1~N3*9 Mail Street~");
  expect(at(0, read(text)).person).toMatchObject({ Address: "9 Mail Street", City: "Sampletown" });
});

test("a masked number is none, and of a number only the end shows", () => {
  expect(at(0, read(memberFile.replace("000000912", "XXX-XX-0912"))).person.SSN).toBeUndefined();
  expect(ssnText(at(0))).toBe("•••-••-0912");
});

test("who it is, by name and birth date, unless somebody chose", () => {
  const ines = at(0);
  const matches = new Map([["demo|ines|1979-03-14", [912]]]);
  expect(keyOf(ines)).toBe("demo|ines|1979-03-14");
  expect(whoIs(ines, matches, new Map())).toEqual({ is: "one", PatNum: 912 });
  expect(whoIs(ines, new Map([["demo|ines|1979-03-14", [912, 7]]]), new Map())).toEqual({ is: "several" });
  expect(whoIs(ines, new Map(), new Map())).toEqual({ is: "nobody" });
  expect(whoIs(ines, new Map(), new Map([[1, 5]]))).toEqual({ is: "one", PatNum: 5 });
  expect(keyOf({ person: { ...ines.person, Birthdate: null } })).toBeNull();
});

test("what the file doesn't say stays as it is", () => {
  const stored = {
    LName: "Demo",
    FName: "Ines",
    MiddleI: "",
    Birthdate: "1979-03-14",
    Gender: "Female" as const,
    SSN: "•••-••-0912",
    Email: "ines@example.com",
    HmPhone: "5555550112",
    Address: "1 Sample Street",
    Address2: "",
    City: "Sampletown",
    State: "WA",
    Zip: "00000",
    WkPhone: "5555550199",
    StudentStatus: "N",
    Position: "Married" as const,
  };
  expect(changesFor(at(0), { ...stored, StudentStatus: "" })).toBeNull();
  expect(changesFor(at(0), { ...stored, HmPhone: "", SSN: "" })).toEqual({ HmPhone: "5555550112", SSN: "000000912" });
  // No number and no middle name: the middle name stays.
  expect(
    changesFor(at(1), { LName: "Demo", FName: "Leo", MiddleI: "B", Birthdate: "2014-06-02", Gender: "Male" }),
  ).toBeNull();
});

test("a new patient has only what the file says", () => {
  const body = newPatient(at(1));
  expect(body).toMatchObject({ LName: "Demo", PatStatus: "Patient", Source: "Ins834", WhenEmailTaken: "LeaveOut" });
  expect(body).not.toHaveProperty("SSN");
  expect(body).not.toHaveProperty("MiddleI");
});

test("an employer is the same by name, phone and address", () => {
  const { employer } = at(3);
  if (!employer) throw new Error("not there");
  const stored = { EmployerNum: 8, EmpName: "SAMPLE EMPLOYER", Phone: "(555)555-0100", Address: "2 Sample Street" };
  expect(employerFor(employer, [stored])).toBe(8);
  expect(employerFor(employer, [{ ...stored, Address: "3 Sample Street" }])).toBeNull();
});

test("what is counted, and where the plan differs", () => {
  const one = {
    PlanNum: 1,
    InsSubNum: 1,
    PatPlanNum: 1,
    IsPlanCreated: true,
    IsInsSubCreated: true,
    IsPatPlanCreated: false,
  };
  const added = addCoverages(noCounts, {
    CarrierNum: 3,
    IsCarrierCreated: true,
    Coverages: [
      { ...one, Result: "Written", Differs: [] },
      { ...one, Result: "PlanDiffers", Differs: ["GroupNum", "EmployerNum"] },
    ],
    DroppedPatPlanNums: [5, 6],
  });
  expect(added.contradiction).toBe("group number, employer");
  expect(countLines(added.counts)).toEqual([
    { name: "Carriers created", value: "1" },
    { name: "Insurance plans created", value: "1" },
    { name: "Insurance subscriptions created", value: "1" },
    { name: "Patients dropped from insurance", value: "2" },
    { name: "Patients' insurance information updated", value: "1" },
  ]);
});
