// SPDX-License-Identifier: AGPL-3.0-or-later
// What the chart has for a document that is written from it. A visit's summary: what was completed that day with its notes, what is planned next, and the
// next appointment. A claim's narrative: its procedures with their notes, the findings on their teeth, and the perio readings. A letter at a referral: its
// reason, the last visit's notes, the findings and the planned treatment of the teeth. After DocumentSourceReader.cs of the Windows app. Chart texts go in
// as they are; the server takes the patient's identifiers out of them.
import type { Schemas } from "../../../api/types";
import { type Day, longDate, shortDate, timeText } from "../../../ui/dates";
import { phoneText } from "../../../ui/phone";
import type { Lists } from "../lists";
import { type Chart, dayOf, groupCode, type Procedure, type Row, surfacesOf } from "../rows";
import { isToothId, type Numbering, numberingOf, showRange, showTooth, teethInDrawingOrder, teethOf } from "../teeth";
import type { Heading, Names, Source } from "./request";

/** A code that was completed, which the practice's own aftercare goes by. */
export interface Code {
  CodeNum: number;
  ProcCode: string;
  Descript: string;
}
/** An exam or an X-ray: nothing that a patient looks after at home. */
export const isDiagnostic = ({ ProcCode }: Code): boolean => /^D0/i.test(ProcCode);

type Done = Row & { Procedure: Procedure };
const isOf =
  (status: Procedure["ProcStatus"]) =>
  (row: Row): row is Done =>
    row.Procedure?.ProcStatus === status;
const mostVisits = 20;
const mostPlanned = 30;

/** The days on which something was completed, the last first. */
export const visitDays = (rows: readonly Row[]): readonly Day[] =>
  [...new Set(rows.filter(isOf("C")).flatMap((row) => dayOf(row.Date) ?? []))].sort().reverse().slice(0, mostVisits);

/** "December 8, 2026", as it reads in a letter. */
const written = (day: Day | null): string =>
  day
    ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

/** The parts of the mouth that a procedure is charted by, and their teeth. */
const areas: Readonly<Record<string, readonly [first: number, last: number]>> = {
  ...{ UR: [1, 8], UL: [9, 16], LL: [17, 24], LR: [25, 32], U: [1, 16], L: [17, 32] },
  ...{ "1": [1, 5], "2": [6, 11], "3": [12, 16], "4": [17, 21], "5": [22, 27], "6": [28, 32] },
};
const between = ([first, last]: readonly [number, number]): readonly string[] =>
  Array.from({ length: last - first + 1 }, (_, at) => String(first + at));

/** The teeth that a procedure is on, as the database keeps them; none for one of the whole mouth. */
export function teethOn({ ToothNum = "", ToothRange = "", Surf = "" }: Placed): readonly string[] {
  if (isToothId(ToothNum)) return [ToothNum];
  if (ToothRange) return teethOf(ToothRange).filter(isToothId);
  const area = areas[Surf];
  return area ? between(area) : [];
}
type Placed = Pick<Schemas["Procedure"], "ToothNum" | "ToothRange" | "Surf">;

/** The teeth in a note as staff write them ("#30", "tooth 14"), as the database keeps them. */
export function teethNamed(note: string, numbering: Numbering): readonly string[] {
  const known = new Map(teethInDrawingOrder.map((tooth) => [showTooth(tooth, numbering).toUpperCase(), tooth]));
  const found = [...note.matchAll(/(?:#\s*|\b(?:tooth|teeth)\s+)([0-9]{1,2}|[A-T])\b/gi)];
  return [...new Set(found.flatMap((one) => known.get((one[1] ?? "").toUpperCase()) ?? []))];
}

/** Reads the rows of the chart as texts. `teeth`: null for any. */
function reader(rows: readonly Row[], lists: Lists) {
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const what = ({ CodeNum, ...one }: Placed & { CodeNum?: number | undefined; IsLingualClassV?: boolean }): string => {
    const code = lists.code(CodeNum);
    const { ToothNum = "", ToothRange = "", Surf = "" } = one;
    const surfaces = surfacesOf(code?.TreatArea, one, numbering);
    const places: Partial<Record<string, string>> = {
      Surf: `surfaces ${surfaces}`,
      Quad: `quadrant ${Surf}`,
      Sextant: `sextant ${surfaces}`,
      Arch: Surf === "U" ? "upper arch" : "lower arch",
    };
    return [
      `${code?.ProcCode ?? ""} ${code?.Descript ?? ""}`.trim(),
      ToothNum
        ? `tooth ${showTooth(ToothNum, numbering)}`
        : ToothRange && `teeth ${showRange(ToothRange, numbering).replaceAll(",", ", ")}`,
      Surf && places[code?.TreatArea ?? ""],
    ]
      .filter(Boolean)
      .join(", ");
  };
  /** The newest version: an older one was changed. */
  const noteOf = ({ Procedure: { Notes = [] } }: Done): string => Notes[0]?.Note?.trim() ?? "";
  const byTooth = (one: Done) => Number(one.Procedure.ToothNum) || 0;
  const inMouth = (all: readonly Done[]) =>
    all.toSorted(
      (one, other) =>
        (one.Date ?? "").localeCompare(other.Date ?? "") ||
        byTooth(one) - byTooth(other) ||
        one.ObjectNum - other.ObjectNum,
    );
  const isOn = (one: Done, teeth: readonly string[] | null) =>
    teeth === null || teethOn(one.Procedure).some((tooth) => teeth.includes(tooth));
  const states = { C: "completed", TP: "planned", TPi: "planned" } as Partial<Record<string, string>>;

  return {
    numbering,
    what,
    of: (numbers: ReadonlySet<number>): Done[] =>
      inMouth(
        rows.filter(
          (row): row is Done =>
            row.Procedure !== undefined && row.Procedure.ProcStatus !== "D" && numbers.has(row.ObjectNum),
        ),
      ),
    completedOn: (day: Day): Done[] => inMouth(rows.filter(isOf("C")).filter((row) => dayOf(row.Date) === day)),
    procedure: (heading: Heading, from: string, one: Done): Source => {
      const day = dayOf(one.Date);
      const diagnosis = lists.def(one.Procedure.Dx)?.ItemName;
      const state = states[one.Procedure.ProcStatus ?? ""] ?? "charted";
      return {
        heading,
        what: what(one.Procedure),
        from: `${from}, ${shortDate(day)}`,
        text: `${written(day)}: ${what(one.Procedure)}, ${state}${diagnosis ? `; diagnosis: ${diagnosis}` : ""}`,
      };
    },
    /** Those of the procedures, each its own, then the visits' group notes that hold one of them, each once. */
    notes: (of: readonly Done[]): Source[] => {
      const numbers = new Set(of.map((one) => one.ObjectNum));
      const groups = rows.filter(
        (row): row is Done =>
          lists.code(row.Procedure?.CodeNum)?.ProcCode === groupCode &&
          row.Procedure?.ProcStatus !== "D" &&
          (row.Procedure?.GroupProcNums ?? []).some((one) => numbers.has(one)),
      );
      const noteFrom = (one: Done, name: string, from: string, words: string): Source => ({
        heading: "Notes",
        what: name,
        from: `${from}, ${shortDate(dayOf(one.Date))}`,
        text: `${written(dayOf(one.Date))}, ${words}:\n${noteOf(one)}`,
      });
      return [
        ...of
          .filter(noteOf)
          .map((one) =>
            noteFrom(one, `Note of ${what(one.Procedure)}`, "Procedure note", `note of ${what(one.Procedure)}`),
          ),
        ...groups.filter(noteOf).map((one) => noteFrom(one, "The visit's note", "Group note", "the visit's note")),
      ];
    },
    /** Conditions that are charted on the teeth, with their notes. */
    findings: (teeth: readonly string[] | null): Source[] =>
      inMouth(rows.filter(isOf("Cn")).filter((one) => isOn(one, teeth))).map((one) => ({
        heading: "Findings on the chart",
        what: what(one.Procedure),
        from: `Condition, ${shortDate(dayOf(one.Date))}`,
        text: [`${written(dayOf(one.Date))}: ${what(one.Procedure)}`, noteOf(one)].filter(Boolean).join("; "),
      })),
    /** Of the active plan, in the practice's order of priorities. */
    planned: (teeth: readonly string[] | null): Source[] => {
      const order = new Map(lists.defsOf("TxPriorities").map((one, at) => [one.DefNum, at]));
      const rankOf = ({ Procedure: { Priority } }: Done) => (Priority ? (order.get(Priority) ?? 9_998) : 9_999);
      return rows
        .filter(isOf("TP"))
        .filter((one) => isOn(one, teeth))
        .toSorted((one, other) => rankOf(one) - rankOf(other) || one.ObjectNum - other.ObjectNum)
        .slice(0, mostPlanned)
        .map((one): Source => {
          const priority = lists.def(one.Procedure.Priority)?.ItemName;
          const words = priority ? `, priority ${priority}` : "";
          const name = what(one.Procedure);
          return { heading: "Planned treatment", what: name, from: `Treatment plan${words}`, text: `${name}${words}` };
        });
    },
  };
}

// ---- A visit ------------------------------------------------------------------------------------------------------------------------------

export function sourcesOf(
  rows: readonly Row[],
  { Appointments = [] }: Pick<Chart, "Appointments">,
  day: Day,
  lists: Lists,
  /** Now, as the API writes the practice's time: "2026-12-08T09:30". */
  now: string,
): { sources: Source[]; codes: Code[]; ProvNum: number } {
  const read = reader(rows, lists);
  const completed = read.completedOn(day);
  const sources: Source[] = [
    ...completed.map((one) => read.procedure("Completed at the visit", "Completed", one)),
    ...read.notes(completed),
    ...read.planned(null),
  ];
  const next = Appointments.filter((one) => one.AptStatus === "Scheduled" && (one.AptDateTime ?? "").slice(0, 16) > now)
    .toSorted((one, other) => (one.AptDateTime ?? "").localeCompare(other.AptDateTime ?? ""))
    .at(0);
  const at = dayOf(next?.AptDateTime);
  if (next?.AptDateTime && at) {
    const minutes = Number(next.AptDateTime.slice(11, 13)) * 60 + Number(next.AptDateTime.slice(14, 16));
    const work = rows
      .filter((row): row is Done => row.Procedure?.AptNum === next.AptNum && row.Procedure?.ProcStatus !== "D")
      .map((one) => read.what(one.Procedure))
      .join("; ");
    sources.push({
      heading: "Next appointment",
      what: "The next appointment",
      from: `Appointment, ${shortDate(at)}`,
      text: `${longDate(at)}, ${timeText(minutes)}${work ? `, for: ${work}` : ""}`,
    });
  }
  const codes = [...new Set(completed.map((one) => one.Procedure.CodeNum))].map((CodeNum) => {
    const code = lists.code(CodeNum);
    return { CodeNum, ProcCode: code?.ProcCode ?? "", Descript: code?.Descript ?? "" };
  });
  // The dentist's name goes on the summary where one worked at the visit, else the hygienist's.
  const providers = completed.map((one) => one.ProvNum ?? 0);
  const ProvNum = providers.find((one) => lists.provider(one)?.IsSecondary === false) ?? providers[0] ?? 0;
  return { sources, codes, ProvNum };
}

// ---- A claim ------------------------------------------------------------------------------------------------------------------------------

/** The codes of gum treatment, whose payers want the readings. */
const isPerio = (ProcCode = "") => /^D4/i.test(ProcCode);

type Exam = Schemas["PerioChart"]["Exams"][number];
type Reading = Schemas["PerioReading"];
const sites = ["MBvalue", "Bvalue", "DBvalue", "MLvalue", "Lvalue", "DLvalue"] as const;
/** One tooth's readings in words: facial, then lingual, each mesial, middle, distal. Empty for a tooth without a probing depth. */
export function readingsOf(measures: readonly Reading[]): string {
  const find = (kind: Reading["SequenceType"]) => measures.find((one) => one.SequenceType === kind);
  const values = (one: Reading | undefined) => (one ? sites.map((site) => one[site] ?? -1) : []);
  const words = (all: readonly number[]) => {
    const texts = all.map((one) => (one < 0 ? "-" : String(one)));
    return `${texts.slice(0, 3).join(" ")} / ${texts.slice(3).join(" ")}`;
  };
  const probing = values(find("Probing"));
  if (probing.every((one) => one < 0)) return "";
  const margin = values(find("GingMargin"));
  const marks = values(find("BleedSupPlaqCalc"));
  const furcation = Math.max(0, ...values(find("Furcation")));
  const mobility = find("Mobility")?.ToothValue ?? 0;
  return [
    `probing depths ${words(probing)}`,
    // Over 100: the gum stands above the crown's edge.
    margin.some((one) => one > 0 && one < 100) &&
      `recession ${words(margin.map((one) => (one < 0 ? one : one > 100 ? 0 : one)))}`,
    marks.some((one) => one > 0 && one & 1) && "bleeding on probing",
    marks.some((one) => one > 0 && one & 2) && "suppuration",
    furcation > 0 && `furcation ${furcation}`,
    mobility > 0 && `mobility ${mobility}`,
  ]
    .filter(Boolean)
    .join("; ");
}

/** The readings of the procedures' teeth, from the last exam on or before the first of them, else from the first one after. */
function perioOf(exams: readonly Exam[], procedures: readonly Done[], numbering: Numbering): Source[] {
  const first = procedures.map((one) => dayOf(one.Date) ?? "").sort()[0] ?? "";
  const inTime = exams.toSorted((one, other) => (one.ExamDate ?? "").localeCompare(other.ExamDate ?? ""));
  const exam = inTime.findLast((one) => (one.ExamDate ?? "").slice(0, 10) <= first) ?? inTime[0];
  if (!exam) return [];
  const own = procedures.map((one) => teethOn(one.Procedure));
  const teeth = own.some((one) => one.length === 0) ? between([1, 32]) : [...new Set(own.flat())];
  const lines = teeth
    .toSorted((one, other) => Number(one) - Number(other))
    .flatMap((tooth) => {
      const readings = readingsOf(exam.Measures.filter((one) => String(one.IntTooth) === tooth));
      return readings ? [{ tooth, line: `Tooth ${showTooth(tooth, numbering)}: ${readings}` }] : [];
    });
  if (lines.length === 0) return [];
  const day = dayOf(exam.ExamDate);
  const range = showRange(lines.map((one) => one.tooth).join(","), numbering).replaceAll(",", ", ");
  return [
    {
      heading: "Perio readings",
      what: `Readings of teeth ${range}`,
      from: `Perio Chart, ${shortDate(day)}`,
      text: `Exam of ${written(day)}, in millimetres, facial / lingual, each mesial, middle, distal:\n${lines
        .map((one) => one.line)
        .join("\n")}`,
    },
  ];
}

/** `ProcNums`: those of the claim. `exams`: of the patient's perio chart, which only gum treatment needs. */
export function claimSources(
  rows: readonly Row[],
  ProcNums: readonly number[],
  exams: readonly Exam[],
  lists: Lists,
): Source[] {
  const read = reader(rows, lists);
  const procedures = read.of(new Set(ProcNums));
  const teeth = [...new Set(procedures.flatMap((one) => teethOn(one.Procedure)))];
  const perio = procedures.filter((one) => isPerio(lists.code(one.Procedure.CodeNum)?.ProcCode));
  return [
    ...procedures.map((one) => read.procedure("Procedures of the claim", "Procedure", one)),
    ...read.notes(procedures),
    ...read.findings(teeth),
    ...(perio.length > 0 ? perioOf(exams, perio, read.numbering) : []),
  ];
}
export const needsPerio = (codes: readonly (string | undefined)[]): boolean => codes.some(isPerio);

// ---- A referral ---------------------------------------------------------------------------------------------------------------------------

type Attached = Schemas["PatientReferrals"]["RefAttaches"][number];
type Referred = Schemas["PatientReferrals"]["Procedures"][number];

/**
 * The visit is the last one on or before the referral's day; the teeth are those of the procedure that was referred and those that the referral's note
 * names, and every tooth where there are none.
 */
export function referralSources(
  rows: readonly Row[],
  referral: Attached,
  referred: Referred | undefined,
  lists: Lists,
  today: Day,
): Source[] {
  const read = reader(rows, lists);
  const day = referral.RefDate && referral.RefDate > "1880" ? (dayOf(referral.RefDate) ?? null) : null;
  const note = referral.Note?.trim() ?? "";
  const named = [...new Set([...(referred ? teethOn(referred) : []), ...teethNamed(note, read.numbering)])];
  const teeth = named.length > 0 ? named : null;
  const specialty = lists.def(lists.referral(referral.ReferralNum)?.Specialty)?.ItemName;
  const visit = visitDays(rows).find((one) => day === null || one <= day);
  return [
    {
      heading: "Referral",
      what: "The referral and its note",
      from: ["Referrals", day && shortDate(day)].filter(Boolean).join(", "),
      text: [
        `Referred on ${written(day ?? today)}${specialty ? ` to a specialist (${specialty})` : ""}`,
        note && `Reason: ${note}`,
        referred && `For: ${read.what(referred)}`,
      ]
        .filter(Boolean)
        .join("\n"),
    },
    ...(visit ? read.notes(read.completedOn(visit)) : []),
    ...read.findings(teeth),
    ...read.planned(teeth),
  ];
}

// ---- Names --------------------------------------------------------------------------------------------------------------------------------

/** `isToPatient`: the text speaks to the patient by the name that they go by; else it names them in full. */
export function namesOf(chart: Chart, ProvNum: number, lists: Lists, isToPatient = true): Names {
  const person = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  const { FName = "", LName = "", Preferred = "", ClinicNum, PriProv } = person ?? {};
  const clinic = lists.hasClinics ? lists.clinic(ClinicNum) : undefined;
  const provider = lists.provider(ProvNum || PriProv);
  const middle = provider?.MI ? `${provider.MI}${provider.MI.length === 1 ? "." : ""}` : "";
  const name = [provider?.FName, middle, provider?.LName].filter(Boolean).join(" ");
  return {
    patient: isToPatient ? Preferred.trim() || FName : `${FName} ${LName}`.trim(),
    all: [`${FName} ${LName}`.trim(), `${LName}, ${FName}`, FName, LName, Preferred].filter((one) => one.trim()),
    doctor: [name, provider?.Suffix].filter(Boolean).join(", "),
    practice: clinic?.Description.trim() || lists.pref("PracticeTitle"),
    phone: phoneText(clinic?.Phone?.trim() || lists.pref("PracticePhone")),
  };
}
