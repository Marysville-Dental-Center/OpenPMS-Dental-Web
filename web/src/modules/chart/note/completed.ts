// SPDX-License-Identifier: AGPL-3.0-or-later
// The completed procedures of a note, a line for each, as an appointment writes them: "#4-MO-Fil", "UL-Deep", "Clean"
// (Appointments.GetProcDescriptOne in the Windows app).
import type { Lists } from "../lists";
import type { Line } from "../rows";

const withTooth: ReadonlySet<string> = new Set(["Surf", "Tooth"]);

export function lineOfProcedure({ tooth, surfaces, abbreviation, row }: Line, lists: Lists): string {
  const area = lists.code(row.Procedure?.CodeNum)?.TreatArea ?? "";
  if (withTooth.has(area)) return `#${tooth}-${area === "Surf" ? `${surfaces}-` : ""}${abbreviation}`;
  if (area === "Sextant") return `S${surfaces}-${abbreviation}`;
  return area === "Quad" || area === "Arch" ? `${surfaces}-${abbreviation}` : abbreviation;
}

/** In the order in which they were entered. */
export const completedLines = (
  procNums: readonly number[],
  lines: ReadonlyMap<string, Line>,
  lists: Lists,
): readonly string[] =>
  [...new Set(procNums)]
    .toSorted((one, other) => one - other)
    .flatMap((number) => lines.get(`Procedure ${number}`) ?? [])
    .filter((line) => line.row.Procedure?.ProcStatus === "C")
    .map((line) => lineOfProcedure(line, lists))
    .filter(Boolean);
