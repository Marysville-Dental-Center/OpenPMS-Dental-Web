// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the Overview of a patient, in the shapes of the API's specification, for the made-up web server (pretend.mjs).
// The people are those of people.mjs. What is fixed there to December 31, 2026 moves along here, so that this day is always today.
//
//   912   Ines Demo: a visit today who has arrived, insurance, much that happened, something to do, a family
//   1204  Eva Model, a new patient: a visit in a week, no insurance, little that happened, nobody else
//   105   Dan Pattern: no visit, a discount plan, insurance that has ended, an overdue recall
//   917   the account can't be read
//   918   deleted by somebody else
//   others  nothing at all. Archived ones need a permission
import { at, now } from "../src/modules/appointments/made-up/day.mjs";
import { ageOn, inesDemo, people, staff } from "./people.mjs";

const { day: today } = now();
const ms = (day) => Date.parse(`${day}T12:00:00Z`);
const moved = ms(today) - ms("2026-12-31");
/** The day that is as far from today as the given one is from December 31, 2026. */
const on = (day) => new Date(ms(day) + moved).toISOString().slice(0, 10);
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** "2026-12-31T09:00" */
const moment = (text) => at(on(text.slice(0, 10)), minutes(text.slice(11) || "00:00"));

/** What is in no other made-up part's lists. The numbers of the staff are 21 and up, in their order. */
const first = 21;
const [frontDesk, drExample, , muster] = staff.map((_, index) => first + index);
export const lists = {
  Defs: [
    [701, "PaymentTypes", "Check"],
    [702, "PaymentTypes", "Card"],
    [711, "AdjTypes", "Courtesy"],
    [721, "CommLogTypes", "Insurance"],
  ].map(([DefNum, Category, ItemName], ItemOrder) => ({
    DefNum,
    Category,
    ItemOrder,
    ItemName,
    ItemValue: "",
    ItemColor: -1,
    IsHidden: false,
  })),
  // Hidden where one chooses, as they have no column in the made-up book.
  Providers: staff.map(({ Title, LName, FName }, index) => ({
    ProvNum: first + index,
    Abbr: [Title, FName, LName].filter(Boolean).join(" "),
    LName,
    FName,
    ItemOrder: first + index,
    IsHidden: true,
  })),
  Userods: staff.map(({ Title, FName, LName }, index) => ({
    UserNum: first + index,
    UserName: [Title, FName, LName].filter(Boolean).join(" "),
  })),
};

// ---- Visits and the family ----

const visit = (AptNum, AptDateTime, ProcDescript, more = {}) => ({
  AptNum,
  ETag: "1",
  AptStatus: "Scheduled",
  UnschedStatus: null,
  AptDateTime,
  Pattern: "XXXXXX",
  ProvNum: drExample,
  ProvHyg: null,
  IsHygiene: false,
  ClinicNum: null,
  Op: 2,
  NextAptNum: null,
  ItemOrderPlanned: 0,
  ProcDescript,
  Note: "",
  ...more,
});
const recall = (DateDue) => ({ RecallNum: 1, DateDue: on(DateDue), DateScheduled: null, IsDisabled: false });
const member = ({ PatNum, LName, FName, Birthdate, Age }, due) => ({
  PatNum,
  LName,
  FName,
  MiddleI: "",
  Preferred: "",
  Position: "Single",
  Gender: "Unknown",
  AgeYears: Birthdate ? ageOn(today, Birthdate) : Age,
  Recall: due ? recall(due) : null,
});
const dues = { 912: inesDemo.Recall.Due, 913: "2026-11-20", 105: "2026-10-17" };
/** Everybody with the same guarantor, who comes first. */
const familyOf = (patient) => {
  const family = people.filter(({ Guarantor }) => Guarantor === patient.Guarantor);
  return (family.length > 0 ? family : [patient]).map((one) => member(one, dues[one.PatNum]));
};

const visits = {
  912: inesDemo.Visits.map(({ At, Was, ToothNum, Is }, index) =>
    visit(9101 + index, moment(At), ToothNum ? `${Was} #${ToothNum}` : Was, { AptStatus: Is }),
  ),
  1204: [visit(9111, moment("2027-01-07T10:00"), "Cleaning, exam", { ProvHyg: muster, IsHygiene: true, Op: 4 })],
  105: [
    visit(9121, null, "Crown #3", { AptStatus: "UnschedList" }),
    visit(9122, null, "Filling #30", { AptStatus: "Planned" }),
  ],
};
const arrived = inesDemo.Visits.findIndex(({ ArrivedAt }) => ArrivedAt);
const times = {
  [9101 + arrived]: {
    Confirmed: 503,
    DateTimeArrived: at(today, minutes(inesDemo.Visits[arrived].ArrivedAt)),
  },
  9111: { Confirmed: 502 },
};

// ---- Money ----

const aging = (PatNum, BalTotal, InsEst, PatEstBal) => ({
  PatNum,
  Guarantor: PatNum,
  DateAsOf: today,
  Bal0To30: BalTotal,
  Bal31To60: 0,
  Bal61To90: 0,
  BalOver90: 0,
  BalTotal,
  InsEst,
  InsWriteOffEst: 0,
  EstBal: BalTotal - InsEst,
  PatEstBal,
  Unearned: 0,
});
const entry = (Type, day, more) => ({ Type, PatNum: 912, Date: on(day), Balance: 0, ...more });
/** Codes of treatment-plans.mjs: 501 is EX001. */
const work = (day, CodeNum, ToothNum, Charge) =>
  entry("Procedure", day, {
    ProvNum: drExample,
    Charge,
    Procedure: { CodeNum, ToothNum, ProcNumLab: null, IsSigned: true },
  });
const claim = (ClaimNum, ClaimType, ClaimStatus, ClaimFee, sent, received) => ({
  ClaimNum,
  ClaimType,
  ClaimStatus,
  ClaimFee,
  CarrierNum: 41,
  DateSent: on(sent),
  ...(received && { DateReceived: on(received) }),
});

const { Account } = inesDemo;
const [, , , december] = inesDemo.Visits;
const preAuthorization = inesDemo.PreAuthorizations[0];
const entries = [
  work("2026-12-16", 505, "30", 74.25),
  work("2026-12-16", 506, "31", 85),
  entry("Claim", "2026-12-16", { Claim: claim(4471, "P", "S", december.Claim, "2026-12-17") }),
  entry("Claim", preAuthorization.Sent, {
    Claim: claim(4460, "PreAuth", "R", 1240, preAuthorization.Sent, preAuthorization.Answered),
  }),
  entry("Payment", "2026-12-10", { Credit: 70, Payment: { PayNum: 8101, PayType: 702, PayAmt: 70 } }),
  work("2026-11-12", 504, "", 110),
  entry("Adjustment", "2026-11-12", { Credit: 20, Adjustment: { AdjNum: 61, AdjType: 711, AdjNote: "" } }),
  entry("Statement", "2026-10-28", { Statement: { StatementNum: 51, IsSent: true, Mode_: "Mail", Note: "" } }),
  work("2026-09-15", 510, "19", 260),
  entry("Claim", "2026-09-15", { Claim: claim(4302, "P", "R", 260, "2026-09-16", "2026-10-06") }),
  entry("InsPayment", "2026-10-06", { Credit: 208, InsPayment: { ClaimNum: 4302, InsPayAmt: 208, WriteOff: 20 } }),
];
const account = (PatNum) => {
  const isInes = PatNum === 912;
  return {
    PatNum,
    IsFamily: false,
    Aging: isInes ? aging(912, 318.9, Account.InsEst, Account.PatientPart) : aging(PatNum, 0, 0, 0),
    Balances: isInes
      ? [
          { PatNum: 911, Balance: 106.5 },
          { PatNum: 912, Balance: Account.BalTotal },
          { PatNum: 913, Balance: 0 },
        ]
      : [{ PatNum, Balance: 0 }],
    InsEstimates: isInes ? [{ PatNum: 912, InsPayEst: Account.InsEst, WriteOff: 0 }] : [],
    Entries: isInes ? entries : [],
    CommLog: isInes
      ? [
          {
            Type: "Email",
            Number: 71,
            PatNum,
            DateTime: moment("2026-11-30T11:00"),
            Note: "Your estimate",
            IsUnsent: false,
          },
        ]
      : [],
    DiscountPlanSub: PatNum === 105 ? { DiscountSubNum: 1 } : null,
    DiscountPlan: PatNum === 105 ? { Description: "Sample savings plan" } : null,
    ETags: [],
    Covers: { PatNums: [PatNum] },
  };
};

const covered = (plan, index, more) => ({
  PatPlan: { PatPlanNum: 31 + index, Ordinal: index + 1, IsPending: false },
  InsSub: { InsSubNum: 121 + index },
  InsPlan: { PlanNum: 21 + index, GroupName: plan.PlanName },
  Carrier: plan.CarrierName ? { CarrierNum: 41 + index, CarrierName: plan.CarrierName } : null,
  IsTerminated: false,
  AnnualMax: plan.AnnualMax,
  Remaining: plan.AnnualMax - plan.Used,
  RemainingAfterPending: plan.Left,
  Deductible: 50,
  DeductibleRemaining: plan.IsDeductibleMet ? 0 : 50,
  ...more,
});
const coverages = {
  912: inesDemo.Insurance.map((plan, index) => covered(plan, index)),
  105: [
    covered(inesDemo.Insurance[0], 0, { IsTerminated: true, InsSub: { InsSubNum: 125, DateTerm: on("2026-11-30") } }),
  ],
};

// ---- What was said, and what is to do ----

const commlog = (CommlogNum, PatNum, when, Mode_, SentOrReceived, Note, CommType = null) => ({
  CommlogNum,
  PatNum,
  CommDateTime: moment(when),
  CommType,
  Note,
  Mode_,
  SentOrReceived,
  UserNum: frontDesk,
});
const commlogs = [
  commlog(6101, 912, "2026-12-29T16:10", "Text", "Received", "Confirmed, see you Thursday."),
  commlog(6100, 912, "2026-12-22T10:05", "Phone", "Sent", "Asked for the new insurance card.", 721),
  commlog(6111, 1204, "2026-12-28T09:20", "Text", "Sent", "Confirmation for the first visit"),
  commlog(6110, 1204, "2026-12-21T13:45", "Phone", "Received", "Asked for a first visit"),
];
const form = (EFormDefNum, Description, more = {}) => ({
  EFormDefNum,
  Description,
  IsDue: true,
  Reason: "Once",
  LastCompleted: null,
  ...more,
});
const forms = {
  912: [form(1, "Medical history", { LastCompleted: moment("2025-11-26T09:00") })],
  1204: [form(1, "Medical history", { RequiredBeforeVisit: true }), form(2, "Privacy notice")],
};
const task = (TaskNum, when, UserNum, Descript) => ({
  TaskNum,
  KeyNum: 912,
  Descript,
  TaskStatus: "New",
  ObjectType: "Patient",
  UserNum,
  DateTimeEntry: moment(when),
  DescriptOverride: "",
});
const tasks = [
  task(5101, "2026-12-31T08:52", muster, "Copy the new insurance card"),
  task(5100, "2026-12-22T10:10", frontDesk, "Ask for the new insurance card"),
];

// ---- Which address has which answer ----

const lab = { LabCaseNum: 1, DateTimeRecd: at(on(inesDemo.LabCase.Received), 600) };

/** `patients`: those of the made-up web server. `refuse(status, code, title, more)` makes what is thrown. */
export function overviewAnswers(patients, refuse) {
  const may = (session, ...permissions) => {
    if (!permissions.some((one) => session.user.has.includes(one)))
      throw refuse(403, "permission_denied", "You are not authorized for this.", { Permissions: permissions });
  };
  const patientOf = (session, number) => {
    const patient = patients.find((one) => one.PatNum === Number(number));
    if (!patient) throw refuse(404, "not_found", "There is no such patient.");
    if (patient.PatStatus === "Archived" && !session.user.has.includes("ArchivedPatientSelect"))
      throw refuse(403, "patient_archived", "The patient is archived.", { Permissions: ["ArchivedPatientSelect"] });
    return patient;
  };
  const taskOf = (number) => {
    const task = tasks.find(({ TaskNum }) => TaskNum === Number(number));
    if (!task) throw refuse(404, "not_found", "There is no such task.");
    return task;
  };
  const list = (Items) => ({ Items, Next: null });
  const ofPatient = (query) => Number(query.get("PatNum"));
  return [
    [
      /^GET \/api\/v1\/patients\/(\d+)\/AppointmentsShown$/,
      (session, _, number) => {
        const patient = patientOf(session, number);
        const { PatNum, LName, FName, Preferred } = patient;
        return {
          Items: visits[PatNum] ?? [],
          Undated: [],
          Patient: {
            PatNum,
            LName,
            FName,
            MiddleI: "",
            Preferred,
            PatStatus: PatNum === 918 ? "Deleted" : "Patient",
            ApptModNote: "",
            PlannedIsDone: false,
            AskToArriveEarly: 0,
            PriProv: drExample,
            SecProv: null,
            ClinicNum: null,
            DateFirstVisit: null,
            HasCompletedProcedures: PatNum === 912,
            IsScheduleRestricted: PatNum === 915,
            MergedInto: [],
          },
          Family: familyOf(patient),
          FamFinUrgNote: "",
          Covers: { PatNums: [PatNum] },
        };
      },
    ],
    [
      /^GET \/api\/v1\/appointments\/(91\d\d)$/,
      (session, _, number) => {
        may(session, "AppointmentsModule", "ChartModule");
        return { AptNum: Number(number), Confirmed: 501, ...times[number] };
      },
    ],
    [
      /^GET \/api\/v1\/labcases$/,
      (session, query) => {
        may(session, "AppointmentsModule", "ChartModule", "TPModule");
        return list(query.get("AptNum") === String(9101 + arrived) ? [lab] : []);
      },
    ],
    [
      /^GET \/api\/v1\/accountmodules\/(\d+)$/,
      (session, _, number) => {
        may(session, "AccountModule");
        const { PatNum } = patientOf(session, number);
        if (PatNum === 917) throw refuse(500, "internal", "Something went wrong in the server.");
        return account(PatNum);
      },
    ],
    [
      /^GET \/api\/v1\/familymodules\/(\d+)$/,
      (session, _, number) => {
        may(session, "FamilyModule");
        const { PatNum } = patientOf(session, number);
        const { DiscountPlanSub, DiscountPlan } = account(PatNum);
        return { PatNum, DiscountPlanSub, DiscountPlan };
      },
    ],
    [
      /^GET \/api\/v1\/patplans\/Summary$/,
      (session, query) => {
        may(session, "FamilyModule", "TPModule", "ClaimView", "AccountModule");
        return { PatNum: ofPatient(query), Items: coverages[ofPatient(query)] ?? [] };
      },
    ],
    [
      /^GET \/api\/v1\/commlogs$/,
      (session, query) => {
        may(session, "FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule", "TPModule");
        return list(commlogs.filter(({ PatNum }) => PatNum === ofPatient(query)));
      },
    ],
    [
      /^GET \/api\/v1\/forms\/due$/,
      (session, query) => {
        may(session, "FamilyModule", "EFormEdit");
        const PatNum = ofPatient(query);
        return { PatNum, Items: forms[PatNum] ?? [], ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^GET \/api\/v1\/tasks$/,
      (_, query) =>
        list(tasks.filter((one) => one.KeyNum === Number(query.get("KeyNum")) && one.TaskStatus !== "Done")),
    ],
    [
      /^POST \/api\/v1\/tasks\/(\d+)\/Done$/,
      (_, _query, number) => Object.assign(taskOf(number), { TaskStatus: "Done", NextTaskNum: null }),
    ],
    [
      /^POST \/api\/v1\/tasks\/(\d+)\/Reopen$/,
      (_, _query, number) => Object.assign(taskOf(number), { TaskStatus: "Viewed" }),
    ],
  ];
}
