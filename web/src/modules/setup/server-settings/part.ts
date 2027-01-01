// SPDX-License-Identifier: AGPL-3.0-or-later
// The settings that the server itself keeps for a part of the program: its catalog says what each is, so a new one needs no new page
// (ApiSettingsEditor of the Windows app). What is typed is kept as it is typed until it is right.
import type { Schemas } from "../../../api/types";

export type Entry = Schemas["SystemSetting"];
/** As it is typed or chosen: words for numbers, durations and texts; lists for lists. */
export type Typed = string | boolean | number | null | readonly string[] | readonly number[];

export const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const known = new Set<string>([
  "Integer",
  "Boolean",
  "Duration",
  "Text",
  "TextList",
  "Choice",
  "Weekdays",
  "Reference",
  "ReferenceList",
]);
const kinds = new Set<string>([
  "User",
  "Provider",
  "Clinic",
  "Operatory",
  "AppointmentType",
  "TaskList",
  "Definition",
  "Carrier",
  "EFormDef",
  "DiseaseDef",
]);

/** What can be changed here; of what came later the page shows what it is. */
export const canSet = ({ Kind, Type, ReferenceKind }: Entry): boolean =>
  Kind === "Setting" && known.has(Type) && (!Type.startsWith("Reference") || kinds.has(ReferenceKind ?? ""));

/** Under their headings, in the server's order. Its own fixed values are for those who look after the server. */
export function groupsOf(entries: readonly Entry[]): readonly { title: string; entries: readonly Entry[] }[] {
  const shown = entries.filter(({ Kind }) => Kind !== "Constant");
  return [...new Set(shown.map(({ Group }) => Group))].map((title) => ({
    title,
    entries: shown.filter(({ Group }) => Group === title).toSorted((one, other) => one.Order - other.Order),
  }));
}

/** What is stored: of a setting among the values of its part, of another beside it. */
export const storedOf = (entry: Entry, values: Readonly<Record<string, unknown>>): unknown =>
  (entry.Kind === "Setting" ? (values[entry.Key] ?? entry.Default) : entry.Value) ?? null;

const isTyped = ({ Type }: Entry): boolean => Type === "Integer" || Type === "Duration" || Type === "Text";
export const typedOf = (entry: Entry, stored: unknown): Typed =>
  isTyped(entry) ? (stored === null ? "" : String(stored)) : (stored as Typed);

/** "1:30" as "01:30:00" */
function durationIn(text: string): string | undefined {
  const [, hours = "", minutes, seconds = "00"] = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d))?$/.exec(text) ?? [];
  return minutes === undefined ? undefined : `${hours.padStart(2, "0")}:${minutes}:${seconds}`;
}

/** What is sent for it, or what is wrong. */
export function read(entry: Entry, typed: Typed): { value: unknown } | { fault: string } {
  const { Type, IsNullable, Minimum, Maximum, MaxLength, MaxItems, Unit } = entry;
  const unit = Unit ? ` ${Unit}` : "";
  if (isTyped(entry)) {
    const text = String(typed ?? "").trim();
    if (!text) return IsNullable ? { value: null } : Type === "Text" ? { value: "" } : { fault: "It can't be blank." };
    if (Type === "Text")
      return MaxLength && text.length > MaxLength ? { fault: `At most ${MaxLength} characters.` } : { value: text };
    if (Type === "Duration") {
      const value = durationIn(text);
      return value ? { value } : { fault: "Hours, minutes and seconds, such as 01:30:00." };
    }
    if (!/^-?\d{1,12}$/.test(text)) return { fault: "A whole number is needed." };
    const value = Number(text);
    if (Minimum != null && value < Minimum) return { fault: `At least ${Minimum}${unit}.` };
    if (Maximum != null && value > Maximum) return { fault: `At most ${Maximum}${unit}.` };
    return { value };
  }
  if (Array.isArray(typed)) {
    if (Type === "TextList") {
      const all = (typed as readonly string[]).map((one) => one.trim()).filter(Boolean);
      const long = MaxLength ? all.find((one) => one.length > MaxLength) : undefined;
      if (long) return { fault: `"${long.slice(0, 20)}..." has more than ${MaxLength} characters.` };
      if (new Set(all.map((one) => one.toLowerCase())).size < all.length)
        return { fault: "One of them is there twice." };
      if (MaxItems && all.length > MaxItems) return { fault: `At most ${MaxItems}.` };
      return { value: all };
    }
    return MaxItems && typed.length > MaxItems ? { fault: `At most ${MaxItems}.` } : { value: typed };
  }
  if ((Type === "Choice" || Type === "Reference") && typed === null && !IsNullable) return { fault: "Choose one." };
  return { value: typed };
}

export const isSame = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one ?? null) === JSON.stringify(other ?? null);

/** What is there, in words: for "Was", and for what can't be changed here. `nameOf`: a record by its number. */
export function wordsOf(entry: Entry, stored: unknown, nameOf: (entry: Entry, number: number) => string): string {
  const { Type, Choices, Unit } = entry;
  if (stored === null || stored === undefined || stored === "") return "none";
  if (Type === "Boolean") return stored === true ? "on" : "off";
  if (Type === "Choice") return Choices?.find(({ Value }) => Value === stored)?.Label ?? String(stored);
  if (Type === "Integer") return [Number(stored).toLocaleString("en-US"), Unit].filter(Boolean).join(" ");
  if (Type === "Reference") return nameOf(entry, Number(stored));
  if (!Array.isArray(stored)) return typeof stored === "object" ? JSON.stringify(stored).slice(0, 500) : String(stored);
  if (stored.length === 0) return "none";
  return stored
    .map((one: unknown) =>
      Type === "ReferenceList"
        ? nameOf(entry, Number(one))
        : typeof one === "object" && one !== null && "Name" in one
          ? String(one.Name)
          : String(one),
    )
    .join(", ");
}

/** The server's faults by the key of their setting: `<key>[2].Name` belongs to `<key>`. */
export function faultsOf(errors: readonly { field?: string; message?: string }[], keys: readonly string[]) {
  const faults: Record<string, string> = {};
  for (const { field = "", message = "" } of errors) {
    const key = field.replace(/^Values\.(?=[A-Z])/, "").replace(/\[\d+\].*$/, "");
    if (keys.includes(key))
      faults[key] = [faults[key], message || "The server doesn't take it."].filter(Boolean).join(" ");
  }
  return faults;
}
