// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { Lists } from "../lists";
import { claimFacts, generalFacts, miscFacts, noPaymentText, notFinalized, trackedRows } from "./claim-facts";
import { dataOf, row } from "./testing";

const lists = new Lists({
  Prefs: [{ PrefName: "EasyNoClinics", ValueString: "1" }],
  Carriers: [{ CarrierNum: 1, CarrierName: "Sample Insurance" }],
  ClaimForms: [{ ClaimFormNum: 3, Description: "Sample form" }],
  Providers: [{ ProvNum: 91, Abbr: "EXAM" }],
  ProcedureCodes: [],
  Defs: [{ DefNum: 5, Category: "ClaimCustomTracking", ItemName: "Called the insurance", ItemOrder: 1 }],
} as never);
const valuesOf = (facts: readonly { name: string; value: string }[]) =>
  Object.fromEntries(facts.map(({ name, value }) => [name, value]));

test("who pays, for whom, and by whom", () => {
  const data = dataOf({
    claim: { PatRelat: "Spouse", ClaimForm: 3, ProvBill: 91, ProvTreat: 91 },
    InsPlans: [{ PlanNum: 61, PlanType: "", CarrierNum: 1, GroupName: "Sample PPO" }],
    InsSubs: [{ InsSubNum: 71, Subscriber: 911 }],
    People: [{ PatNum: 911, LName: "Demo", FName: "Jay", MiddleI: "", Preferred: "" }],
  });
  expect(valuesOf(claimFacts(data, lists))).toMatchObject({
    "Insurance Plan": "Sample Insurance, Sample PPO",
    Relationship: "Spouse of Jay Demo",
    "Claim Type": "Primary",
    ClaimForm: "Sample form",
    "Other Coverage": "None",
    "Billing Provider": "EXAM",
  });
  expect(valuesOf(claimFacts(data, lists))).not.toHaveProperty("Clinic");
  expect(valuesOf(claimFacts({ ...data, IsPlanGone: true }, lists))["Insurance Plan"]).toBe("The plan is gone");
});

test("what goes along, in words", () => {
  const data = dataOf({
    claim: { PlaceService: "PatientsHome", AccidentRelated: "A", IsProsthesis: "R", IsOrtho: true },
  });
  expect(valuesOf(generalFacts(data, lists))).toMatchObject({
    "Place of Service": "Patient's Home",
    "Accident Related": "Auto",
    // There is none on this claim, whatever its own box says.
    "Crown, Bridge, or Denture": "No",
    "Is For Ortho": "Yes",
  });
  expect(valuesOf(generalFacts(dataOf(), lists))).toMatchObject({
    "Accident Related": "No",
    "Crown, Bridge, or Denture": "No",
  });
  // Until one is stored, the one that the API has ready.
  expect(valuesOf(miscFacts(dataOf()))["Claim Identifier (CLM01)"]).toBe("1/14");
});

test("what was noted, the oldest first", () => {
  const line = (ClaimTrackingNum: number, DateTimeEntry: string, more = {}) => ({
    ClaimTrackingNum,
    DateTimeEntry,
    UserNum: 1,
    ...more,
  });
  const data = dataOf({
    Trackings: [
      line(2, "2026-12-29T10:20:00-08:00", { TrackingDefNum: 5, Note: "Answer in January" }),
      line(1, "2026-12-16T15:18:00-08:00"),
    ],
  });
  const rows = trackedRows(data, lists, (number) => (number === 1 ? "FD" : ""));
  expect(rows.map(({ key }) => key)).toEqual([1, 2]);
  expect(rows[1]).toMatchObject({ description: "Called the insurance", note: "Answer in January", user: "FD" });
  expect(rows[1]?.when).toMatch(/2026 10:20/);
});

test("what stands where no payment is", () => {
  expect(noPaymentText(dataOf())).toMatch(/^127\.40 is expected/);
  const paid = dataOf({
    ClaimProcs: [row(1, 11, { InsPayAmt: 51.4 }), row(2, 12, { InsPayAmt: 76, ClaimPaymentNum: 8 })],
  });
  expect(notFinalized(paid)).toBe(5140);
  expect(noPaymentText(paid)).toMatch(/^51\.40 was entered and is on no insurance payment yet/);
  expect(noPaymentText(dataOf({ claim: { ClaimType: "PreAuth" } }))).toMatch(/preauthorization/);
});
