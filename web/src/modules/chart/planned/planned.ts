// SPDX-License-Identifier: AGPL-3.0-or-later
// The planned appointments (ChartModules.MakePlannedApt and ControlChart.FillPlanned in the Windows app).
import type { Schemas } from "../../../api/types";
import { fromArgb } from "../../../ui/colors";
import { type Day, shortDate } from "../../../ui/dates";
import type { Lists } from "../lists";
import { dayOf, groupCode, type Line } from "../rows";

export type Planned = Schemas["ChartModulePlanned"];

export interface PlannedLine {
  planned: Planned;
  /** Counted among those that show. */
  place: number;
  minutes: number;
  procedures: string;
  scheduled: string;
  /** For the sorting. */
  day: Day | null;
  release: string;
  ink: string | undefined;
  ground: string | undefined;
}

const isAllDone = ({ Procs }: Planned) => Procs.length > 0 && Procs.every((one) => one.ProcStatus === "C");
const isOver = (planned: Planned) => planned.Scheduled?.AptStatus === "Complete" || isAllDone(planned);

/** The place of the ground in ProgNoteColors, and the color of the text is the one before it. Null: nothing was made from it yet. */
export function colorOfPlanned({ Scheduled }: Planned, today: Day): number | null {
  const status = Scheduled?.AptStatus;
  if (status === "Broken" || status === "UnschedList") return 15;
  if (status === "Complete") return 11;
  const day = dayOf(Scheduled?.AptDateTime);
  if (!day) return null;
  return day < today ? 11 : day === today ? 9 : 13;
}

export function plannedLines(all: readonly Planned[], showsCompleted: boolean, lists: Lists, today: Day) {
  const colors = lists.defsOf("ProgNoteColors");
  return all
    .filter((planned) => showsCompleted || !isOver(planned))
    .map((planned, index): PlannedLine => {
      const { Scheduled, Procs, ProcDescript, Pattern } = planned;
      const day = dayOf(Scheduled?.AptDateTime);
      const isSome = Procs.some((one) => one.ProcStatus === "C") && !isAllDone(planned);
      const before = isOver(planned)
        ? "(Completed) "
        : day === today
          ? "(Today's) "
          : isSome
            ? "(Some Procs Complete) "
            : "";
      const place = colorOfPlanned(planned, today);
      return {
        planned,
        place: index + 1,
        minutes: Pattern.length * 5,
        procedures: before + ProcDescript,
        scheduled:
          Scheduled?.AptStatus === "UnschedList"
            ? "Unsched"
            : Scheduled?.AptStatus === "Broken"
              ? "Broken"
              : shortDate(day),
        day,
        release: releaseOf(planned.Release),
        ink: place === null ? undefined : fromArgb(colors[place - 1]?.ItemColor ?? 0),
        ground: place === null ? undefined : fromArgb(colors[place]?.ItemColor ?? 0),
      };
    });
}

/** How many show when nobody has asked for the completed ones. */
export const countPlanned = (all: readonly Planned[]): number => all.filter((planned) => !isOver(planned)).length;

const waits: readonly (readonly [string, string])[] = [
  ["SavedPlan", "a saved plan"],
  ["Signature", "signature"],
  ["PriorVisit", "prior visit"],
];
const urgencies = { Routine: "Routine", Soon: "Soon", Asap: "ASAP", ByDate: "By date" };

/** Where the patient may book it, in one line (SchedulingReleaseLogic.GetStateText). */
export function releaseOf(release: Planned["Release"]): string {
  if (!release) return "";
  const until = shortDate(dayOf(release.DateLatest));
  let text: string;
  switch (release.State) {
    case "Waiting": {
      const reasons = waits.filter(([reason]) => release.WaitingFor.includes(reason)).map(([, words]) => words);
      const last = reasons.pop() ?? "signature";
      text = `Waiting for ${reasons.length > 0 ? `${reasons.join(", ")} and ` : ""}${last}`;
      break;
    }
    case "Exhausted":
      text = "Options all taken";
      break;
    case "Booked":
      text = `Booked ${shortDate(dayOf(release.BookedAptDateTime))}`.trim();
      break;
    case "Expired":
      text = `Expired ${until}`;
      break;
    default:
      text =
        release.Mode === "StaffSchedule"
          ? `Staff - ${urgencies[release.Urgency ?? "Routine"]}`
          : `Online until ${until}`;
  }
  return release.RuleName ? `Auto: ${release.RuleName}, ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
}

// ---- The order, and what a new one can have --------------------------------------------------------------------------------------------

export const besides = (lines: readonly PlannedLine[], line: PlannedLine | undefined) => {
  const at = line ? lines.indexOf(line) : -1;
  return at < 0 ? { above: undefined, below: undefined } : { above: lines[at - 1], below: lines[at + 1] };
};

/** All numbers in their new order: one goes to the place of another, and those between move up by one. */
export function movedTo(all: readonly Planned[], AptNum: number, beside: number): readonly number[] {
  const numbers = all.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => one.AptNum);
  const [from, to] = [numbers.indexOf(AptNum), numbers.indexOf(beside)];
  if (from < 0 || to < 0) return numbers;
  const rest = numbers.filter((one) => one !== AptNum);
  return [...rest.slice(0, to), AptNum, ...rest.slice(to)];
}

/** What is planned and on no planned appointment yet: by priority, those without one last, then as it was entered. */
export function toPlan(lines: readonly Line[], lists: Pick<Lists, "def">): readonly Line[] {
  const place = ({ row }: Line) => lists.def(row.Procedure?.Priority)?.ItemOrder ?? Number.MAX_SAFE_INTEGER;
  return lines
    .filter(({ row: { Procedure: procedure }, code }) =>
      Boolean(procedure?.ProcStatus === "TP" && !procedure.PlannedAptNum && code !== groupCode),
    )
    .toSorted((one, other) => place(one) - place(other));
}

// ---- To the pinboard -------------------------------------------------------------------------------------------------------------------

/** From a planned one that nothing was made of yet a new appointment is made, and it stays. Else its appointment itself is moved. */
export const isPinAMove = ({ planned }: PlannedLine): boolean => planned.Scheduled !== undefined;

/** Why these can't go to the pinboard (butPin_Click). Nothing: they can. */
export function whyNotPin(lines: readonly PlannedLine[], status: string | undefined): string | undefined {
  if (lines.length === 0) return "Mark one first.";
  if (status === "Archived" || status === "Deceased")
    return `Appointments cannot be scheduled for ${status.toLowerCase()} patients.`;
  return lines.some(({ planned }) => planned.Procs.some((one) => one.ProcStatus === "C"))
    ? "Completed procedures are attached. Edit the planned appointment first."
    : undefined;
}

/** What is asked before: an appointment that is over, or has its time already, would be moved. */
export function pinQuestion(lines: readonly PlannedLine[]): string | null {
  const count = (status: string) => lines.filter(({ planned }) => planned.Scheduled?.AptStatus === status).length;
  const words = (many: number, what: string) => (many > 0 ? [many === 1 ? `one ${what}` : `${many} ${what}`] : []);
  const moved = [
    ...words(count("Complete"), "already completed"),
    ...words(count("Scheduled"), "already on the schedule"),
  ];
  return moved.length > 0 ? `You are about to move appointments: ${moved.join(", ")}. Continue?` : null;
}

export const numberToPin = ({ planned }: PlannedLine): number => planned.Scheduled?.AptNum ?? planned.AptNum;
