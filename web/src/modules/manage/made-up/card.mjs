// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up time cards: pay periods, days that were worked, adjustments, and the sums that the API works out. Its rules are only as true
// as the pages need them: the real ones are the API's.
const none = "-01:00:00";
const zero = "00:00:00";

export const secondsOf = (text) => {
  const [, sign, h, m, s] = /^(-?)(\d+):(\d\d):(\d\d)$/.exec(text ?? "") ?? [];
  return h === undefined ? 0 : (sign ? -1 : 1) * (Number(h) * 3600 + Number(m) * 60 + Number(s));
};
const two = (number) => String(number).padStart(2, "0");
export const toHms = (seconds) => {
  const size = Math.abs(seconds);
  const text = `${two(Math.floor(size / 3600))}:${two(Math.floor(size / 60) % 60)}:${two(size % 60)}`;
  return seconds < 0 ? `-${text}` : text;
};
export const addDays = (day, count) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Two weeks each, from a Sunday: three that are over, the current one, and the next. */
export function periodsAt(today) {
  const begin = addDays(today, -weekday(today) - 7);
  return [-3, -2, -1, 0, 1].map((step, index) => {
    const DateStart = addDays(begin, step * 14);
    const DateStop = addDays(DateStart, 13);
    return { PayPeriodNum: 11 + index, DateStart, DateStop, DatePaycheck: addDays(DateStop, 9) };
  });
}

export const types = [
  { DefNum: 8801, Category: "TimeCardAdjTypes", ItemName: "Vacation", ItemOrder: 0, IsHidden: false },
  { DefNum: 8802, Category: "TimeCardAdjTypes", ItemName: "Holiday", ItemOrder: 1, IsHidden: false },
  { DefNum: 8803, Category: "TimeCardAdjTypes", ItemName: "Old kind", ItemOrder: 2, IsHidden: true },
];

const dayOf = (time) => time.slice(0, 10);
const lengthOf = (one) =>
  one.TimeDisplayed2 ? (Date.parse(one.TimeDisplayed2) - Date.parse(one.TimeDisplayed1)) / 1000 : 0;
const counts = (hand, auto) => secondsOf(hand === none ? auto : hand);

function sumOf(day, events, adjusts) {
  const spans = events.filter((one) => one.ClockStatus !== "Break");
  const add = (list, of) => list.reduce((sum, one) => sum + of(one), 0);
  const plain = adjusts.filter((one) => !one.PtoDefNum && !one.IsUnpaidProtectedLeave);
  const worked = add(spans, lengthOf);
  const adjust =
    add(spans, (one) => secondsOf(one.AdjustIsOverridden ? one.Adjust : one.AdjustAuto)) +
    add(plain, (one) => secondsOf(one.RegHours));
  const overtime = add(spans, (one) => counts(one.OTimeHours, one.OTimeAuto));
  return {
    Date: day,
    Worked: toHms(worked),
    Breaks: toHms(
      add(
        events.filter((one) => one.ClockStatus === "Break"),
        lengthOf,
      ),
    ),
    Regular: toHms(worked + adjust - overtime),
    Overtime: toHms(overtime + add(adjusts, (one) => secondsOf(one.OTimeHours))),
    Rate2: toHms(add(spans, (one) => counts(one.Rate2Hours, one.Rate2Auto))),
    Rate3: toHms(add(spans, (one) => counts(one.Rate3Hours, one.Rate3Auto))),
    Pto: toHms(add(adjusts, (one) => secondsOf(one.PtoHours))),
    Adjust: toHms(adjust),
    ProtectedLeave: toHms(
      add(
        adjusts.filter((one) => one.IsUnpaidProtectedLeave),
        (one) => secondsOf(one.RegHours),
      ),
    ),
  };
}

/** `event` and `events` are the time clock's; `rows` the employees. */
export function makeCards({ today, zone, events, event, rows, refuse, change }) {
  const periods = periodsAt(today);
  const notes = new Map([["1 14", "Covered the front desk alone on Monday"]]);
  const at = (day, time) => `${day}T${time}:00${zone}`;
  const begin = periods[3].DateStart;
  let next = 1000;
  let made = 950;
  const worked = [1, 4, 5, 6, 8, 9];
  const before = [];
  for (let day = addDays(begin, -14); day < today; day = addDays(day, 1)) {
    if (weekday(day) === 0 || weekday(day) === 6) continue;
    for (const EmployeeNum of worked) {
      const late = two(10 + ((EmployeeNum * 7 + Number(day.slice(8)) * 5) % 40));
      next += 2;
      before.push(event(next, EmployeeNum, at(day, `07:${late}`), at(day, "12:02"), "Lunch"));
      const isForgotten = EmployeeNum === 8 && addDays(day, 1) === today;
      before.push(event(next + 1, EmployeeNum, at(day, "13:00"), isForgotten ? null : at(day, `17:${late}`), "Home"));
    }
  }
  const first = before.find((one) => one.EmployeeNum === 1 && dayOf(one.TimeDisplayed1) >= begin);
  if (first)
    Object.assign(first, { TimeDisplayed1: at(dayOf(first.TimeDisplayed1), "07:45"), Note: "Forgot to clock in" });
  if (first)
    before.push(
      event(next + 2, 1, at(dayOf(first.TimeDisplayed1), "10:00"), at(dayOf(first.TimeDisplayed1), "10:12"), "Break"),
    );
  events.unshift(...before);
  const adjust = (TimeAdjustNum, EmployeeNum, TimeEntry, more) => ({
    TimeAdjustNum,
    EmployeeNum,
    TimeEntry,
    RegHours: zero,
    OTimeHours: zero,
    Note: "",
    IsAuto: false,
    ClinicNum: null,
    PtoDefNum: null,
    PtoHours: zero,
    IsUnpaidProtectedLeave: false,
    SecuUserNumEntry: 1,
    IsPayPeriodNote: false,
    ...more,
  });
  const adjusts = [
    adjust(901, 1, at(addDays(begin, 5), "17:30"), { PtoDefNum: 8801, PtoHours: "08:00:00", Note: "Agreed" }),
    adjust(902, 9, at(addDays(begin, 2), "17:30"), { IsUnpaidProtectedLeave: true, RegHours: "04:00:00" }),
    adjust(903, 5, at(addDays(begin, 3), "17:30"), { RegHours: "00:30:00", Note: "Opened the office" }),
  ];

  const etagOf = (one) =>
    `"${[...JSON.stringify(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)}"`;
  const withTag = (one) => ({ ...one, ETag: etagOf(one) });
  const isIn = (time, from, to) => dayOf(time) >= from && dayOf(time) <= to;
  const cardOf = (EmployeeNum, DateStart, DateEnd) => {
    const own = events.filter((one) => one.EmployeeNum === EmployeeNum && isIn(one.TimeDisplayed1, DateStart, DateEnd));
    const other = adjusts.filter((one) => one.EmployeeNum === EmployeeNum && isIn(one.TimeEntry, DateStart, DateEnd));
    const days = [
      ...new Set([...own.map((one) => dayOf(one.TimeDisplayed1)), ...other.map((one) => dayOf(one.TimeEntry))]),
    ].sort();
    const period = periods.find((one) => one.DateStart === DateStart);
    return {
      EmployeeNum,
      DateStart,
      DateEnd,
      ClockEvents: own.map(withTag),
      TimeAdjusts: other.map(withTag),
      Days: days.map((day) =>
        sumOf(
          day,
          own.filter((one) => dayOf(one.TimeDisplayed1) === day),
          other.filter((one) => dayOf(one.TimeEntry) === day),
        ),
      ),
      Totals: sumOf(null, own, other),
      PayPeriodNote: (period && notes.get(`${EmployeeNum} ${period.PayPeriodNum}`)) ?? null,
      WeekBefore: zero,
    };
  };
  const found = (list, key, number, ifMatch) => {
    const one = list.find((row) => row[key] === number);
    if (!one) throw refuse(404, "not_found", "It is gone");
    if (ifMatch !== undefined && ifMatch !== etagOf(one))
      throw refuse(412, "etag_mismatch", "It was changed meanwhile");
    return one;
  };
  const faultsOf = (EmployeeNum, from, to) =>
    events
      .filter((one) => one.EmployeeNum === EmployeeNum && one.ClockStatus !== "Break")
      .filter((one) => isIn(one.TimeDisplayed1, from, to) && dayOf(one.TimeDisplayed1) < today)
      .flatMap((one) => {
        const day = dayOf(one.TimeDisplayed1);
        if (!one.TimeDisplayed2) return [{ Date: day, Kind: "NoClockOut" }];
        return dayOf(one.TimeDisplayed2) === day ? [] : [{ Date: day, Kind: "SeveralDays" }];
      });
  const short = (day) => `${day.slice(5, 7)}/${day.slice(8)}/${day.slice(0, 4)}`;
  const nameOf = (number) => rows.find((one) => one.EmployeeNum === number)?.FName ?? "";
  const told = (Key, Type = "clockevent.updated") => change({ Type, Key });

  function calculate({ DateStart, DateEnd, EmployeeNums, Parts = ["Daily", "Weekly"] }) {
    const Results = EmployeeNums.flatMap((EmployeeNum) =>
      Parts.map((Part) => {
        const faults = faultsOf(EmployeeNum, DateStart, DateEnd);
        if (faults.length > 0)
          return {
            EmployeeNum,
            Part,
            Result: "Errors",
            Message: [
              `${nameOf(EmployeeNum)} has timecard errors for clock event(s):`,
              ...faults.map((one) => `  ${short(one.Date)} : the employee did not clock out.`),
            ].join("\n"),
          };
        if (Part === "Weekly" && EmployeeNum === 9) return { EmployeeNum, Part, Result: "Exempt", Message: null };
        const own = events.filter(
          (one) =>
            one.EmployeeNum === EmployeeNum &&
            one.ClockStatus !== "Break" &&
            one.TimeDisplayed2 &&
            isIn(one.TimeDisplayed1, DateStart, DateEnd),
        );
        if (Part === "Daily")
          for (const day of new Set(own.map((one) => dayOf(one.TimeDisplayed1)))) {
            const spans = own.filter((one) => dayOf(one.TimeDisplayed1) === day);
            const over = spans.reduce((sum, one) => sum + lengthOf(one), 0) - 8 * 3600;
            spans.at(-1).OTimeAuto = toHms(Math.max(0, over));
          }
        return { EmployeeNum, Part, Result: "Calculated", Message: null };
      }),
    );
    told(0);
    return {
      Items: EmployeeNums.map((one) => cardOf(one, DateStart, DateEnd)),
      Results,
      Next: null,
      ServerDateTime: at(today, "09:12"),
    };
  }

  function clear({ DateStart, DateEnd, EmployeeNums, Which }) {
    const cleared = events.filter(
      (one) => EmployeeNums.includes(one.EmployeeNum) && isIn(one.TimeDisplayed1, DateStart, DateEnd),
    );
    for (const one of cleared)
      Object.assign(
        one,
        Which === "Auto"
          ? { OTimeAuto: zero, AdjustAuto: zero, Rate2Auto: zero, Rate3Auto: zero }
          : { OTimeHours: none, Rate2Hours: none, Rate3Hours: none, Adjust: zero, AdjustIsOverridden: false },
      );
    told(0);
    return { ClockEventNums: cleared.map((one) => one.ClockEventNum), TimeAdjustNums: [] };
  }

  function managed({ DateStart, DateEnd }) {
    const shown = rows.filter((one) => !one.IsHidden);
    shown.sort((one, other) => (one.LName + one.FName < other.LName + other.FName ? -1 : 1));
    return {
      Items: shown.map(({ EmployeeNum, FName, LName, PayrollID }) => {
        const Errors = faultsOf(EmployeeNum, DateStart, DateEnd);
        const { Totals, PayPeriodNote } = cardOf(EmployeeNum, DateStart, DateEnd);
        const hours = (name) => (Errors.length > 0 ? null : secondsOf(Totals[name]) / 3600);
        const nothing = Errors.length > 0 ? null : 0;
        return {
          EmployeeNum,
          FName,
          LName,
          PayrollID,
          Total: Errors.length > 0 ? null : hours("Regular") + hours("Overtime"),
          Rate1: hours("Regular"),
          Rate1Overtime: hours("Overtime"),
          Rate2: nothing,
          Rate2Overtime: nothing,
          Rate3: nothing,
          Rate3Overtime: nothing,
          Pto: hours("Pto"),
          ProtectedLeave: hours("ProtectedLeave"),
          Errors,
          Note: PayPeriodNote ?? "",
        };
      }),
    };
  }

  return {
    periods,
    adjusts,
    cardOf,
    etagOf,
    routes: {
      "GET /clockevents/Timecard": ({ given: { EmployeeNum, DateStart, DateEnd } }) =>
        cardOf(Number(EmployeeNum), DateStart, DateEnd),
      "GET /payperiods": () => ({ Items: periods, Next: null, ServerDateTime: undefined }),
      "PUT /clockevents/{}": ({ nums: [number], body: { Answers, ...fields }, ifMatch }) => {
        const one = found(events, "ClockEventNum", number, ifMatch);
        if (Answers?.future_clock_out === "No") throw refuse(409, "cancelled", "Canceled");
        if (fields.TimeDisplayed2 && dayOf(fields.TimeDisplayed2) > today && Answers?.future_clock_out !== "Yes")
          throw refuse(409, "question", "A question", {
            question: {
              code: "future_clock_out",
              text: "Clock-out is in the future. Save anyway?",
              choices: [
                { value: "Yes", label: "Yes" },
                { value: "No", label: "No" },
              ],
            },
          });
        Object.assign(one, fields);
        told(number);
        return one;
      },
      "DELETE /clockevents/{}": ({ nums: [number], ifMatch }) => {
        events.splice(events.indexOf(found(events, "ClockEventNum", number, ifMatch)), 1);
        told(number, "clockevent.deleted");
        return null;
      },
      "POST /timeadjusts": ({ body }) => {
        made += 1;
        const row = adjust(made, body.EmployeeNum, body.TimeEntry, body);
        adjusts.push(row);
        told(made, "timeadjust.created");
        return row;
      },
      "PUT /timeadjusts/{}": ({ nums: [number], body, ifMatch }) => {
        const one = Object.assign(found(adjusts, "TimeAdjustNum", number, ifMatch), body);
        told(number, "timeadjust.updated");
        return one;
      },
      "DELETE /timeadjusts/{}": ({ nums: [number], ifMatch }) => {
        adjusts.splice(adjusts.indexOf(found(adjusts, "TimeAdjustNum", number, ifMatch)), 1);
        told(number, "timeadjust.deleted");
        return null;
      },
      "POST /payperiods/{}/SetNote": ({ nums: [PayPeriodNum], body: { EmployeeNum, Note } }) => {
        notes.set(`${EmployeeNum} ${PayPeriodNum}`, Note);
        told(0, "timeadjust.updated");
        return { EmployeeNum, PayPeriodNum, Note, TimeAdjustNum: 990 };
      },
      "POST /clockevents/Calculate": ({ body }) => calculate(body),
      "POST /clockevents/ClearCalculations": ({ body }) => clear(body),
      "GET /clockevents/Manage": ({ given }) => managed(given),
    },
  };
}
