// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up time clock: who works there, what they have clocked, and the rules of punchClockEvent as the API has them.
import { makeCards } from "./card.mjs";

const employee = (EmployeeNum, FName, LName, ClockStatus, more) => ({
  EmployeeNum,
  FName,
  MiddleI: "",
  LName,
  IsHidden: false,
  ClockStatus,
  ReportsTo: EmployeeNum === 1 ? null : 1,
  PayrollID: "",
  ...more,
});
export const employees = [
  employee(1, "Fran", "Dummy", "Working"),
  employee(2, "Ira", "Example", "Home", { ReportsTo: null }),
  employee(3, "Ivy", "Draft", "Home"),
  employee(4, "Kai", "Pattern", "Working"),
  employee(5, "Lena", "Template", "Working"),
  employee(6, "Milo", "Stencil", "Lunch", { ReportsTo: 5 }),
  employee(7, "Nora", "Placeholder", "", { ReportsTo: 5 }),
  employee(8, "Otto", "Testman", "Break", { ReportsTo: 5 }),
  employee(9, "Rita", "Muster", "Working"),
  employee(10, "Old", "Hand", "Home", { IsHidden: true }),
];

const none = "-01:00:00";
const event = (ClockEventNum, EmployeeNum, from, to, ClockStatus = "Home", more) => ({
  ClockEventNum,
  EmployeeNum,
  TimeEntered1: from,
  TimeDisplayed1: from,
  ClockStatus,
  Note: "",
  TimeEntered2: to,
  TimeDisplayed2: to,
  OTimeHours: none,
  OTimeAuto: "00:00:00",
  Adjust: "00:00:00",
  AdjustAuto: "00:00:00",
  AdjustIsOverridden: false,
  Rate2Hours: none,
  Rate2Auto: "00:00:00",
  Rate3Hours: none,
  Rate3Auto: "00:00:00",
  ClinicNum: null,
  IsWorkingHome: false,
  ...more,
});

/** `now()`: the server's time as the API writes it, "2026-12-31T09:12:04-08:00". */
export function makeClock({ now, refuse, change = () => {} }) {
  const today = now().slice(0, 10);
  const zone = now().slice(19);
  const at = (time) => (time ? `${today}T${time}:00${zone}` : null);
  const rows = employees.map((one) => ({ ...one }));
  const events = [
    event(501, 1, at("07:52"), null),
    event(502, 4, at("07:58"), null),
    event(503, 5, at("07:45"), null),
    event(504, 6, at("07:50"), at("09:05"), "Lunch"),
    event(505, 8, at("07:55"), null),
    event(506, 8, at("09:00"), null, "Break"),
    event(507, 9, at("08:01"), null),
  ];
  const cards = makeCards({ today, zone, events, event, rows, refuse, change });
  const recorded = new Map();
  const of = (EmployeeNum) => events.filter((one) => one.EmployeeNum === EmployeeNum);
  const openBreak = (number) => of(number).find((one) => one.ClockStatus === "Break" && !one.TimeDisplayed2);
  const lastSpan = (number) => of(number).findLast((one) => one.ClockStatus !== "Break");
  const stateOf = ({ EmployeeNum }) => {
    const last = lastSpan(EmployeeNum);
    const pause = openBreak(EmployeeNum);
    return {
      EmployeeNum,
      LastClockStatus: pause ? "Break" : (last?.ClockStatus ?? null),
      IsOpen: pause !== undefined || (last !== undefined && !last.TimeDisplayed2),
      Until: !pause && last?.TimeDisplayed2 > now() ? last.TimeDisplayed2 : null,
      ClockedOut: pause ? null : (last?.TimeDisplayed2 ?? null),
    };
  };

  function punch({ PunchKey, EmployeeNum, Punch }) {
    const before = recorded.get(PunchKey);
    if (before) return before;
    const who = rows.find((one) => one.EmployeeNum === EmployeeNum);
    if (!who) throw refuse(404, "not_found", "No such employee");
    const time = now();
    const last = lastSpan(EmployeeNum);
    const pause = openBreak(EmployeeNum);
    const isOpen = last !== undefined && !last.TimeDisplayed2;
    let made;
    if (Punch === "In") {
      if (isOpen && !pause) throw refuse(409, "already_clocked_in", "Already clocked in");
      made = pause ?? event(600 + events.length, EmployeeNum, time, null, last?.ClockStatus ?? "Home");
      if (pause) Object.assign(pause, { TimeEntered2: time, TimeDisplayed2: time });
      else events.push(made);
    } else {
      if (!last) throw refuse(409, "never_clocked_in", "Never clocked in");
      if (pause) throw refuse(409, "on_break", "On a break");
      if (!isOpen) throw refuse(409, "already_clocked_out", "Already clocked out");
      made = Punch === "Break" ? event(600 + events.length, EmployeeNum, time, null, "Break") : last;
      if (Punch === "Break") events.push(made);
      else Object.assign(last, { TimeEntered2: time, TimeDisplayed2: time, ClockStatus: Punch });
    }
    who.ClockStatus = Punch === "In" ? "Working" : Punch;
    const answer = {
      ClockEvents: [made],
      ClockStatus: who.ClockStatus,
      DateTime: time,
      HasPayPeriod: true,
      IsGivenUp: false,
      Refusal: null,
    };
    recorded.set(PunchKey, answer);
    change({ Type: "clockevent.updated", Key: made.ClockEventNum });
    change({ Type: "employee.updated", Key: EmployeeNum });
    return answer;
  }

  const numbers = (text) => (text ? String(text).split(",").map(Number) : null);
  return {
    rows,
    events,
    cards,
    routes: {
      "GET /clockevents/States": ({ given: { EmployeeNums } }) => {
        const wanted = numbers(EmployeeNums);
        return {
          Items: rows.filter((one) => (wanted ? wanted.includes(one.EmployeeNum) : !one.IsHidden)).map(stateOf),
        };
      },
      "POST /clockevents/Punch": ({ body }) => punch(body),
      ...cards.routes,
      "GET /payperiods": () => ({ Items: cards.periods, Next: null, ServerDateTime: now() }),
    },
  };
}
