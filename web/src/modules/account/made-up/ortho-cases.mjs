// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for ortho cases: they open, and are made, changed, closed and deleted. All of it is invented.
import { pass } from "../../../../dev/world.mjs";

const day = (months) => {
  const at = new Date();
  at.setUTCMonth(at.getUTCMonth() + months);
  return at.toISOString().slice(0, 10);
};
/** `casesOf`: those in a patient's account. */
export function orthoCaseAnswers({ casesOf, all, codes, refuse }) {
  let last = 2950;
  const versions = new Map();
  const tagOf = (number) => `"case ${versions.get(number) ?? 1}"`;
  const stored = (number) => {
    const one = all()
      .flat()
      .find(({ OrthoCaseNum }) => OrthoCaseNum === Number(number));
    if (!one) throw refuse(404, "not_found", "The case has been deleted.");
    return one;
  };
  const isSeen = ({ request }, number) => {
    if (request.headers["if-match"] !== tagOf(Number(number)))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };
  const facts = new Map();
  const factsOf = (one) =>
    facts.get(one.OrthoCaseNum) ?? {
      OrthoCase: {
        Fee: 4800,
        FeeInsPrimary: 1500,
        FeeInsSecondary: 0,
        FeePat: 3300,
        BandingDate: one.Procedures[0]?.ProcDate ?? one.BandingDate,
        DebondDateExpected: day(14),
      },
      Schedule: {
        BandingAmount: one.IsTransfer ? 0 : 1200,
        DebondAmount: 480,
        VisitAmount: one.IsTransfer ? 180 : 130,
      },
      PayPlanNum: null,
    };
  const answerOf = (one) => {
    const { OrthoCase, Schedule, PayPlanNum } = factsOf(one);
    const { OrthoCaseNum, IsActive, IsTransfer } = one;
    return {
      PatNum: 950,
      OrthoCase: { OrthoCaseNum, PatNum: 950, ...OrthoCase, DebondDate: null, IsActive, IsTransfer },
      RowETag: tagOf(OrthoCaseNum),
      Schedule,
      Procedures: one.Procedures.map((done) => ({
        OrthoProcLinkNum: done.ProcNum,
        CodeNum: codes.find(({ ProcCode }) => ProcCode === "EX010")?.CodeNum ?? 0,
        Fee: done.ProcLinkType === "Banding" ? 1200 : 130,
        ...done,
      })),
      PayPlanNum,
      PayPlan: null,
      HasSecondaryInsurance: true,
      Covers: { PatNums: [950] },
    };
  };
  return [
    [/^GET \/api\/v1\/orthocases\/(\d+)\/Edit$/, (_, __, number) => answerOf(stored(number))],
    [
      /^GET \/api\/v1\/procedurelogs$/,
      (_, query) => {
        if (query.get("ProcStatus") !== "TP" || Number(query.get("PatNum")) < 950) return pass;
        const CodeNum = codes.find(({ ProcCode }) => ProcCode === "EX010")?.CodeNum;
        const Items = [{ ProcNum: 2990, PatNum: 950, CodeNum, ProcStatus: "TP", ProcFee: 1200, Discount: 0 }];
        return { Items, Next: null, ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^POST \/api\/v1\/orthocases\/Save$/,
      (session, { PatNum, OrthoCaseNum, BandingAmount, DebondAmount, VisitAmount, PayPlanNum, ...body }) => {
        if (OrthoCaseNum) isSeen(session, OrthoCaseNum);
        let one = OrthoCaseNum ? stored(OrthoCaseNum) : undefined;
        if (!one) {
          one = { OrthoCaseNum: ++last, IsActive: true, IsTransfer: body.IsTransfer, Procedures: [] };
          casesOf(PatNum).push(one);
        }
        const gone = body.DetachedProcNums ?? [];
        Object.assign(one, {
          IsActive: !body.IsClosed,
          IsTransfer: body.IsTransfer,
          BandingDate: body.BandingDate,
          Procedures: one.Procedures.filter(({ ProcNum }) => !gone.includes(ProcNum)),
        });
        const { Fee, FeeInsPrimary, FeeInsSecondary, FeePat, BandingDate, DebondDateExpected } = body;
        const OrthoCase = { Fee, FeeInsPrimary, FeeInsSecondary, FeePat, BandingDate, DebondDateExpected };
        const Schedule = { BandingAmount, DebondAmount, VisitAmount };
        facts.set(one.OrthoCaseNum, { OrthoCase, Schedule, PayPlanNum: PayPlanNum ?? factsOf(one).PayPlanNum });
        versions.set(one.OrthoCaseNum, (versions.get(one.OrthoCaseNum) ?? 1) + 1);
        return { ...OrthoCase, OrthoCaseNum: one.OrthoCaseNum, IsActive: one.IsActive };
      },
    ],
    [
      /^POST \/api\/v1\/orthocases\/(\d+)\/Activate$/,
      (_, __, number) => {
        const one = stored(number);
        for (const cases of all()) if (cases.includes(one)) for (const other of cases) other.IsActive = other === one;
        return { OrthoCase: one, Warnings: [] };
      },
    ],
    [
      /^DELETE \/api\/v1\/orthocases\/(\d+)$/,
      (session, _, number) => {
        const one = stored(number);
        isSeen(session, number);
        for (const cases of all()) if (cases.includes(one)) cases.splice(cases.indexOf(one), 1);
      },
    ],
  ];
}
