// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the patient's insurance, in the shapes of the API. What one saves is kept until this program ends.

import { people } from "../../../../dev/people.mjs";
import { eligibilityAnswers } from "./eligibility.mjs";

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
export function insuranceAnswers({ own, plans, groups, carriers, refuse, may, withScreen, superOf }) {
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
  const subOf = (number) => all().find((one) => one.InsSub.InsSubNum === number)?.InsSub;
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
  // Who heads the super family is covered by the plan too, so it can be offered to those who join.
  cover(shelf[0].InsSub.Subscriber, shelf[0], "Self");

  const takeAway = (PatPlanNum) => {
    const { PatPlan } = coverageOf(PatPlanNum) ?? {};
    if (!PatPlan) throw gone();
    const items = itemsOf(PatPlan.PatNum);
    items.splice(
      items.findIndex((one) => one.PatPlan === PatPlan),
      1,
    );
    items.sort((one, other) => one.PatPlan.Ordinal - other.PatPlan.Ordinal);
    for (const [at, one] of items.entries()) one.PatPlan.Ordinal = at + 1;
  };
  const noted = { Written: "None", PatNumsRecomputed: [], Warnings: [] };

  // ---- What the plan's window reads ----

  const benefits = [
    { BenefitNum: 1, BenefitType: "Limitations", CoverageLevel: "Individual", MonetaryAmt: 1500 },
    { BenefitNum: 2, BenefitType: "Deductible", CoverageLevel: "Individual", MonetaryAmt: 50 },
    { BenefitNum: 3, BenefitType: "CoInsurance", CoverageLevel: "None", CovCatNum: 2, Percent: 100 },
    { BenefitNum: 4, BenefitType: "CoInsurance", CoverageLevel: "None", CovCatNum: 3, Percent: 80 },
    { BenefitNum: 5, BenefitType: "CoInsurance", CoverageLevel: "None", CovCatNum: 10, Percent: 50 },
    {
      BenefitNum: 6,
      BenefitType: "WaitingPeriod",
      CoverageLevel: "None",
      CovCatNum: 10,
      Quantity: 12,
      QuantityQualifier: "Months",
      TimePeriod: "None",
    },
    { BenefitNum: 7, BenefitType: "Exclusions", CoverageLevel: "None", CovCatNum: 12, TimePeriod: "None" },
  ].map((one) => ({ Percent: null, TimePeriod: "CalendarYear", QuantityQualifier: "None", Quantity: 0, ...one }));

  const adjustments = [{ ClaimProcNum: 1, PatPlanNum: 1, ProcDate: "2026-03-02", InsPayAmt: 120, DedApplied: 50 }];
  const verified = new Map([[1, { DateEligibilityVerified: "2026-12-29", DateBenefitsVerified: "2026-06-02" }]]);
  /** Two that are covered by the first plan through somebody else. */
  const strangers = [
    { InsSubNum: 801, PatNum: 801, LName: "Model", FName: "Carla" },
    { InsSubNum: 802, PatNum: 802, LName: "Pattern", FName: "Dan" },
  ];
  const subscribers = (PlanNum, except) => {
    const own = shelf
      .filter((one) => one.InsSub.PlanNum === PlanNum && one.InsSub.InsSubNum !== except)
      .map(({ InsSub }) => {
        const { LName = "", FName = "" } = names(InsSub.Subscriber) ?? {};
        return { InsSubNum: InsSub.InsSubNum, PatNum: InsSub.Subscriber, LName, FName };
      });
    const Items = [...own, ...(PlanNum === 1 ? strangers : [])];
    return { Count: Items.length, Items, HasMore: false };
  };
  /** `PlanNum`: another plan than the coverage's own, picked from the list. */
  const editOf = (PatPlanNum, PlanNum) => {
    const own = coverageOf(PatPlanNum);
    if (!own) throw gone();
    const one = { ...own, ...planRow(PlanNum || own.InsPlan.PlanNum), InsSub: own.InsSub };
    const { CarrierNum } = one.Carrier ?? {};
    const others = subscribers(one.InsPlan.PlanNum, one.InsSub.InsSubNum);
    return {
      Plan: one.InsPlan,
      Carrier: one.Carrier && { ...carriers.find((row) => row.CarrierNum === CarrierNum), ...one.Carrier },
      EmployerName: one.Employer?.EmpName ?? "",
      Benefits: one.InsPlan.PlanNum === 1 ? benefits : [],
      SubstitutionLinks: [],
      InsSub: one.InsSub,
      PatPlan: one.PatPlan,
      OtherSubscriptionCount: others.Count,
      OtherSubscribers: others,
      Subscriber: names(one.InsSub.Subscriber),
      SubscriberFamily: familyNums(one.InsSub.Subscriber).map(names),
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
  const planEdit = (from, PatPlanNum, PlanNum) => {
    const body = editOf(PatPlanNum, PlanNum);
    from.answer.setHeader("ETag", etagOf(`coverage ${PatPlanNum}`));
    return body;
  };
  /** A plan opened on a subscription, and nobody's coverage: from the plans of a family. */
  const planOfSub = (from, InsSubNum, PlanNum) => {
    const one = shelf.find((row) => (InsSubNum ? row.InsSub.InsSubNum === InsSubNum : row.InsPlan.PlanNum === PlanNum));
    if (!one) throw gone();
    const others = subscribers(one.InsPlan.PlanNum, InsSubNum);
    from.answer.setHeader("ETag", etagOf(`coverage ${InsSubNum}`));
    return {
      Plan: one.InsPlan,
      Carrier: one.Carrier,
      EmployerName: one.Employer?.EmpName ?? "",
      Benefits: one.InsPlan.PlanNum === 1 ? benefits : [],
      SubstitutionLinks: [],
      InsSub: InsSubNum ? one.InsSub : null,
      PatPlan: null,
      OtherSubscriptionCount: others.Count,
      OtherSubscribers: others,
      Subscriber: InsSubNum ? names(one.InsSub.Subscriber) : null,
      SubscriberFamily: InsSubNum ? familyNums(one.InsSub.Subscriber).map(names) : [],
      Patient: null,
      Adjustments: [],
      DateLastBenefitRequest: null,
      DateBenefitsVerified: null,
      DateEligibilityVerified: null,
      Covers: [],
    };
  };
  const planRow = (PlanNum) => {
    const one = shelf.find((row) => row.InsPlan.PlanNum === PlanNum);
    return one ? { InsPlan: one.InsPlan, Carrier: one.Carrier, Employer: one.Employer } : {};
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
          SubscriberID: InsSub.SubscriberID,
        })),
      Family: family.map(names),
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
    read(/^GET \/api\/v1\/insplans\/(\d+)\/Edit$/, (from, query, number) =>
      query.get("PatPlanNum")
        ? planEdit(from, Number(query.get("PatPlanNum")), Number(number))
        : planOfSub(from, Number(query.get("InsSubNum")), Number(number)),
    ),
    read(/^GET \/api\/v1\/insplans\/Shown$/, (_, query) => {
      const has = (name, text) => (text ?? "").toLowerCase().includes((query.get(name) ?? "").toLowerCase());
      const Items = shelf
        .filter((one, at) => shelf.findIndex((row) => row.InsPlan.PlanNum === one.InsPlan.PlanNum) === at)
        .map(({ InsPlan, Carrier, Employer }) => ({
          ...Carrier,
          PlanNum: InsPlan.PlanNum,
          ETag: '"1"',
          Phone: Carrier.Phone ?? "",
          Address: Carrier.Address ?? "",
          City: Carrier.City ?? "",
          State: Carrier.State ?? "",
          Zip: Carrier.Zip ?? "",
          ElectID: Carrier.ElectID ?? "",
          EmployerNum: Employer?.EmployerNum ?? null,
          EmpName: Employer?.EmpName ?? null,
          GroupNum: InsPlan.GroupNum ?? "",
          GroupName: InsPlan.GroupName ?? "",
          PlanType: InsPlan.PlanType ?? "",
          IsHidden: InsPlan.IsHidden ?? false,
          SubscriberCount: subscribers(InsPlan.PlanNum).Count,
        }))
        .filter(
          (one) =>
            has("EmpName", one.EmpName) &&
            has("CarrierName", one.CarrierName) &&
            has("GroupName", one.GroupName) &&
            has("GroupNum", one.GroupNum),
        );
      return { ...list(Items), Count: Items.length, Covers: [] };
    }),
    read(/^GET \/api\/v1\/insplans\/(\d+)\/Subscribers$/, (_, query, number) => ({
      ...subscribers(Number(number), Number(query.get("ExceptInsSubNum"))),
      Covers: [],
    })),
    read(/^GET \/api\/v1\/insplans\/(\d+)\/BenefitNotes$/, () => ({
      InsSubNum: 801,
      BenefitNotes: "Sample note of an import.\nCleanings twice a year.",
    })),
    read(/^GET \/api\/v1\/insplans\/(\d+)\/Changes$/, (_, __, number) => {
      const change = (at, LogType, FKey, FieldName, OldValue, NewValue) => ({
        InsEditLogNum: at,
        DateTStamp: `${days(-2 * at)}T09:${10 + at}:00`,
        UserNum: 1,
        LogType,
        FKey,
        ParentKey: LogType === "Benefit" ? Number(number) : 0,
        Description: LogType === "Benefit" ? "Crowns" : "Sample PPO",
        FieldName,
        OldValue,
        NewValue,
      });
      const Items = [
        change(1, "InsPlan", Number(number), "GroupNum", "1000", "1001"),
        change(2, "Benefit", 99, "BenefitNum", "99", "DELETED"),
        change(3, "Benefit", 99, "Percent", "40", "DELETED"),
      ];
      return { ...list(Items), Count: Items.length, Covers: [] };
    }),
    read(/^GET \/api\/v1\/inssubs\/(\d+)\/Use$/, (_, __, number) => ({
      ClaimCount: number === "1" ? 2 : 0,
      ClaimProcCount: 0,
      EtransCount: 0,
      PayPlanCount: 0,
      StopsChange: number === "1",
      StopsDelete: number === "1",
    })),
    read(/^GET \/api\/v1\/patplans\/(\d+)$/, (from, _, number) => {
      from.answer.setHeader("ETag", etagOf(`patplan ${number}`));
      return coverageOf(Number(number))?.PatPlan ?? refuse(404, "not_found", "It is gone");
    }),
    [
      /^DELETE \/api\/v1\/patplans\/(\d+)$/,
      (from, _, number) => {
        check(from, `patplan ${number}`);
        takeAway(Number(number));
        return withScreen(from);
      },
    ],
    read(/^GET \/api\/v1\/(inssubs|insplans)\/(\d+)$/, (from, _, what, number) => {
      from.answer.setHeader("ETag", etagOf(`${what} ${number}`));
      return {};
    }),
    [
      /^DELETE \/api\/v1\/(inssubs|insplans)\/(\d+)$/,
      (from, _, what, number) => {
        check(from, `${what} ${number}`);
        if (number === "1")
          throw refuse(
            409,
            "in_use",
            "Not allowed to delete: there are claims with this insurance. Delete them first.",
          );
        const name = what === "inssubs" ? "InsSubNum" : "PlanNum";
        for (const one of all().filter(({ InsSub }) => InsSub[name] === Number(number)))
          takeAway(one.PatPlan.PatPlanNum);
        shelf.splice(
          shelf.findIndex((one) => one.InsSub[name] === Number(number)),
          1,
        );
        return withScreen(from);
      },
    ],
    [
      /^POST \/api\/v1\/patplans\/Add$/,
      (from) => {
        const { PatNum, InsSubNum, Subscriber } = from.given;
        if (!InsSubNum) {
          const PlanNum = ++last;
          const row = {
            InsSub: { InsSubNum: ++last, PlanNum, Subscriber, SubscriberID: "", SubscNote: "", AssignBen: true },
            InsPlan: { PlanNum, GroupName: "", GroupNum: "", PlanType: "", MonthRenew: 0, CarrierNum: null },
            Carrier: null,
            Employer: null,
          };
          shelf.push(row);
          return planEdit(from, cover(PatNum, row, "Self").PatPlanNum);
        }
        const found = shelf.find((one) => one.InsSub.InsSubNum === InsSubNum);
        if (!found) throw gone();
        const PatPlan = cover(PatNum, found, PatNum === Subscriber ? "Self" : "Spouse");
        return planEdit(from, PatPlan.PatPlanNum);
      },
    ],
    [
      /^POST \/api\/v1\/patplans\/AddSuperFamilyPlan$/,
      (from) => {
        // Nobody has an ID with Medicaid here, so each is asked for.
        const head = from.given.Guarantor && superOf(from.given.Guarantor);
        const [first] = head ? itemsOf(head) : [];
        const Added = (first ? familyNums(from.given.Guarantor) : [])
          .filter((PatNum) => !itemsOf(PatNum).some((one) => one.InsPlan.PlanNum === first.InsPlan.PlanNum))
          .map((PatNum) => {
            const { PlanNum } = first.InsPlan;
            const row = {
              ...first,
              InsSub: { ...first.InsSub, InsSubNum: ++last, PlanNum, Subscriber: PatNum, SubscriberID: "" },
            };
            shelf.push(row);
            return { PatNum, PatPlanNum: cover(PatNum, row, "Self").PatPlanNum, InsSubNum: row.InsSub.InsSubNum };
          });
        return withScreen(from, { Added, PatNumsNeedingID: Added.map((one) => one.PatNum) });
      },
    ],
    [
      /^POST \/api\/v1\/patplans\/(\d+)\/CancelNew$/,
      (from, _, number) => {
        takeAway(Number(number));
        return withScreen(from);
      },
    ],
    [
      /^POST \/api\/v1\/insplans\/Save$/,
      (from) => {
        const { PlanNum, PatPlanNum, PatPlan = {}, DateEligibilityVerified, DateBenefitsVerified } = from.given;
        const { Plan, Carrier, EmployerName, InsSub, ForAll = true } = from.given;
        if (!PatPlanNum) return withScreen(from, { ...noted, Edit: planOfSub(from, from.given.InsSubNum, PlanNum) });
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
        Object.assign(one, planRow(PlanNum));
        const isShared = subscribers(PlanNum, one.InsSub.InsSubNum).Count > 0;
        const isCopied = isShared && !ForAll && (Plan || Carrier || EmployerName !== undefined);
        // Everybody on the plan has the same object, so a change shows with all of them.
        if (isCopied) one.InsPlan = { ...one.InsPlan, PlanNum: ++last };
        Object.assign(one.InsPlan, Plan);
        const { Benefits } = from.given;
        if (Benefits && PlanNum === 1)
          benefits.splice(
            0,
            benefits.length,
            ...Benefits.map((row) => ({ ...row, BenefitNum: row.BenefitNum ?? ++last })),
          );
        if (Carrier) {
          const found = carriers.find((row) => row.CarrierName === Carrier.CarrierName);
          one.Carrier = { ...found, CarrierNum: found?.CarrierNum ?? ++last, ...Carrier };
        } else if (Plan?.CarrierNum) one.Carrier = carriers.find((row) => row.CarrierNum === Plan.CarrierNum);
        one.InsPlan.CarrierNum = one.Carrier?.CarrierNum ?? null;
        if (EmployerName !== undefined)
          one.Employer = EmployerName ? { EmployerNum: ++last, EmpName: EmployerName } : null;
        one.InsSub = Object.assign(one.InsSub, InsSub, { PlanNum: one.InsPlan.PlanNum });
        const kept = { InsSub: one.InsSub, InsPlan: one.InsPlan, Carrier: one.Carrier, Employer: one.Employer };
        for (const row of shelf)
          if (row.InsSub === one.InsSub || (row.InsPlan === one.InsPlan && !isCopied))
            Object.assign(row, { ...kept, InsSub: row.InsSub });
        changed(`coverage ${PatPlanNum}`);
        from.answer.setHeader("ETag", etagOf(`coverage ${PatPlanNum}`));
        return withScreen(from, {
          ...noted,
          Edit: editOf(PatPlanNum),
          Written: isCopied ? "InsertCopy" : Plan ? "Update" : "None",
          PatNumsRecomputed: [one.PatPlan.PatNum],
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
    ...eligibilityAnswers({ names, subscriberOf: (InsSubNum) => subOf(InsSubNum)?.Subscriber, refuse }),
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
