// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up audit trail: what happened on each of the last days, the same each day, and the longer past of one appointment.
import { people } from "../../../../dev/people.mjs";

const nameOf = (PatNum) => {
  const one = people.find((each) => each.PatNum === PatNum);
  return one ? `${one.LName}, ${one.FName}` : "Somebody";
};
const earlier = (day, count) =>
  new Date(Date.parse(`${day}T12:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);
const users = { 1: "Fran Dummy", 2: "Dr. Example", 3: "pfront", 4: "bhelper" };
const long = `SELECT PatNum, LName, FName FROM patient WHERE ${Array.from({ length: 12 }, (_, at) => `Example${at} = ${at}`).join(" AND ")}`;

/** Of one day, the latest first: hour, PermType, LogText, PatNum, UserNum, CompName, and what else a line has. */
const day = [
  [
    "16:42",
    "AppointmentEdit",
    "Confirmation status changed from Confirmed to Arrived.",
    912,
    1,
    "FRONT-1",
    { FKey: 88123 },
  ],
  ["15:08", "Setup", "Appointment view Main changed.", null, 1, "FRONT-1"],
  ["14:51", "PaymentCreate", "Payment created for $50.00, credit card.", 912, 1, "FRONT-1", { FKey: 7001 }],
  ["14:20", "PaymentCreate", "Recurring charge, $145.00.", 911, null, "SERVER", { LogSource: "OpenDentalService" }],
  ["13:33", "ChartModule", "", 913, 2, "OP-1"],
  [
    "11:47",
    "InsPlanEdit",
    "Subscriber ID changed from TEST0921 to TEST0922.",
    533,
    3,
    "FRONT-2",
    { DateTPrevious: "2026-11-03T16:12:00-08:00" },
  ],
  [
    "11:20",
    "ProcFeeEdit",
    "EX003, fee schedule Standard: fee changed from $180.00 to $195.00.",
    null,
    3,
    "FRONT-2",
    { FKey: 3 },
  ],
  ["10:31", "AppointmentMove", "Moved from 10:00 AM to 9:00 AM.", 440, 1, "FRONT-1", { FKey: 88140 }],
  ["10:02", "UserQuery", long, null, 2, "OFFICE-1"],
  [
    "09:15",
    "PatientEdit",
    "Wireless phone changed from (503)555-0117 to (503)555-0118.\nAddress changed.",
    871,
    3,
    "FRONT-2",
  ],
  ["08:58", "RxCreate", "CREATED(Sample tablets, Disp:12, Refills:0)", 702, 2, "OP-1", { FKey: 31 }],
  ["08:01", "UserLogOnOff", "User: pfront has logged on.", null, 77, "FRONT-2"],
];

function makeLines(today) {
  const lines = [];
  for (let back = 0; back < 40; back++)
    for (const [at, PermType, LogText, PatNum, UserNum, CompName, more] of day)
      lines.push({
        SecurityLogNum: 90_000 - lines.length,
        LogDateTime: `${earlier(today, back)}T${at}:00-08:00`,
        PermType,
        LogText,
        UserNum,
        UserName: users[UserNum] ?? null,
        PatNum,
        PatientName: PatNum && nameOf(PatNum),
        CompName,
        FKey: 0,
        LogSource: "None",
        DateTPrevious: null,
        DateService: null,
        ...more,
      });
  return lines;
}

const ofKind = {
  Appointment: [
    "AppointmentCreate",
    "AppointmentEdit",
    "AppointmentMove",
    "AppointmentCompleteEdit",
    "ApptConfirmStatusEdit",
  ],
  ProcedureCode: ["ProcFeeEdit"],
  Document: ["ImageCreate", "ImageEdit", "ImageDelete", "ImageExport", "ImageSignatureCreate", "SignedImageEdit"],
  ChartLetter: ["ImageCreate", "ImageEdit", "ImageDelete"],
  EhrMeasureEvent: ["EhrMeasureEventEdit"],
};

export function auditRoutes({ today, needs }) {
  const lines = makeLines(today);
  const page = (found, query) => {
    const from = Number(query.get("After") ?? 0);
    const to = from + Number(query.get("Limit") ?? 100);
    return {
      Items: found.slice(from, to),
      Next: to < found.length ? String(to) : null,
      ServerDateTime: `${today}T17:00:00-08:00`,
    };
  };
  return {
    "POST /audit/trail/Printing": () => undefined,
    "GET /audit/trail": ({ query, session }) => {
      needs(session, "AuditTrail");
      const is = (name, has) => !query.has(name) || has(query.get(name));
      const found = lines.filter(
        (one) =>
          is("DateFrom", (wanted) => one.LogDateTime.slice(0, 10) >= wanted) &&
          is("DateTo", (wanted) => one.LogDateTime.slice(0, 10) <= wanted) &&
          is("DatePreviousFrom", (wanted) => (one.DateTPrevious ?? "").slice(0, 10) >= wanted) &&
          is("DatePreviousTo", (wanted) => (one.DateTPrevious ?? "").slice(0, 10) <= wanted) &&
          is("PatNum", (wanted) => one.PatNum === Number(wanted)) &&
          is("PermType", (wanted) => one.PermType === wanted) &&
          is("UserNum", (wanted) => (one.UserNum ?? 0) === Number(wanted)) &&
          is("LogSource", (wanted) => one.LogSource === wanted),
      );
      return page(found, query);
    },
    "GET /audit/trail/Record": ({ query, pass }) => {
      const kinds = ofKind[query.get("Kind")];
      // Prescriptions are another module's.
      if (!kinds) return pass;
      const [key, patient] = [query.get("Key"), query.get("PatNum")];
      const found = lines.filter(
        (one) =>
          kinds.includes(one.PermType) &&
          (!key || one.FKey === Number(key)) &&
          (!patient || one.PatNum === Number(patient)),
      );
      return page(found, query);
    },
  };
}
