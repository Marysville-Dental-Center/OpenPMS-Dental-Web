// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up practice for the appointment book: its lists, and the appointments of any day. Everything is invented, also the codes. The same
// day always has the same appointments, until somebody changes one.

import { allergiesOf, urgentNoteOf } from "../../../../dev/people.mjs";

const argb = (hex) => 0xff000000 | Number.parseInt(hex, 16) | 0;
const two = (number) => String(number).padStart(2, "0");
const offset = (day) => {
  const text = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${day}T20:00:00Z`))
    .find((part) => part.type === "timeZoneName").value;
  return text.slice(3) || "+00:00";
};
/** A time of day as the API writes it. */
export const at = (day, minutes) => `${day}T${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00${offset(day)}`;
const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  dateStyle: "short",
  timeStyle: "medium",
  hourCycle: "h23",
});
/** Now in the practice, which is somewhere on the West Coast. */
export function now() {
  const [day, time] = clock.format(new Date()).split(", ");
  const [hours, minutes] = time.split(":").map(Number);
  return { day, minutes: (hours % 24) * 60 + minutes };
}

// ---- The lists ----

const provider = (ProvNum, Abbr, LName, color, more = {}) => ({
  ProvNum,
  Abbr,
  LName,
  FName: "",
  ItemOrder: ProvNum,
  ProvColor: argb(color),
  IsHidden: false,
  IsSecondary: false,
  ...more,
});
const operatory = (OperatoryNum, OpName, ProvDentist, ProvHygienist = null) => ({
  OperatoryNum,
  OpName,
  Abbrev: OpName,
  ItemOrder: OperatoryNum,
  IsHidden: false,
  ProvDentist,
  ProvHygienist,
  IsHygiene: ProvHygienist !== null,
  ClinicNum: null,
});
const defs = (Category, first, rows) =>
  rows.map(([ItemName, color, ItemValue = ""], ItemOrder) => ({
    DefNum: first + ItemOrder,
    Category,
    ItemOrder,
    ItemName,
    ItemValue,
    ItemColor: argb(color),
    IsHidden: false,
  }));
const view = (ApptViewNum, Description, more = {}) => ({
  ApptViewNum,
  Description,
  ItemOrder: ApptViewNum,
  RowsPerIncr: 1,
  OnlyScheduledProvs: false,
  OnlySchedBeforeTime: "00:00:00",
  OnlySchedAfterTime: "00:00:00",
  StackBehavUR: "Horizontal",
  StackBehavLR: "Horizontal",
  ClinicNum: null,
  ApptTimeScrollStart: "08:00:00",
  IsScrollStartDynamic: false,
  IsApptBubblesDisabled: false,
  WidthOpMinimum: 0,
  ...more,
});
let itemNum = 0;
const item = (ApptViewNum, more) => {
  itemNum += 1;
  return {
    ApptViewItemNum: itemNum,
    ApptViewNum,
    OpNum: null,
    ProvNum: null,
    ElementDesc: "",
    ElementOrder: itemNum,
    ElementColor: argb("000000"),
    ElementAlignment: "Main",
    ApptFieldDefNum: null,
    PatFieldDefNum: null,
    IsMobile: false,
    ...more,
  };
};
const fact = (ApptViewNum, ElementDesc, color = "000000", ElementAlignment = "Main", more = {}) =>
  item(ApptViewNum, { ElementDesc, ElementColor: argb(color), ElementAlignment, ...more });

const statuses = {
  unconfirmed: 501,
  confirmed: 502,
  arrived: 503,
  seated: 504,
  dismissed: 505,
};
const codes = [
  ["EX004", "Cleaning", 110],
  ["EX012", "Exam", 65],
  ["EX013", "Pictures", 80],
  ["EX001", "Filling", 210],
  ["EX002", "Crown", 1240],
  // By these two numbers the program finds the charge for a broken appointment.
  ["D9986", "No-show charge", 50],
  ["D9987", "Short notice charge", 25],
];

export const lists = {
  Providers: [
    provider(1, "Dr. Example", "Example", "2f74e0", { PreferredName: "" }),
    provider(2, "Dr. Sample", "Sample", "d9822b"),
    provider(3, "R. Muster", "Muster", "2a9d67", { IsSecondary: true }),
    provider(4, "K. Pattern", "Pattern", "8a5cc9", { IsSecondary: true }),
  ],
  Operatories: [
    operatory(1, "Op 1", 1),
    operatory(2, "Op 2", 1),
    operatory(3, "Op 3", 2),
    operatory(4, "Hygiene 1", 1, 3),
    operatory(5, "Hygiene 2", 2, 4),
    operatory(6, "Consult", null),
  ],
  Employees: [{ EmployeeNum: 1, FName: "Fran", LName: "Dummy", IsHidden: false }],
  RecallTypes: [
    { RecallTypeNum: 1, Description: "Prophy", DefaultInterval: { Months: 6 }, TimePattern: "", Procedures: "" },
    { RecallTypeNum: 2, Description: "Pictures", DefaultInterval: { Years: 2 }, TimePattern: "", Procedures: "" },
    { RecallTypeNum: 3, Description: "Perio", DefaultInterval: { Months: 3 }, TimePattern: "", Procedures: "" },
  ],
  EmailAddresses: [{ EmailAddressNum: 91, EmailUsername: "office@example.com", SenderAddress: "", UserNum: null }],
  Carriers: [
    { CarrierNum: 1, CarrierName: "Example Dental", ApptTextBackColor: argb("fff2b3") },
    { CarrierNum: 2, CarrierName: "Sample Mutual", ApptTextBackColor: argb("000000") },
  ],
  ApptFieldDefs: [],
  PatFieldDefs: [{ PatFieldDefNum: 1, FieldName: "Likes" }],
  Defs: [
    ...defs("AppointmentColors", 401, [
      ["Open", "ffffff"],
      ["Closed", "d9d9d9"],
      ["Complete", "c9cfd6"],
      ["Holiday", "f4c7c3"],
      ["Blockout text", "333333"],
      ["Patient note", "fff7cc"],
      ["Patient note completed", "e6e0c2"],
    ]),
    ...defs("BlockoutTypes", 451, [
      ["Lunch", "8492aa"],
      ["Emergencies", "c0262d"],
    ]).map((one) => (one.DefNum === 451 ? { ...one, ItemValue: "NS" } : one)),
    ...defs("RecallUnschedStatus", 601, [
      ["Call in January", "ffffff"],
      ["Left message", "ffffff"],
      ["Emailed", "ffffff"],
    ]),
    ...defs("ApptConfirmed", statuses.unconfirmed, [
      ["Unconfirmed", "c0262d"],
      ["Confirmed", "1d5bdb"],
      ["Arrived", "e0a100"],
      ["Seated", "1a7a45"],
      ["Dismissed", "8492aa"],
      ["Left message", "e0a100"],
      ["Texted", "e0a100"],
      ["Emailed", "e0a100"],
    ]),
  ],
  ApptViews: [
    view(1, "Everybody"),
    view(2, "Hygiene", { RowsPerIncr: 2 }),
    view(3, "Today's doctors", { OnlyScheduledProvs: true }),
  ],
  ApptViewItems: [
    ...[1, 2, 3, 4, 5, 6].map((OpNum) => item(1, { OpNum })),
    ...[1, 2, 3, 4].map((ProvNum) => item(1, { ProvNum })),
    fact(1, "PatientName"),
    fact(1, "ASAP", "8b0000"),
    fact(1, "MedUrgNote", "8b0000"),
    fact(1, "PremedFlag", "8b0000"),
    fact(1, "Lab", "8b0000"),
    fact(1, "ProcsColored"),
    fact(1, "Note"),
    fact(1, "ConfirmedColor", "000000", "UR"),
    fact(1, "HasIns[I]", "a5d6a7", "UR"),
    fact(1, "IsLate[L]", "b71c1c", "LR"),
    fact(1, "Production", "1b5e20", "LR"),
    ...[4, 5].map((OpNum) => item(2, { OpNum })),
    ...[3, 4].map((ProvNum) => item(2, { ProvNum })),
    fact(2, "PatientName"),
    fact(2, "Age"),
    fact(2, "WirelessPhone"),
    fact(2, "InsuranceColor"),
    fact(2, "", "0d47a1", "Main", { PatFieldDefNum: 1 }),
    fact(2, "Procs"),
    fact(2, "ConfirmedColor", "000000", "UR"),
    ...[1, 2, 3, 4, 5].map((OpNum) => item(3, { OpNum })),
    ...[1, 2].map((ProvNum) => item(3, { ProvNum })),
    fact(3, "PatientName"),
    fact(3, "Procs"),
    fact(3, "LateColor", "ef9a9a"),
  ],
  Prefs: Object.entries({
    AppointmentTimeIncrement: "10",
    AppointmentTimeLineColor: String(argb("c0262d")),
    AppointmentTimeArrivedTrigger: String(statuses.arrived),
    AppointmentTimeSeatedTrigger: String(statuses.seated),
    AppointmentTimeDismissedTrigger: String(statuses.dismissed),
    ApptFontSize: "8",
    ApptProvbarWidth: "11",
    ScheduleProvUnassigned: "1",
    SolidBlockouts: "1",
    WaitingRoomAlertTime: "15",
    ApptProvbarShowOnOps: "0",
    BrokenApptProcedure: "3",
    BrokenApptCommLog: "1",
    UnschedDaysPast: "365",
    UnschedDaysFuture: "-1",
    ApptEConfirmStatusAccepted: String(statuses.confirmed),
    ConfirmStatusTextMessaged: "507",
    ConfirmStatusEmailed: "508",
    ConfirmTextMessage: "Hello [NameF], you have an appointment on [date] at [time]. Please answer C to confirm.",
    ConfirmTextFamMessage: "Your family has these appointments:\n[FamilyApptList]",
    ConfirmEmailSubject: "Your appointment",
    ConfirmEmailMessage: "Hello [NameF],\n\nwe expect you on [date] at [time].\n\n[PracticeTitle]",
    ConfirmPostcardFamMessage: "Your family has these appointments:\n[FamilyApptList]",
    PatientCommunicationDateFormat: "dddd, MMMM d",
    RecallDaysPast: "45",
    RecallDaysFuture: "30",
    RecallTypeSpecialProphy: "1",
    RecallTypeSpecialPerio: "3",
    RecallStatusEmailed: "603",
    RecallStatusMailed: "602",
    ReactivationStatusMailed: "602",
    RecallPostcardsPerSheet: "4",
    ReactivationPostcardsPerSheet: "3",
    RecallCardsShowReturnAdd: "1",
    RecallPostcardMessage: "Dear [NameF],\n\nyour cleaning is due on [DueDate]. Please call us: [PracticePhone]",
    RecallPostcardMessage2: "Dear [NameF],\n\nwe have not heard from you yet. Your cleaning was due on [DueDate].",
    RecallPostcardMessage3: "Dear [NameF],\n\nwe miss you. Please call us: [PracticePhone]",
    RecallPostcardFamMsg: "It is time for these cleanings:\n[FamilyList]",
    ReactivationPostcardMessage: "Dear [NameF],\n\nwe have not seen you for a while. Please call us.",
    ConfirmPostcardMessage: "Dear [NameF],\n\nwe expect you on [date] at [time].",
    RecallEmailSubject: "It is time for your cleaning",
    RecallEmailSubject2: "Your cleaning is waiting",
    RecallEmailSubject3: "We miss you",
    RecallEmailMessage: "Hello [NameF],\n\nyour cleaning is due on [DueDate]. Call us at [PracticePhone].",
    RecallEmailMessage2: "Hello [NameF],\n\nyour cleaning was due on [DueDate]. Call us at [PracticePhone].",
    RecallEmailMessage3: "Hello [NameF],\n\nplease call us at [PracticePhone].",
    RecallEmailFamMsg: "These members of your family are due:\n[FamilyList]",
    RecallEmailFamMsg2: "These members of your family were due:\n[FamilyList]",
    RecallEmailFamMsg3: "Please call us for:\n[FamilyList]",
    ReactivationStatusEmailed: "603",
    ReactivationEmailSubject: "We miss you",
    ReactivationEmailMessage: "Hello [NameF],\n\nwe would like to see you again. Call us at [PracticePhone].",
    ReactivationEmailFamMsg: "We would like to see [FamilyList] again.",
    ShowFeatureReactivations: "1",
    ReactivationDaysPast: "1095",
    PracticeTitle: "Sample Dental",
    PracticePhone: "5035550100",
    PracticeAddress: "1 Example Street",
    PracticeCity: "Sampletown",
    PracticeST: "OR",
    PracticeZip: "97000",
    EmailDefaultAddressNum: "1",
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  ProcedureCodes: codes.map(([ProcCode, Descript], index) => ({
    CodeNum: index + 1,
    ProcCode,
    Descript,
    AbbrDesc: Descript,
    LaymanTerm: "",
    TreatArea: index === 3 ? "Surf" : index === 4 ? "Tooth" : "Mouth",
    ProvNumDefault: null,
    IsHygiene: index === 0,
    ProcTime: ["/XX/", "X", "/", "/XX/", "/XXXX/", "/", "/"][index],
  })),
  // The second doctor takes longer for a filling.
  ProcCodeNotes: [{ ProcCodeNoteNum: 1, CodeNum: 4, ProvNum: 2, Note: "", ProcTime: "/XXX/", ProcStatus: null }],
};

export const referenceData = (names) => names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] }));

// ---- The days ----

/** Numbers that look like chance and are always the same. */
function dice(seed) {
  let state = [...seed].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
  return (most) => {
    state = (state * 1_103_515_245 + 12_345) >>> 0;
    return (state >>> 8) % most;
  };
}

const days = new Map();
const byNumber = new Map();
let version = 1;
/** As the real server: a read that has more in it than the record says "x.y", where x is of the record alone, and a save takes either. */
const withMore = (one) => ({ ...one, ETag: `"${recordOf(one.ETag)}.w"` });
const recordOf = (etag) => String(etag).replaceAll('"', "").split(".", 1)[0];
const isRecord = (etag, now) => recordOf(etag) === recordOf(now);
const mark = (one) => {
  version += 1;
  one.ETag = `"${version}"`;
};

const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** On weekends, but not today: the look at the pages opens today's visits, on whichever day it runs. */
const isClosed = (day) => [0, 6].includes(weekdayOf(day)) && day !== now().day;

function makeDay(day, patients) {
  if (isClosed(day)) return [];
  const roll = dice(day);
  const first = (Date.parse(`${day}T00:00:00Z`) / 86_400_000) * 100;
  const all = [];
  const add = (Op, start, length, more = {}) => {
    const { ProvDentist, ProvHygienist, IsHygiene } = lists.Operatories.find((one) => one.OperatoryNum === Op);
    const patient = patients[roll(300)];
    const chosen = IsHygiene ? [1, 2, ...(roll(2) ? [3] : [])] : [[4], [5], [4, 3]][roll(3)];
    const units = length / 5;
    const names = chosen.map((number) => codes[number - 1][1]);
    const production = chosen.reduce((sum, number) => sum + codes[number - 1][2], 0);
    const one = {
      AptNum: first + all.length,
      PatNum: patient.PatNum,
      AptStatus: "Scheduled",
      Pattern: IsHygiene ? "X".repeat(units) : `//${"X".repeat(Math.max(0, units - 4))}//`,
      PatternSecondary: IsHygiene ? `${"/".repeat(units - 2)}XX` : "",
      Confirmed: roll(5) === 0 ? statuses.unconfirmed : statuses.confirmed,
      TimeLocked: false,
      Op,
      Note: roll(6) === 0 ? "Wants to be called an hour before." : "",
      ProvNum: ProvDentist ?? 1,
      ProvHyg: ProvHygienist,
      AptDateTime: at(day, start),
      NextAptNum: null,
      UnschedStatus: null,
      IsNewPatient: roll(9) === 0,
      ProcDescript: names.join(", "),
      Assistant: 1,
      ClinicNum: null,
      IsHygiene,
      DateTStamp: null,
      DateTimeArrived: null,
      DateTimeSeated: null,
      DateTimeDismissed: null,
      InsPlan1: null,
      InsPlan2: null,
      DateTimeAskedToArrive: null,
      ProcsColored: names
        .map((name) => `<span color="${argb(name === "Exam" ? "0d47a1" : "000000")}">${name}</span>`)
        .join(""),
      ColorOverride: 0,
      AppointmentTypeNum: null,
      SecUserNumEntry: 1,
      SecDateTEntry: null,
      Priority: roll(11) === 0 ? "ASAP" : "Normal",
      ProvBarText: "",
      ItemOrderPlanned: 0,
      IsMirrored: false,
      CodeNums: chosen,
      CarrierNum1: roll(3) ? 1 + roll(2) : null,
      CarrierNum2: null,
      Production: production,
      NetProduction: production,
      PatientPortion: Math.round(production * 0.3),
      LabCases:
        chosen[0] === 5
          ? [
              {
                LabCaseNum: 1,
                LaboratoryNum: 1,
                Laboratory: "Made-up Lab",
                DateTimeDue: at(day, 0),
                DateTimeSent: at(day, 0),
                DateTimeRecd: null,
                DateTimeChecked: null,
              },
            ]
          : [],
      ApptFields: [],
      IsProphyOrPerioPastDue: false,
      IsRecallPastDue: false,
      IsRecallAppointment: IsHygiene,
      IsInsuranceToVerify: false,
      PreAuths: [],
      ...more,
    };
    mark(one);
    all.push(one);
  };
  for (const Op of [1, 2, 3, 4, 5]) {
    const { IsHygiene } = lists.Operatories.find((one) => one.OperatoryNum === Op);
    for (let time = 8 * 60; time < 17 * 60; ) {
      const length = IsHygiene ? 60 : [30, 40, 60, 90][roll(4)];
      const isFree = roll(5) === 0;
      const isLunch = time < 13 * 60 && time + length > 12 * 60;
      if (isLunch) time = 13 * 60;
      else {
        if (!isFree && time + length <= 17 * 60) add(Op, time, length);
        time += length;
      }
    }
  }
  // Two at one time, one that was missed, and a note.
  const double = all.find((one) => one.Op === 1);
  if (double) add(1, 8 * 60 + 20, 40);
  add(6, 10 * 60, 30, { AptStatus: "Broken" });
  add(6, 11 * 60, 20, { AptStatus: "PtNote", Note: "Bring the old pictures.", ProcDescript: "", ProcsColored: "" });
  return all;
}

const dayOf = (day, patients) => {
  let all = days.get(day);
  if (!all) {
    all = makeDay(day, patients);
    days.set(day, all);
    for (const one of all) byNumber.set(one.AptNum, { one, day });
  }
  return all;
};

/** The blockouts of each day, as they were changed since the start. */
const blockouts = new Map();
function blocksOf(day) {
  const weekday = weekdayOf(day);
  const count = (Date.parse(`${day}T00:00:00Z`) / 86_400_000) * 100;
  const block = (number, SchedType, start, stop, more) => ({
    ScheduleNum: count + number,
    SchedDate: day,
    StartTime: `${two(Math.floor(start / 60))}:${two(start % 60)}:00`,
    StopTime: `${two(Math.floor(stop / 60))}:${two(stop % 60)}:00`,
    SchedType,
    ProvNum: null,
    BlockoutType: null,
    Note: "",
    Status: "Open",
    EmployeeNum: null,
    DateTStamp: null,
    ClinicNum: null,
    OperatoryNums: [],
    ETag: '"1"',
    ...more,
  });
  if (!blockouts.has(day))
    blockouts.set(
      day,
      isClosed(day)
        ? []
        : [
            block(90, "Blockout", 720, 780, { BlockoutType: 451, OperatoryNums: [1, 2, 3, 4, 5, 6] }),
            block(91, "Blockout", 840, 900, { BlockoutType: 452, OperatoryNums: [6], Note: "Keep free until noon." }),
          ],
    );
  if (isClosed(day)) return blockouts.get(day);
  return [
    block(1, "Practice", 0, 0, { Note: weekday === 1 ? "Team meeting at 7:45." : "" }),
    ...[1, 2, 3, 4].flatMap((ProvNum) => [
      // The second doctor is away on Fridays.
      ...(ProvNum === 2 && weekday === 5
        ? []
        : [
            block(ProvNum * 10, "Provider", 480, 720, { ProvNum }),
            block(ProvNum * 10 + 1, "Provider", 780, 1020, { ProvNum }),
          ]),
    ]),
    ...blockouts.get(day),
  ];
}
export const blockout = (number) => [...blockouts.values()].flat().find((one) => one.ScheduleNum === number);
const isInTheWay = (one) => (other) =>
  other.ScheduleNum !== one.ScheduleNum &&
  other.StartTime < one.StopTime &&
  one.StartTime < other.StopTime &&
  other.OperatoryNums.some((number) => one.OperatoryNums.includes(number));
/** `null`: another one is in the way. */
export function saveBlockout(number, fields) {
  const before = number === null ? null : blockout(number);
  const day = before?.SchedDate ?? fields.SchedDate;
  const [like] = blocksOf(day);
  const all = blockouts.get(day);
  const one = {
    ...like,
    SchedType: "Blockout",
    SchedDate: day,
    ClinicNum: null,
    Note: "",
    ...before,
    ...fields,
    ScheduleNum: number ?? 5_000_000_000 + Date.now() * 10 + all.length,
    ETag: JSON.stringify(String(Date.now())),
  };
  if (all.some(isInTheWay(one))) return null;
  blockouts.set(day, [...all.filter((each) => each.ScheduleNum !== number), one]);
  return one;
}
const inMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export function moveBlockout(number, { Kind, SchedDate, StartTime, StopTime, OperatoryNumFrom, OperatoryNumTo }) {
  const one = blockout(number);
  if (Kind === "Resize") return saveBlockout(number, { StopTime });
  const stop = inMinutes(StartTime) + inMinutes(one.StopTime) - inMinutes(one.StartTime);
  const OperatoryNums = one.OperatoryNums.map((each) => (each === OperatoryNumFrom ? OperatoryNumTo : each));
  const fields = { StartTime, StopTime: `${two(Math.floor(stop / 60))}:${two(stop % 60)}:00`, OperatoryNums };
  return SchedDate === one.SchedDate ? saveBlockout(number, fields) : null;
}
export function dropBlockouts(day, isGone) {
  blocksOf(day);
  blockouts.set(
    day,
    blockouts.get(day).filter((one) => !isGone(one)),
  );
}
/** Off one operatory, off those of a clinic (0: headquarters'), or the whole day's. One that is left in none is gone. */
export function clearBlockouts(day, { OperatoryNum, ClinicNum }) {
  blocksOf(day);
  const isCleared = (number) =>
    OperatoryNum
      ? number === OperatoryNum
      : ClinicNum === undefined ||
        ClinicNum === null ||
        (lists.Operatories.find((one) => one.OperatoryNum === number)?.ClinicNum ?? 0) === ClinicNum;
  blockouts.set(
    day,
    blockouts
      .get(day)
      .map((one) => ({ ...one, OperatoryNums: one.OperatoryNums.filter((number) => !isCleared(number)) }))
      .filter((one) => one.OperatoryNums.length > 0),
  );
}
export function copyBlockouts({ DateStart, DateTo, ReplaceExisting }) {
  blocksOf(DateStart);
  blocksOf(DateTo);
  const copies = blockouts
    .get(DateStart)
    .map((one) => ({ ...one, SchedDate: DateTo, ScheduleNum: one.ScheduleNum + 7_000_000_000 }));
  const there = ReplaceExisting ? [] : blockouts.get(DateTo);
  if (copies.some((one) => there.some(isInTheWay(one)))) return false;
  blockouts.set(DateTo, [...there, ...copies]);
  return true;
}

const patientIn = (one) => ({
  PatNum: one.PatNum,
  Guarantor: one.Guarantor,
  LName: one.LName,
  FName: one.FName,
  MiddleI: one.MiddleI,
  Preferred: one.Preferred,
  Birthdate: one.Birthdate,
  AgeYears: one.Age,
  AgeMonths: 3,
  Address: one.Address,
  Address2: "",
  City: one.City,
  State: one.State,
  Zip: one.Zip,
  AddrNote: "",
  HmPhone: one.HmPhone,
  WkPhone: one.WkPhone,
  WirelessPhone: one.WirelessPhone,
  Email: one.Email,
  PreferConfirmMethod: "None",
  PreferContactMethod: "None",
  PreferRecallMethod: "None",
  AskToArriveEarly: one.PatNum % 7 === 0 ? 10 : 0,
  IsSchedulingRestricted: false,
  Language: "",
  Ward: "",
  BillingType: null,
  CreditType: "",
  ImageFolder: "",
  ApptModNote: "",
  MedUrgNote: urgentNoteOf(one.PatNum),
  Premed: one.PatNum % 17 === 0,
  HasMedicalAlert: one.PatNum % 13 === 0,
  FamFinUrgNote: "",
  HasFamilyBalance: one.PatNum % 5 === 0,
  HasInsurance: one.PatNum % 3 !== 0,
  HasUnsentInsurance: false,
  DiscountPlanNum: null,
  DiscountPlan: "",
  Guardians: [],
  Referrals: [],
  PatFields: one.PatNum % 4 === 0 ? [{ FieldName: "Likes", FieldValue: "Mornings" }] : [],
});

/** Who has arrived today and isn't seated. */
function waitingNow(patients) {
  return dayOf(now().day, patients)
    .filter((one) => one.DateTimeArrived && !one.DateTimeSeated)
    .map((one) => {
      const { LName, FName, Preferred } = patients.find(({ PatNum }) => PatNum === one.PatNum);
      const { AptNum, PatNum, Op, AptDateTime, DateTimeArrived } = one;
      return { AptNum, PatNum, LName, FName, Preferred, Op, AptDateTime, DateTimeArrived };
    });
}

const next = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Whose allergy is known has it. The others by the number: an allergy, an entry for none, an entry by its name for none, and nobody who asked. */
const medicalOf = (PatNum) => {
  const [known] = allergiesOf(PatNum);
  const kind = known ? "allergy" : (["allergy", "none", "named"][PatNum % 5] ?? "empty");
  const { Description, Reaction } = known ?? { Description: "Made-up latex", Reaction: "Hives" };
  const allergy = { Description, Reaction, IsUnknown: false };
  return {
    PatNum,
    AllergiesState: { allergy: "Listed", none: "None", named: "Listed", empty: "NotEntered" }[kind],
    Allergies: { allergy: [allergy], named: [{ Description: "NKDA", Reaction: "", IsUnknown: false }] }[kind] ?? [],
    ProblemsState: "NotEntered",
    Problems: [],
  };
};

export function period({ DateFrom, DateTo, PinnedAptNums = "", ApptViewNum, Parts = "" }, patients) {
  const wanted = [];
  for (let day = DateFrom; day <= DateTo; day = next(day)) wanted.push(day);
  const pinned = PinnedAptNums.split(",").flatMap((number) => byNumber.get(Number(number))?.one ?? []);
  // Without a view there are no operatories, and so only what was named.
  const Appointments =
    PinnedAptNums && ApptViewNum === undefined
      ? pinned
      : [...new Set([...wanted.flatMap((day) => dayOf(day, patients)), ...pinned])];
  const PatNums = [...new Set(Appointments.map((one) => one.PatNum))].sort((one, other) => one - other);
  return {
    DateFrom,
    DateTo,
    Appointments,
    Patients: PatNums.map((number) => patientIn(patients.find((one) => one.PatNum === number))),
    ...(Parts.split(",").includes("MedicalAlerts") && {
      MedicalAlertsShown: true,
      MedicalAlerts: PatNums.map(medicalOf),
    }),
    Schedules: wanted.flatMap(blocksOf),
    WaitingRoom: waitingNow(patients),
    LabCases: [{ OperatoryNum: 1, NotReceived: Appointments.filter((one) => one.LabCases.length > 0).length }],
    Providers: blocksOf(DateFrom).filter((one) => one.SchedType === "Provider"),
    Employees: [
      {
        ScheduleNum: 95,
        SchedDate: DateFrom,
        ProvNum: null,
        EmployeeNum: 1,
        StartTime: "07:45:00",
        StopTime: "16:30:00",
        Note: "",
      },
    ],
    ProductionGoal: 22000 * wanted.length,
    // With a later server: every second patient has some that are ready.
    ...(Parts.includes("ReadyComparisons") && {
      ReadyComparisons: PatNums.filter((_, at) => at % 2 === 0).map((PatNum) => ({ PatNum, Count: 2 })),
    }),
    Covers: { PatNums },
  };
}

export const appointment = (AptNum) => byNumber.get(AptNum);

/** What is planned for a patient, beside what is on an appointment: one filling more, and what was added in Edit Appointment. */
const planned = new Map();
const fields = new Map();
export const setField = (AptNum, value) => fields.set(AptNum, value);
const caseOf = (one) => ({
  LabCaseNum: one.AptNum,
  LaboratoryNum: 1,
  Laboratory: "Example Lab",
  ProvNum: 1,
  Instructions: "",
  DateTimeDue: one.AptDateTime,
  DateTimeSent: one.AptDateTime,
  DateTimeRecd: null,
  DateTimeChecked: null,
});
let lastProc = 7_000_000_000;
export function plan(PatNum, entries) {
  const made = entries.map(({ CodeNum, ToothNum = "", ProvNum = 1 }, index) => ({
    ProcNum: lastProc + index + 1,
    PatNum,
    AptNum: null,
    PlannedAptNum: null,
    CodeNum,
    ProvNum,
    ProcFee: codes[CodeNum - 1][2],
    PatientPortion: codes[CodeNum - 1][2] / 2,
    ToothNum,
    Surf: "",
    ProcStatus: "TP",
    ETag: '"1"',
    Note: "",
    NoteUserNum: null,
    IsNoteSigned: false,
  }));
  lastProc += entries.length;
  planned.set(PatNum, [...(planned.get(PatNum) ?? []), ...made]);
  return made;
}
export function unplan(ProcNums) {
  for (const [PatNum, all] of planned)
    planned.set(
      PatNum,
      all.filter((one) => !ProcNums.includes(one.ProcNum)),
    );
}
const plannedFor = (PatNum) => {
  if (!planned.has(PatNum)) plan(PatNum, [{ CodeNum: 4, ToothNum: "19" }]);
  return planned.get(PatNum);
};
/** The window of a new one: what the patient has, and nothing of an appointment. */
export function newEdit(PatNum, patients) {
  const patient = patients.find((one) => one.PatNum === PatNum);
  return {
    PatInsPlan1: { PlanNum: 1, CarrierName: lists.Carriers[0].CarrierName },
    PatInsPlan2: null,
    HasInvalidPatPlans: false,
    InvalidPatPlans: [],
    Patient: {
      ...patientIn(patient),
      TxtMsgOk: "Unknown",
      SiteNum: null,
      PriProv: 1,
      SecProv: 3,
      ClinicNum: null,
      PatStatus: "Patient",
      Position: "Single",
      Gender: "Unknown",
      IsNewPatient: false,
    },
    Balances: { EstBalance: 43, FamilyBalance: 61 },
    Procedures: plannedFor(PatNum),
    OtherAppointments: [],
    ApptFields: [],
    Covers: { PatNums: [PatNum] },
  };
}
/** What a visit has that is made without one of its own, as its length and its provider: the first of today, or of the next day that has one. */
function anyVisit(patients) {
  let day = now().day;
  while (dayOf(day, patients).length === 0) day = plus(day, 1);
  return dayOf(day, patients)[0];
}
const histories = new Set();
/** Made once, when somebody looks: [days from today, status, code, note, place among the planned ones]. */
function makeHistory(PatNum, patients) {
  // Only the patient whose page is looked at: who has one that waits is asked about it before each new one.
  if (PatNum !== 912 || histories.has(PatNum)) return;
  histories.add(PatNum);
  const today = now().day;
  const found = anyVisit(patients);
  const all = [
    [-480, "Complete", 1, ""],
    [-300, "Complete", 2, "First visit of two"],
    [-180, "Broken", 1, "Missed"],
    [-120, "Complete", 3, ""],
    [-32, "UnschedList", 2, "Canceled, travelling"],
    [0, "Planned", 3, "", 1],
    [45, "Scheduled", 1, "Mornings are best."],
  ];
  for (const [days, AptStatus, CodeNum, Note, ItemOrderPlanned = 0] of all) {
    const AptNum = 8_000_000 + byNumber.size;
    const AptDateTime = ItemOrderPlanned ? null : at(plus(today, days), 540 + (CodeNum - 1) * 60);
    const own = { AptNum, PatNum, AptDateTime, AptStatus, CodeNums: [CodeNum], Note, ItemOrderPlanned, ETag: '"1"' };
    byNumber.set(AptNum, { one: { ...found, ...own, ...(AptStatus !== "Scheduled" && { Op: null }) }, day: null });
  }
}

/** Other Appointments: what there is of the last and the next days, one that waits, and the family. */
export function ofPatient(PatNum, patients) {
  const who = patients.find((one) => one.PatNum === PatNum);
  if (!who) return null;
  makeHistory(PatNum, patients);
  const own = [...byNumber.values()].map(({ one }) => one).filter((one) => one.PatNum === PatNum);
  const shown = (one) => ({
    AptNum: one.AptNum,
    ETag: one.ETag,
    AptStatus: one.AptStatus,
    UnschedStatus: null,
    AptDateTime: one.AptDateTime,
    Pattern: one.Pattern,
    ProvNum: one.ProvNum,
    ProvHyg: one.ProvHyg,
    IsHygiene: one.IsHygiene,
    ClinicNum: null,
    Op: one.Op,
    NextAptNum: null,
    ItemOrderPlanned: one.ItemOrderPlanned ?? 0,
    ProcDescript: one.CodeNums.map((number) => codes[number - 1][1]).join(", "),
    Note: one.Note,
    Procedures: [],
  });
  const family = patients.filter((one) => one.Guarantor === who.Guarantor).slice(0, 5);
  return {
    Items: own.filter((one) => one.AptDateTime || one.AptStatus === "Planned").map(shown),
    Undated: own.filter((one) => !one.AptDateTime && one.AptStatus !== "Planned").map(shown),
    Patient: {
      PatNum,
      LName: who.LName,
      FName: who.FName,
      MiddleI: who.MiddleI,
      Preferred: who.Preferred,
      PatStatus: "Patient",
      ApptModNote: "Mornings are best.",
      PlannedIsDone: false,
      AskToArriveEarly: 0,
      PriProv: 1,
      SecProv: null,
      ClinicNum: null,
      DateFirstVisit: "2020-01-02",
      HasCompletedProcedures: true,
      IsScheduleRestricted: false,
      MergedInto: [],
    },
    Family: family.map((one, index) => ({
      PatNum: one.PatNum,
      LName: one.LName,
      FName: one.FName,
      MiddleI: one.MiddleI,
      Preferred: one.Preferred,
      Position: "Single",
      Gender: "Unknown",
      AgeYears: one.Age,
      Recall: {
        RecallNum: 8000 + index,
        DateDue: plus(now().day, index * 40 - 20),
        DateScheduled: index === 1 ? plus(now().day, 30) : null,
        IsDisabled: index === 3,
      },
    })),
    FamFinUrgNote: "Payment plan ends in March.",
    Covers: { PatNums: family.map((one) => one.PatNum) },
  };
}

/** As Edit Appointment saves it. */
export function saveWhole({ AptNum, Appointment, ProcNums }, patients, etag) {
  if (!AptNum) {
    const day = Appointment.AptDateTime?.slice(0, 10) ?? null;
    const like = anyVisit(patients);
    const number = 9_500_000 + byNumber.size;
    const who = patients.find((one) => one.PatNum === Appointment.PatNum);
    const own = plannedFor(Appointment.PatNum).filter((one) => ProcNums.includes(one.ProcNum));
    const one = {
      ...like,
      LabCases: [],
      Note: "",
      Guarantor: who.Guarantor,
      ...Appointment,
      AptNum: number,
      ETag: '"1"',
    };
    one.CodeNums = own.map((each) => each.CodeNum);
    if (day) dayOf(day, patients).push(one);
    byNumber.set(number, { one, day });
    return one;
  }
  const found = byNumber.get(AptNum);
  if (!found) return null;
  if (!isRecord(etag, found.one.ETag)) return "old";
  const own = new Set(ProcNums);
  const kept = edit(AptNum, patients).Procedures.filter((one) => own.has(one.ProcNum));
  const CodeNums = kept.map((one) => one.CodeNum);
  numbered.set(
    AptNum,
    kept.map((one) => one.ProcNum),
  );
  return put(found, { ...Appointment, CodeNums });
}

/** A procedure keeps its number when another one is taken off its appointment. */
const numbered = new Map();
function numbersOf({ AptNum, CodeNums }) {
  const own = numbered.get(AptNum);
  return own?.length === CodeNums.length ? own : CodeNums.map((_, index) => AptNum * 10 + index);
}

export function edit(AptNum, patients) {
  const found = byNumber.get(AptNum);
  if (!found) return undefined;
  const { one } = found;
  const patient = patients.find(({ PatNum }) => PatNum === one.PatNum);
  const carrier = one.CarrierNum1 && {
    PlanNum: one.CarrierNum1,
    CarrierName: lists.Carriers[one.CarrierNum1 - 1].CarrierName,
  };
  return {
    Appointment: withMore(one),
    ApptInsPlan1: one.InsPlan1 ? { PlanNum: one.InsPlan1, CarrierName: "Plan of then" } : null,
    ApptInsPlan2: null,
    PatInsPlan1: carrier || null,
    PatInsPlan2: null,
    HasInvalidPatPlans: false,
    InvalidPatPlans: [],
    Patient: {
      ...patientIn(patient),
      TxtMsgOk: "Unknown",
      SiteNum: null,
      PriProv: 1,
      SecProv: null,
      ClinicNum: null,
      PatStatus: "Patient",
      Position: "Single",
      Gender: "Unknown",
    },
    Balances: { EstBalance: (patient.PatNum % 5) * 43, FamilyBalance: (patient.PatNum % 5) * 61 },
    PatientPortion: one.PatientPortion,
    Procedures: one.CodeNums.map((CodeNum, index) => ({
      ProcNum: numbersOf(one)[index],
      PatNum: one.PatNum,
      AptNum: one.AptNum,
      CodeNum,
      ProcFee: codes[CodeNum - 1][2],
      ToothNum: CodeNum === 4 || CodeNum === 5 ? "3" : "",
      Surf: CodeNum === 4 ? "MO" : "",
      ProcStatus: "TP",
      ETag: '"1"',
      Note: "",
      NoteUserNum: null,
      IsNoteSigned: false,
    })).concat(plannedFor(one.PatNum)),
    OtherAppointments: [],
    LabCases: one.AptNum % 5 === 0 ? [caseOf(one)] : [],
    Comms: [
      {
        CommlogNum: 1,
        EmailMessageNum: null,
        DateTime: at(now().day, 540),
        CommType: null,
        CommSource: "User",
        Text: "Asked for a morning. Mornings are best, and never before a holiday.",
      },
    ],
    HasMoreComms: false,
    ApptFields: [{ FieldName: "Interpreter", ApptFieldNum: null, FieldValue: fields.get(one.AptNum) ?? "" }],
    Covers: { PatNums: [one.PatNum] },
  };
}

/** Puts a changed appointment in the place of the old one, which may be on another day now. */
function put({ one, day }, changes) {
  const changed = { ...one, ...changes };
  mark(changed);
  // On the Unscheduled List it keeps its old time, but is on no day.
  const to = changed.AptStatus === "UnschedList" ? null : changed.AptDateTime.slice(0, 10);
  const all = days.get(day);
  if (to === day) all[all.indexOf(one)] = changed;
  else {
    all?.splice(all.indexOf(one), 1);
    days.get(to)?.push(changed);
  }
  byNumber.set(changed.AptNum, { one: changed, day: to });
  return changed;
}

/** A status that stands for arriving, seating or leaving fills in the time, if there is none yet. */
export function confirm(AptNum, Confirmed) {
  const found = byNumber.get(AptNum);
  if (!found) return undefined;
  const time = {
    [statuses.arrived]: "DateTimeArrived",
    [statuses.seated]: "DateTimeSeated",
    [statuses.dismissed]: "DateTimeDismissed",
  }[Confirmed];
  const { day, minutes } = now();
  return put(found, { Confirmed, ...(time && !found.one[time] && { [time]: at(day, minutes) }) });
}

export const feeOf = (CodeNum) => codes[CodeNum - 1]?.[2] ?? 0;

/** Missed or canceled: it stays as broken, or goes to the Unscheduled List. */
export function broken(AptNum, { Then = "Stay" }, etag) {
  const found = byNumber.get(AptNum);
  if (!found) return no(404, "not_found", "No such appointment");
  if (!isRecord(etag, found.one.ETag)) return no(412, "precondition_failed", "Changed by somebody else");
  return {
    one: put(found, Then === "Unscheduled" ? { AptStatus: "UnschedList", Op: null } : { AptStatus: "Broken" }),
  };
}

export function unschedule(AptNum, etag) {
  const found = byNumber.get(AptNum);
  if (!found) return no(404, "not_found", "No such appointment");
  if (!isRecord(etag, found.one.ETag)) return no(412, "precondition_failed", "Changed by somebody else");
  return { one: put(found, { AptStatus: "UnschedList", Op: null }) };
}

/** Whether this is the version that is stored. */
export const isNow = (AptNum, etag) => isRecord(etag, byNumber.get(AptNum)?.one.ETag);
export function change(AptNum, changes) {
  const found = byNumber.get(AptNum);
  return found && put(found, changes);
}

export function remove(AptNum) {
  const found = byNumber.get(AptNum);
  if (!found) return undefined;
  const all = days.get(found.day);
  all?.splice(all.indexOf(found.one), 1);
  byNumber.delete(AptNum);
  return found.one;
}

export const saveEdit = (AptNum, changes) => put(byNumber.get(AptNum), changes);

/** What only the day's read has beside the appointment itself. */
const more = [
  "ETag",
  "CodeNums",
  "CarrierNum1",
  "CarrierNum2",
  "Production",
  "NetProduction",
  "PatientPortion",
  "LabCases",
  "ApptFields",
];
export const plain = (one) => Object.fromEntries(Object.entries(one).filter(([name]) => !more.includes(name)));

const no = (status, code, title, more = {}) => ({ refusal: { status, code, title, ...more } });
const startOf = (one) => Number(one.AptDateTime.slice(11, 13)) * 60 + Number(one.AptDateTime.slice(14, 16));
const endOf = (one) => startOf(one) + one.Pattern.length * 5;
const overlap = (one, other) => startOf(one) < endOf(other) && startOf(other) < endOf(one);
/** What stands in this operatory at the same time, other than itself. */
const inTheWay = (next, day) =>
  days.get(day).find((one) => one.AptNum !== next.AptNum && one.Op === next.Op && overlap(one, next));
const lunch = { AptDateTime: "2000-01-01T12:00:00", Pattern: "X".repeat(12) };

/** Within the days that somebody has looked at. In "Consult" it asks something, as the real one does for several reasons. */
export function move(AptNum, { AptDateTime, Op, Answers = {}, ...others }, etag) {
  const found = byNumber.get(AptNum);
  if (!found) return no(404, "not_found", "No such appointment");
  if (!isRecord(etag, found.one.ETag)) return no(412, "precondition_failed", "Changed by somebody else");
  // An unscheduled or broken one is scheduled from there on.
  const isBack = found.one.AptStatus === "UnschedList" || found.one.AptStatus === "Broken";
  const next = { ...found.one, AptDateTime, Op, ...(isBack && { AptStatus: "Scheduled" }) };
  for (const name of ["ProvNum", "ProvHyg", "Pattern", "DateTimeAskedToArrive"])
    if (name in others) next[name] = others[name] || null;
  if (overlap(next, lunch)) return no(409, "blockout", "Appointment overlaps existing appointment or blockout.");
  if (inTheWay(next, next.AptDateTime.slice(0, 10)))
    return no(409, "slot_taken", "Appointment overlaps existing appointment or blockout.");
  if (Op === 6 && Op !== found.one.Op && !Answers.specialty)
    return no(409, "question", "A question", {
      question: {
        code: "specialty",
        text: "The patient's specialty is another one. Do you want to continue?",
        choices: [
          { value: "Yes", label: "Yes" },
          { value: "No", label: "No" },
        ],
      },
    });
  if (Answers.specialty === "No") return no(409, "cancelled", "Nothing was moved.");
  return { one: put(found, next) };
}

// ---- Who is to be reached ----

const methods = ["TextMessage", "None", "TextMessage", "Email", "WirelessPh", "TextMessage", "Mail"];
/** Few enough to look at: those of the first three operatories. */
export function confirmations({ DateFrom, DateTo, Kind, ProvNum, Confirmed, AptNums }, patients) {
  const wanted = [];
  for (let day = DateFrom; DateFrom && day <= DateTo; day = next(day)) wanted.push(day);
  const all = AptNums
    ? AptNums.split(",").flatMap((number) => byNumber.get(Number(number))?.one ?? [])
    : wanted
        .flatMap((day) => dayOf(day, patients))
        .filter((one) => one.AptStatus === "Scheduled" && one.Op < 4)
        .filter((one) => !ProvNum || one.ProvNum === Number(ProvNum))
        .filter((one) => !Confirmed || one.Confirmed === Number(Confirmed))
        .filter((one) => !Kind || Kind === "All" || (Kind === "NotRecall") === (one.AptNum % 3 !== 0))
        .toSorted((one, other) => one.AptDateTime.localeCompare(other.AptDateTime) || one.AptNum - other.AptNum);
  const PatNums = [...new Set(all.map((one) => one.PatNum))];
  return {
    Items: all.map(({ AptNum, ETag, PatNum, AptDateTime, AptStatus, ProcDescript, Note, ...one }) => ({
      AptNum,
      ETag,
      PatNum,
      AptDateTime,
      AptStatus,
      DateTimeAskedToArrive: one.DateTimeAskedToArrive,
      DateTimeScheduled: AptNum % 9 === 0 ? null : at("2026-12-02", 600),
      Confirmed: one.Confirmed,
      ProcDescript,
      Note,
      ProvNum: one.ProvNum,
      ProvHyg: one.ProvHyg,
      IsHygiene: one.IsHygiene,
      ClinicNum: null,
    })),
    Patients: PatNums.map((number) => {
      const who = patientIn(patients.find((one) => one.PatNum === number));
      return {
        Address: "1 Example Street",
        Address2: "",
        City: "Sampletown",
        State: "OR",
        Zip: "97000",
        PatNum: who.PatNum,
        Guarantor: who.Guarantor,
        LName: who.LName,
        FName: who.FName,
        MiddleI: who.MiddleI,
        Preferred: who.Preferred,
        ClinicNum: null,
        PriProv: 1,
        HmPhone: who.HmPhone,
        WkPhone: who.WkPhone,
        WirelessPhone: number % 11 === 0 ? "" : `(503)555-01${two(number % 100)}`,
        TxtMsgOk: number % 13 === 0 ? "No" : "Yes",
        Email: who.Email ?? "",
        PreferConfirmMethod: methods[number % methods.length],
        AgeYears: who.AgeYears,
        AddrNote: "",
        Premed: who.Premed,
        MedUrgNote: who.MedUrgNote,
      };
    }),
    Count: all.length,
    Next: null,
    Covers: { PatNums },
  };
}

// ---- Who is due ----

const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
const due = new Map();
const address = {
  Address: "1 Example Street",
  Address2: "",
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
  ClinicNum: null,
  Language: "",
};
function dueRows(patients) {
  if (due.size > 0) return [...due.values()];
  const today = now().day;
  for (let index = 0; index < 30; index++) {
    const who = patients[(index * 11 + 5) % patients.length];
    const reminders = index % 4 === 3 ? 2 : index % 5 === 2 ? 1 : 0;
    due.set(8000 + index, {
      RecallNum: 8000 + index,
      PatNum: who.PatNum,
      // Two and two are a family.
      Guarantor: patients[(Math.floor(index / 2) * 22 + 5) % patients.length].PatNum,
      LName: who.LName,
      FName: who.FName,
      MiddleI: who.MiddleI,
      Preferred: who.Preferred,
      Language: "",
      Birthdate: null,
      AgeYears: who.Age,
      BillingType: null,
      GuarantorLName: who.LName,
      GuarantorFName: "Kim",
      GuarantorEmail: "family@example.com",
      FamilyDateDue: null,
      CarrierNames: index % 3 === 0 ? ["Example Dental"] : [],
      RecallTypeNum: (index % 3) + 1,
      RecallInterval: { Years: 0, Months: index % 3 === 2 ? 3 : 6, Weeks: 0, Days: 1 },
      DateDue: plus(today, index * 2 - 30),
      DatePrevious: plus(today, index * 2 - 220),
      RecallStatus: reminders > 0 ? 602 : null,
      Note: index % 6 === 1 ? "Mornings are best." : "",
      Priority: index % 7 === 3 ? "ASAP" : "Normal",
      NumReminders: reminders,
      DateLastReminder: reminders > 0 ? plus(today, -12) : null,
      HmPhone: who.HmPhone,
      WkPhone: "",
      WirelessPhone: who.WirelessPhone,
      Email: who.Email || (methods[index % methods.length] === "Email" ? `patient${who.PatNum}@example.com` : ""),
      PatientAddress: address,
      GuarantorAddress: address,
      PreferRecallMethod: methods[index % methods.length],
      TxtMsgOk: "Yes",
      ClinicNum: null,
      DateScheduled: null,
      ETag: `"r${index}"`,
    });
  }
  return [...due.values()];
}
const pages = (Items, PatNums = Items.map((one) => one.PatNum)) => ({
  Items,
  Next: null,
  Count: Items.length,
  Covers: { PatNums: [...new Set(PatNums)] },
  ServerDateTime: new Date().toISOString(),
});
export const recalls = (
  { DateStart = "", DateEnd = "9999", NumReminders, RecallTypeNums, RecallNums, Priority },
  patients,
) =>
  pages(
    dueRows(patients).filter(
      (one) =>
        (!RecallNums || RecallNums.split(",").includes(String(one.RecallNum))) &&
        (!Priority || one.Priority === Priority) &&
        one.DateDue >= DateStart &&
        one.DateDue <= DateEnd &&
        (NumReminders === undefined || one.NumReminders === Number(NumReminders)) &&
        (!RecallTypeNums || RecallTypeNums.split(",").includes(String(one.RecallTypeNum))),
    ),
  );
export const reminders = (patients) =>
  pages(
    dueRows(patients)
      .filter((one) => one.NumReminders > 0)
      .map((one, index) => ({
        CommlogNum: 400 + index,
        WebSchedRecallNum: 0,
        DateTimeSent: at(one.DateLastReminder, 600 + index * 7),
        PatNum: one.PatNum,
        LName: one.LName,
        FName: one.FName,
        MiddleI: "",
        Preferred: "",
        Birthdate: null,
        AgeYears: one.AgeYears,
        Way: "Commlog",
        Mode_: index % 2 ? "Email" : "Phone",
        CommSource: "User",
        ClinicNum: null,
        RecallNum: one.RecallNum,
        RecallTypeNum: one.RecallTypeNum,
        DateDue: one.DateDue,
        RecallStatus: one.RecallStatus,
      })),
  );
/** What somebody wrote about winning a patient back, by PatNum. */
const reactivations = new Map();
export const reactivationOf = (number) =>
  [...reactivations.values()].find((one) => one.ReactivationNum === Number(number));
export function keepReactivation(PatNum, fields) {
  const before = reactivations.get(PatNum) ?? {
    ReactivationNum: 700 + reactivations.size,
    PatNum,
    ReactivationStatus: null,
    ReactivationNote: "",
    DoNotContact: false,
  };
  reactivations.set(PatNum, { ...before, ...fields });
  return reactivations.get(PatNum);
}
export const dropReactivation = (PatNum) => reactivations.delete(PatNum);
export const lost = ({ PatNums, IncludeDoNotContact }, patients) =>
  pages(
    dueRows(patients)
      .slice(0, 12)
      .filter((one) => !PatNums || PatNums.split(",").includes(String(one.PatNum)))
      .map((one, index) => ({
        ...one,
        PatStatus: "Patient",
        GuarantorPreferred: "",
        DateLastSeen: plus(now().day, -1100 - index * 9),
        PriProv: 1,
        SiteNum: null,
        NumContacts: index % 3,
        DateTimeLastContact: index % 3 ? at(plus(now().day, -90), 600) : null,
        ReactivationNum: null,
        ReactivationStatus: null,
        ReactivationNote: "",
        DoNotContact: false,
        ...reactivations.get(one.PatNum),
        ETag: reactivations.has(one.PatNum)
          ? JSON.stringify(JSON.stringify(reactivations.get(one.PatNum)).length)
          : null,
      }))
      .filter((one) => PatNums || IncludeDoNotContact === "true" || !one.DoNotContact),
  );
export function setRecalls(RecallNums, RecallStatus) {
  const there = RecallNums.filter((number) => due.has(number));
  for (const number of there) due.get(number).RecallStatus = RecallStatus;
  const NotSet = RecallNums.filter((number) => !due.has(number));
  return { Set: there, Unchanged: [], NotSet: NotSet.map((RecallNum) => ({ RecallNum, Reason: "not_found" })) };
}
/** Null: it is gone, or somebody else has changed it. */
export function changeRecall(RecallNum, body, etag) {
  const one = due.get(RecallNum);
  if (!one || one.ETag !== etag) return null;
  Object.assign(one, body, { ETag: `"${etag.replaceAll('"', "")}+"` });
  return one;
}
/** On the pinboard: it has no day yet. */
export function makeRecall(PatNum, patients) {
  const found = anyVisit(patients);
  const AptNum = 9_000_000 + byNumber.size;
  const one = {
    ...found,
    AptNum,
    PatNum,
    AptDateTime: null,
    AptStatus: "UnschedList",
    Op: null,
    Note: "",
    ETag: '"1"',
  };
  byNumber.set(AptNum, { one, day: null });
  return one;
}

// ---- Who waits for a time ----

const reasons = [601, 602, null, null];
const waiting = [];
/** Made once, when somebody looks: some were broken, some never had a time, some are planned. */
function makeWaiting(patients) {
  if (waiting.length > 0) return;
  const today = now().day;
  const back = (count) => new Date(Date.parse(`${today}T00:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);
  for (let index = 0; index < 40; index++) {
    const patient = patients[(index * 7 + 30) % patients.length];
    const code = index % 5;
    const day = back(3 + index * 4);
    waiting.push({
      AptNum: 7000 + index,
      PatNum: patient.PatNum,
      AptDateTime: index % 6 === 5 || index === 4 ? null : at(day, 540 + (index % 5) * 60),
      AptStatus: index % 3 === 2 ? "Planned" : index % 4 === 1 ? "Broken" : "UnschedList",
      UnschedStatus: reasons[index % 4],
      Priority: index % 7 === 3 ? "ASAP" : "Normal",
      Pattern: "X".repeat([6, 12, 8, 18][index % 4]),
      ProcDescript: codes[code][1],
      Note: ["", "Mornings are best.", "", "Wants to be called an hour before.", "Call the father."][index % 5],
      ProvNum: (index % 2) + 1,
      ProvHyg: index % 5 === 0 ? 3 : null,
      IsHygiene: index % 5 === 0,
      ClinicNum: null,
      HasCompletedProcedures: index === 8,
      ETag: `"w${index}"`,
      Op: null,
      Confirmed: statuses.unconfirmed,
    });
  }
}

export function worklist({ List, IncludeBroken, DateFrom, DateTo, ProvNum, Limit = 1000, Order }, patients) {
  makeWaiting(patients);
  const dayIs = ({ AptDateTime }) => AptDateTime?.slice(0, 10) ?? "";
  const fits = (one) =>
    (List === "Asap"
      ? one.Priority === "ASAP"
      : List === "Planned"
        ? one.AptStatus === "Planned"
        : one.AptStatus === "UnschedList" || (String(IncludeBroken) === "true" && one.AptStatus === "Broken")) &&
    (!DateFrom || dayIs(one) >= DateFrom) &&
    (!DateTo || dayIs(one) <= DateTo) &&
    (!ProvNum || (one.IsHygiene ? one.ProvHyg : one.ProvNum) === Number(ProvNum));
  const whoOf = (one) => patients.find(({ PatNum }) => PatNum === one.PatNum);
  const by = {
    Name: (one) => `${whoOf(one).LName}, ${whoOf(one).FName}`,
    Status: (one) => `${one.UnschedStatus ?? ""} ${dayIs(one)}`,
  }[Order];
  const all = waiting.filter(fits).toSorted((one, other) => (by ?? dayIs)(one).localeCompare((by ?? dayIs)(other)));
  const Items = all.slice(0, Number(Limit));
  const PatNums = [...new Set(Items.map((one) => one.PatNum))];
  return {
    Items,
    Patients: PatNums.map((number) => {
      const { PatNum, LName, FName, MiddleI, Preferred, PatStatus = "Patient" } = whoOf({ PatNum: number });
      return { PatNum, LName, FName, MiddleI, Preferred, PatStatus, IsScheduleRestricted: PatNum % 41 === 0 };
    }),
    Count: all.length,
    Next: null,
    Covers: { PatNums },
  };
}
export const waitingOne = (AptNum) => waiting.find((one) => one.AptNum === AptNum);
export function dropWaiting(AptNum) {
  const index = waiting.findIndex((one) => one.AptNum === AptNum);
  return index < 0 ? undefined : waiting.splice(index, 1)[0];
}

/** The first free time of each day in the first two operatories, for as many days as are asked for. */
export function openings({ AptNum, DateFrom, DateTo, MaxResults, ProvNums = [], StartsAfter, StartsBefore }, patients) {
  const own = byNumber.get(AptNum)?.one;
  const Items = [];
  const minutes = (time, none) => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : none);
  let day = DateFrom;
  let last = DateFrom;
  for (let count = 0; own && count < 30 && Items.length < MaxResults && day <= DateTo; count++) {
    dayOf(day, patients);
    const free = [1, 2].flatMap((Op) => {
      for (
        let start = Math.max(480, minutes(StartsAfter, 0));
        start <= Math.min(1000, minutes(StartsBefore, 1440));
        start += 10
      ) {
        const next = { ...own, Op, AptDateTime: at(day, start) };
        if (!overlap(next, lunch) && !inTheWay(next, day)) return [{ Op, start }];
      }
      return [];
    });
    const first = free.toSorted((one, other) => one.start - other.start)[0];
    if (first && ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()))
      Items.push({
        DateTimeAvail: at(day, first.start),
        OperatoryNum: first.Op,
        ProvNum: ProvNums[0] ?? 1,
        BlockoutType: null,
      });
    last = day;
    day = next(day);
  }
  return { Items, DateSearchedTo: last, HasMore: day <= DateTo };
}

/** Cut where the next one begins. */
export function resize(AptNum, { Pattern }, etag) {
  const found = byNumber.get(AptNum);
  if (!found) return no(404, "not_found", "No such appointment");
  if (!isRecord(etag, found.one.ETag)) return no(412, "precondition_failed", "Changed by somebody else");
  const next = { ...found.one, Pattern };
  while (next.Pattern.length > 1 && (inTheWay(next, found.day) || overlap(next, lunch)))
    next.Pattern = next.Pattern.slice(0, -1);
  return { one: put(found, { Pattern: next.Pattern }) };
}
