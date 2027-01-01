// SPDX-License-Identifier: AGPL-3.0-or-later
// What decides, before any row is looked at, which view counts, which boxes and dates there are, and which parts of the Chart a practice has.
import type { Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";
import {
  type Box,
  type Boxes,
  boxesOf,
  type Dates,
  dateChoices,
  datesOf,
  type Filter,
  objectBoxes,
  procedureBoxes,
} from "./filters";
import { partsOf } from "./info";
import type { Kept } from "./kept";
import { type ChartView, isTrue, type Lists } from "./lists";
import type { Older } from "./reading";
import type { Chart } from "./rows";

// ---- The view ------------------------------------------------------------------------------------------------------------------------

export interface Showing {
  /** None where the practice has no chart views. */
  view: ChartView | undefined;
  boxes: Boxes;
  dates: Dates;
  /** Somebody has changed a box or the dates since the view was taken: no view is marked then. */
  isCustom: boolean;
  /** Is TP View. Without any view nothing hides the plans. */
  hasPlans: boolean;
}

/** What the view says, and what somebody has changed since. A view that is gone gives way to the first. */
export function showingOf(
  lists: Lists,
  {
    view: number,
    boxes,
    dates,
    isTpView = null,
  }: Pick<Kept, "view" | "boxes" | "dates"> & Partial<Pick<Kept, "isTpView">>,
  today: Day,
): Showing {
  const view = lists.views.find((one) => one.ChartViewNum === number) ?? lists.views[0];
  const wanted = boxes ?? boxesOf(view);
  return {
    view,
    boxes: limitsOf(lists, false).isMedical ? { ...wanted, selectedTeeth: false } : wanted,
    dates: dates ?? datesOf(view?.DatesShowing ?? "All", today),
    isCustom: boxes !== null || dates !== null || isTpView !== null,
    hasPlans: isTpView ?? view?.IsTpCharting ?? true,
  };
}

/** The first twelve views have a key, as staff know them: F1 to F12. */
export const viewKeys = (views: readonly ChartView[]): readonly { view: ChartView; keys: string | undefined }[] =>
  views.map((view, index) => ({ view, keys: index < 12 ? `F${index + 1}` : undefined }));

/** What the API is asked for. Plans and pictures only while they show. */
export const partsAsked = (
  lists: Lists,
  { showsPlans, showsPictures }: { showsPlans: boolean; showsPictures: boolean },
): readonly Schemas["ChartModulePart"][] => [
  ...partsOf(lists),
  ...(showsPlans ? (["TreatPlans"] as const) : []),
  ...(showsPictures ? (["Images"] as const) : []),
];

/** Show Auto Commlogs, kept for the user. Who has never set it sees them. */
export const showsAutomatic = (lists: Lists, UserNum: number): boolean =>
  isTrue(lists.own(UserNum, "ShowAutomatedCommlog") ?? "1");

export const filterOf = (
  { boxes, dates }: Pick<Showing, "boxes" | "dates">,
  rest: Required<Pick<Filter, "teeth" | "showsPlans" | "showsAutomatic">>,
): Filter => ({ boxes, dates, ...rest });

/** The list is another one, and stands at its end again, when this changes. Teeth only where they decide. */
export const listName = ({ view, boxes, dates }: Showing, teeth: readonly string[], words: string): string =>
  JSON.stringify([view?.ChartViewNum, boxes, dates, boxes.selectedTeeth && teeth, words]);

/** "This year", or "from 1/1/2026 to 3/31/2026". */
export function datesText(dates: Dates, today: Day): string {
  const known = dateChoices.find(([choice]) => {
    const one = datesOf(choice, today);
    return one.from === dates.from && one.to === dates.to;
  });
  if (known) return known[1];
  return [dates.from && `from ${shortDate(dates.from)}`, dates.to && `to ${shortDate(dates.to)}`]
    .filter(Boolean)
    .join(" ");
}

// ---- Boxes ---------------------------------------------------------------------------------------------------------------------------

/** What isn't there for this practice or while the plans show. */
export interface Limits {
  /** The preference that hides clinical data. */
  isPlain: boolean;
  isMedical: boolean;
  hasSuperFamilies: boolean;
  showsPlans: boolean;
}

export const limitsOf = (lists: Lists, showsPlans: boolean): Limits => ({
  isPlain: lists.isOn("EasyHideClinical"),
  isMedical: lists.isOn("PracticeIsMedicalOnly"),
  hasSuperFamilies: lists.isOn("ShowFeatureSuperfamilies"),
  showsPlans,
});

const clinical: ReadonlySet<Box> = new Set(["existing", "referred", "rx", "commlog", "notes"]);

export const isThere = (box: Box, { isPlain, isMedical, hasSuperFamilies }: Limits): boolean =>
  !(isPlain && clinical.has(box)) &&
  !(isMedical && box === "selectedTeeth") &&
  !(box === "superFamily" && !hasSuperFamilies);

const procedures: ReadonlySet<Box> = new Set(["planned", "completed", "existing", "referred", "conditions", "notes"]);
/** While the plans show, they decide which procedures do. */
export const isOff = (box: Box, { showsPlans }: Limits): boolean => showsPlans && procedures.has(box);

const moreBoxes: readonly (readonly [Box, string])[] = [
  ["notes", "Proc Notes"],
  ["audit", "Audit"],
  ["selectedTeeth", "Selected Teeth"],
];

export interface BoxGroup {
  title: string;
  boxes: readonly { box: Box; name: string; isOn: boolean; why: string | undefined }[];
}

/** The boxes of the tab Show that this practice has, by their old names and in their old order. */
export const boxGroups = (boxes: Boxes, limits: Limits): readonly BoxGroup[] =>
  (
    [
      ["Object Types", objectBoxes],
      ["Procedures", procedureBoxes],
      ["More", moreBoxes],
    ] as const
  ).map(([title, names]) => ({
    title,
    boxes: names
      .filter(([box]) => isThere(box, limits))
      .map(([box, name]) => ({
        box,
        name,
        isOn: boxes[box],
        why: isOff(box, limits) ? "The treatment plans decide that now." : undefined,
      })),
  }));

// ---- Parts of the page ---------------------------------------------------------------------------------------------------------------

/** The days of the ortho exams, the newest first. */
export const examDays = ({ OrthoHardwares = [] }: Pick<Chart, "OrthoHardwares">): readonly Day[] =>
  [...new Set(OrthoHardwares.flatMap(({ DateExam }) => (DateExam ? [DateExam.slice(0, 10)] : [])))]
    .toSorted()
    .reverse();

export type Part = "enter" | "missing" | "movements" | "planned" | "draw" | "ortho";

/** What stood in tabs, by its old name and in the old order. A medical practice has no teeth to set. */
export function partsOfPage(
  lists: Lists,
  { isMedical }: Limits,
  countPlanned: number,
): readonly (readonly [Part, string])[] {
  const all: readonly (readonly [Part, string, boolean])[] = [
    ["enter", "Enter Treatment", true],
    ["missing", "Missing/Primary", !isMedical],
    ["movements", "Movements", !isMedical],
    ["planned", countPlanned > 0 ? `Planned Appts ${countPlanned}` : "Planned Appts", true],
    ["draw", "Draw", true],
    ["ortho", "Ortho", lists.isOn("OrthoShowInChart")],
  ];
  return all.flatMap(([part, name, is]) => (is ? [[part, name] as const] : []));
}

/** What is said about the list: whether it is whole, what was found. */
export function statusOf({
  isChanging,
  showsPlans,
  older,
  words,
  countFound,
}: {
  isChanging: boolean;
  showsPlans: boolean;
  older: Older;
  words: string;
  countFound: number;
}): string {
  if (isChanging) return "Loading";
  if (showsPlans) return "";
  return [
    older === "coming" && "Older entries are being loaded.",
    older === "failed" && "Older entries can't be loaded now.",
    words.trim() && `${countFound} found.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Why there is no row. */
export const emptyText = (hasNothing: boolean, isSearched: boolean): string => {
  if (hasNothing) return "No entries.";
  return isSearched ? "Nothing is found." : "No entries that these boxes and dates let through.";
};
