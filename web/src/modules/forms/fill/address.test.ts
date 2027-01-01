// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { wantedIn } from "./address";

test("the address says which form, by numbers", () => {
  expect(wantedIn(7, { PatNum: "912" })).toEqual({ is: "sheet", SheetNum: 7 });
  expect(wantedIn(7, { Is: "eForm" })).toEqual({ is: "eForm", EFormNum: 7 });
  expect(wantedIn(0, { PatNum: "912", SheetDefNum: "71", AptNum: "5", ProcNums: "3.4.x" })).toEqual({
    is: "new sheet",
    fill: { SheetDefNum: 71, PatNum: 912, AptNum: 5, ProcNums: [3, 4] },
  });
  expect(wantedIn(0, { PatNum: "912", SheetDefNum: "71", TreatmentPlanProcNums: "3.4" })).toEqual({
    is: "new sheet",
    fill: { SheetDefNum: 71, PatNum: 912, TreatmentPlanProcNums: [3, 4] },
  });
  expect(wantedIn(0, { PatNum: "912", BuiltIn: "HIPAA" })).toEqual({
    is: "new sheet",
    fill: { BuiltIn: "HIPAA", PatNum: 912 },
  });
  expect(wantedIn(0, { PatNum: "912", BuiltIn: "ReferralLetter", ReferralNum: "8" })).toEqual({
    is: "new sheet",
    fill: { BuiltIn: "ReferralLetter", PatNum: 912, ReferralNum: 8 },
  });
  expect(wantedIn(0, { PatNum: "912", BuiltIn: "ReferralSlip", ReferralNum: "8", ProvNum: "3" })).toEqual({
    is: "new sheet",
    fill: { BuiltIn: "ReferralSlip", PatNum: 912, ReferralNum: 8, ProvNum: 3 },
  });
  expect(wantedIn(0, { PatNum: "912", SheetDefNum: "71", LabCaseNum: "2", ReferralNum: "x" })).toEqual({
    is: "new sheet",
    fill: { SheetDefNum: 71, PatNum: 912, LabCaseNum: 2 },
  });
  expect(wantedIn(0, { PatNum: "912", From: "7", How: "prefill" })).toEqual({
    is: "copied sheet",
    SheetNum: 7,
    isPreFill: true,
  });
  // With the layout that somebody chose for it.
  expect(wantedIn(0, { PatNum: "912", From: "7", How: "prefill", SheetDefNum: "72" })).toEqual({
    is: "copied sheet",
    SheetNum: 7,
    isPreFill: true,
    SheetDefNum: 72,
  });
  // A text that was written elsewhere is named by a number, never in the address itself.
  expect(wantedIn(0, { PatNum: "912", BuiltIn: "ReferralLetter", Body: "3" })).toMatchObject({ body: "3" });
  expect(wantedIn(0, { PatNum: "912", BuiltIn: "ReferralLetter", Body: "Dear" })).not.toHaveProperty("body");
  expect(wantedIn(0, { PatNum: "912", From: "7", How: "copy" })).toMatchObject({ isPreFill: false });
  expect(wantedIn(0, { PatNum: "912", Is: "eForm", EFormDefNum: "81" })).toEqual({ is: "new eForm", EFormDefNum: 81 });
  for (const address of [{}, { PatNum: "912" }, { SheetDefNum: "71" }, { PatNum: "0", SheetDefNum: "71" }])
    expect(wantedIn(0, address)).toBeNull();
});
