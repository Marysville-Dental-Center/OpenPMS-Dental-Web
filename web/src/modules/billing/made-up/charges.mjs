// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs of finance, late and repeating charges, one of which did not get to its end: made up.
import { before } from "./claims.mjs";

export function chargeAnswers(today, Refusal) {
  const run = (RunNum, JobType, more) => ({
    RunNum,
    JobNum: 7,
    JobType,
    Trigger: "Manual",
    State: "Succeeded",
    Total: 14,
    Done: 14,
    ...more,
  });
  const runs = new Map([
    [
      40,
      run(40, "LateCharges", {
        State: "PartlySucceeded",
        Done: 11,
        ChargeDate: before(today, 30),
        AdjustmentsMade: 11,
        AdjustmentsTotal: 148.5,
        Failed: 3,
        CanContinue: true,
        Failures: [
          [662, "The account was open on another computer"],
          [663, "The billing type was changed meanwhile"],
          [655, "The save stopped part-way", 88],
        ].map(([PatNum, Reason, LedgerSaveNum = null]) => ({ PatNum, Code: "not_made", Reason, LedgerSaveNum })),
        References: [
          [662, "Draft, Lena"],
          [663, "Mock, Hugo"],
          [655, "Test, Ben"],
        ].map(([Num, Name]) => ({ Kind: "Patient", Num, Text: `patient ${Num}`, Name })),
      }),
    ],
  ]);
  /** It runs for one look, and is over at the next. */
  const start = (JobType, more) => {
    const RunNum = 41 + runs.size;
    runs.set(RunNum, run(RunNum, JobType, more));
    return { ...run(RunNum, JobType, more), State: "Running", Done: 5 };
  };
  const changed = (body) => ({
    Changed:
      body.ProcCode === "EX003" && body.ChargeAmt === 32
        ? [
            [1, 440, "Model", "Carla"],
            [2, 105, "Pattern", "Dan"],
          ].map(([RepeatChargeNum, PatNum, LName, FName]) => ({
            RepeatChargeNum,
            PatNum,
            IsEnabled: true,
            PatientName: { PatNum, LName, FName, MiddleI: "", Preferred: "" },
          }))
        : [],
    LedgerSaveNum: body.PreviewOnly ? 0 : 12,
  });
  const answers = Object.entries({
    "GET /workflow/alerts": () => ({
      Items:
        runs.get(40).CanContinue === true
          ? [
              {
                AlertNum: 1,
                Kind: "NeedsPerson",
                Severity: "Warning",
                State: "Open",
                Title: "Late charges are not finished",
                Code: "charges_stopped.40",
                Occurrences: 1,
                DateTimeRaised: `${before(today, 30)}T09:00:00-08:00`,
              },
            ]
          : [],
      Next: null,
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
    "GET /workflow/billingchargeruns/{}": ({ nums }) => {
      const found = runs.get(nums[0]);
      if (!found) throw new Refusal(404, "not_found", "The run does not exist");
      return found;
    },
    "POST /workflow/billingcharges/FinanceCharges": ({ body }) => {
      if (body.Answers?.low_apr === "No") throw new Refusal(409, "cancelled", "Nothing was started");
      if (body.APR === 1 && !body.Answers)
        throw new Refusal(409, "question", "A question", {
          question: {
            code: "low_apr",
            text: "The APR is much lower than normal. Do you wish to proceed?",
            choices: ["Yes", "No"].map((value) => ({ value, label: value })),
          },
        });
      return start("FinanceCharges", {
        Kind: body.Kind,
        ChargeDate: body.ChargeDate,
        AdjustmentsMade: 14,
        AdjustmentsTotal: 96.4,
      });
    },
    "POST /workflow/billingcharges/FinanceCharges/Undo": ({ body }) =>
      start("FinanceCharges", {
        ...body,
        IsUndo: true,
        AdjustmentsDeleted: 13,
        SkippedPatNums: [440],
        SkippedPatients: [
          {
            PatNum: 440,
            References: [{ Kind: "Patient", Num: 440, Text: "patient 440", Name: "Model, Carla" }],
          },
        ],
      }),
    "POST /workflow/billingcharges/LateCharges": ({ body }) => {
      if (body.ContinueRunNum) runs.set(40, { ...runs.get(40), CanContinue: false });
      return start("LateCharges", {
        ChargeDate: body.ChargeDate ?? before(today, 30),
        AdjustmentsMade: 14,
        AdjustmentsTotal: 190,
      });
    },
    "POST /workflow/billingcharges/LateCharges/Undo": ({ body }) => {
      runs.set(40, { ...runs.get(40), CanContinue: false });
      return start("LateCharges", { ...body, IsUndo: true, AdjustmentsDeleted: 11 });
    },
    "POST /workflow/billingcharges/RepeatingCharges": () =>
      start("RepeatingCharges", { ProceduresAdded: 9, ClaimsAdded: 2 }),
    "POST /repeatcharges/ChangeAmounts": ({ body }) => changed(body),
  });
  return { answers, start };
}
