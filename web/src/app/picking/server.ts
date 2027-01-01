// SPDX-License-Identifier: AGPL-3.0-or-later
// What `createProcedures` takes and answers beside what the page's types have: the server makes the procedures from what was picked. With the
// server after 1.0.0; an earlier one doesn't list the feature, and then nothing can be entered here. These types go when the specification has them.
import type { Schemas } from "../../api/types";

export type EntryStatus = "TP" | "C" | "EC" | "EO" | "R" | "Cn";

type Parts = Schemas["SystemCapabilities"]["Parts"];

/** Whether the server lists this feature at this path, in `getCapabilities`. */
export const hasFeature = (parts: Parts, path: string, feature: string): boolean =>
  parts.some(({ Resources }) =>
    Resources.some(({ Path, Features }) => Path === path && Boolean(Features?.includes(feature))),
  );

/** Whether it makes the procedures of what was picked. */
export const canPick = (parts: Parts): boolean => hasFeature(parts, "/procedurelogs", "ProcedurePicks");

/** One thing that was picked: exactly one of the first four, with the teeth and surfaces chosen for it. */
export interface Picked {
  ProcButtonNum?: number;
  ProcButtonQuickNum?: number;
  CodeNum?: number;
  ProcCode?: string;
  TeethSelected?: readonly string[];
  Surfaces?: string;
  IsLingualClassV?: boolean;
  Area?: string;
}

export interface Common {
  ProcStatus: EntryStatus;
  DateTP?: string;
  Priority: number | null;
  Dx: number | null;
  Prognosis: number | null;
}

export type Entry = Schemas["ProcedureEntry"] & { Pick?: number };

/** One member that an entry lacks, and what there is to choose from. */
export interface Lacking {
  Entry: number;
  Member: "ToothNum" | "Surf" | "ToothRange";
  Kind: "Tooth" | "Surfaces" | "Quadrant" | "Arch" | "Sextant" | "ToothRange";
  /** Null for any tooth. */
  Choices: readonly string[] | null;
  Suggested: string | null;
}

/** A refusal with the entries it is about. */
export type PickProblem = Schemas["Problem"] & {
  Entries?: readonly Entry[];
  Lacking?: readonly Lacking[];
  Pick?: number;
};

export interface EnterBody {
  PatNum: number;
  Source: "Chart" | "TreatmentPlan";
  TreatPlanNums?: readonly number[];
  Picks: readonly Picked[];
  Common: Common;
  Entries?: readonly Entry[];
}
