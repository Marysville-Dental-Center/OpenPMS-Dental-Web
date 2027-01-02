// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done in the perio chart, by its old names and in the old order, and where each thing stands now: one filled button, two others, the rest
// under "...". What can't be done stays there and says why.
import type { Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import type { Day } from "../../ui/dates";

/** As the old window has them, from the exam list over the chart to the number pad. */
const all = [
  "Add",
  "Copy",
  "Default",
  "Delete",
  "Edit Perio Date",
  "Copy Note",
  "Graphical",
  "Save to Images",
  "Print",
  "SkipTeeth",
  "Undo",
  "Count Teeth",
  "Numbers in red",
  "Voice Charting",
  "Setup",
] as const;
export type ActionName = (typeof all)[number];

export interface Action extends Blocked {
  name: ActionName;
  hint?: string;
  keys?: string;
}
const hints: Partial<Record<ActionName, string>> = {
  Add: "Add a perio exam of today",
  Copy: "Add an exam with the numbers of the last one",
  Default: "Add an exam with the practice's default depths",
  "Edit Perio Date": "Date, provider and note of this exam",
  "Copy Note": "Copy the exam notes",
  Graphical: "The exam as a drawing",
  SkipTeeth: "Skip the selected teeth, or take them in again. Click the numbers of teeth to select them",
  "Count Teeth": "Which teeth have numbers in red",
  "Numbers in red": "From which number on a number is red",
};

export interface Situation {
  /** The day of the exam that is shown; `null`: there is none. */
  exam: Day | null;
  exams: number;
  /** Teeth whose numbers were clicked. */
  teeth: number;
  canUndo: boolean;
  hasNote: boolean;
  hasDefault: boolean;
  /** The image category where tooth charts go. */
  hasImageCategory: boolean;
  /** Why nobody can chart by voice here; empty when one can. */
  voice: Blocked;
  today: Day;
  rights: Pick<Rights, "missing">;
  /** What this app can do already. */
  built: ReadonlySet<ActionName>;
}

const isFree = ({ needs, why }: Blocked) => !needs && !why;
const noExam = "Please select an exam first.";

function obstacle(name: ActionName, situation: Situation): string | undefined {
  const { exam, exams, teeth, canUndo, hasNote, hasDefault, hasImageCategory } = situation;
  switch (name) {
    case "Add":
    case "Numbers in red":
    case "Setup":
      return undefined;
    case "Copy":
      return exams === 0 ? "Please use the Add button to create an initial exam." : undefined;
    case "Default":
      return hasDefault
        ? undefined
        : "You have not set up a default exam. Please click Setup to set up a default exam.";
    default:
  }
  if (exam === null) return noExam;
  if (name === "Copy Note" && !hasNote) return "This exam has no note.";
  if (name === "SkipTeeth" && teeth === 0) return "Please select teeth first.";
  if (name === "Undo" && !canUndo) return "Nothing was changed since this exam opened.";
  if (name === "Save to Images" && !hasImageCategory) return "No image category set for tooth charts in definitions.";
  return undefined;
}

function missing(name: ActionName, { exam, today, rights, voice }: Situation): Blocked {
  const day = exam ?? today;
  switch (name) {
    case "Voice Charting":
      return isFree(voice) ? rights.missing("PerioEdit", { day }) : voice;
    case "Copy": {
      const copy = rights.missing("PerioEditCopy");
      return isFree(copy) ? rights.missing("PerioEdit", { day: today }) : copy;
    }
    case "Add":
    case "Default":
      return rights.missing("PerioEdit", { day: today });
    case "Delete":
    case "Edit Perio Date":
    case "SkipTeeth":
    case "Undo":
      return rights.missing("PerioEdit", { day });
    case "Numbers in red":
    case "Setup":
      return rights.missing("Setup");
    default:
      return {};
  }
}

/** First what no click on this page would change, then the permission, then what is to be done before. */
function blocked(name: ActionName, situation: Situation): Blocked {
  if (!situation.built.has(name)) return { why: "In the Windows app." };
  const right = missing(name, situation);
  if (!isFree(right)) return right;
  const why = obstacle(name, situation);
  return why ? { why } : {};
}

const make = (name: ActionName, situation: Situation): Action => ({
  name,
  ...(hints[name] && { hint: hints[name] }),
  ...(name === "Undo" && { keys: "Ctrl+Z" }),
  ...blocked(name, situation),
});

export interface Arranged {
  first: Action | null;
  others: readonly Action[];
  more: readonly Action[];
}
/** "Add" is the filled button, as the exam saves by itself. */
export function arrange(situation: Situation): Arranged {
  const made = new Map(all.map((name) => [name, make(name, situation)]));
  const take = (name: ActionName): Action[] => {
    const action = made.get(name);
    if (!action || !isFree(action)) return [];
    made.delete(name);
    return [action];
  };
  const [first = null] = take("Add");
  const others = [...take("Voice Charting"), ...take("Graphical")];
  return { first, others, more: [...made.values()] };
}
export const actionNames: readonly ActionName[] = all;
