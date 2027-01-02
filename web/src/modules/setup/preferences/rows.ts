// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of settings in Preferences, and what each has in the database. A setting is edited as the text that is stored, so that one that
// nobody touched is never written in another way.
import { type ListRows, prefOf } from "../../../app/lists";
import type { Permission } from "../../../app/rights";
import { timeFrom, timeTo } from "../../../ui/times";

/** What a setting may depend on: the others, as they stand on the page now. */
export interface See {
  now: (name: string) => string;
  hasClinics: boolean;
  isProgramOn: (name: string) => boolean;
  /** eClinicalWorks is on, in tight or full mode. */
  isWorksLinked: boolean;
  isCode: (code: string) => boolean;
  /** Whether the provider has a fee schedule. */
  hasFees: (provider: number) => boolean;
}

interface Common {
  name: string;
  text: string;
  hint?: string;
  /** In the program's own table, not among the preferences. */
  isOwn?: boolean;
  /** What counts while it was never saved. */
  without?: string;
  /** Otherwise it isn't on the page. */
  isShown?: (see: See) => boolean;
  /** The page shows it in a place of its own, not in a card. */
  isApart?: boolean;
  /** It stays there, but can't be changed: why. */
  why?: (see: See) => string | undefined;
  fault?: (value: string, see: See) => string | null;
  /** The permission that it needs beside that of its page. */
  needs?: Permission;
}

export type Row =
  | (Common & {
      kind: "switch";
      on: string;
      off: string;
      ask?: Partial<Record<"on" | "off", string>>;
      /** Other settings that change with it. */
      also?: (isOn: boolean) => Readonly<Record<string, string>>;
    })
  /** `isOpen`: all of them stand there, as each needs a few words. */
  | (Common & { kind: "choice"; choices: readonly (readonly [value: string, text: string])[]; isOpen?: boolean })
  /** Any of a few words, stored with commas between them in this order. */
  | (Common & { kind: "marks"; choices: readonly (readonly [value: string, text: string])[] })
  /** `add`: so much more is shown than is stored. `blank`: what is stored when nothing stands there. */
  | (Common & { kind: "number"; min: number; max: number; add?: number; blank?: string; decimals?: number })
  /** `isLong`: as wide as the card, with so many lines. With one of them it is one line of text. */
  | (Common & { kind: "text"; letters?: number; maxLength?: number; isLong?: boolean; lines?: number })
  /** With the day before it. Without `day`, the day of the change. `isPlain`: no day at all. */
  | (Common & { kind: "time"; day?: string; mayBeBlank?: boolean; isPlain?: boolean })
  | (Common & { kind: "color" })
  /** A definition by its number. `none`: the words for 0, where there may be none. */
  | (Common & {
      kind: "def";
      category: Def["Category"];
      only?: (def: Def) => boolean;
      none?: string;
      withHidden?: boolean;
    })
  | (Common & { kind: "defs"; category: Def["Category"] })
  /** `treating`: the words for -1, whoever treats. */
  | (Common & { kind: "provider"; none?: string; treating?: string })
  /** Stored as its ten digits. */
  | (Common & { kind: "phone" })
  /** A user group without Security Admin, or none. */
  | (Common & { kind: "group" })
  | (Common & { kind: "record"; list: "DiseaseDefs" | "Medications" | "AllergyDefs" })
  /** One or more procedure codes, or their numbers. */
  | (Common & { kind: "codes"; isOne?: boolean; byNumber?: boolean; anyCode?: boolean })
  /** By their numbers. That for children belongs to another one, and isn't among them. */
  | (Common & { kind: "recallTypes" })
  /** Insurance filing codes by their numbers. */
  | (Common & { kind: "filingCodes" })
  | (Common & { kind: "span" })
  | (Common & { kind: "scale" })
  | (Common & { kind: "camera" })
  | (Common & { kind: "languages" });

type Def = ListRows["Defs"];

/** Only a word, or the way to another page where the old window had a button. */
export interface Way {
  kind: "way";
  text: string;
  /** The entry of Setup. */
  to?: string;
  isShown?: (see: See) => boolean;
}

export interface Group {
  title: string;
  hint?: string;
  rows: readonly (Row | Way)[];
  isShown?: (see: See) => boolean;
}

export interface Page {
  id: string;
  /** In the list at the left. */
  name: string;
  title: string;
  isPart?: boolean;
  isShown?: (see: See) => boolean;
  groups: readonly Group[];
}

/* Short ways to write them. */

type More<Kind extends Row["kind"]> = Partial<Omit<Extract<Row, { kind: Kind }>, "kind" | "name" | "text">>;

export const onOff = (name: string, text: string, more: More<"switch"> = {}): Row => ({
  kind: "switch",
  on: "1",
  off: "0",
  name,
  text,
  ...more,
});
export const choice = (
  name: string,
  text: string,
  choices: readonly string[] | Extract<Row, { kind: "choice" }>["choices"],
  more: More<"choice"> = {},
): Row => ({
  kind: "choice",
  name,
  text,
  choices: choices.map((one, at) => (typeof one === "string" ? [String(at), one] : one)),
  ...more,
});
export const number = (name: string, text: string, min: number, max: number, more: More<"number"> = {}): Row => ({
  kind: "number",
  name,
  text,
  min,
  max,
  ...more,
});
export const words = (name: string, text: string, more: More<"text"> = {}): Row => ({
  kind: "text",
  name,
  text,
  ...more,
});
export const time = (name: string, text: string, more: More<"time"> = {}): Row => ({
  kind: "time",
  name,
  text,
  ...more,
});
export const def = (name: string, text: string, category: Def["Category"], more: More<"def"> = {}): Row => ({
  kind: "def",
  name,
  text,
  category,
  ...more,
});
export const codes = (name: string, text: string, more: More<"codes"> = {}): Row => ({
  kind: "codes",
  name,
  text,
  ...more,
});
export const way = (text: string, to: string, more: Partial<Way> = {}): Way => ({ kind: "way", text, to, ...more });

export const adds = ({ ItemValue }: Def) => ItemValue === "+";
export const subtracts = ({ ItemValue }: Def) => ItemValue === "-";

/* What is stored, and what stands in the field */

export const isOn = (row: Extract<Row, { kind: "switch" }>, value: string): boolean =>
  // A third value, as of an old version, is what it isn't: neither on nor off as it is written today.
  value === row.on ||
  // The program writes this day with a time behind it, or without.
  (row.on.length === 10 && value.startsWith(row.on)) ||
  (value !== row.off && (row.without ?? row.off) === row.on);

/** As it is typed. What can't be read stays as it is, and is at fault. */
export function shownOf(row: Extract<Row, { kind: "number" }>, value: string): string {
  if (row.blank !== undefined && (value === row.blank || value.trim() === "")) return "";
  const read = Number(value);
  return value.trim() && Number.isFinite(read) ? String(read + (row.add ?? 0)) : value;
}

export function storedOf(row: Extract<Row, { kind: "number" }>, typed: string): string {
  const text = typed.trim();
  if (!text && row.blank !== undefined) return row.blank;
  const pattern = row.decimals ? /^-?\d+(\.\d+)?$|^-?\.\d+$/ : /^-?\d+$/;
  return pattern.test(text) ? String(Number(text) - (row.add ?? 0)) : typed;
}

/** Ten digits; a 1 before them doesn't count. Anything else stays as it was typed, and is a fault. */
export const phoneStored = (typed: string): string => {
  const digits = typed.replace(/\D/g, "").replace(/^1+/, "");
  return digits.length === 10 ? digits : typed.trim() === "" ? "" : typed;
};
export const phoneShown = (stored: string): string => stored.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1)$2-$3");

/** Two are the same when they mean the same: another day before a time of the day changes nothing. */
export function isSame(row: Row, one: string, other: string): boolean {
  if (one === other) return true;
  if (row.kind === "switch") return isOn(row, one) === isOn(row, other);
  if (row.kind === "number") return shownOf(row, one) === shownOf(row, other);
  if (row.kind === "time") return timeFrom(one.replace(" ", "T")) === timeFrom(other.replace(" ", "T"));
  if (row.kind === "choice") return one.trim() !== "" && other.trim() !== "" && Number(one) === Number(other);
  if (row.kind === "def" || row.kind === "provider" || row.kind === "record" || row.kind === "group")
    return Number(one) === Number(other);
  return false;
}

export const minutesOf = (value: string): number | null => timeFrom(value.replace(" ", "T"));
export const timeValue = (row: Extract<Row, { kind: "time" }>, minutes: number | null, today: string): string =>
  minutes === null ? "" : row.isPlain ? timeTo(minutes) : `${row.day ?? today} ${timeTo(minutes)}`;

export const marksIn = (row: Extract<Row, { kind: "marks" }>, value: string): readonly string[] => {
  const words = value.split(",").map((one) => one.trim());
  return row.choices.map(([one]) => one).filter((one) => words.includes(one));
};

const invalid = "Please fix data entry errors first.";

function kindFault(row: Row, value: string, see: See): string | null {
  switch (row.kind) {
    case "number": {
      if (row.blank !== undefined && value === row.blank) return null;
      const shown = Number(shownOf(row, value));
      const isRead = value.trim() !== "" && Number.isFinite(shown) && (row.decimals || Number.isInteger(shown));
      if (isRead && shown >= row.min && shown <= row.max) return null;
      const range = row.max >= 1_000_000_000 ? `${row.min} or more` : `${row.min} to ${row.max}`;
      return `It must be a number, ${range}${row.blank === undefined ? "" : ", or blank"}.`;
    }
    case "phone":
      return value === "" || /^\d{10}$/.test(value) ? null : "It must contain exactly ten digits.";
    case "time":
      return row.mayBeBlank || minutesOf(value) !== null ? null : "It must be a valid time.";
    case "codes": {
      if (row.anyCode || row.byNumber) return null;
      const missing = value.split(",").filter((one) => one && !see.isCode(one));
      return missing.length > 0 ? `There is no procedure code ${missing.join(", ")}.` : null;
    }
    case "span":
      return !value || /^(\d{1,3}\.)?([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)
        ? null
        : "Popups Disable Timespan is invalid.";
    case "scale": {
      const [scale = "", decimals = ""] = value.split(" ");
      const isGood =
        /^-?\d+(\.\d+)?$/.test(scale) &&
        Math.abs(Number(scale)) <= 100_000_000 &&
        /^\d+$/.test(decimals) &&
        Number(decimals) <= 20;
      return !value || isGood ? null : invalid;
    }
    case "camera":
      return value === "MountDef:" ? "Pick the photo mount layout the Camera button opens." : null;
    default:
      return null;
  }
}

export const faultOf = (row: Row, value: string, see: See): string | null =>
  row.fault?.(value, see) ?? kindFault(row, value, see);

/** How a setting is now, from the lists of the practice; nothing when it was never saved. */
export function storedIn(
  { Prefs, ForkSettings }: { Prefs: readonly ListRows["Prefs"][]; ForkSettings: readonly ListRows["ForkSettings"][] },
  name: string,
  isOwn = false,
): string | null {
  if (isOwn) return ForkSettings.find(({ SettingKey }) => SettingKey === name)?.SettingValue ?? null;
  return Prefs.some(({ PrefName }) => PrefName === name) ? prefOf(Prefs, name) : null;
}
