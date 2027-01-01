// SPDX-License-Identifier: AGPL-3.0-or-later
// Periodic orthodontic claims that are due: made up.
import { before } from "./claims.mjs";

export function orthoAnswers(today, Refusal) {
  const due = (PatPlanNum, PatNum, LName, FName, CarrierName, MonthsTreat, back, SentCount, more = {}) => ({
    PatPlanNum,
    ETag: '"1"',
    PatNum,
    LName,
    FName,
    MiddleI: "",
    Preferred: "",
    Ordinal: 1,
    InsSubNum: PatPlanNum + 100,
    PlanNum: PatPlanNum + 200,
    CarrierName,
    OrthoAutoNextClaimDate: today,
    MonthsTreat,
    CodeNum: 9001,
    DateBanding: before(today, back),
    ProvNum: 22,
    ClinicNum: null,
    SentCount,
    DateLastSent: before(today, 31),
    FeeBilled: 150,
    HasClaim: false,
    ProcNum: null,
    ...more,
  });
  let rows = [
    due(51, 913, "Demo", "Leo", "Sample Insurance", 24, 294, 9),
    due(52, 666, "Zeta", "Mia", "Example Dental", 18, 210, 6),
    due(53, 668, "Omega", "Tim", "Pattern Mutual", 24, 345, 11, { OrthoAutoNextClaimDate: before(today, 3) }),
    due(54, 1202, "Trial", "Nora", "Pattern Mutual", 20, 138, 4),
    due(55, 655, "Test", "Ben", "Sample Insurance", 24, 90, 2, { ProcNum: 7055 }),
    due(56, 669, "Sketch", "Rita", "Example Dental", 12, 234, 7, { ProvNum: null }),
  ];
  const found = (PatPlanNum) => rows.find((one) => one.PatPlanNum === PatPlanNum);
  return Object.entries({
    "GET /patplans/OrthoDue": ({ query }) => {
      const wanted = query.getAll("PatPlanNums").flatMap((one) => one.split(",").map(Number));
      const Items = rows.filter(({ PatPlanNum }) => wanted.length === 0 || wanted.includes(PatPlanNum));
      return {
        Items,
        Count: Items.length,
        Next: null,
        Covers: { PatNums: Items.map(({ PatNum }) => PatNum) },
        ServerDateTime: `${today}T09:08:00-08:00`,
      };
    },
    "POST /procedurelogs/Batch": ({ body }) => ({ Items: [{ ProcNum: 7000 + body.PatNum }], Warnings: [] }),
    "POST /claims/FromProcedures": ({ body }) => {
      // So that one sees what the page says of a claim that is refused.
      if (found(body.PatPlanNum)?.PatNum === 668)
        throw new Refusal(422, "claim_not_made", "No claim was made", {
          detail: "The plan is set not to bill insurance for this procedure.",
        });
      rows = rows.filter(({ PatPlanNum }) => PatPlanNum !== body.PatPlanNum);
      return { Claims: [{ ClaimNum: 8800 + body.PatPlanNum, PatNum: body.PatNum }], Messages: [] };
    },
    "POST /procedurelogs/{}/CancelNew": () => undefined,
  });
}
