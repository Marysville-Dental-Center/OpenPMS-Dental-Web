// SPDX-License-Identifier: AGPL-3.0-or-later
// The planned appointments (ChartModules.MakePlannedApt and ControlChart.FillPlanned in the Windows app).
import type { Schemas } from "../../api/types";
import { fromArgb } from "../../ui/colors";
import { type Day, shortDate } from "../../ui/dates";
import type { Lists } from "./lists";
import { dayOf } from "./rows";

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
