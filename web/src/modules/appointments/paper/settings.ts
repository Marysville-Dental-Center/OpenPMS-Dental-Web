// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has changed of the practice's settings for printing the book, and how it is saved for the practice (FormApptPrintSetup.SaveChanges).
import type { Operations } from "../../../api/types";
import type { Lists } from "../../../app/lists";
import { timeText } from "../../../ui/dates";
import { type Colors, type Setup, setupOf } from "./pages";

type Field = keyof Setup;
type Prefs = Lists<"Prefs">["Prefs"];
type Items = NonNullable<Operations["savePreferences"]["Body"]["Items"]>;

const names: Readonly<Record<Field, string>> = {
  from: "ApptPrintTimeStart",
  to: "ApptPrintTimeStop",
  letters: "ApptPrintFontSize",
  columns: "ApptPrintColumnsPerPage",
  isAcross: "ApptPrintIsLandscape",
  colors: "ApptPrintColorBehavior",
};
const fields = Object.keys(names) as Field[];
export const colorNames: readonly { value: Colors; text: string }[] = [
  { value: "full", text: "Full color" },
  { value: "less", text: "Less color" },
  { value: "gray", text: "Gray" },
];

/** The rest follows the practice, also when a colleague saves it meanwhile. */
export interface Changes {
  readonly mine: Partial<Setup>;
  /** What was stored when somebody began to change it: a save goes by that. Without one it goes by what is stored now. */
  readonly was: Partial<Record<Field, string | null>>;
}
export const unchanged: Changes = { mine: {}, was: {} };

const rawOf = (Prefs: Prefs, field: Field): string | null =>
  Prefs.find(({ PrefName }) => PrefName === names[field])?.ValueString ?? null;
/** Only the time counts of these. */
const hourText = (hour: number) => `2011-01-01 ${String(hour % 24).padStart(2, "0")}:00:00`;
function storedText(field: Field, setup: Setup): string {
  if (field === "from" || field === "to") return hourText(setup[field]);
  if (field === "isAcross") return setup.isAcross ? "1" : "0";
  if (field === "colors") return String(colorNames.findIndex(({ value }) => value === setup.colors));
  return String(setup[field]);
}

export const setupWith = (Prefs: Prefs, { mine }: Changes): Setup => ({ ...setupOf({ Prefs }), ...mine });

export function withChange(Prefs: Prefs, { mine, was }: Changes, next: Partial<Setup>): Changes {
  const begun = Object.fromEntries(
    fields.filter((one) => one in next && !(one in mine)).map((one) => [one, rawOf(Prefs, one)]),
  );
  return { mine: { ...mine, ...next }, was: { ...was, ...begun } };
}

/** Read as the page reads it: the same hour can be written in several ways. */
const readAs = (field: Field, raw: string | null): Setup[Field] =>
  setupOf({ Prefs: (raw === null ? [] : [{ PrefName: names[field], ValueString: raw }]) as unknown as Prefs })[field];

/** Only what is another one than it was. */
export function itemsOf(Prefs: Prefs, changes: Changes): Items {
  const setup = setupWith(Prefs, changes);
  return fields
    .filter((field) => field in changes.mine)
    .map((field) => ({ field, before: field in changes.was ? (changes.was[field] ?? null) : rawOf(Prefs, field) }))
    .filter(({ field, before }) => readAs(field, before) !== setup[field])
    .map(({ field, before }) => ({
      PrefName: names[field],
      ValueString: storedText(field, setup),
      ValueOld: before,
    }));
}

/** They are the practice's now, before its settings are read again. */
export const afterSave = ({ mine, was }: Changes, saved: Items): Changes => ({
  mine,
  was: {
    ...was,
    ...Object.fromEntries(
      fields.flatMap((field) => {
        const item = saved.find(({ PrefName }) => PrefName === names[field]);
        return item ? [[field, item.ValueString]] : [];
      }),
    ),
  },
});

/** What the practice has by now, as after a save, is no change any more: from then on it follows the practice again. */
export function stillChanged(Prefs: Prefs, { mine, was }: Changes): Changes {
  const stored = setupOf({ Prefs });
  const left = <T extends object>(from: T) =>
    Object.fromEntries(
      Object.entries(from).filter(([one]) => mine[one as Field] !== stored[one as Field]),
    ) as Partial<T>;
  return { mine: left(mine), was: left(was) };
}

const wordsOf: { [F in Field]: (value: Setup[F]) => string } = {
  from: (hour) => `from ${timeText(hour * 60)}`,
  to: (hour) => `to ${hour === 24 ? "midnight" : timeText(hour * 60)}`,
  letters: (points) => `letters of ${points} points`,
  columns: (count) => `${count} operatories on a page`,
  isAcross: (is) => (is ? "across" : "upright"),
  colors: (colors) => colorNames.find(({ value }) => value === colors)?.text.toLowerCase() ?? "",
};
/** What the practice has now where somebody here wants something else, for a person. */
export function theirsOf(Prefs: Prefs, { mine }: Changes): string {
  const stored = setupOf({ Prefs });
  const text = <F extends Field>(field: F) => wordsOf[field](stored[field]);
  return fields
    .filter((field) => field in mine && mine[field] !== stored[field])
    .map(text)
    .join(", ");
}
