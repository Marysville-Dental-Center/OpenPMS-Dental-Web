// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Chart says when something was entered or set complete: the teeth, the surfaces and the name, so that a wrong one is seen at once, also by who
// stands beside it. On a tablet the row itself can lie below.
import type { Schemas } from "../../api/types";
import type { Lists } from "./lists";
import { surfacesOf } from "./rows";
import { counted } from "./saves";
import { type Numbering, numberingOf, showRange, showTooth } from "./teeth";

type Told = Pick<Schemas["Procedure"], "CodeNum" | "ToothNum" | "ToothRange" | "Surf">;

/** So many names fit into one line of words. */
const most = 3;

function placeOf({ ToothNum = "", ToothRange = "", Surf = "" }: Told, area: string | undefined, numbering: Numbering) {
  const teeth = ToothNum
    ? `#${showTooth(ToothNum, numbering)}`
    : ToothRange && `#${showRange(ToothRange, numbering).replaceAll(",", ", ")}`;
  return [teeth, surfacesOf(area, { Surf, ToothNum }, numbering)].filter(Boolean).join(" ");
}

/** "#3 MOD, #14 MOD White filling, three surfaces; New patient full exam". One name for all the teeth that it is for; no tooth is left out. */
export function toldOf(procedures: readonly Told[], lists: Pick<Lists, "code" | "pref">): string {
  // A code that the lists don't have yet: then how many.
  if (!procedures.some((one) => lists.code(one.CodeNum))) return counted(procedures.length, "procedure");
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const byName = new Map<string, string[]>();
  for (const one of procedures) {
    const code = lists.code(one.CodeNum);
    const name = code?.Descript || code?.ProcCode || "a procedure";
    const place = placeOf(one, code?.TreatArea, numbering);
    byName.set(name, [...(byName.get(name) ?? []), ...(place ? [place] : [])]);
  }
  const all = [...byName].map(([name, places]) => [places.join(", "), name] as const);
  const shown = all.slice(0, most).map(([places, name]) => [places, name].filter(Boolean).join(" "));
  // Too many names: then the teeth of the rest alone.
  const rest = all.slice(most);
  const teeth = rest.map(([places]) => places).filter(Boolean);
  if (rest.length > 0) shown.push(`${rest.length} more${teeth.length > 0 ? ` on ${teeth.join(", ")}` : ""}`);
  return shown.join("; ");
}
