// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the patient's insurance, in the shapes of the API. What one saves is kept until this program ends.
import { people } from "../../../../dev/people.mjs";

const names = (PatNum) => {
  const one = people.find((person) => person.PatNum === PatNum);
  return one
    ? {
        PatNum,
        LName: one.LName,
        FName: one.FName,
        MiddleI: one.MiddleI ?? "",
        Preferred: one.Preferred ?? "",
        PatStatus: "Patient",
      }
    : null;
};
const quadrants = ["UR", "UL", "LR", "LL"];
const stamp = () => new Date().toISOString();
const days = (count) => new Date(Date.now() + count * 86_400_000).toISOString().slice(0, 10);

const discountPlans = [
  ["Sample Savings", false],
  ["Example Club", false],
  ["Old Savings", true],
].map(([Description, IsHidden], at) => ({
  DiscountPlanNum: at + 1,
  Description,
  IsHidden,
  FeeSchedNum: 1,
  DefNum: 961,
  PlanNote: at === 0 ? "Ends after a year" : "",
  AnnualMax: 1500,
  ExamFreqLimit: 2,
  ProphyFreqLimit: 2,
  FluorideFreqLimit: -1,
  PerioFreqLimit: -1,
  LimitedExamFreqLimit: 0,
  XrayFreqLimit: 1,
  PAFreqLimit: -1,
}));

/** `own`: what Family has of each patient; `plans`: everything that somebody is covered by at the start. */
export function insuranceAnswers({ own, plans, groups, carriers, refuse, may, withScreen }) {
  // Two more plans: one that nobody uses, and one of the subscriber who entered it on a form.
  const shelf = [
    ...plans.map(({ InsSub, InsPlan, Carrier, Employer }) => ({ InsSub, InsPlan, Carrier, Employer })),
    {
      InsSub: { InsSubNum: 11, PlanNum: 11, Subscriber: 911, SubscriberID: "SI-009911", SubscNote: "" },
      InsPlan: { ...plans[0].InsPlan, PlanNum: 11, GroupName: "Former PPO", GroupNum: "0990", PlanNote: "" },
      Carrier: plans[0].Carrier,
      Employer: plans[0].Employer,
    },
    {
      InsSub: { InsSubNum: 12, PlanNum: 12, Subscriber: 655, SubscriberID: "SI-004419", SubscNote: "" },
      InsPlan: { ...plans[1].InsPlan, PlanNum: 12, GroupName: "Test Dental Plan", GroupNum: "1002", PlanNote: "" },
      Carrier: plans[1].Carrier,
      Employer: plans[0].Employer,
    },
  ].map((one) => ({
    ...one,
    InsPlan: { ...one.InsPlan, CarrierNum: one.Carrier.CarrierNum, EmployerNum: one.Employer.EmployerNum },
  }));
  const itemsOf = (PatNum) => {
    own[PatNum] ??= {};
    own[PatNum].Insurance ??= [{ PatNum, Items: [] }];
    return own[PatNum].Insurance[0].Items;
  };
  const all = () => Object.values(own).flatMap((one) => one.Insurance?.flatMap(({ Items }) => Items) ?? []);
  const coverageOf = (PatPlanNum) => all().find((one) => one.PatPlan.PatPlanNum === PatPlanNum);
  const gone = (what = "It is gone") => refuse(404, "not_found", what);
  let last = 100;

  const versions = new Map();
  const etagOf = (name) => `"${name}-${versions.get(name) ?? 1}"`;
  const changed = (name) => versions.set(name, (versions.get(name) ?? 1) + 1);
  const check = ({ request }, name) => {
    if (request.headers["if-match"] !== etagOf(name))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
  };

  const cover = (PatNum, { InsSub, InsPlan, Carrier, Employer }, Relationship, wanted) => {
    const items = itemsOf(PatNum);
    const Ordinal = Math.min(wanted || items.length + 1, items.length + 1);
    for (const one of items) if (one.PatPlan.Ordinal >= Ordinal) one.PatPlan.Ordinal += 1;
    const PatPlan = { PatPlanNum: ++last, PatNum, Ordinal, Relationship, IsPending: false, PatID: "" };
    items.push({ PatPlan, InsSub, InsPlan, Carrier, Employer });
    return PatPlan;
  };

  // ---- What the plan's window reads ----

  const adjustments = [{ ClaimProcNum: 1, PatPlanNum: 1, ProcDate: "2026-03-02", InsPayAmt: 120, DedApplied: 50 }];
  const verified = new Map([[1, { DateEligibilityVerified: "2026-12-29", DateBenefitsVerified: "2026-06-02" }]]);
  const editOf = (PatPlanNum) => {
    const one = coverageOf(PatPlanNum);
    if (!one) throw gone();
    return {
      Plan: one.InsPlan,
      Carrier: one.Carrier,
      EmployerName: one.Employer.EmpName,
      Benefits: [],
      SubstitutionLinks: [],
      InsSub: one.InsSub,
      PatPlan: one.PatPlan,
      OtherSubscriptionCount: 0,
      OtherSubscribers: { Count: 0, Items: [] },
      Subscriber: names(one.InsSub.Subscriber),
      SubscriberFamily: [],
      Patient: names(one.PatPlan.PatNum),
      Adjustments: adjustments
        .filter((row) => row.PatPlanNum === PatPlanNum)
        .map(({ PatPlanNum: _, ...row }) => ({
          ...row,
          PlanNum: one.InsPlan.PlanNum,
          ETag: etagOf(`claimproc ${row.ClaimProcNum}`),
        })),
      DateLastBenefitRequest: null,
      DateBenefitsVerified: null,
      DateEligibilityVerified: null,
      ...verified.get(PatPlanNum),
      Covers: [one.PatPlan.PatNum],
    };
  };
  const planEdit = (from, PatPlanNum) => {
    const body = editOf(PatPlanNum);
    from.answer.setHeader("ETag", etagOf(`coverage ${PatPlanNum}`));
    return body;
  };

  // ---- History ----

  const historyOf = (PatNum, { PatPlan }) => {
    own[PatNum].InsHistory ??= [];
    const rows = own[PatNum].InsHistory;
    return groups
      .filter((one) => one.ShowInHistory)
      .flatMap(({ CodeGroupNum, GroupName, IsPerioFourQuads }) =>
        (IsPerioFourQuads ? quadrants : [""]).map((Quadrant) => {
          const row = rows.find(
            (one) =>
              one.PatPlanNum === PatPlan.PatPlanNum && one.CodeGroupNum === CodeGroupNum && one.Quadrant === Quadrant,
          );
          return {
            CodeGroupNum,
            Quadrant,
            Description: [GroupName, Quadrant].filter(Boolean).join(" "),
            HistProcCode: "EX001",
            HasValidHistProcCode: true,
            Dates: (row?.Dates ?? []).map((ProcDate, at) => {
              const isDone = CodeGroupNum === 1 && ProcDate === "2026-11-12";
              return {
                ProcNum: CodeGroupNum * 100 + quadrants.indexOf(Quadrant) * 10 + at + 20,
                ProcStatus: isDone ? "C" : "EO",
                CodeNum: 1,
                ProcCode: "EX001",
                Surf: Quadrant,
                ProcDate,
                DateEntryC: null,
                IsInsHist: !isDone,
                ClaimProcs: [],
                MayChange: !isDone,
                MayRemove: !isDone,
              };
            }),
          };
        }),
      );
  };
  const historyEdit = (query) => {
    const PatNum = Number(query.get("PatNum"));
    const one = itemsOf(PatNum).find(({ InsSub }) => InsSub.InsSubNum === Number(query.get("InsSubNum")));
    if (!one) throw gone();
    return {
      PatNum,
      InsSubNum: one.InsSub.InsSubNum,
      PlanNum: one.InsPlan.PlanNum,
      CarrierName: one.Carrier.CarrierName,
      GroupName: one.InsPlan.GroupName,
      GroupNum: one.InsPlan.GroupNum,
      Subscriber: names(one.InsSub.Subscriber),
      Rows: historyOf(PatNum, one),
      Covers: [PatNum],
    };
  };
  const historySave = (from) => {
    const { PatNum, InsSubNum, Items } = from.given;
    const one = itemsOf(PatNum).find(({ InsSub }) => InsSub.InsSubNum === InsSubNum);
    if (!one) throw gone();
    const shown = historyOf(PatNum, one);
    for (const { CodeGroupNum, Quadrant = "", ProcNum, ProcDate } of Items) {
      const now = shown.find((row) => row.CodeGroupNum === CodeGroupNum && row.Quadrant === Quadrant);
      const Dates = now.Dates.filter((date) => date.ProcNum !== ProcNum).map((date) => date.ProcDate);
      if (ProcDate) Dates.push(ProcDate);
      const rest = own[PatNum].InsHistory.filter(
        (row) =>
          row.PatPlanNum !== one.PatPlan.PatPlanNum || row.CodeGroupNum !== CodeGroupNum || row.Quadrant !== Quadrant,
      );
      own[PatNum].InsHistory = [
        ...rest,
        { PatPlanNum: one.PatPlan.PatPlanNum, CodeGroupNum, Quadrant, Dates: Dates.sort().reverse() },
      ];
    }
    return withScreen(from, { ProcNumsCreated: [], ProcNumsUpdated: [], ProcNumsDeleted: [], Warnings: [] });
  };

  // ---- Pending insurance ----

  const pendings = () => Object.values(own).flatMap((one) => one.InsPendings ?? []);
  const pendingOf = (number) => {
    const row = pendings().find((one) => one.InsPendingNum === Number(number));
    if (!row) throw gone();
    return row;
  };
  const drop = ({ PatNum, InsPendingNum }) => {
    own[PatNum].InsPendings = own[PatNum].InsPendings.filter((one) => one.InsPendingNum !== InsPendingNum);
  };
  const convert = (from, number) => {
    const row = pendingOf(number);
    const { CarrierNum, PlanNum, Ordinal } = from.given;
    const has = (one) => one.InsPlan.PlanNum === PlanNum && one.InsSub.Subscriber === row.PatNumSubscriber;
    let found = shelf.find(has);
    const Carrier = carriers.find((one) => one.CarrierNum === CarrierNum) ?? {
      CarrierNum: ++last,
      CarrierName: row.CarrierName,
    };
    if (!found) {
      const plan = shelf.find((one) => one.InsPlan.PlanNum === PlanNum);
      found = {
        InsSub: {
          InsSubNum: ++last,
          PlanNum: PlanNum || last,
          Subscriber: row.PatNumSubscriber,
          SubscriberID: row.SubscriberID,
          SubscNote: "",
        },
        InsPlan: plan?.InsPlan ?? {
          ...plans[0].InsPlan,
          PlanNum: last,
          GroupName: row.GroupName,
          GroupNum: row.GroupNum,
          PlanNote: "",
          CarrierNum: Carrier.CarrierNum,
        },
        Carrier,
        Employer: { EmployerNum: 1, EmpName: row.Employer },
      };
      shelf.push(found);
    }
    const PatPlan = cover(row.PatNum, found, row.Relationship, Ordinal);
    drop(row);
    return withScreen(from, {
      CarrierNum: Carrier.CarrierNum,
      PlanNum: found.InsPlan.PlanNum,
      InsSubNum: found.InsSub.InsSubNum,
      IsCarrierCreated: CarrierNum === 0,
      IsPlanCreated: PlanNum === 0,
      PatPlanNums: [PatPlan.PatPlanNum],
      PatNumsChanged: [row.PatNum],
      Notes: [],
    });
  };

  const familyNums = (PatNum) => {
    const { Guarantor } = people.find((one) => one.PatNum === PatNum) ?? {};
    return people.filter((one) => one.Guarantor === Guarantor).map((one) => one.PatNum);
  };
  const choices = (PatNum) => {
    const family = familyNums(PatNum);
    return {
      PatNum,
      PatPlans: [],
      InsSubs: shelf
        .filter((one) => family.includes(one.InsSub.Subscriber))
        .map(({ InsSub, InsPlan, Carrier }) => ({
          InsSubNum: InsSub.InsSubNum,
          PlanNum: InsPlan.PlanNum,
          Subscriber: InsSub.Subscriber,
          SubscriberName: names(InsSub.Subscriber),
          CarrierNum: Carrier.CarrierNum,
          CarrierName: Carrier.CarrierName,
          ClaimFormNum: 1,
          IsMedical: false,
          DateEffective: InsSub.InsSubNum === 1 ? "2024-01-01" : null,
          DateTerm: InsSub.InsSubNum === 11 ? "2023-12-31" : null,
          IsOfPatient: false,
          PatPlanCount: all().filter((one) => one.InsSub.InsSubNum === InsSub.InsSubNum).length,
          IsPlanGone: false,
          IsPlanHidden: false,
        })),
      InsPendings: pendings()
        .filter((one) => family.includes(one.PatNum))
        .map((one) => ({ ...one, SubscriberName: names(one.PatNumSubscriber) })),
      Covers: family,
      ServerDateTime: stamp(),
    };
  };
  const list = (Items) => ({ Items, Next: null, ServerDateTime: stamp() });
  const numbers = (query, name) => query.getAll(name).flatMap((one) => one.split(",").map(Number));

  const read = (pattern, call) => [
    pattern,
    (from, ...rest) => {
      may(from, "FamilyModule");
      return call(from, ...rest);
    },
  ];
  return [
    read(/^GET \/api\/v1\/patients\/(\d+)\/InsPlansToChoose$/, (_, __, number) => choices(Number(number))),
    read(/^GET \/api\/v1\/insplans$/, (_, query) => {
      const wanted = numbers(query, "PlanNums");
      const CarrierNum = Number(query.get("CarrierNum"));
      const rows = shelf.map((one) => one.InsPlan);
      return list(
        rows.filter(
          (one, at) =>
            rows.findIndex((row) => row.PlanNum === one.PlanNum) === at &&
            (wanted.length === 0 || wanted.includes(one.PlanNum)) &&
            (!CarrierNum || one.CarrierNum === CarrierNum),
        ),
      );
    }),
    read(/^GET \/api\/v1\/inssubs$/, (_, query) =>
      list(shelf.map((one) => one.InsSub).filter((one) => one.Subscriber === Number(query.get("Subscriber")))),
    ),
    read(/^GET \/api\/v1\/insplans\/\d+\/Edit$/, (from, query) => planEdit(from, Number(query.get("PatPlanNum")))),
    [
      /^POST \/api\/v1\/patplans\/Add$/,
      (from) => {
        const { PatNum, InsSubNum, Subscriber } = from.given;
        const found = shelf.find((one) => one.InsSub.InsSubNum === InsSubNum);
        if (!found) throw gone();
        const PatPlan = cover(PatNum, found, PatNum === Subscriber ? "Self" : "Spouse");
        return planEdit(from, PatPlan.PatPlanNum);
      },
    ],
    [
      /^POST \/api\/v1\/patplans\/(\d+)\/CancelNew$/,
      (from, _, number) => {
        const { PatPlan } = coverageOf(Number(number));
        const items = itemsOf(PatPlan.PatNum);
        items.splice(
          items.findIndex((one) => one.PatPlan === PatPlan),
          1,
        );
        return withScreen(from);
      },
    ],
    [
      /^POST \/api\/v1\/insplans\/Save$/,
      (from) => {
        const { PatPlanNum, PatPlan = {}, DateEligibilityVerified, DateBenefitsVerified } = from.given;
        const one = coverageOf(PatPlanNum);
        if (!one) throw gone();
        check(from, `coverage ${PatPlanNum}`);
        const wanted = { ...(DateEligibilityVerified && { DateEligibilityVerified }) };
        verified.set(PatPlanNum, {
          ...verified.get(PatPlanNum),
          ...wanted,
          ...(DateBenefitsVerified && { DateBenefitsVerified }),
        });
        const { Ordinal = one.PatPlan.Ordinal } = PatPlan;
        for (const other of itemsOf(one.PatPlan.PatNum))
          if (other !== one && other.PatPlan.Ordinal >= Ordinal && other.PatPlan.Ordinal < one.PatPlan.Ordinal)
            other.PatPlan.Ordinal += 1;
        Object.assign(one.PatPlan, PatPlan);
        changed(`coverage ${PatPlanNum}`);
        return withScreen(from, {
          Edit: editOf(PatPlanNum),
          Written: "None",
          PatNumsRecomputed: [one.PatPlan.PatNum],
          Warnings: [],
        });
      },
    ],
    [
      /^POST \/api\/v1\/claimprocs\/Adjustment$/,
      (from) => {
        const { PatNum, PlanNum, InsEditLog: _, InsSubNum: __, ...row } = from.given;
        const { PatPlan } = itemsOf(PatNum).find((one) => one.InsPlan.PlanNum === PlanNum);
        adjustments.push({ ClaimProcNum: ++last, PatPlanNum: PatPlan.PatPlanNum, ...row });
        return adjustments.at(-1);
      },
    ],
    [
      /^PUT \/api\/v1\/claimprocs\/(\d+)$/,
      (from, _, number) => {
        check(from, `claimproc ${number}`);
        const row = adjustments.find((one) => one.ClaimProcNum === Number(number));
        if (!row) throw gone();
        changed(`claimproc ${number}`);
        return Object.assign(row, from.given);
      },
    ],
    [
      /^DELETE \/api\/v1\/claimprocs\/(\d+)$/,
      (from, _, number) => {
        check(from, `claimproc ${number}`);
        adjustments.splice(
          adjustments.findIndex((one) => one.ClaimProcNum === Number(number)),
          1,
        );
        return {};
      },
    ],
    read(/^GET \/api\/v1\/procedurelogs\/InsuranceHistory\/Edit$/, (_, query) => historyEdit(query)),
    [/^POST \/api\/v1\/procedurelogs\/InsuranceHistory\/Save$/, historySave],
    read(/^GET \/api\/v1\/patplans\/(\d+)\/Changes$/, (_, __, number) => {
      const change = (at, FieldName, OldValue, NewValue) => ({
        InsEditPatLogNum: at,
        DateTStamp: `${days(-3 * at)}T10:${10 + at}:00`,
        UserNum: 1,
        LogType: "PatPlan",
        FKey: Number(number),
        ParentKey: 0,
        Description: "",
        FieldName,
        OldValue,
        NewValue,
      });
      const Items = [change(1, "Ordinal", "2", "1"), change(2, "Relationship", "Child", "Spouse")];
      return { Items, Count: Items.length, ServerDateTime: stamp() };
    }),
    read(/^GET \/api\/v1\/inspendings\/(\d+)$/, ({ answer }, _, number) => {
      const row = pendingOf(number);
      answer.setHeader("ETag", etagOf(`pending ${number}`));
      return row;
    }),
    [
      /^PUT \/api\/v1\/inspendings\/(\d+)$/,
      (from, _, number) => {
        may(from, "InsPlanEdit");
        check(from, `pending ${number}`);
        changed(`pending ${number}`);
        from.answer.setHeader("ETag", etagOf(`pending ${number}`));
        return withScreen(from, Object.assign(pendingOf(number), from.given));
      },
    ],
    [
      /^DELETE \/api\/v1\/inspendings\/(\d+)$/,
      (from, _, number) => {
        may(from, "InsPlanEdit");
        check(from, `pending ${number}`);
        drop(pendingOf(number));
        return withScreen(from);
      },
    ],
    [
      /^POST \/api\/v1\/inspendings\/(\d+)\/Convert$/,
      (from, _, number) => {
        may(from, "InsPlanEdit");
        if (!from.given.CarrierNum) may(from, "CarrierCreate");
        return convert(from, number);
      },
    ],
    [/^GET \/api\/v1\/discountplans$/, () => list(discountPlans)],
    [
      /^POST \/api\/v1\/discountplansubs\/Save$/,
      (from) => {
        const { PatNum, DiscountPlanNum, PlanNote, ...given } = from.given;
        if (itemsOf(PatNum).length > 0) throw refuse(409, "has_insurance", "The patient has insurance");
        const DiscountPlan = discountPlans.find((one) => one.DiscountPlanNum === DiscountPlanNum);
        if (PlanNote !== undefined) DiscountPlan.PlanNote = PlanNote;
        const DiscountSubNum = own[PatNum].DiscountPlanSub?.DiscountSubNum ?? ++last;
        own[PatNum].DiscountPlanSub = { ...given, PatNum, DiscountPlanNum, DiscountSubNum };
        own[PatNum].DiscountPlan = DiscountPlan;
        return withScreen(from, own[PatNum].DiscountPlanSub);
      },
    ],
    [
      /^POST \/api\/v1\/discountplansubs\/(\d+)\/Drop$/,
      (from, _, number) => {
        const one = Object.values(own).find((row) => row.DiscountPlanSub?.DiscountSubNum === Number(number));
        if (!one) throw gone();
        delete one.DiscountPlanSub;
        delete one.DiscountPlan;
        return withScreen(from);
      },
    ],
  ];
}
