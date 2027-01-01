// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up maintenance: items with their checklists and results, and what was recorded. Days count from today, so the board always shows some
// of each kind.
import { addDays } from "./card.mjs";

/** A small gray picture, as a stand-in for a photo. */
const picture = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOsqan5DwAFVQKhUXd4VAAAAABJRU5ErkJggg==",
  "base64",
);

export function makeMaintenance({ now, refuse, change = () => {}, file = (type, bytes) => ({ type, bytes }) }) {
  const today = now().slice(0, 10);
  const day = (count) => addDays(today, count);
  let next = 700;
  const number = () => {
    next += 1;
    return next;
  };
  const item = (MaintItemNum, ItemName, DateAnchor, IntervalCount, IntervalUnit, more) => ({
    MaintItemNum,
    ItemName,
    Description: "",
    EquipmentNum: null,
    ScheduleType: "Interval",
    IntervalCount,
    IntervalUnit,
    Weekdays: 0,
    DateAnchor,
    LeadDays: 7,
    UserNumAssigned: null,
    UserGroupNumAssigned: null,
    IsHidden: false,
    ...more,
  });
  const items = [
    item(1, "Steam sterilizer spore test", day(-57), 1, "Weeks", {
      Description: "Run a biological indicator in a full load; record the result.",
      UserNumAssigned: 1,
      EquipmentNum: 91,
      LeadDays: 2,
    }),
    item(2, "Emergency kit check", day(3), 1, "Months", { UserNumAssigned: 2 }),
    item(3, "Suction line, deep clean", day(-60), 30, "Days", { ScheduleType: "AfterCompletion", UserNumAssigned: 2 }),
    item(4, "Fire extinguisher inspection", day(200), 1, "Years", {}),
    item(5, "Old compressor drain", day(-300), 1, "Weeks", { IsHidden: true }),
  ];
  const step = (MaintStepNum, MaintItemNum, Description, ImageFileName = "") => ({
    MaintStepNum,
    MaintItemNum,
    Description,
    ImageFileName,
  });
  let steps = [
    step(11, 1, "Place the indicator in the middle of a full load", "20260302-101112_load.png"),
    step(12, 1, "Run a standard cycle"),
    step(13, 2, "Look at the dates of the drugs"),
  ];
  const field = (MaintFieldNum, MaintItemNum, FieldName, FieldType, more) => ({
    MaintFieldNum,
    MaintItemNum,
    FieldName,
    FieldType,
    Unit: "",
    HasMin: false,
    ValueMin: 0,
    HasMax: false,
    ValueMax: 0,
    IsRequired: false,
    FailingAnswer: "No",
    ...more,
  });
  let fields = [
    field(21, 1, "Indicator result", "PassFail", { IsRequired: true }),
    field(22, 1, "Chamber temperature", "Number", {
      Unit: "°C",
      HasMin: true,
      ValueMin: 132,
      HasMax: true,
      ValueMax: 135,
    }),
    field(23, 1, "Indicator lot", "Text"),
    field(24, 1, "Photo of the strip", "Attachment"),
  ];
  const record = (MaintRecordNum, MaintItemNum, DateDone, DateDue, more) => ({
    MaintRecordNum,
    MaintItemNum,
    DateDone,
    DateDue,
    UserNum: 1,
    Note: "",
    CorrectiveActions: "",
    IsFlagged: false,
    SecDateTEntry: `${DateDone}T16:30:00${now().slice(19)}`,
    UserNumCorrected: null,
    DateTCorrected: null,
    ...more,
  });
  const records = [
    record(31, 1, day(-15), day(-15), {
      IsFlagged: true,
      CorrectiveActions: "Door seal cleaned, second cycle passed.",
    }),
    record(32, 1, day(-9), day(-8)),
    record(33, 3, day(-2), day(-5), { UserNum: 2, Note: "Both lines" }),
  ];
  const value = (MaintRecordValueNum, MaintRecordNum, ItemOrder, FieldType, Label, ValueText, more) => ({
    MaintRecordValueNum,
    MaintRecordNum,
    MaintStepNum: null,
    MaintFieldNum: null,
    ItemOrder,
    FieldType,
    Label,
    Unit: "",
    ValueText,
    IsFlagged: false,
    ...more,
  });
  let values = [
    value(41, 31, 0, "ChecklistStep", "Place the indicator in the middle of a full load", "1", { MaintStepNum: 11 }),
    value(42, 31, 1, "ChecklistStep", "Run a standard cycle", "0", { MaintStepNum: 12 }),
    value(43, 31, 2, "PassFail", "Indicator result", "0", { MaintFieldNum: 21, IsFlagged: true }),
    value(44, 31, 3, "Number", "Chamber temperature", "133.5", { MaintFieldNum: 22, Unit: "°C" }),
    value(45, 32, 0, "ChecklistStep", "Run a standard cycle", "1", { MaintStepNum: 12 }),
    value(46, 32, 1, "PassFail", "Indicator result", "1", { MaintFieldNum: 21 }),
    value(47, 32, 2, "Attachment", "Photo of the strip", "20260302-101112_strip.png", { MaintFieldNum: 24 }),
  ];
  const files = new Map();
  let Weekdays = 62;
  const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const tagOf = (one) =>
    `"${[...JSON.stringify(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)}"`;
  const found = (list, key, wanted) => {
    const one = list.find((row) => row[key] === wanted);
    if (!one) throw refuse(404, "not_found", "It is gone");
    return one;
  };
  const check = (one, ifMatch) => {
    if (ifMatch !== tagOf(one)) throw refuse(412, "etag_mismatch", "It was changed meanwhile");
  };
  const greatest = (days) => days.filter(Boolean).sort().at(-1) ?? null;
  const doneOf = (MaintItemNum) => {
    const own = records.filter((one) => one.MaintItemNum === MaintItemNum);
    return {
      DateLastDone: greatest(own.map((one) => one.DateDone)),
      DateCoveredThrough: greatest(own.flatMap((one) => [one.DateDone, one.DateDue])),
      LastRecord: [...own].sort((one, other) => (one.DateDone < other.DateDone ? 1 : -1))[0] ?? null,
    };
  };
  const partsOf = (MaintItemNum) => ({
    Steps: steps.filter((one) => one.MaintItemNum === MaintItemNum),
    Fields: fields.filter((one) => one.MaintItemNum === MaintItemNum),
  });
  const setup = (one, { Item, Steps, Fields }) => {
    Object.assign(one, Item);
    const own = (given, key) =>
      given.map((each) => ({ ...each, [key]: each[key] ?? number(), MaintItemNum: one.MaintItemNum }));
    steps = [...steps.filter((each) => each.MaintItemNum !== one.MaintItemNum), ...own(Steps, "MaintStepNum")];
    fields = [...fields.filter((each) => each.MaintItemNum !== one.MaintItemNum), ...own(Fields, "MaintFieldNum")];
    return { Item: { ...one }, ...partsOf(one.MaintItemNum) };
  };
  const take = (MaintRecordNum, Values) => {
    values = [
      ...values.filter((one) => one.MaintRecordNum !== MaintRecordNum),
      ...Values.map((one) => ({ ...one, MaintRecordNum, MaintRecordValueNum: number() })),
    ];
    return Values.some((one) => one.IsFlagged);
  };
  const needsCorrective = (Values, CorrectiveActions) => {
    if (Values.some((one) => one.IsFlagged) && !CorrectiveActions?.trim())
      throw refuse(422, "corrective_actions_required", "Corrective actions are required.");
  };
  const numbersIn = (given) => String(given).split(",").map(Number);
  const list = (Items) => ({ Items, Next: null, ServerDateTime: now() });
  const workDays = () => ({
    Part: "Maintenance",
    Values: { "Maintenance.WorkDays": weekdayNames.filter((_, at) => (Weekdays >> at) % 2 === 1) },
  });

  return {
    items,
    records,
    files,
    values: () => values,
    steps: () => steps,
    weekdays: () => Weekdays,
    routes: {
      "GET /maintitems/Board": () => ({
        DateToday: today,
        Items: items.map((Item) => ({ Item: { ...Item }, ...doneOf(Item.MaintItemNum) })),
        Equipments: [{ EquipmentNum: 91, Description: "Steam sterilizer", SerialNumber: "ST-5520" }],
        WorkDays: { DateFrom: day(-400), DateTo: day(800), Weekdays, ScheduledDays: [], Holidays: [] },
      }),
      "GET /maintitems/{}/Whole": ({ nums: [wanted] }) => {
        const one = found(items, "MaintItemNum", wanted);
        return { Item: { ...one, ETag: tagOf(one) }, ...partsOf(wanted), ...doneOf(wanted), Records: [] };
      },
      "POST /maintitems/Setup": ({ body }) => {
        const one = item(number(), "", today, 1, "Days", {});
        items.push(one);
        change({ Type: "maintitem.created", Key: one.MaintItemNum });
        return setup(one, body);
      },
      "POST /maintitems/{}/Setup": ({ nums: [wanted], body, ifMatch }) => {
        const one = found(items, "MaintItemNum", wanted);
        check(one, ifMatch);
        change({ Type: "maintitem.updated", Key: wanted });
        return setup(one, body);
      },
      "DELETE /maintitems/{}": ({ nums: [wanted], ifMatch }) => {
        const one = found(items, "MaintItemNum", wanted);
        check(one, ifMatch);
        if (doneOf(wanted).LastRecord) throw refuse(409, "in_use", "It has recorded completions.");
        items.splice(items.indexOf(one), 1);
        change({ Type: "maintitem.deleted", Key: wanted });
        return null;
      },
      "POST /maintitems/{}/Files": ({ nums: [wanted], body }) => {
        files.set(files.size, { MaintItemNum: wanted, body });
        return { Name: "", Size: 1, ModifiedAt: now() };
      },
      "GET /maintsteps/{}/Picture": () => file("image/png", picture),
      "GET /maintrecordvalues/{}/File": () => file("image/png", picture),
      "GET /maintrecords": ({ given: { DateFrom, DateTo, MaintItemNum } }) =>
        list(
          records.filter(
            (one) =>
              one.DateDone >= DateFrom &&
              one.DateDone <= DateTo &&
              (!MaintItemNum || one.MaintItemNum === Number(MaintItemNum)),
          ),
        ),
      "GET /maintrecords/{}": ({ nums: [wanted] }) => found(records, "MaintRecordNum", wanted),
      "GET /maintrecordvalues": ({ given: { MaintRecordNums, MaintRecordNum } }) =>
        list(values.filter((one) => numbersIn(MaintRecordNums ?? MaintRecordNum).includes(one.MaintRecordNum))),
      "POST /maintrecords": ({ body: { Values, ...fieldsOfIt } }) => {
        needsCorrective(Values, fieldsOfIt.CorrectiveActions);
        const one = record(number(), fieldsOfIt.MaintItemNum, fieldsOfIt.DateDone, fieldsOfIt.DateDue, {
          ...fieldsOfIt,
          SecDateTEntry: now(),
        });
        one.IsFlagged = take(one.MaintRecordNum, Values);
        records.push(one);
        change({ Type: "maintrecord.created", Key: one.MaintRecordNum });
        return one;
      },
      "POST /maintrecords/{}/Correct": ({ nums: [wanted], body: { Values, Note, CorrectiveActions } }) => {
        const one = found(records, "MaintRecordNum", wanted);
        needsCorrective(Values, CorrectiveActions ?? one.CorrectiveActions);
        Object.assign(one, { Note, CorrectiveActions, UserNumCorrected: 1, DateTCorrected: now() });
        one.IsFlagged = take(wanted, Values);
        change({ Type: "maintrecord.updated", Key: wanted });
        return one;
      },
    },
    /** The settings of this part only; any other is for the module that has them. */
    settings: {
      "GET /settings/values": () => workDays(),
      "PUT /settings/values": ({ body: { Values }, ifMatch }) => {
        check(workDays(), ifMatch);
        Weekdays = weekdayNames.reduce(
          (sum, name, at) => sum + (Values["Maintenance.WorkDays"].includes(name) ? 1 << at : 0),
          0,
        );
        change({ Type: "settings.updated" });
        return workDays();
      },
    },
    etagFor: (name, body) => (/ \/settings\/values$/.test(name) && body ? tagOf(body) : undefined),
  };
}
