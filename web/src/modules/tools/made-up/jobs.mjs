// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the small jobs, Database Maintenance and Backup.
import { people } from "../../../../dev/people.mjs";

export function jobRoutes({ today, needs, refuse }) {
  const statuses = new Map(people.slice(5).map(({ PatNum }) => [PatNum, "Patient"]));
  const runs = new Map();
  let nextRun = 88;
  /** Each look at a run finds it further on. */
  const begin = (run) => {
    runs.set(nextRun, { RunNum: nextRun, Done: 0, Total: 4, ...run });
    return runs.get(nextRun++);
  };
  const look = (RunNum, step) => {
    const run = runs.get(RunNum);
    if (!run) throw refuse(404, "not_found", "No such run");
    step(run);
    return run;
  };
  const hidden = new Map([["AppointmentsNoPattern", { IsHidden: true, IsOld: false, DateLastRun: null }]]);
  hidden.set("PerioMeasureDuplicateMissingTeeth", {
    IsHidden: false,
    IsOld: true,
    DateLastRun: "2026-11-02T18:00:00-08:00",
  });
  const noted = [];
  const dated = new Set();
  const checks = () => ({ Items: [...hidden].map(([Check, one]) => ({ Check, ...one })) });
  /** As the server: a few checks don't have all modes, and one is for a patient's family only. */
  const hasMode = (name, Check, { Mode, PatNum }) => {
    if (["PatientMissing", "OrthoChartDeleteDuplicates"].includes(Check)) return Mode === "Fix";
    if (Check === "ClaimPaymentCheckAmt") return (name === "runpatientsMaintenanceCheck") === (Mode === "Breakdown");
    return Check !== "ProcedurelogDeletedWithAttachedIncome" || Boolean(PatNum);
  };
  const check = (name, found) => {
    return ({ body, session }) => {
      needs(session, "Setup");
      const Check = body.Check ?? body.Name ?? name;
      if (!hasMode(name, Check, body)) throw refuse(400, "validation_failed", "This check does not have the mode.");
      const count = found[Check] ?? 0;
      noted.unshift({
        StartedAt: `${today}T17:00:00-08:00`,
        EndedAt: `${today}T17:00:02-08:00`,
        UserNum: session.user.UserNum,
        ClientNum: 1,
        Operation: name,
        Check,
        Mode: body.Mode,
        PatNum: body.PatNum ?? null,
        Outcome: "Done",
        NumberFound: count,
        ProblemCode: null,
      });
      const word = body.Mode === "Fix" ? "fixed" : "found";
      return {
        Check,
        Mode: body.Mode,
        NumberFound: count,
        Count: count,
        Log: count ? `${Check}: ${count} ${word}` : "",
        References:
          count && body.Mode === "Breakdown" ? [{ Kind: "Patient", Num: 912, Text: "patient 912", PatNum: 912 }] : [],
      };
    };
  };
  const areas = {
    "/accounts": {},
    "/appointments": { AppointmentsNoDateOrProcs: 2 },
    "/chartmodules": {},
    "/claims": { ClaimDeleteWithNoClaimProcs: 1 },
    "/clockevents": {},
    "/definitions": {},
    "/documents": {},
    "/insplans": {},
    "/patients": {},
    "/payments": {},
    "/procedurelogs": {},
    "/programs": {},
    "/supplies": {},
    "/tasks": {},
    "/treatplans": { CreateMissingActiveTPs: 3 },
    "/userods": {},
  };
  return {
    "POST /patients/ReformatPhoneNumbers": () => ({ Patients: 12, EmergencyContacts: 1, Carriers: 0 }),
    "POST /payplans/ClosePaid": ({ body }) =>
      body.AfterPayPlanNum
        ? { NextAfterPayPlanNum: null, PayPlanNums: [61], Skipped: [] }
        : { NextAfterPayPlanNum: 50, PayPlanNums: [3, 7], Skipped: [] },
    "POST /procedurelogs/Lock": () => ({ Locked: 23 }),
    "GET /patients/ForStatus": ({ query, session }) => {
      needs(session, "SecurityAdmin");
      const all = people
        .filter(({ PatNum }) => statuses.get(PatNum) === query.get("PatStatus"))
        .map(({ PatNum, LName, FName, Birthdate }) => ({
          PatNum,
          LName,
          FName,
          MiddleI: "",
          PatStatus: statuses.get(PatNum),
          Birthdate,
          ClinicNum: null,
        }));
      const from = Number(query.get("Offset") ?? 0);
      return { Items: all.slice(from, from + Number(query.get("Limit") ?? 1000)), Count: all.length, Next: null };
    },
    "POST /patients/SetStatuses": ({ body }) => {
      const [first, ...others] = body.PatNums;
      const isRefused = body.PatNums.length > 1;
      const changed = isRefused ? others : [first];
      for (const number of changed) statuses.set(number, body.PatStatus);
      return { PatNums: changed, Refused: isRefused ? [{ PatNum: first, Code: "email_taken" }] : [] };
    },
    "POST /insplans/{}/MoveSubscribers": () => begin({ State: "Running", SubscribersMoved: 0, Message: "" }),
    "GET /insplans/MoveRuns/{}": ({ nums: [RunNum] }) =>
      look(RunNum, (run) => {
        Object.assign(run, { Done: run.Total, State: "Done", SubscribersMoved: 4 });
      }),
    "POST /workflow/billingcharges/FamilyBalancer": ({ body }) =>
      body.PreviewOnly
        ? { Families: 4, TransfersToDelete: body.DeleteTransfers ? 6 : 0, PaymentsKept: 1 }
        : begin({
            JobNum: 1,
            JobType: "FamilyBalancer",
            Tool: body.Tool,
            State: "Running",
            Output: [],
            PaymentsMade: 0,
          }),
    "GET /workflow/billingchargeruns/{}": ({ nums: [RunNum], pass }) => {
      if (!runs.has(RunNum)) return pass;
      return look(RunNum, (run) => {
        if (run.State !== "Running") return;
        Object.assign(run, {
          Done: 4,
          State: "Succeeded",
          PaymentsMade: 2,
          Output: ["Guarantor 911: 2 transfers", "Guarantor 105: nothing to do"],
          Message: "4 families, 2 payments.",
        });
      });
    },
    "POST /workflow/runs/{}/Cancel": ({ nums: [RunNum] }) => look(RunNum, (run) => (run.State = "Cancelled")),
    "GET /backups/Status": () => ({
      State: "Good",
      CanStart: true,
      RecentEnoughHours: 24,
      IsRecentEnough: true,
      Label: "Nightly",
      ExpectedEveryHours: 24,
      Covers: ["PracticeRecords", "Files"],
      LastGoodAt: `${today}T03:00:00-08:00`,
      LastRunAt: `${today}T03:20:00-08:00`,
      LastRunResult: "Good",
      LastFailure: null,
      LastElsewhereAt: `${today}T05:00:00-08:00`,
      LastTrialAt: "2026-10-04T12:00:00-07:00",
      LastTrialResult: "Good",
      NotedAt: `${today}T03:20:00-08:00`,
    }),
    "POST /backups/Start": () => ({ State: "Good", CanStart: true }),
    "POST /backups/StepsWithout": () => undefined,
    "POST /securitylogs/DeleteOld": () => ({ DeletedCount: 500, IsDone: true }),
    "POST /emailmessages/DeleteBefore": () => ({ Deleted: 40 }),
    "POST /taskhists/DeleteBefore": () => ({ DeletedCount: 9 }),
    "GET /databasemaintenances/Checks": checks,
    "POST /databasemaintenances/ShowChecks": ({ body }) => {
      for (const name of body.Checks)
        hidden.set(name, { IsOld: false, DateLastRun: null, ...hidden.get(name), IsHidden: body.IsHidden });
      return checks();
    },
    "GET /databasemaintenances/Runs": () => ({ Items: noted, Next: null, ServerDateTime: `${today}T17:00:00-08:00` }),
    ...Object.fromEntries(
      Object.entries(areas).map(([path, found]) => [
        `POST ${path}/MaintenanceCheck`,
        check(`run${path.slice(1)}MaintenanceCheck`, found),
      ]),
    ),
    "POST /emailmessages/Maintenance": check("runEmailMaintenance", {}),
    "POST /databasemaintenances/OldTransactionTexts": ({ body }) => ({
      Mode: body.Mode,
      NumberFound: 1200,
      Texts: 1180,
      Before: "2025-12-31",
      Log: "",
    }),
    "POST /appointments/RefreshDescriptions": () => ({ Count: 31 }),
    "GET /claims/UnattachedPayments": () => ({
      Items: [
        {
          ClaimNum: 5,
          PatNum: 912,
          PatName: "Dummy, Fran",
          CarrierName: "Made-up Dental",
          DateService: "2026-12-01",
          ProvTreat: 1,
          ClinicNum: null,
          ClaimStatus: "R",
          ClaimIdentifier: "912/5",
          FeeBilled: 120,
          InsPayAmt: 80.5,
        },
      ],
      Covers: {},
    }),
    "POST /claimpayments/Fix": () => ({
      PaymentsCreated: 0,
      FutureDated: [{ ClaimNum: 5, PatNum: 912, PatName: "Dummy, Fran", DateService: "2026-12-01" }],
    }),
    "POST /insplans/SetAll": ({ session }) => {
      needs(session, "SecurityAdmin");
      return { Count: 7 };
    },
    "POST /payments/DetachInvalidPayPlans": () => ({
      Splits: [{ Num: 1, PatNum: 912, Amount: 25, Date: "2026-11-25", PayPlanNum: 4 }],
      ClaimProcs: [],
      LedgerSaveNum: 1,
    }),
    "GET /payments/ConversionTransfers": () => ({
      Items: [
        [301, 912, "2026-12-05", true],
        [302, 913, null, false],
      ]
        .filter(([PayNum]) => !dated.has(PayNum))
        .map(([PayNum, PatNum, PayDate, IsConversionTransfer]) => ({
          PayNum,
          PatNum,
          PatientName: { PatNum, LName: "Dummy", FName: "Fran", MiddleI: "", Preferred: "" },
          PayDate,
          DateEntry: "2026-12-05",
          SplitCounts: { Converted: 2, AfterConversion: IsConversionTransfer ? 0 : 1, PayPlan: 0, Unattached: 0 },
          IsConversionTransfer,
        })),
    }),
    "POST /payments/MoveToConversionDate": ({ body }) => {
      for (const one of body.PayNums) dated.add(one);
      return { Moved: body.PayNums, Skipped: [], LedgerSaveNum: 2 };
    },
    "POST /repeatcharges/ChangeAmounts": ({ body }) => ({
      Changed:
        body.ChargeAmt === 20
          ? [
              {
                RepeatChargeNum: 9,
                PatNum: 912,
                PatientName: { PatNum: 912, LName: "Dummy", FName: "Fran", MiddleI: "", Preferred: "" },
                IsEnabled: true,
              },
            ]
          : [],
      LedgerSaveNum: body.PreviewOnly ? 0 : 3,
    }),
    "POST /databasemaintenances/NullTexts": ({ body }) => ({
      Mode: body.Mode,
      NumberFound: 0,
      Columns: [],
      LeftOut: [],
      Log: "",
    }),
  };
}
