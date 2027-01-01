// SPDX-License-Identifier: AGPL-3.0-or-later
// The two charts for sealants on the sheet of a screening, and what of them goes into the patient's chart. After ScreenToothChart,
// UserControlScreenTooth and Screens.ProcessScreenChart of the Windows app.
//
// A chart is one text: "0;d,m,ling;,,S;...". First 0 for permanent teeth or 1 for primary ones, then each tooth with three places. A place
// where nothing is marked has the word that shows there faintly, and of a tooth with one place only the third counts.
import type { Field } from "./paper";

/** With the words that stand below the chart on the paper. */
export const marks = [
  ["S", "Sealant Needed"],
  ["PS", "Previously Sealed/Intact"],
  ["C", "Carious"],
  ["F", "Filled"],
  ["NFE", "Not Fully Erupted"],
  ["NN", "Not Needed"],
] as const;
/** In the second chart an S says that the sealant was placed. */
export const wordsIn = (FieldName: string, mark: string): string =>
  mark === "S" && FieldName === "ChartSealantComplete"
    ? "Sealant Placed"
    : (marks.find(([one]) => one === mark)?.[1] ?? mark);

interface Place {
  /** Empty for a tooth that is marked as a whole. */
  name: string;
  surface: string;
  /** What stands there as long as nothing is marked. */
  faint: string;
}
export interface Tooth {
  name: string;
  places: readonly Place[];
}
const distal: Place = { name: "distal", surface: "D", faint: "d" };
const mesial: Place = { name: "mesial", surface: "M", faint: "m" };
const lingual: Place = { name: "lingual", surface: "L", faint: "ling" };
const buccal: Place = { name: "buccal", surface: "B", faint: "buc" };
// The Windows app enters a sealant on such a tooth as one of the chewing surface.
const whole: Place = { name: "", surface: "O", faint: "" };

const molar = (number: number): Tooth => {
  const isRight = number < 9 || number > 24;
  return {
    name: String(number),
    places: [...(isRight ? [distal, mesial] : [mesial, distal]), number < 17 ? lingual : buccal],
  };
};
const permanent: readonly Tooth[] = [2, 3, 4, 5, 12, 13, 14, 15, 18, 19, 20, 21, 28, 29, 30, 31].map((number) =>
  [2, 3, 14, 15, 18, 19, 30, 31].includes(number) ? molar(number) : { name: String(number), places: [whole] },
);
const primary: readonly Tooth[] = [..."ABCDEFGHIJKLMNOPQRST"].map((name) => ({ name, places: [whole] }));

export interface Chart {
  isPrimary: boolean;
  /** Of the upper jaw from its right to its left, then of the lower one back. */
  teeth: readonly Tooth[];
  /** For each tooth what is marked at each of its places; empty for nothing. */
  marked: readonly (readonly string[])[];
}

/** One place of a tooth is the third of its text. */
const at = (tooth: Tooth, place: number): number => (tooth.places.length === 1 ? 2 : place);

export function chartOf(value: string): Chart {
  const [kind, ...texts] = value.split(";");
  const isPrimary = kind === "1";
  const teeth = isPrimary ? primary : permanent;
  return {
    isPrimary,
    teeth,
    marked: teeth.map((tooth, index) => {
      const parts = (texts[index] ?? "").split(",");
      return tooth.places.map(({ faint }, place) => {
        const mark = parts[at(tooth, place)] ?? "";
        return mark === faint || mark === "None" ? "" : mark;
      });
    }),
  };
}

/** The same text with another mark at one place; all others stay as they are written. */
export function withMark(value: string, tooth: number, place: number, mark: string): string {
  const [kind = "0", ...texts] = value.split(";");
  const { teeth } = chartOf(value);
  const now = teeth.map((one, index) => {
    const parts = [...(texts[index] ?? "").split(","), "", ""].slice(0, 3);
    if (index === tooth) parts[at(one, place)] = mark || (one.places[place]?.faint ?? "");
    return parts.join(",");
  });
  return [kind === "1" ? "1" : "0", ...now].join(";");
}

// ---- What goes into the patient's chart -------------------------------------------------------------------------------------------------

export const sealantCode = "D1351";
/** Boxes on the sheet that stand for a procedure; any other one names its code: "Proc:" and the code. */
const boxes: Readonly<Record<string, string>> = { AssessmentProc: "D0191", FluorideProc: "D1206" };
const codeOfBox = (name: string): string | undefined =>
  boxes[name] ?? (name.startsWith("Proc:") ? name.slice(5).trim() || undefined : undefined);

export interface Ticked {
  ProcCode: string;
  ProcStatus: "TP" | "C";
  /** Empty for the whole mouth. */
  ToothNum: string;
  Surf: string;
}
/** As people say it: "D1351 #3 MD". */
export const nameOfTicked = ({ ProcCode, ToothNum, Surf }: Ticked): string =>
  [ProcCode, ToothNum && `#${ToothNum}`, Surf].filter(Boolean).join(" ");

const inOrder = (surfaces: readonly string[]): string =>
  ["M", "O", "D", "B", "L"].filter((one) => surfaces.includes(one)).join("");

/**
 * The sealants of one chart that are new: of each tooth whose places with an S aren't those of before, all that have one now. Primary teeth
 * get none.
 */
function sealantsIn(name: string, ProcStatus: Ticked["ProcStatus"], before: readonly Field[], now: readonly Field[]) {
  const find = (fields: readonly Field[]) =>
    fields
      .filter(({ FieldType, FieldName }) => FieldType === "ScreenChart" && FieldName === name)
      .map(({ FieldValue }) => chartOf(FieldValue))
      .find(({ isPrimary }) => !isPrimary);
  const was = find(before);
  const is = find(now);
  return (is?.teeth ?? []).flatMap(({ name: ToothNum, places }, index): Ticked[] => {
    const sealed = (chart: Chart | undefined) =>
      places.filter((_, place) => chart?.marked[index]?.[place] === "S").map(({ surface }) => surface);
    const surfaces = sealed(is);
    if (surfaces.length === 0 || surfaces.join() === sealed(was).join()) return [];
    return [{ ProcCode: sealantCode, ProcStatus, ToothNum, Surf: inOrder(surfaces) }];
  });
}

/** What was marked and ticked since the sheet was opened: sealants that are needed are planned, all else is done. */
export function tickedSince(before: readonly Field[], now: readonly Field[]): readonly Ticked[] {
  const wasTicked = new Map(
    before.filter(({ FieldType }) => FieldType === "CheckBox").map((one) => [one.key, one.FieldValue !== ""]),
  );
  return [
    ...sealantsIn("ChartSealantTreatment", "TP", before, now),
    ...sealantsIn("ChartSealantComplete", "C", before, now),
    ...now.flatMap(({ key, FieldType, FieldName, FieldValue }): Ticked[] => {
      const ProcCode = FieldType === "CheckBox" && FieldValue === "X" ? codeOfBox(FieldName) : undefined;
      // One that wasn't there before isn't known to be new.
      return ProcCode && wasTicked.get(key) === false ? [{ ProcCode, ProcStatus: "C", ToothNum: "", Surf: "" }] : [];
    }),
  ];
}
