// SPDX-License-Identifier: AGPL-3.0-or-later
// Whom and what an item is about, by name: the API gives an item its numbers, and names records in an answer of its own.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import type { RunItem } from "./words";

type Reference = Schemas["RecordReference"];
type Key = Pick<Reference, "Kind" | "Num">;

/** What an item names, the most telling first. */
export const recordsOf = ({ ClaimNum, AptNum, PatNum }: RunItem): readonly Key[] => [
  ...(ClaimNum ? [{ Kind: "Claim" as const, Num: ClaimNum }] : []),
  ...(AptNum ? [{ Kind: "Appointment" as const, Num: AptNum }] : []),
  ...(PatNum ? [{ Kind: "Patient" as const, Num: PatNum }] : []),
];

const nameOf = ({ Kind, Num }: Key): string => `${Kind} ${Num}`;
export type Names = ReadonlyMap<string, Reference>;

/** So many the server names at a time. */
const most = 500;

export function useNames(items: readonly RunItem[]): Names {
  const asked = useMemo(() => {
    const all = new Map(items.flatMap(recordsOf).map((one) => [nameOf(one), one]));
    return [...all.values()].slice(0, most);
  }, [items]);
  const answer = useApi(
    "getRecordNames",
    { Body: { Records: asked } },
    { isOn: asked.length > 0, keepsLast: true, old: { types: [] } },
  );
  const found = answer.data?.data.References;
  return useMemo(() => new Map((found ?? []).map((one) => [nameOf(one), one])), [found]);
}

const shown = (one: Reference | undefined): string => (one?.Withheld ? "" : (one?.Name ?? ""));

export const patientOf = (item: RunItem, names: Names): string =>
  item.PatNum ? shown(names.get(`Patient ${item.PatNum}`)) || `#${item.PatNum}` : "";

/** The claim or the appointment, without the patient's name again. */
export function aboutOf(item: RunItem, names: Names): string {
  for (const key of recordsOf(item).filter(({ Kind }) => Kind !== "Patient")) {
    const one = names.get(nameOf(key));
    if (one && !one.Withheld) return one.Subject ?? one.Short ?? one.Name ?? "";
  }
  return "";
}

/** A text with its records by name: "claim 1234" as "the claim of Sample, Alex". */
export function named(text: string | null | undefined, references: readonly Reference[] = []): string {
  let words = text ?? "";
  for (const { Text, Short, Name, Withheld } of references) {
    const name = Short ?? Name;
    if (!Text || !name || Withheld) continue;
    // Whole words only: "claim 12" isn't the beginning of "claim 123".
    const exact = Text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    words = words.replace(new RegExp(`(?<![\\w])${exact}(?![\\w])`, "g"), () => name);
  }
  return words;
}
