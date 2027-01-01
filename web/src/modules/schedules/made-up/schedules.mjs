// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up hours: a work week that goes on and on, with a holiday, notes, and the saves that change them.
const add = (day, count) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
const at = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const shown = { WorkWeek: [1, 2, 3, 4, 5], FullWeek: [0, 1, 2, 3, 4, 5, 6], Weekend: [0, 6] };

/** `providers`, `employees`: numbers of who works. `change`: tells the others that something changed. */
export function makeSchedules({ today, providers, employees, refuse, needs, change = () => {} }) {
  let last = 5000;
  let version = 1;
  const block = (SchedDate, more) => ({
    ScheduleNum: ++last,
    SchedDate,
    SchedType: "Provider",
    Status: "Open",
    ProvNum: null,
    EmployeeNum: null,
    ClinicNum: null,
    BlockoutType: null,
    StartTime: "00:00:00",
    StopTime: "00:00:00",
    Note: "",
    DateTStamp: null,
    OperatoryNums: [],
    ...more,
  });
  const note = (day, Note, more) => block(day, { SchedType: "Practice", Note, ...more });
  let blocks = [];
  const first = add(today, -at(today) - 35);
  // Ten weeks around today are filled; what comes after is empty, as before somebody copies it on.
  for (let day = first; day < add(first, 70); day = add(day, 1)) {
    if (at(day) === 0 || at(day) === 6) continue;
    providers.forEach((ProvNum, index) => {
      if (index === 1 && at(day) === 5) return;
      const [StartTime, StopTime] = index === 1 && at(day) === 3 ? ["13:00:00", "19:00:00"] : ["08:00:00", "17:00:00"];
      blocks.push(block(day, { ProvNum, StartTime, StopTime }));
    });
    for (const EmployeeNum of employees)
      blocks.push(block(day, { SchedType: "Employee", EmployeeNum, StartTime: "07:30:00", StopTime: "16:00:00" }));
  }
  const monday = add(today, 8 - at(today));
  // Next Monday is a holiday.
  blocks = blocks.filter((one) => one.SchedDate !== monday);
  blocks.push(note(monday, "Example Day", { Status: "Holiday" }), note(add(monday, -5), "Staff meeting at noon"));

  const list = (query, name) => (query.get(name) ?? "").split(",").filter(Boolean).map(Number);
  const isWithin = (one, { ProvNums, EmployeeNums, practice, clinic, ClinicNum = 0 }) =>
    one.SchedType === "Provider"
      ? ProvNums.includes(one.ProvNum)
      : one.SchedType === "Employee"
        ? EmployeeNums.includes(one.EmployeeNum)
        : one.ClinicNum
          ? clinic && (!ClinicNum || one.ClinicNum === ClinicNum)
          : practice;
  const scopeOf = (body) => ({
    ...body,
    practice: body.IncludePracticeNotes,
    clinic: body.IncludeClinicNotes,
  });
  const changed = (Days) => {
    version += 1;
    change({ Type: "schedule.changed", Resource: "schedules", Days });
  };
  const dayOf = ({ SchedDate, ProvNums, EmployeeNums, ClinicNum }) => ({
    SchedDate,
    Items: blocks
      .filter(
        (one) =>
          one.SchedDate === SchedDate &&
          isWithin(one, { ProvNums, EmployeeNums, ClinicNum, practice: true, clinic: true }),
      )
      .sort((one, other) => (one.StartTime < other.StartTime ? -1 : 1)),
  });
  const ask = (code, text) =>
    refuse(409, "question", text, {
      question: {
        code,
        text,
        choices: [
          { value: "Yes", label: "Yes" },
          { value: "No", label: "No" },
        ],
      },
    });
  return {
    etag: () => `"${version}"`,
    blocks: () => blocks,
    routes: {
      "GET /schedules/Period": ({ query }) => {
        const scope = {
          ProvNums: list(query, "ProvNums"),
          EmployeeNums: list(query, "EmployeeNums"),
          ClinicNum: Number(query.get("ClinicNum") ?? 0),
          practice: query.get("WithPracticeNotes") === "true",
          clinic: query.get("WithClinicNotes") === "true",
        };
        const Items = blocks
          .filter(
            (one) =>
              one.SchedDate >= query.get("DateFrom") && one.SchedDate <= query.get("DateTo") && isWithin(one, scope),
          )
          .map(({ SchedDate, SchedType, Status, ProvNum, EmployeeNum, ClinicNum, StartTime, StopTime, Note }) => ({
            ...{ SchedDate, SchedType, Status, ProvNum, EmployeeNum, ClinicNum, StartTime, StopTime, Note },
          }))
          .sort((one, other) => (one.SchedDate < other.SchedDate ? -1 : one.SchedDate > other.SchedDate ? 1 : 0));
        return { Items, ServerDateTime: `${today}T09:00:00-08:00` };
      },
      "GET /schedules/Day": ({ query }) =>
        dayOf({
          SchedDate: query.get("SchedDate"),
          ProvNums: list(query, "ProvNums"),
          EmployeeNums: list(query, "EmployeeNums"),
          ClinicNum: Number(query.get("ClinicNum") ?? 0),
        }),
      "POST /schedules/SaveDay": ({ session, body, ifMatch }) => {
        needs(session, "Schedules");
        if (ifMatch !== `"${version}"`) throw refuse(412, "changed", "Changed since it was read");
        const before = dayOf(body).Items;
        const kept = new Set(body.Items.map((one) => one.ScheduleNum));
        const isNew = (one) => one.SchedType === "Provider" && !one.ScheduleNum;
        const clashes = body.Items.filter(isNew).some((one) =>
          body.Items.some(
            (each) =>
              each !== one &&
              each.ProvNum === one.ProvNum &&
              each.StartTime < one.StopTime &&
              one.StartTime < each.StopTime,
          ),
        );
        if (clashes && body.Answers?.ScheduleOverlap !== "Yes")
          throw ask("ScheduleOverlap", "Overlapping provider schedules detected, would you like to continue anyway?");
        blocks = blocks.filter((one) => !before.some((each) => each.ScheduleNum === one.ScheduleNum));
        for (const one of body.Items)
          blocks.push(
            block(body.SchedDate, { ...one, ScheduleNum: kept.has(one.ScheduleNum) ? one.ScheduleNum : ++last }),
          );
        for (const one of blocks) one.ScheduleNum ??= ++last;
        changed([body.SchedDate]);
        return dayOf(body);
      },
      "POST /schedules/Clear": ({ session, body }) => {
        needs(session, "Schedules");
        const gone = blocks.filter(
          (one) =>
            one.SchedDate >= body.DateStart &&
            one.SchedDate <= body.DateEnd &&
            shown[body.View].includes(at(one.SchedDate)) &&
            one.Status !== "Holiday" &&
            isWithin(one, scopeOf(body)),
        );
        blocks = blocks.filter((one) => !gone.includes(one));
        changed([]);
        return { Count: gone.length };
      },
      "POST /schedules/Copy": ({ session, body }) => {
        needs(session, "Schedules");
        const scope = scopeOf(body);
        const isDay = body.DateStart === body.DateEnd;
        const own = (day) =>
          blocks.filter((one) => one.SchedDate === day && one.Status !== "Holiday" && isWithin(one, scope));
        const pairs = [];
        const times = body.Repeat ?? 1;
        if (isDay)
          for (let day = body.DateTo; pairs.length < times; day = add(day, 1)) {
            if (shown[body.View].includes(at(day))) pairs.push([body.DateStart, day]);
          }
        else
          for (let week = 0; week < times; week++)
            for (let day = 0; add(body.DateStart, day) <= body.DateEnd; day++)
              if (shown[body.View].includes(at(add(body.DateStart, day))))
                pairs.push([add(body.DateStart, day), add(body.DateTo, week * 7 + day)]);
        if (body.ReplaceExisting && body.Answers?.ScheduleReplace !== "Yes")
          throw ask("ScheduleReplace", "Replace schedules?");
        // It asks whether or not they have anything there that they would lose.
        const copied = new Set(pairs.flatMap(([from]) => own(from)).map((one) => one.ProvNum));
        if (
          body.ReplaceExisting &&
          body.ProvNums.some((one) => !copied.has(one)) &&
          body.Answers?.ScheduleReplaceMissing !== "Yes"
        )
          throw ask("ScheduleReplaceMissing", "One or more selected providers do not have schedules. Continue?");
        const sum = { Count: 0, CountDeleted: 0, CountHolidays: 0 };
        for (const [from, to] of pairs) {
          if (blocks.some((one) => one.SchedDate === to && one.Status === "Holiday" && isWithin(one, scope))) {
            sum.CountHolidays += 1;
            continue;
          }
          const made = own(from).map((one) => ({ ...one, SchedDate: to, ScheduleNum: ++last }));
          if (body.ReplaceExisting) {
            const gone = own(to);
            sum.CountDeleted += gone.length;
            blocks = blocks.filter((one) => !gone.includes(one));
          }
          sum.Count += made.length;
          blocks.push(...made);
        }
        changed([]);
        return sum;
      },
    },
  };
}
