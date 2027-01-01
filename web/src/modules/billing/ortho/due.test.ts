// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import * as rules from "./due";

const due = (PatPlanNum: number, more: Partial<rules.Due> = {}): rules.Due => ({
  PatPlanNum,
  ETag: "",
  PatNum: 913,
  LName: "Demo",
  FName: "Leo",
  MiddleI: "",
  Preferred: "",
  Ordinal: 1,
  InsSubNum: 62,
  PlanNum: 61,
  CarrierName: "Sample Insurance",
  OrthoAutoNextClaimDate: "2026-12-31",
  MonthsTreat: 24,
  CodeNum: 9001,
  DateBanding: "2026-03-12",
  ProvNum: 21,
  ClinicNum: null,
  SentCount: 9,
  DateLastSent: "2026-11-30",
  FeeBilled: 120,
  HasClaim: false,
  ProcNum: null,
  ...more,
});

test("what remains of the treatment is counted in months and days", () => {
  expect(rules.remainingText(due(1), "2026-12-31")).toBe("14 months, 12 days");
  expect(rules.remainingText(due(1, { DateBanding: null }), "2026-12-31")).toBe("");
  expect(rules.span("2026-01-31", "2026-02-28")).toEqual({ months: 1, days: 0 });
  expect(rules.span("2026-03-01", "2026-02-27")).toEqual({ months: 0, days: 2 });
  expect(rules.span("2026-05-05", "2026-05-05")).toEqual({ months: 0, days: 0 });
});

test("the procedure has nothing but its code, day, provider and clinic, and the claim names the coverage", () => {
  expect(rules.procedureBody(due(1)).Entries).toEqual([
    { CodeNum: 9001, ProcStatus: "C", ProcDate: "2026-12-31", ProvNum: 21, ClinicNum: null },
  ]);
  expect(rules.claimBody(due(51, { Ordinal: 2, MonthsTreat: 300 }), 7)).toMatchObject({
    ProcNums: [7],
    ClaimType: "S",
    Source: "OrthoAuto",
    PatPlanNum: 51,
    OrthoMonthsTreat: 255,
  });
  expect(rules.claimKey(7, 51)).toBe("opms-orthoauto7-51");
});

test("only a refusal says that there is surely no claim", () => {
  const error = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);
  expect(rules.isSurelyNotMade(error(422, "claim_not_made"))).toBe(true);
  expect(rules.isSurelyNotMade(error(409, "question"))).toBe(true);
  expect(rules.isSurelyNotMade(error(409, "save_in_doubt"))).toBe(false);
  expect(rules.isSurelyNotMade(error(409, "idempotency_in_progress"))).toBe(false);
  expect(rules.isSurelyNotMade(error(503, "unavailable"))).toBe(false);
  expect(rules.isSurelyNotMade(new TypeError("no answer"))).toBe(false);
});

test("the end says what was made, and for each other one why not", () => {
  const lines = rules.resultLines([
    { due: due(1), outcome: { is: "made" } },
    { due: due(2), outcome: { is: "hidden", code: "EX008" } },
    { due: due(3), outcome: { is: "deleted" } },
    { due: due(4, { LName: "Omega", FName: "Tim" }), outcome: { is: "refused", why: "No claim was made." } },
    { due: due(5), outcome: { is: "unknown", why: "No answer." } },
  ]);
  expect(lines[0]).toBe("1 claim generated, 4 not.");
  expect(lines).toContain("These procedures are in a hidden category: EX008.");
  expect(lines).toContain("Omega, Tim: No claim was made.");
  expect(lines.join(" ")).toMatch(/nothing is made twice. Demo, Leo: No answer./);
});
