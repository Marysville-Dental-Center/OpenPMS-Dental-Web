// SPDX-License-Identifier: AGPL-3.0-or-later
// From what is typed, clicked and chosen to what is sent. The page says what was picked and for which teeth; which procedures come of it, with
// which codes, areas, visits and fees, is the API's to decide.

import { type Catalog, type Choice, findChoices } from "../../../app/picking/names";
import type { Common, EntryStatus, Picked } from "../../../app/picking/server";
import { noSurfaces, type Pressed, type Surfaces, storedOf } from "../../../app/picking/surfaces";
import { readTyped, type Typed } from "../../../app/picking/typed";
import type { Day } from "../../../ui/dates";
import { type Numbering, showRange, showSurfaces, type ToothId } from "../teeth";

export const statuses: readonly (readonly [EntryStatus, string])[] = [
  ["TP", "TreatPlan"],
  ["C", "Complete"],
  ["EC", "ExstCurProv"],
  ["EO", "ExstOther"],
  ["R", "Referred"],
  ["Cn", "Condition"],
];
/** What a practice has that hides clinical data. */
const plainStatuses: ReadonlySet<EntryStatus> = new Set(["TP", "C", "Cn"]);
export const statusesFor = (isPlain: boolean) => statuses.filter(([status]) => !isPlain || plainStatuses.has(status));
export const statusName = (status: EntryStatus): string => statuses.find(([one]) => one === status)?.[1] ?? status;

/** What stands in the tab beside the teeth. */
export interface Chosen {
  status: EntryStatus;
  /** Null: today. */
  day: Day | null;
  diagnosis: number | null;
  prognosis: number | null;
  priority: number | null;
  surfaces: Pressed;
}

export const nothingChosen: Chosen = {
  status: "TP",
  day: null,
  diagnosis: null,
  prognosis: null,
  priority: null,
  surfaces: noSurfaces,
};

/** After something was entered the diagnosis and the surfaces are empty again; the rest stays as it was chosen. */
export const afterEntering = (chosen: Chosen): Chosen => ({ ...chosen, diagnosis: null, surfaces: noSurfaces });

/** With another patient the status begins anew where the practice has it so; surfaces and diagnosis belong to the one before. */
export const forNextPatient = (chosen: Chosen, resetsStatus: boolean): Chosen => ({
  ...afterEntering(chosen),
  ...(resetsStatus && { status: nothingChosen.status }),
});

export const commonOf = (chosen: Chosen, status: EntryStatus = chosen.status): Common => ({
  ProcStatus: status,
  ...(chosen.day && { DateTP: chosen.day }),
  Priority: chosen.priority,
  Dx: chosen.diagnosis,
  Prognosis: chosen.prognosis,
});

/** Where something is done: teeth or an area, and their surfaces. */
interface Place {
  teeth: readonly ToothId[];
  area: string | null;
  surfaces: Surfaces | null;
}

const what = (choice: Choice): Picked =>
  choice.kind === "button"
    ? { ProcButtonNum: choice.num }
    : choice.kind === "quick"
      ? { ProcButtonQuickNum: choice.num }
      : { CodeNum: choice.num };

export const pickOf = (choice: Choice, { teeth, area, surfaces }: Place): Picked => ({
  ...what(choice),
  ...(teeth.length > 0 && { TeethSelected: teeth }),
  ...(surfaces && { Surfaces: surfaces.letters }),
  ...(surfaces?.isLingualClassV && { IsLingualClassV: true }),
  ...(area && { Area: area }),
});

const isSame = (one: Surfaces | null, other: Surfaces | null) =>
  one?.letters === other?.letters && one?.isLingualClassV === other?.isLingualClassV;

/** "3, 4, 5 partial" is one thing on three teeth; "11 b, 12" are two. */
function joined(places: readonly Place[]): readonly Place[] {
  const all: Place[] = [];
  for (const place of places) {
    const last = all.at(-1);
    if (last && !last.area && !place.area && isSame(last.surfaces, place.surfaces))
      all[all.length - 1] = { ...last, teeth: [...new Set([...last.teeth, ...place.teeth])] };
    else all.push(place);
  }
  return all;
}

/** The line as it is understood while somebody types. */
export interface Understood {
  typed: Typed;
  /** The teeth it is about, to be marked in the tooth chart: those typed, or those selected. */
  teeth: readonly ToothId[];
  surfaces: Surfaces | null;
  status: EntryStatus;
  /** What is meant. Null while nothing fits, or several do. */
  choice: Choice | null;
  /** Several that fit, for the person to choose from. */
  choices: readonly Choice[];
  /** What is sent by Enter. None as long as something is open. */
  picks: readonly Picked[];
  /** What was understood, or what is missing. */
  words: string;
  isReady: boolean;
}

export interface Given {
  catalog: Catalog;
  numbering: Numbering;
  selected: readonly ToothId[];
  chosen: Chosen;
  /** One of several was chosen for this text. */
  chosenChoice?: Choice | null;
}

const areaNames: Readonly<Record<string, string>> = { U: "Upper arch", L: "Lower arch" };

function placeWords({ teeth, area, surfaces }: Place, numbering: Numbering): string {
  const where = area
    ? (areaNames[area] ?? (/^\d$/.test(area) ? `Sextant ${area}` : area))
    : teeth.length > 0
      ? `${teeth.length > 1 ? "Teeth" : "Tooth"} ${showRange(teeth.join(","), numbering).replaceAll(",", ", ")}`
      : "";
  const on = surfaces && showSurfaces(surfaces.letters, teeth[0] ?? "", surfaces.isLingualClassV);
  return [where, on].filter(Boolean).join(", ");
}

/**
 * A word of surface letters can be a name as well: "fil" are three sides of a front tooth, or a filling. Where it is the beginning of a name and
 * nothing else says what is done, it is the name.
 */
function withName(typed: Typed, catalog: Catalog): Typed {
  if (typed.last && findChoices(catalog, typed.last, false, true).length > 0) {
    const places = typed.places.map((place, at) =>
      at === typed.places.length - 1 ? { ...place, surfaces: null } : place,
    );
    return { ...typed, places, name: typed.last, last: null };
  }
  const isWhole = typed.surfaces !== null && findChoices(catalog, typed.words, false).length > 0;
  return isWhole ? { ...typed, name: typed.words, surfaces: null } : typed;
}

export function understand(text: string, { catalog, numbering, selected, chosen, chosenChoice }: Given): Understood {
  const typed = withName(readTyped(text, numbering), catalog);
  const status = typed.status ?? chosen.status;
  const places: readonly Place[] =
    typed.places.length > 0
      ? joined(typed.places)
      : [{ teeth: selected, area: null, surfaces: typed.surfaces ?? storedOf(chosen.surfaces, selected[0]) }];
  const hasSurfaces = places.some(({ surfaces }) => surfaces !== null);
  const found = findChoices(catalog, typed.name, hasSurfaces);
  const isStill = chosenChoice && found.some((one) => one.kind === chosenChoice.kind && one.num === chosenChoice.num);
  const choice = isStill ? chosenChoice : found.length === 1 ? (found[0] ?? null) : null;
  const where = places
    .map((place) => placeWords(place, numbering))
    .filter(Boolean)
    .join("; ");
  const { name } = typed;
  const isAreaOnButton = choice?.kind === "button" && places.some(({ area }) => area !== null);
  const missing = !text.trim()
    ? "Type a tooth and what is planned"
    : (typed.fault ??
      (!name
        ? `${where}: what is done there?`
        : found.length === 0
          ? `Nothing is called "${name}".`
          : choice === null
            ? "Several fit. Choose one."
            : isAreaOnButton
              ? "A button takes teeth and no area."
              : null));
  return {
    typed,
    teeth: places.flatMap(({ teeth }) => teeth),
    surfaces: places.length === 1 ? (places[0]?.surfaces ?? null) : null,
    status,
    choice,
    choices: choice ? [] : found,
    picks: missing === null && choice ? places.map((place) => pickOf(choice, place)) : [],
    words: missing ?? `${where ? `${where}: ` : ""}${choice?.name ?? ""}, ${statusName(status)}`,
    isReady: missing === null,
  };
}
