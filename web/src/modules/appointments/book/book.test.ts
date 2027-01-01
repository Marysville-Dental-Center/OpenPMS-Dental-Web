// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { columnsOf } from "../paper/pages";
import type { Appointment, Block, BookLists, Operatory, Patient } from "./answers";
import { weekTitle } from "./DateBar";
import { ageOf, coloredProcedures, labOf, textOf } from "./facts";
import { firstOf, hoursIn, loadsOf, steps, tintsOf } from "./hours";
import { bookColors, colorOf, isLate, timeBar } from "./look";
import { mirrorsOf } from "./mirrors";
import { place } from "./place";
import { type Fact, viewFor } from "./view";
import { daysShown, weekOf } from "./week";

const argb = (hex: string) => 0xff000000 | Number.parseInt(hex, 16) | 0;

// ---- Side by side ----

const at = (...times: readonly (readonly [start: number, stop: number])[]) => {
  const places = place(times.map(([start, stop], key) => ({ key, start, stop })));
  return times.map((_, key) => {
    const { at, of } = places.get(key) ?? { at: -1, of: -1 };
    return `${at + 1}/${of}`;
  });
};

test("alone, or one after the other: each has the whole width", () => {
  expect(at([480, 540])).toEqual(["1/1"]);
  expect(at([480, 540], [540, 600], [420, 480])).toEqual(["1/1", "1/1", "1/1"]);
});

test("at the same time: side by side, the later number at the right", () => {
  expect(at([480, 540], [500, 560])).toEqual(["1/2", "2/2"]);
  expect(at([480, 540], [480, 540], [480, 540])).toEqual(["1/3", "2/3", "3/3"]);
});

test("a gap beside a long one is used", () => {
  expect(at([480, 600], [480, 540], [540, 600])).toEqual(["1/2", "2/2", "2/2"]);
});

test("only those become narrower that are at the same time", () => {
  // A third one at eight doesn't touch what begins at nine, which keeps its half.
  const all = at([480, 600], [480, 540], [540, 600], [480, 540]);
  expect(all).toEqual(["1/3", "2/3", "2/2", "3/3"]);
});

test("up to four at one time never cover each other", () => {
  let state = 1;
  const roll = (most: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % most;
  };
  for (let round = 0; round < 200; round += 1) {
    const all = Array.from({ length: 4 }, (_, key) => {
      const start = 480 + roll(12) * 10;
      return { key, start, stop: start + 10 + roll(6) * 10 };
    });
    const places = place(all);
    for (const one of all)
      for (const other of all) {
        if (one.key >= other.key || one.start >= other.stop || other.start >= one.stop) continue;
        const [a, b] = [places.get(one.key), places.get(other.key)];
        if (!a || !b) throw new Error("not placed");
        const isOver = a.at / a.of < (b.at + 1) / b.of - 1e-9 && b.at / b.of < (a.at + 1) / a.of - 1e-9;
        expect(isOver, JSON.stringify([all, [...places]])).toBe(false);
      }
  }
});

// ---- Views ----

const operatory = (OperatoryNum: number, more: Partial<Operatory> = {}) =>
  ({
    OperatoryNum,
    OpName: `Op ${OperatoryNum}`,
    ItemOrder: 10 - OperatoryNum,
    IsHidden: false,
    ProvDentist: 1,
    ProvHygienist: null,
    IsHygiene: false,
    ClinicNum: null,
    ...more,
  }) as Operatory;
const block = (start: string, stop: string, more: Partial<Block> = {}) =>
  ({
    ScheduleNum: Number(start.replace(":", "")),
    SchedType: "Provider",
    ProvNum: 1,
    StartTime: `${start}:00`,
    StopTime: `${stop}:00`,
    Status: "Open",
    Note: "",
    OperatoryNums: [],
    ClinicNum: null,
    ...more,
  }) as Block;
const provider = (ProvNum: number, color: string) => ({
  ProvNum,
  Abbr: `P${ProvNum}`,
  ItemOrder: ProvNum,
  ProvColor: argb(color),
  IsHidden: false,
});
const view = {
  ApptViewNum: 7,
  RowsPerIncr: 2,
  OnlyScheduledProvs: false,
  OnlySchedAfterTime: "00:00:00",
  OnlySchedBeforeTime: "00:00:00",
  StackBehavUR: "Horizontal",
  StackBehavLR: "Vertical",
  ApptTimeScrollStart: "07:30:00",
  IsScrollStartDynamic: false,
  WidthOpMinimum: 0,
  ClinicNum: null,
};
const item = (more: object) => ({
  ApptViewNum: 7,
  OpNum: null,
  ProvNum: null,
  ElementDesc: "",
  ElementOrder: 0,
  ElementColor: argb("000000"),
  ElementAlignment: "Main",
  ApptFieldDefNum: null,
  PatFieldDefNum: null,
  IsMobile: false,
  ...more,
});
const lists = (more: object = {}) =>
  ({
    ApptViews: [view],
    ApptViewItems: [
      item({ OpNum: 1 }),
      item({ OpNum: 2 }),
      item({ OpNum: 3 }),
      item({ OpNum: 2, IsMobile: true }),
      item({ ProvNum: 2 }),
      item({ ElementDesc: "Note", ElementOrder: 2 }),
      item({ ElementDesc: "ASAP[A]", ElementOrder: 1, ElementAlignment: "UR" }),
      item({ ElementDesc: "ProcsColored", ElementOrder: 3, ElementAlignment: "LR" }),
      item({ PatFieldDefNum: 5, ElementOrder: 4 }),
    ],
    ApptFieldDefs: [],
    PatFieldDefs: [{ PatFieldDefNum: 5, FieldName: "Likes" }],
    Operatories: [operatory(1), operatory(2), operatory(3, { IsHidden: true }), operatory(4)],
    Providers: [provider(1, "112233"), provider(2, "445566")],
    Employees: [{ EmployeeNum: 4, FName: "Robin" }],
    Carriers: [{ CarrierNum: 1, CarrierName: "Example Dental", ApptTextBackColor: argb("ffff00") }],
    Defs: ["ffffff", "cccccc", "010101", "020202", "030303", "040404", "050505"].map((color, ItemOrder) => ({
      Category: "AppointmentColors",
      ItemOrder,
      ItemColor: argb(color),
    })),
    Prefs: [],
    ...more,
  }) as unknown as BookLists;

test("a view has its operatories and providers in the practice's order, and its facts in its own", () => {
  const shown = viewFor(7, lists(), []);
  expect(shown.operatories.map((one) => one.OperatoryNum)).toEqual([2, 1]);
  expect(shown.providers.map((one) => one.ProvNum)).toEqual([2]);
  expect(shown.facts.map(({ name, at, field }) => [name || field?.name, at])).toEqual([
    ["ASAP_A", "UR"],
    ["Note", "Main"],
    ["ProcsColored", "Main"],
    ["Likes", "Main"],
  ]);
  expect(shown).toMatchObject({ linesPerStep: 2, startsAt: 450, isInRow: { UR: true, LR: false } });
});

test("without a view, or with one that is gone, everything that isn't hidden shows", () => {
  const shown = viewFor(99, lists(), []);
  expect(shown.number).toBe(0);
  expect(shown.operatories.map((one) => one.OperatoryNum)).toEqual([4, 2, 1]);
  expect(shown.facts.map((one) => one.name)).toEqual([
    "PatientName",
    "ASAP",
    "MedUrgNote",
    "PremedFlag",
    "Lab",
    "Procs",
    "Note",
  ]);
  expect(shown.startsAt).toBe(480);
});

test("only who works that day: by the hours' operatories, or by the dentist of the operatory", () => {
  const only = (more: object) => lists({ ApptViews: [{ ...view, OnlyScheduledProvs: true, ...more }] });
  const shown = (blocks: readonly Block[], more: object = {}) =>
    viewFor(7, only(more), blocks).operatories.map((one) => one.OperatoryNum);
  expect(shown([])).toEqual([]);
  expect(shown([block("08:00", "12:00", { OperatoryNums: [1] })])).toEqual([1]);
  expect(shown([block("08:00", "12:00")])).toEqual([2, 1]);
  expect(shown([block("08:00", "12:00", { ProvNum: 9 })])).toEqual([]);
  expect(shown([block("00:00", "12:00"), block("08:00", "08:00")])).toEqual([]);
  expect(shown([block("08:00", "12:00")], { OnlySchedAfterTime: "12:30:00" })).toEqual([]);
  expect(shown([block("08:00", "17:00")], { OnlySchedBeforeTime: "13:00:00" })).toEqual([]);
  expect(shown([block("08:00", "12:00")], { ClinicNum: 3 })).toEqual([]);
});

// ---- Hours ----

test("hours without an operatory count where the provider belongs, others only where they say", () => {
  const all = [
    block("08:00", "12:00"),
    block("13:00", "17:00", { OperatoryNums: [2] }),
    block("09:00", "10:00", { ProvNum: 5 }),
    block("24:00", "25:00"),
  ];
  const starts = (one: Operatory) => hoursIn(one, all, 5).map((hours) => hours.StartTime.slice(0, 5));
  expect(starts(operatory(1))).toEqual(["08:00"]);
  expect(starts(operatory(2))).toEqual(["08:00", "13:00"]);
  expect(starts(operatory(3, { ProvDentist: null }))).toEqual(["09:00"]);
  expect(starts(operatory(3, { IsHygiene: true }))).toEqual(["09:00"]);
});

test("who works at the same time shares the width, by who begins first", () => {
  const tints = tintsOf([block("09:00", "11:00", { ProvNum: 1 }), block("08:00", "10:00", { ProvNum: 2 })]);
  expect(tints).toEqual([
    { provider: 2, start: 480, stop: 540, at: 0, of: 1 },
    { provider: 2, start: 540, stop: 600, at: 0, of: 2 },
    { provider: 1, start: 540, stop: 600, at: 1, of: 2 },
    { provider: 1, start: 600, stop: 660, at: 0, of: 1 },
  ]);
});

const appointment = (more: Partial<Appointment> = {}) =>
  ({
    AptNum: 1,
    PatNum: 9,
    Op: 1,
    AptStatus: "Scheduled",
    AptDateTime: "2026-12-31T08:00:00-08:00",
    DateTimeArrived: null,
    DateTimeAskedToArrive: null,
    Pattern: "//XXXX//",
    PatternSecondary: "",
    ProvNum: 1,
    ProvHyg: 2,
    IsHygiene: false,
    ColorOverride: 0,
    Priority: "Normal",
    Note: "",
    ProcDescript: "Exam",
    ProcsColored: "",
    LabCases: [],
    CarrierNum1: null,
    CarrierNum2: null,
    ApptFields: [],
    Production: 65,
    IsNewPatient: false,
    ...more,
  }) as Appointment;

test("the bars count who is needed when, but not for broken ones", () => {
  const load = (...all: readonly Appointment[]) => loadsOf([1, 2], all, 10);
  expect(load(appointment()).get(1)?.slice(48, 52)).toEqual([0, 1, 1, 0]);
  const two = load(appointment(), appointment({ AptDateTime: "2026-12-31T08:10:00-08:00" }));
  expect(two.get(1)?.slice(48, 53)).toEqual([0, 1, 2, 1, 0]);
  expect(
    load(appointment({ AptStatus: "Broken" }))
      .get(1)
      ?.every((one) => one === 0),
  ).toBe(true);
  expect(
    load(appointment({ PatternSecondary: "XX//////XXXX" }))
      .get(2)
      ?.slice(48, 54),
  ).toEqual([1, 0, 0, 0, 0, 0]);
  expect(
    load(appointment({ IsHygiene: true }))
      .get(2)
      ?.slice(48, 52),
  ).toEqual([0, 1, 1, 0]);
  expect(steps("X/X/X", 10)).toEqual(["X", "X", "X"]);
});

test("the book opens where the work or the first appointment begins, if the view wants it so", () => {
  const shown = viewFor(7, lists(), []);
  const early = appointment({ AptDateTime: "2026-12-31T06:50:00-08:00" });
  expect(firstOf(shown, [block("08:00", "12:00")], [early], 0)).toBe(450);
  const dynamic = { ...shown, startsWithWork: true };
  expect(firstOf(dynamic, [block("08:00", "12:00")], [], 0)).toBe(480);
  expect(firstOf(dynamic, [block("08:00", "12:00")], [early], 0)).toBe(410);
  expect(firstOf(dynamic, [], [], 0)).toBe(450);
});

// ---- Colors ----

test("an appointment has its provider's color, and another one where something matters more", () => {
  const all = lists();
  const shown = viewFor(7, all, []);
  const ground = (more: Partial<Appointment>, late = false, withLate = false) =>
    colorOf(appointment(more), {
      colors: bookColors(all),
      lists: all,
      view: withLate ? { ...shown, facts: [{ key: 1, name: "LateColor", color: argb("ff0000"), at: "Main" }] } : shown,
      late,
    });
  expect(ground({})).toBe("#112233");
  expect(ground({ IsHygiene: true })).toBe("#445566");
  expect(ground({ IsHygiene: true, ProvHyg: null })).toBe("#ffffff");
  expect(ground({ ColorOverride: argb("00ff00") })).toBe("#00ff00");
  expect(ground({ AptStatus: "Complete", ColorOverride: argb("00ff00") })).toBe("#010101");
  expect(ground({ AptStatus: "PtNote" })).toBe("#040404");
  expect(ground({ AptStatus: "PtNote", ColorOverride: argb("00ff00") })).toBe("#00ff00");
  expect(ground({ AptStatus: "PtNoteCompleted", ColorOverride: argb("00ff00") })).toBe("#050505");
  expect(ground({}, true)).toBe("#112233");
  expect(ground({}, true, true)).toBe("#ff0000");
  expect(ground({ AptStatus: "Complete" }, true, true)).toBe("#010101");
});

test("late is who came too late, or hasn't come yet", () => {
  const now = { day: "2026-12-31", minutes: 485 };
  expect(isLate(appointment(), now)).toBe(true);
  expect(isLate(appointment(), { ...now, minutes: 480 })).toBe(false);
  expect(isLate(appointment(), { day: "2026-12-30", minutes: 900 })).toBe(false);
  expect(isLate(appointment({ DateTimeArrived: "2026-12-31T00:00:00-08:00" }), now)).toBe(true);
  expect(isLate(appointment({ DateTimeArrived: "2026-12-31T07:55:00-08:00" }), now)).toBe(false);
  expect(isLate(appointment({ DateTimeArrived: "2026-12-31T08:05:00-08:00" }), { ...now, minutes: 0 })).toBe(true);
});

test("the time bar shows whose time it is, two beside each other where both are needed", () => {
  const bar = (more: Partial<Appointment>, prefs: readonly object[] = []) =>
    timeBar(appointment(more), lists({ Prefs: prefs }), 10).map((one) => [one.from, one.to, one.color, one.isHalf]);
  expect(bar({})).toEqual([[10, 30, "#112233", false]]);
  expect(bar({ PatternSecondary: "XXXX////" })).toEqual([
    [0, 10, "#445566", false],
    [10, 30, "#112233", false],
    [10, 20, "#445566", true],
  ]);
  const isOn = [{ PrefName: "ApptUseSecProvTimeIfEmpty", ValueString: "1" }];
  expect(bar({ Pattern: "////" })).toEqual([]);
  expect(bar({ Pattern: "////" }, isOn)).toEqual([[0, 20, "#445566", false]]);
});

// ---- Words ----

const patient = {
  PatNum: 9,
  LName: "Sample",
  FName: "Anna",
  MiddleI: "B",
  Preferred: "Annie",
  AgeYears: 34,
  AgeMonths: 5,
  Address: "1 Invented St",
  Address2: "Apt 2",
  City: "Nowhere",
  State: "OR",
  Zip: "00000",
  HasInsurance: true,
  Premed: true,
  HasFamilyBalance: true,
  DiscountPlanNum: null,
  Guardians: [
    { FName: "Maria", Preferred: "", Relationship: "Mother" },
    { FName: "Johann", Preferred: "John", Relationship: "Father" },
  ],
  PatFields: [{ FieldName: "Likes", FieldValue: "Mornings" }],
  WirelessPhone: "(503)555-0101",
} as unknown as Patient;
const say = (name: string, more: Partial<Appointment> = {}, rest: Partial<Fact> = {}) =>
  textOf(
    { key: 1, name, color: 0, at: "Main", ...rest },
    { appointment: appointment(more), patient, lists: lists(), isLate: true },
  );

test("the facts have the words of the Windows app", () => {
  expect(say("PatientName", { IsNewPatient: true })).toBe("NP-Sample, 'Annie' Anna B");
  expect(say("Age")).toBe("Age: 34");
  expect(ageOf({ ...patient, AgeYears: 7, AgeMonths: 3 })).toBe("7y 3m");
  expect(ageOf({ ...patient, AgeYears: null })).toBe("Age: ?");
  expect(say("Address")).toBe("1 Invented St\nApt 2\nNowhere, OR 00000");
  expect(say("Guardians")).toBe("Maria(m),John(d)");
  expect(say("Insurance")).toBe("Insured");
  expect(say("Insurance", { CarrierNum1: 1 })).toBe("Ins1: Example Dental");
  expect(say("Production")).toBe("$65.00");
  expect(say("Provider")).toBe("P1 (P2)");
  expect(say("Provider", { IsHygiene: true })).toBe("P2 (P1)");
  expect(say("AssistantAbbr", { Assistant: 4 })).toBe("Ro");
  expect(say("TimeAskedToArrive", { DateTimeAskedToArrive: "2026-12-31T07:50:00-08:00" })).toBe("7:50 AM");
  expect(say("WirelessPhone")).toBe("Cell: (503)555-0101");
  expect(say("", {}, { field: { of: "Patient", name: "Likes" } })).toBe("Mornings");
  expect(say("IsLate_L")).toBe("L");
  expect(say("IsLate_L", { AptStatus: "Broken" })).toBe("");
  expect(say("LateColor")).toBe("");
});

test("a patient note shows less", () => {
  const note = { AptStatus: "PtNote", Priority: "ASAP" } as const;
  expect(say("ASAP", note)).toBe("");
  expect(say("ASAP_A", note)).toBe("A");
  expect(say("PremedFlag", note)).toBe("");
  expect(say("HasFamilyBalance", note)).toBe("$");
});

test("lab cases and colored procedures", () => {
  const lab = (more: object) => ({
    LaboratoryNum: 1,
    Laboratory: "Made-up Lab",
    DateTimeDue: null,
    DateTimeSent: null,
    DateTimeRecd: null,
    DateTimeChecked: null,
    ...more,
  });
  const sent = lab({ DateTimeSent: "2026-12-20T09:00:00-08:00", DateTimeDue: "2026-12-30T00:00:00-08:00" });
  expect(labOf(appointment({ LabCases: [sent] as never }))).toBe("Lab Sent, Due: 12/30/2026");
  expect(labOf(appointment({ LabCases: [lab({}), lab({ DateTimeRecd: "x", LaboratoryNum: null })] as never }))).toBe(
    "Made-up Lab: Lab Not Sent\nLab Received",
  );
  const colored = (ProcsColored: string) => coloredProcedures(appointment({ ProcsColored }));
  expect(colored('<span color="-65536">Ex</span><span color="">Pro</span>')).toEqual([
    { text: "Ex,", color: -65536 },
    { text: "Pro", color: null },
  ]);
  expect(colored("&lt;span color=&quot;-1&quot;&gt;A &amp; B&lt;/span&gt;")).toEqual([{ text: "A & B", color: -1 }]);
  expect(colored("Ex, Pro")).toEqual([{ text: "Ex, Pro", color: null }]);
});

// ---- The week ----

const prefs = (ValueString: string) =>
  [{ PrefName: "ApptWeekViewStartDay", ValueString }] as unknown as BookLists["Prefs"];

test("a week begins on Sunday, or on Monday where the practice wants it", () => {
  expect(weekOf("2027-01-12", prefs("0"))[0]).toBe("2027-01-10");
  expect(weekOf("2027-01-12", prefs("1"))[0]).toBe("2027-01-11");
  // A Sunday is the first day of one and the last of the other.
  expect(weekOf("2027-01-10", prefs("0"))[0]).toBe("2027-01-10");
  expect(weekOf("2027-01-10", prefs("1")).at(0)).toBe("2027-01-04");
  expect(weekOf("2027-01-10", prefs("1")).at(-1)).toBe("2027-01-10");
});

test("free days at the ends fall away, and with the view's choice those between as well", () => {
  const days = weekOf("2027-01-12", prefs("0"));
  const work = (SchedDate: string) =>
    ({ SchedType: "Provider", SchedDate, StartTime: "08:00:00", StopTime: "12:00:00" }) as unknown as Block;
  const standing = { AptDateTime: "2027-01-15T09:00:00-08:00", Op: 1 } as Appointment;
  const view = { number: 1, operatories: [{ OperatoryNum: 1 }] } as unknown as Parameters<typeof daysShown>[3];
  const shown = (OnlyScheduledProvDays: boolean, blocks = [work("2027-01-11"), work("2027-01-13")]) =>
    daysShown(days, blocks, blocks.length > 0 ? [standing] : [], view, {
      ApptViews: [{ ApptViewNum: 1, OnlyScheduledProvDays }] as unknown as BookLists["ApptViews"],
    }).map((one) => Number(one.slice(8)));
  expect(shown(false)).toEqual([11, 12, 13, 14, 15]);
  expect(shown(true)).toEqual([11, 13, 15]);
  // Nobody has entered any hours: then all of them.
  expect(shown(false, [])).toHaveLength(7);
});

test("the title of a week", () => {
  const title = (first: string, last: string) => weekTitle(first, last, "2027-01-12");
  expect(title("2027-01-04", "2027-01-08")).toBe("January 4 – 8");
  expect(title("2027-03-29", "2027-04-02")).toBe("March 29 – April 2");
  expect(title("2027-12-27", "2028-01-01")).toBe("December 27 – January 1, 2028");
});

// ---- The second copy --------------------------------------------------------------------------------------------------------------------

test("a second copy stands where the other provider works, for the time that they are needed", () => {
  const one = appointment({ IsMirrored: true, PatternSecondary: "//XX/X//" });
  const all = [operatory(1), operatory(2), operatory(3, { ProvHygienist: 2 })];
  const shown = (blocks: readonly Block[], own = one) =>
    mirrorsOf(own, all, blocks).map(({ operatory: op, start, stop, provider: number }) => [op, start, stop, number]);
  // Whose operatory it is, where the day's hours say nothing.
  expect(shown([])).toEqual([
    [3, 490, 500, 2],
    [3, 505, 510, 2],
  ]);
  const hours = (start: string, stop: string, ...OperatoryNums: number[]) =>
    block(start, stop, { ProvNum: 2, SchedDate: "2026-12-31", OperatoryNums });
  expect(shown([hours("10:00", "12:00", 2)])[0]?.[0]).toBe(2);
  // At that time goes before elsewhere on the day.
  expect(shown([hours("10:00", "12:00", 2), hours("08:00", "09:00", 3)])[0]?.[0]).toBe(3);
  // In its own operatory there is nothing to copy.
  expect(shown([hours("08:00", "09:00", 1)])).toEqual([]);
  expect(shown([], { ...one, AptStatus: "UnschedList" })).toEqual([]);
  expect(shown([], { ...one, IsMirrored: false })).toEqual([]);
  expect(shown([], { ...one, PatternSecondary: "////" })).toEqual([]);
  // At hygiene the dentist is the other one. Of several operatories the first in the practice's order counts.
  expect(shown([], { ...one, IsHygiene: true })[0]).toEqual([3, 490, 500, 1]);
  expect(shown([], { ...one, IsHygiene: true, Op: 3 })).toEqual([]);
});

test("on paper it stands in that operatory too, and only for a view that shows them", () => {
  const one = appointment({ IsMirrored: true, PatternSecondary: "//XX////", ProcDescript: "Crown" });
  const own = lists();
  const shown = viewFor(own.ApptViews[0]?.ApptViewNum ?? 0, own, []);
  const operatories = [operatory(1), operatory(3, { ProvHygienist: 2 })];
  const mirrors = (hasMirrors: boolean) =>
    columnsOf(["2026-12-31"], {
      view: { ...shown, operatories, hasMirrors },
      lists: own,
      blocks: [],
      appointments: [one],
      patients: new Map([[9, patient]]),
    }).map((column) => column.mirrors.map(({ start, stop, text, isOver }) => [start, stop, text, isOver]));
  expect(mirrors(true)).toEqual([[], [[490, 500, "Mirror: Sample, 'Annie' Anna B\nCrown", false]]]);
  expect(mirrors(false)).toEqual([[], []]);
});
