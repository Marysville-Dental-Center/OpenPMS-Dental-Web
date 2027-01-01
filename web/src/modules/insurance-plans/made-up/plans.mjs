// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up insurance and discount plans of a practice, and the saves that change them.
const carriers = ["Sample Insurance", "Example Dental", "Model Mutual", "Trial Health", "Specimen Benefit"];
const employers = ["Example Works", "Sample Mill", "Test Bakery", null];

export const lists = {
  FeeScheds: [
    { FeeSchedNum: 7611, Description: "Members", IsHidden: false },
    { FeeSchedNum: 7612, Description: "Members 2024", IsHidden: true },
  ],
  Defs: [
    {
      DefNum: 7621,
      Category: "AdjTypes",
      ItemName: "Member discount",
      ItemValue: "dp",
      ItemOrder: 90,
      IsHidden: false,
    },
    { DefNum: 7622, Category: "AdjTypes", ItemName: "Courtesy", ItemValue: "-", ItemOrder: 91, IsHidden: false },
  ],
  ProcedureCodes: [{ CodeNum: 7631, ProcCode: "EX004", Descript: "Sample cleaning" }],
};

/** `count`: how many insurance plans there are. */
export function makePlans({ refuse, needs, count = 260, people = [] }) {
  const none = {
    ExamFreqLimit: -1,
    XrayFreqLimit: -1,
    ProphyFreqLimit: -1,
    FluorideFreqLimit: -1,
    PerioFreqLimit: -1,
    LimitedExamFreqLimit: -1,
    PAFreqLimit: -1,
    AnnualMax: -1,
  };
  const discount = (DiscountPlanNum, Description, more) => ({
    DiscountPlanNum,
    Description,
    FeeSchedNum: 7611,
    DefNum: 7621,
    IsHidden: false,
    PlanNote: "",
    ...none,
    PatCount: 0,
    ...more,
  });
  let discounts = [
    discount(52, "Members, family", { PatCount: people.length, ExamFreqLimit: 2, ProphyFreqLimit: 2, AnnualMax: 1500 }),
    discount(51, "Members, adult", { PlanNote: "Paid once a year, in January." }),
    discount(50, "Members 2024", { FeeSchedNum: 7612, IsHidden: true, PatCount: 1 }),
  ];
  const plans = Array.from({ length: count }, (_, at) => {
    const EmpName = employers[at % employers.length];
    return {
      PlanNum: 7000 + at,
      ETag: '"1"',
      CarrierNum: 1 + (at % carriers.length),
      CarrierName: carriers[at % carriers.length],
      Phone: "5035550199",
      Address: "1 Example Street",
      City: "Sampletown",
      State: "OR",
      Zip: "97000",
      ElectID: "99999",
      NoSendElect: at % 7 === 0 ? "NoSendElect" : "SendElect",
      IsCDA: false,
      EmployerNum: EmpName ? 1 + (at % employers.length) : null,
      EmpName,
      GroupNum: String(1000 + at),
      GroupName: `Group ${at + 1}`,
      PlanType: at % 2 ? "p" : "",
      IsHidden: false,
      TrojanID: "",
      FeeSched: null,
      CopayFeeSched: null,
      AllowedFeeSched: null,
      ManualFeeSchedNum: null,
      IsBlueBookEnabled: false,
      SubscriberCount: at % 6,
      NoBillIns: null,
    };
  });
  const has = (text, part) => (text ?? "").toLowerCase().includes((part ?? "").toLowerCase());
  const read = (query) => {
    const found = plans.filter(
      (one) =>
        (query.get("WithHidden") === "true" || !one.IsHidden) &&
        ["EmpName", "CarrierName", "GroupName", "GroupNum"].every((name) => has(one[name], query.get(name))) &&
        has(String(one.PlanNum), query.get("PlanNumHas")),
    );
    const by = query.get("OrderBy") === "Employer" ? ["EmpName", "CarrierName"] : ["CarrierName", "EmpName"];
    const key = (one) => by.map((name) => one[name] ?? "￿").join(" ");
    found.sort((one, other) => key(one).localeCompare(key(other)) || one.PlanNum - other.PlanNum);
    const from = Number(query.get("Offset") ?? 0);
    return {
      Items: found.slice(from, from + Number(query.get("Limit") ?? 1000)),
      Count: found.length,
      Next: null,
      Covers: { PatNums: [] },
      ServerDateTime: "2027-01-12T09:00:00-08:00",
    };
  };
  const find = (number) => {
    const one = discounts.find(({ DiscountPlanNum }) => DiscountPlanNum === Number(number));
    if (!one) throw refuse(404, "not_found", "No such discount plan");
    return one;
  };
  const isUnused = (one) => !one.IsHidden && one.SubscriberCount === 0;
  return {
    read,
    plans: () => plans,
    discounts: () => discounts,
    /** Of one discount plan: GET, PUT, and its patients. */
    one(method, number, { body, session }) {
      const plan = find(number);
      if (method === "GET") return plan;
      needs(session, "InsPlanEdit");
      const next = { ...plan, ...body };
      discounts = discounts.map((each) => (each === plan ? next : each));
      return next;
    },
    patients: (number) => ({
      Items: people.slice(0, find(number).PatCount).map(({ PatNum, LName, FName }) => ({
        ...{ PatNum, LName, FName, MiddleI: "", Preferred: "" },
      })),
    }),
    routes: {
      "GET /discountplans": ({ query }) => ({
        Items: discounts.filter(
          (one) => query.get("IsHidden") === null || String(one.IsHidden) === query.get("IsHidden"),
        ),
        Next: null,
        ServerDateTime: "2027-01-12T09:00:00-08:00",
      }),
      "POST /discountplans": ({ body, session }) => {
        needs(session, "InsPlanEdit");
        const made = { ...none, ...body, DiscountPlanNum: 60 + discounts.length, PatCount: 0 };
        discounts = [...discounts, made];
        return made;
      },
      "GET /insplans/Shown": ({ query }) => read(query),
      "GET /insplans/Unused": ({ session }) => {
        needs(session, "InsPlanEdit");
        return { Count: plans.filter(isUnused).length };
      },
      "POST /insplans/HideUnused": ({ session }) => {
        needs(session, "InsPlanEdit");
        const unused = plans.filter(isUnused);
        for (const one of unused) one.IsHidden = true;
        return { Count: unused.length };
      },
      "POST /insplanpreferences/Set": ({ body, session }) => {
        needs(session, "ProcCodeEdit", "InsPlanEdit");
        for (const one of plans) if (body.PlanNums.includes(one.PlanNum)) one.NoBillIns = body.ValueString;
        return {};
      },
    },
  };
}
