// SPDX-License-Identifier: AGPL-3.0-or-later
// Attachments for the Claim: what the payers want for a procedure, and what is chosen for it. After ProcedureAttachmentsLogic.cs and
// ProcedureAttachmentsRows.cs. Procedures of one tooth, day and provider that wait for him have one choice together, and can be parted.
import type { Schemas } from "../../../api/types";
import { longestNarrative } from "../../../app/Narrative";

export type Kept = Schemas["ProcedureAttachments"];
export type Facts = Pick<Schemas["Procedure"], "ProcNum" | "ProcDate" | "ToothNum" | "ToothRange" | "Surf" | "CodeNum">;
export interface Choice {
  DocNums: readonly number[];
  Narrative: string;
}
export interface Entry extends Choice {
  ProcNum: number;
  /** Null when one may not read the procedure itself. */
  facts: Facts | null;
  /** What the API keeps, and its version. */
  kept: Kept;
  etag: string | null;
  /** What stood there when it opened: the pictures that the API suggests, while nothing is chosen. */
  begun: Choice;
}

export const isWaiting = ({ kept: { State } }: Pick<Entry, "kept">): boolean => State === "Needed" || State === "Draft";

/** The Windows app's own line breaks, as the narrative is read there too. */
const withBreaks = (text: string): string => text.replace(/\r\n|\r|\n/g, "\r\n");
/** As much of it as the API takes. */
export function fitting(text: string): string {
  let fits = text;
  while (withBreaks(fits).length > longestNarrative) fits = fits.slice(0, longestNarrative - withBreaks(fits).length);
  return fits;
}
const narrativeOf = (text: string | null | undefined): string => (text ?? "").replace(/\r\n|\r/g, "\n").trim();

export const isSame = (one: Choice, other: Choice): boolean => {
  const own = new Set(one.DocNums);
  return (
    own.size === new Set(other.DocNums).size &&
    other.DocNums.every((number) => own.has(number)) &&
    narrativeOf(one.Narrative) === narrativeOf(other.Narrative)
  );
};
const keptChoice = ({ DocNums, Narrative }: Kept): Choice => ({ DocNums, Narrative: narrativeOf(Narrative) });

/** It differs from what the API keeps, and goes with a save. The suggested pictures do, until somebody has saved them. */
export const isChanged = (entry: Entry): boolean => !isSame(entry, keptChoice(entry.kept));
/** Somebody has changed it here, so nobody leaves it without a question. */
export const isEdited = (entry: Entry): boolean => !isSame(entry, entry.begun);
export const bodyOf = ({ DocNums, Narrative }: Choice) => ({
  DocNums: [...DocNums],
  Narrative: Narrative.trim() ? withBreaks(Narrative) : null,
});

export function entryOf(kept: Kept, etag: string | null, facts: Facts | null): Entry {
  const own = keptChoice(kept);
  const begun = kept.State === "Needed" && own.DocNums.length === 0 ? { ...own, DocNums: kept.SuggestedDocNums } : own;
  return { ProcNum: kept.ProcNum, facts, kept, etag, begun, ...begun };
}

/** After a save: what the API keeps now. What stands here stays. */
export const savedAs = (entry: Entry, kept: Kept, etag: string | null): Entry => ({
  ...entry,
  kept,
  etag,
  begun: { DocNums: entry.DocNums, Narrative: entry.Narrative },
});

// ---- Procedures that share a choice -----------------------------------------------------------------------------------------------------

/** The tooth, the teeth or the area that it was done on; "" for none. */
const placeKey = (facts: Facts | null): string =>
  (facts?.ToothNum && `tooth ${facts.ToothNum}`) ||
  (facts?.ToothRange && `teeth ${facts.ToothRange}`) ||
  (facts?.Surf && `area ${facts.Surf.trim().toUpperCase()}`) ||
  "";

/** Those of one family may share; "" for one that shares with none. */
export function familyOf(entry: Entry): string {
  const place = placeKey(entry.facts);
  return place && isWaiting(entry) ? [place, entry.facts?.ProcDate?.slice(0, 10), entry.kept.ProvNum].join("|") : "";
}

/** Those that the payers want nothing for are left out. Of one family each begins with what is suggested for any of them: a crown with its build-up. */
export function beginning(entries: readonly Entry[]): Entry[] {
  const wanted = entries.filter(({ kept }) => kept.State !== "NotNeeded");
  return wanted.map((entry) => {
    const family = familyOf(entry);
    if (!family || entry.kept.State !== "Needed") return entry;
    const others = wanted.filter((one) => familyOf(one) === family && one.kept.State === "Needed");
    const begun = { ...entry.begun, DocNums: [...new Set(others.flatMap(({ begun }) => begun.DocNums))] };
    return { ...entry, ...begun, begun };
  });
}

/** What shows as one. Those of a family that somebody has `parted`, or that differ in what is chosen or kept, stand alone. */
export function groupsOf(entries: readonly Entry[], parted: ReadonlySet<string>): Entry[][] {
  const groups: Entry[][] = [];
  for (const entry of entries) {
    const family = familyOf(entry);
    const fits = (one: Entry) =>
      familyOf(one) === family &&
      one.kept.State === entry.kept.State &&
      isChanged(one) === isChanged(entry) &&
      isSame(one, entry);
    const own =
      family && !parted.has(family) && entries.filter((one) => familyOf(one) === family).every(fits)
        ? groups.find(([one]) => one && familyOf(one) === family)
        : undefined;
    if (own) own.push(entry);
    else groups.push([entry]);
  }
  return groups;
}

// ---- Words ------------------------------------------------------------------------------------------------------------------------------

/** The report types of a claim (X12, PWK01). */
const kinds: Readonly<Record<string, string>> = {
  B4: "a referral form",
  DA: "dental models",
  DG: "a diagnostic report",
  EB: "an explanation of benefits",
  OZ: "support data",
  P6: "periodontal charts",
  RB: "radiographs",
  RR: "a radiology report",
  XP: "photographs",
  "03": "a narrative",
};
export const kindsText = (types: readonly string[]): string =>
  [...new Set(types.map((type) => kinds[type.toUpperCase()] ?? type))].join(", ");

const payerName = (ordinal: number): string =>
  ordinal === 1 ? "Primary payer" : ordinal === 2 ? "Secondary payer" : `Payer ${ordinal}`;

/** For each payer, all procedures together: "Primary payer", "radiographs, a narrative (recommended: photographs)". */
export function needsOf(group: readonly Pick<Entry, "kept">[]): (readonly [payer: string, needs: string])[] {
  const all = group.flatMap(({ kept }) => kept.Requirements);
  return [...new Set(all.map(({ Ordinal }) => Ordinal))]
    .sort((one, other) => one - other)
    .flatMap((ordinal) => {
      const own = all.filter(({ Ordinal }) => Ordinal === ordinal);
      const required = own.flatMap(({ Required }) => Required);
      const more = own.flatMap(({ Recommended = [] }) => Recommended).filter((type) => !required.includes(type));
      if (required.length + more.length === 0) return [];
      const words = [kindsText(required) || "nothing required", more.length > 0 && `(recommended: ${kindsText(more)})`];
      return [[payerName(ordinal), words.filter(Boolean).join(" ")] as const];
    });
}

const areas: Readonly<Record<string, string>> = {
  UR: "upper right quadrant",
  UL: "upper left quadrant",
  LR: "lower right quadrant",
  LL: "lower left quadrant",
  U: "upper arch",
  L: "lower arch",
};
/** "tooth 3", "teeth 2, 3, 4", "upper right quadrant". */
export function placeText(facts: Facts | null, tooth: (stored: string) => string): string {
  if (!facts) return "";
  if (facts.ToothNum) return `tooth ${tooth(facts.ToothNum)}`;
  if (facts.ToothRange)
    return `teeth ${facts.ToothRange.split(",")
      .map((one) => tooth(one.trim()))
      .join(", ")}`;
  const area = facts.Surf?.trim().toUpperCase() ?? "";
  return areas[area] ?? (/^[1-6]$/.test(area) ? `sextant ${area}` : area && `area ${area}`);
}
