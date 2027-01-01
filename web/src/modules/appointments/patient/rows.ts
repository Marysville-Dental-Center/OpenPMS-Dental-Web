// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointments of one patient in three groups: coming, waiting for a time, past (FormApptsOther.cs of the Windows app).
import type { Operations, Schemas } from "../../../api/types";
import type { Lists } from "../../../app/lists";
import { type Day, shortDate } from "../../../ui/dates";

export type Shown = Schemas["PatientAppointmentShown"];
export type Answer = Operations["getPatientAppointments"]["Answer"];
export type Group = "coming" | "waiting" | "past";

export interface Line {
  one: Shown;
  group: Group;
  /** "Planned #1 (Scheduled)" */
  status: string;
  /** The practice's color for it, by its place among the colors of the progress notes: the ground. */
  color: number;
}

const names: Partial<Record<Shown["AptStatus"], string>> = {
  Scheduled: "Scheduled",
  Complete: "Complete",
  UnschedList: "Unscheduled",
  Broken: "Broken",
  PtNote: "Patient note",
  PtNoteCompleted: "Patient note, completed",
};
const dayOf = ({ AptDateTime }: Shown): Day => AptDateTime?.slice(0, 10) ?? "";

/** What the old window wrote behind a planned one, and whether it is done. */
function plannedOf(one: Shown, all: readonly Shown[], open: readonly Shown[]): { status: string; isDone: boolean } {
  const made = all.filter((each) => each.NextAptNum === one.AptNum);
  const procedures = one.Procedures ?? [];
  const hasCompleted = procedures.some(({ ProcStatus }) => ProcStatus === "C");
  const isDone =
    made.some(({ AptStatus }) => AptStatus === "Complete") ||
    (hasCompleted && procedures.every(({ ProcStatus }) => ProcStatus === "C"));
  const at = open.indexOf(one);
  const isScheduled = made.some(({ AptStatus }) => AptStatus === "Scheduled");
  return {
    status: [
      "Planned",
      `#${at >= 0 ? at + 1 : one.ItemOrderPlanned}`,
      isDone && "(Complete)",
      isScheduled && "(Scheduled)",
    ]
      .filter(Boolean)
      .join(" "),
    isDone,
  };
}

/** `hasDone`: planned ones that are done stand among the past ones too. */
export function linesOf(
  { Items, Undated }: Pick<Answer, "Items" | "Undated">,
  today: Day,
  hasDone: boolean,
): readonly Line[] {
  const all = [...Items, ...Undated];
  const isComplete = (one: Shown) =>
    all.some((each) => each.NextAptNum === one.AptNum && each.AptStatus === "Complete");
  const open = all
    .filter((one) => one.AptStatus === "Planned" && !isComplete(one))
    .toSorted((one, other) => one.ItemOrderPlanned - other.ItemOrderPlanned);
  const lines = all.flatMap((one): Line[] => {
    const day = dayOf(one);
    if (one.AptStatus === "Planned") {
      const { status, isDone } = plannedOf(one, all, open);
      return isDone && !hasDone ? [] : [{ one, group: isDone ? "past" : "waiting", status, color: 17 }];
    }
    const status = names[one.AptStatus] ?? one.AptStatus;
    if (one.AptStatus === "UnschedList") return [{ one, group: "waiting", status, color: 15 }];
    const isBroken = one.AptStatus === "Broken";
    const isAhead = day >= today && !isBroken && one.AptStatus !== "Complete";
    const color = isBroken
      ? 15
      : one.AptStatus === "PtNote"
        ? 19
        : one.AptStatus === "PtNoteCompleted"
          ? 21
          : day < today
            ? 11
            : day === today
              ? 9
              : 13;
    return [{ one, group: isAhead ? "coming" : "past", status, color }];
  });
  const of = (group: Group) => lines.filter((line) => line.group === group);
  const byTime = (one: Line, other: Line) => (one.one.AptDateTime ?? "").localeCompare(other.one.AptDateTime ?? "");
  const byPlan = ({ one }: Line) => (one.AptStatus === "Planned" ? open.indexOf(one) : 1000);
  return [
    ...of("coming").toSorted(byTime),
    ...of("waiting").toSorted((one, other) => byPlan(one) - byPlan(other) || byTime(one, other)),
    // The newest first: that is what one asks about.
    ...of("past").toSorted((one, other) => byTime(other, one)),
  ];
}

/** Those without a place that could be used before another one is made. What lies on the pinboard already is in somebody's hand. */
export const unscheduledOf = ({ Items, Undated }: Pick<Answer, "Items" | "Undated">, pins: readonly number[]) =>
  [...Items, ...Undated].filter((one) => one.AptStatus === "UnschedList" && !pins.includes(one.AptNum));

/** Why nobody makes an appointment for this patient. */
export function whyNone({ PatStatus, IsScheduleRestricted }: Answer["Patient"]): string | null {
  if (IsScheduleRestricted) return "Not allowed due to patient restriction: Appointment Scheduling.";
  return PatStatus === "Archived" || PatStatus === "Deceased"
    ? `Appointments cannot be scheduled for ${PatStatus.toLowerCase()} patients.`
    : null;
}

/** "Crown, was on 12/03/2026, Dr. Example, Left message: mornings only" */
export const waitingText = (
  { ProcDescript, AptDateTime, Note, ProvNum, UnschedStatus }: Shown,
  lists?: Pick<Lists<"Providers" | "Defs">, "Providers" | "Defs">,
): string => {
  const [note] = Note.split("\n", 1);
  const status = lists?.Defs.find((one) => UnschedStatus && one.DefNum === UnschedStatus)?.ItemName;
  return [
    ProcDescript || note || "Without procedures",
    AptDateTime && `was on ${shortDate(AptDateTime.slice(0, 10))}`,
    lists?.Providers.find((one) => one.ProvNum === ProvNum)?.Abbr,
    [status, ProcDescript && note].filter(Boolean).join(": "),
  ]
    .filter(Boolean)
    .join(", ");
};

type Recall = NonNullable<Answer["Family"][number]["Recall"]>;
/** "due 12/09/2026, scheduled 01/12/2027" */
export function recallText(recall: Recall | null): string {
  if (!recall) return "no recall";
  if (recall.IsDisabled) return "recall is disabled";
  return [
    recall.DateDue ? `due ${shortDate(recall.DateDue)}` : "no due date",
    recall.DateScheduled ? `scheduled ${shortDate(recall.DateScheduled)}` : "not scheduled",
  ].join(", ");
}
export const isOverdue = (recall: Recall | null, today: Day): boolean =>
  recall !== null && !recall.IsDisabled && !recall.DateScheduled && recall.DateDue !== null && recall.DateDue <= today;
