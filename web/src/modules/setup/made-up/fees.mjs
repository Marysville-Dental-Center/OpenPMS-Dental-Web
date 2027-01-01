// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up groups of clinics, notes of fee schedules, runs of the fee tools, and insurance plans.

const plan = (PlanNum, EmpName, CarrierName, GroupNum, GroupName, PlanType, FeeSched, more = {}) => ({
  PlanNum,
  ETag: '"1"',
  CarrierNum: 1,
  CarrierName,
  EmpName,
  GroupNum,
  GroupName,
  PlanType,
  FeeSched,
  CopayFeeSched: null,
  AllowedFeeSched: null,
  ManualFeeSchedNum: null,
  IsBlueBookEnabled: false,
  IsHidden: false,
  SubscriberCount: 3,
  ...more,
});

export function makeFees({ lists, refuse, check, touch, table }) {
  lists.Clinics = [
    { ClinicNum: 71, Abbr: "North", Description: "Made-up North", IsHidden: false, ItemOrder: 0 },
    { ClinicNum: 72, Abbr: "West", Description: "Made-up West", IsHidden: false, ItemOrder: 1 },
    { ClinicNum: 73, Abbr: "South", Description: "Made-up South", IsHidden: false, ItemOrder: 2 },
  ];
  const own = {
    Groups: [{ FeeSchedGroupNum: 1, Description: "North and West", FeeSchedNum: 52, ClinicNums: "71,72" }],
    Notes: [
      {
        FeeSchedNoteNum: 1,
        FeeSchedNum: 51,
        ClinicNums: "",
        Note: "Made-up note: looked through for the new year.",
        DateEntry: "2027-01-02",
        SecUserNumEntry: 1,
      },
    ],
  };
  // `table` reads its rows from the lists; these two are none of the practice's lists.
  for (const [name, rows] of Object.entries(own)) Object.defineProperty(lists, name, { value: rows });
  const plans = [
    plan(801, "Example Works", "Made-up Insurance", "G-1", "Example", "p", 51),
    plan(802, "Model Motors", "Made-up Insurance", "G-2", "Model", "", null, { IsBlueBookEnabled: true }),
    plan(803, null, "Sample Mutual", "G-3", "Own plan", "p", 52),
  ];
  const nothing = {
    Done: 0,
    Total: 0,
    FeeScheds: 0,
    Inserted: 0,
    Updated: 0,
    Deleted: 0,
    Unchanged: 0,
    Skipped: 0,
    Procedures: 0,
    Message: "",
  };
  const runs = new Map();
  const schedOf = (given) => given.FeeSchedNum ?? null;
  return {
    ...table("feescheds", "FeeScheds", "FeeSchedNum"),
    "POST /api/v1/feescheds/Reorder": (_user, { Items }) => {
      for (const { FeeSchedNum, ItemOrder } of Items)
        lists.FeeScheds.find((one) => one.FeeSchedNum === FeeSchedNum).ItemOrder = ItemOrder;
    },
    "POST /api/v1/feescheds/CleanUp": () => ({ Count: 0 }),
    "POST /api/v1/feescheds/HideUnused": () => ({ Count: 2 }),
    "GET /api/v1/backups/Status": () => ({
      State: "Good",
      CanStart: false,
      RecentEnoughHours: 24,
      IsRecentEnough: true,
      LastGoodAt: "2027-01-12T03:00:00-08:00",
    }),
    "POST /api/v1/backups/StepsWithout": () => undefined,
    "POST /api/v1/audit/trail/Printing": () => undefined,
    ...table("feeschednotes", "Notes", "FeeSchedNoteNum", { SecUserNumEntry: 1 }),
    "GET /api/v1/feeschednotes": (_user, { FeeSchedNum }) => ({
      Items: own.Notes.filter((one) => one.FeeSchedNum === Number(FeeSchedNum)),
      Next: null,
    }),
    ...table("feeschedgroups", "Groups", "FeeSchedGroupNum"),
    "GET /api/v1/feeschedgroups": (_user, { FeeSchedNum }) => ({
      Items: own.Groups.filter((one) => !FeeSchedNum || one.FeeSchedNum === Number(FeeSchedNum)),
      Next: null,
    }),
    "POST /api/v1/feeschedgroups/Save": (_user, body, _number, ifMatch) => {
      const { FeeSchedGroupNum, Description, ClinicNums } = body;
      if (FeeSchedGroupNum) check(`feeschedgroups ${FeeSchedGroupNum}`, ifMatch);
      const fields = { Description, FeeSchedNum: schedOf(body), ClinicNums: ClinicNums.join(",") };
      let row = own.Groups.find((one) => one.FeeSchedGroupNum === FeeSchedGroupNum);
      if (row) Object.assign(row, fields);
      else {
        row = { FeeSchedGroupNum: own.Groups.length + 2, ...fields };
        own.Groups.push(row);
      }
      touch(`feeschedgroups ${row.FeeSchedGroupNum}`);
      return { ...row };
    },
    "POST /api/v1/fees/ToolRuns": (_user, { Kind, Answers = {}, ProvNum }) => {
      if (Kind === "Increase" && ProvNum && !Answers.only_overrides)
        throw refuse(409, "question", "One question", {
          question: {
            code: "only_overrides",
            text: "There is 1 fee of this provider's own among 5. Only that is increased. Continue?",
            choices: [
              { value: "Yes", label: "Yes" },
              { value: "No", label: "No" },
            ],
          },
        });
      const RunNum = runs.size + 1;
      const end = { ...nothing, Total: 5, Done: 5, Updated: Kind === "UpdateFees" ? 0 : 5, Procedures: 0 };
      runs.set(RunNum, { RunNum, State: "Done", ...end, ...(Kind === "UpdateFees" && { Procedures: 31 }) });
      return { RunNum, State: "Running", ...nothing, Total: 5, Done: 2 };
    },
    "GET /api/v1/fees/ToolRuns/{}": (_user, _given, number) => runs.get(number),
    "POST /api/v1/fees/ToolRuns/{}/Cancel": (_user, _given, number) => {
      runs.set(number, { ...runs.get(number), State: "Cancelled" });
      return runs.get(number);
    },
    "GET /api/v1/insplans/Shown": (_user, { CarrierName = "", FeeSchedNum, FeeSchedNumNot, Limit }) => {
      const Items = plans.filter(
        (one) =>
          one.CarrierName.toLowerCase().includes(CarrierName.toLowerCase()) &&
          (!FeeSchedNum || one.FeeSched === Number(FeeSchedNum)) &&
          (!FeeSchedNumNot || one.FeeSched !== Number(FeeSchedNumNot)),
      );
      return { Items: Limit === "0" ? [] : Items, Count: Items.length, Next: null };
    },
    "POST /api/v1/insplans/ChangeFeeSched": (_user, body) => {
      for (const one of plans) if (body.PlanNums.includes(one.PlanNum)) one.FeeSched = schedOf(body);
      return { Count: body.PlanNums.length };
    },
    "POST /api/v1/insplans/ChangePlanType": (_user, { PlanNums, PlanType }) => {
      for (const one of plans) if (PlanNums.includes(one.PlanNum)) one.PlanType = PlanType;
      return { Count: PlanNums.length };
    },
  };
}
