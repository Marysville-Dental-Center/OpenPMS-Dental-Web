// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented people and figures, the same ones each time.

import type { Given } from "../AutoNote";

const lastNames = ["Sample", "Example", "Muster", "Demo", "Trial", "Model", "Test", "Specimen", "Pattern", "Draft"];
const firstNames = ["Anna", "Ben", "Carla", "Dan", "Eva", "Finn", "Gina", "Hugo", "Ines", "Jay", "Kira", "Leo"];
const kinds = ["Cleaning", "Filling", "Payment", "Adjustment", "Claim", "Exam", "Crown"];

export interface Entry {
  id: number;
  date: string;
  patient: string;
  tooth: string;
  kind: string;
  text: string;
  provider: string;
  /** In cents */
  charge: number;
  credit: number;
  balance: number;
  note: string | undefined;
}

const pick = <T>(list: readonly T[], number: number): T => list[number % list.length] as T;

export function entries(count: number): readonly Entry[] {
  let seed = 7;
  const next = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  let balance = 0;
  return Array.from({ length: count }, (_, index) => {
    const kind = pick(kinds, next(97));
    const isCredit = kind === "Payment" || kind === "Adjustment";
    const amount = (next(900) + 20) * 100 + next(4) * 25;
    balance += isCredit ? -amount : amount;
    const day = new Date(Date.UTC(2015, 0, 5 + Math.floor((index * 4300) / count)));
    return {
      id: index + 1,
      date: day.toISOString().slice(0, 10),
      patient: `${pick(lastNames, next(83))}, ${pick(firstNames, next(89))}`,
      tooth: isCredit || kind === "Cleaning" ? "" : String(next(32) + 1),
      kind,
      text: isCredit
        ? `${kind} ${1000 + next(9000)}`
        : `${kind} ${pick(["upper left", "lower right", "both sides"], next(31))}`,
      provider: pick(["Dr. Example", "Riley", "Sam"], next(41)),
      charge: isCredit ? 0 : amount,
      credit: isCredit ? amount : 0,
      balance,
      note:
        next(9) === 0
          ? "Asked to be called before the next visit. Prefers mornings, and the second chair because of the window."
          : undefined,
    };
  });
}

// ---- Auto notes ------------------------------------------------------------------------------------------------------------------------

const prompt = (Descript: string, ControlType: string, ControlLabel: string, ControlOptions: string) => ({
  AutoNoteControlNum: 0,
  Descript,
  ControlType,
  ControlLabel,
  ControlOptions,
});
const note = (AutoNoteNum: number, AutoNoteName: string, MainText: string, Category: number | null = null) => ({
  AutoNoteNum,
  AutoNoteName,
  MainText,
  Category,
  ProcCodes: "",
});
/** As in the picture of the design. */
export const autoNoteLists = {
  AutoNotes: [
    note(
      1,
      "Sample crown note",
      '[Prompt:"Completed Procedures"]\nPatient is [Prompt:"Patient is"]. Numbed with [Prompt:"Numbed with"], kept dry with ' +
        '[Prompt:"Kept dry with"]. Shade [Prompt:"Shade"]. Next visit [Prompt:"Next visit"].',
      1,
    ),
    note(2, "Sample filling note", 'Filling, shade [Prompt:"Shade"].', 1),
    note(3, "Exam without findings", "Nothing new was found."),
  ],
  AutoNoteControls: [
    prompt("Patient is", "OneResponse", "How is the patient?", "well, nothing new\nin pain"),
    prompt("Numbed with", "OneResponse", "Numbed with", "Sample numbing 1\nSample numbing 2\nnothing"),
    prompt(
      "Kept dry with",
      "MultiResponse",
      "Kept dry with",
      "Cotton rolls\nSample clamp\nSuction\nDry angle\nNothing",
    ),
    prompt("Shade", "Text", "Shade", ""),
    prompt(
      "Next visit",
      "OneResponse",
      "Next visit",
      "in one week\nin six months\nfor a filling: {Sample filling note}",
    ),
  ],
  Defs: [
    {
      DefNum: 1,
      Category: "AutoNoteCats",
      ItemName: "Crowns and fillings",
      ItemOrder: 0,
      ItemValue: "",
      IsHidden: false,
    },
  ],
  Prefs: [],
} as unknown as Given;
