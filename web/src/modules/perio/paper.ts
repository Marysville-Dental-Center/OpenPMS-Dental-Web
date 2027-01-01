// SPDX-License-Identifier: AGPL-3.0-or-later
// The words on the printed perio chart, and on the picture that Save to Images keeps: title, practice, patient, day, the four indexes and the teeth with
// red numbers, as the Windows app prints them.
import { shortDate } from "../../ui/dates";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { type Chart, type Flag, gingMarginTerm } from "./chart";
import { toothName } from "./places";
import { indexOf, type Limits, limitKinds, redTeeth } from "./red";

export const title = "Periodontal Charting";
/** The patient's line: the birth date only when there is one. */
export const patientLine = (name: string, birthdate: string | null | undefined): string =>
  `${name}${birthdate ? ` (DOB: ${shortDate(birthdate)})` : ""}`;

const indexes: readonly (readonly [Flag, string])[] = [
  ["plaque", "Plaque Index:"],
  ["calculus", "Calculus Index:"],
  ["bleeding", "Bleeding Index:"],
  ["suppuration", "Suppuration Index:"],
];
export const indexLines = (chart: Chart, skipped: readonly number[]): { flag: Flag; text: string }[] =>
  indexes.map(([flag, name]) => ({ flag, text: `${name} ${indexOf(chart, skipped, flag) ?? ""} %` }));

const before: Readonly<Record<(typeof limitKinds)[number], string>> = {
  Probing: "Teeth with Probing greater than or equal to",
  MGJ: "Teeth with MGJ less than or equal to",
  GingMargin: "Teeth with Gingival Margin greater than or equal to",
  CAL: "Teeth with CAL greater than or equal to",
  Furcation: "Teeth with Furcations greater than or equal to class",
  Mobility: "Teeth with Mobility greater than or equal to",
  AttGing: "Teeth with Att Ging less than or equal to",
};
/** One line for each kind; of auto Att Ging only with a limit. */
export function redLines(
  chart: Chart,
  { limits, numbering, usesRecession }: { limits: Limits; numbering: Numbering; usesRecession: boolean },
): string[] {
  const term = gingMarginTerm(chart, usesRecession);
  return limitKinds
    .filter((kind) => limits[kind] !== null)
    .map((kind) => {
      const words =
        kind === "GingMargin"
          ? before[kind].replace("Gingival Margin", term === "Recession" ? term : "Gingival Margin")
          : before[kind];
      const unit = kind === "Furcation" || kind === "Mobility" ? "" : " mm";
      const teeth = redTeeth(chart, kind, limits).map((tooth) => toothName(tooth, numbering));
      return `${words} ${limits[kind]}${unit}: ${teeth.join(",") || "none"}`;
    });
}
