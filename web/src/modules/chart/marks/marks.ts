// SPDX-License-Identifier: AGPL-3.0-or-later
// What each button of Missing/Primary and Movements says to the API: which marks go from the whole mouth, and what changes at single teeth.
import type { Operations, Schemas } from "../../../api/types";
import { isPrimary, isToothId, placeNumber, type ToothId } from "../teeth";

export type Mark = Schemas["ToothInitial"];
export type Marks = Omit<Operations["setToothMarks"]["Body"], "PatNum" | "IsDictated">;
type Change = NonNullable<Marks["Changes"]>[number];
type MarkType = Schemas["ToothMarkType"];

const everyPlace = Array.from({ length: 32 }, (_, at) => String(at + 1));
/** Where primary teeth can stand, with the places behind the last of them. */
const mixed = [1, 2, 4, 5, 6, 11, 12, 13, 15, 16, 17, 18, 20, 21, 22, 27, 28, 29, 31, 32].map(String);

const at = (teeth: readonly string[], InitialType: MarkType, Do: "Set" | "Clear"): Change[] =>
  teeth.map((ToothNum) => ({ ToothNum, InitialType, Do }));
/** Whether a tooth is primary stands at its place, which has the number of the permanent tooth. */
const placesOf = (teeth: readonly ToothId[]) =>
  teeth.map((tooth) => (isPrimary(tooth) ? String(placeNumber(tooth)) : tooth));

export const missing = (teeth: readonly ToothId[]): Marks => ({ Changes: at(teeth, "Missing", "Set") });
export const notMissing = (teeth: readonly ToothId[]): Marks => ({ Changes: at(teeth, "Missing", "Clear") });
export const hidden = (teeth: readonly ToothId[]): Marks => ({ Changes: at(teeth, "Hidden", "Set") });
export const unhidden = (teeth: readonly ToothId[]): Marks => ({ Changes: at(teeth, "Hidden", "Clear") });
export const unhideAll: Marks = { ClearTypes: ["Hidden"] };
export const edentulous: Marks = { ClearTypes: ["Missing"], Changes: at(everyPlace, "Missing", "Set") };

export const primary = (teeth: readonly ToothId[]): Marks => ({ Changes: at(placesOf(teeth), "Primary", "Set") });
export const permanent = (teeth: readonly ToothId[]): Marks => ({ Changes: at(placesOf(teeth), "Primary", "Clear") });
export const allPrimary: Marks = { ClearTypes: ["Primary"], Changes: at(everyPlace, "Primary", "Set") };
export const allPermanent: Marks = { ClearTypes: ["Primary"] };
export const mixedDentition: Marks = { ClearTypes: ["Primary"], Changes: at(mixed, "Primary", "Set") };

/** Those that don't show, numbers included. */
export const hiddenTeeth = (marks: readonly Mark[]): readonly ToothId[] =>
  marks.flatMap(({ InitialType, ToothNum = "" }) =>
    InitialType === "Hidden" && isToothId(ToothNum) ? [ToothNum] : [],
  );

// ---- Movements -------------------------------------------------------------------------------------------------------------------------

export const ways = ["ShiftM", "ShiftO", "ShiftB", "Rotate", "TipM", "TipB"] as const;
export type Way = (typeof ways)[number];

/** By their old names, in millimeters or degrees, with what one click on - or + moves. */
export const groups: readonly {
  title: string;
  ways: readonly { way: Way; name: string; step: number }[];
}[] = [
  {
    title: "Shift, in mm",
    ways: [
      { way: "ShiftM", name: "Mesial", step: 2 },
      { way: "ShiftO", name: "Occlusal", step: 2 },
      { way: "ShiftB", name: "Facial", step: 2 },
    ],
  },
  {
    title: "Rotate/Tip, in degrees",
    ways: [
      { way: "Rotate", name: "Rotate", step: 20 },
      { way: "TipM", name: "Mesial Tip", step: 10 },
      { way: "TipB", name: "Facial Tip", step: 10 },
    ],
  },
];

export type Typed = Readonly<Record<Way, string>>;

const movementOf = (marks: readonly Mark[], tooth: ToothId, way: Way): number =>
  marks.find(({ InitialType, ToothNum }) => InitialType === way && ToothNum === tooth)?.Movement ?? 0;

/** What the selected teeth have: empty where they differ, and where none is selected. */
export const movementsOf = (marks: readonly Mark[], teeth: readonly ToothId[]): Typed =>
  Object.fromEntries(
    ways.map((way) => {
      const [first, ...others] = teeth.map((tooth) => movementOf(marks, tooth, way));
      return [way, first !== undefined && others.every((one) => one === first) ? String(first) : ""];
    }),
  ) as unknown as Typed;

/** Undefined for an empty field, which changes nothing; null for what is no number. */
export function readMovement(text: string): number | null | undefined {
  const plain = text.trim().replace(/^−/, "-");
  if (!plain) return undefined;
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
}

export const moved = (teeth: readonly ToothId[], way: Way, by: number): Marks => ({
  Changes: teeth.map((ToothNum) => ({ ToothNum, InitialType: way, Do: "Add", Movement: by })),
});

/** All typed numbers for all selected teeth. 0 takes the movement away. */
export const applied = (teeth: readonly ToothId[], typed: Typed): Marks => ({
  Changes: teeth.flatMap((ToothNum) =>
    ways.flatMap((way): Change[] => {
      const Movement = readMovement(typed[way]);
      return typeof Movement === "number" ? [{ ToothNum, InitialType: way, Do: "Set", Movement }] : [];
    }),
  ),
});

export const still = (teeth: readonly ToothId[]): Marks => ({
  Changes: ways.flatMap((way) => at(teeth, way, "Clear")),
});
export const allStill: Marks = { ClearTypes: [...ways] };
