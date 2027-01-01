// SPDX-License-Identifier: AGPL-3.0-or-later
// The claims that wait to be sent: what each row says, which of them are shown, and which of them go with Send.
import type { Schemas } from "../../../api/types";
import { named } from "../../../app/recordNames";
import { type Day, shortDate } from "../../../ui/dates";
import { type Moment, momentOf, momentShort, momentText } from "../moments";

export type Claim = Schemas["ClaimToSend"];
export type Check = Schemas["ClaimValidation"];

/** What the checks found, and the version of the claim that they looked at. */
export interface Checked {
  stamp: string | null;
  check: Check;
}
export type Checks = ReadonlyMap<number, Checked>;

/** The findings for the claims that were asked about, kept beside those of the others. */
export function takeChecks(before: Checks, claims: readonly Claim[], found: readonly Check[]): Checks {
  const stamps = new Map(claims.map(({ ClaimNum, SecDateTEdit }) => [ClaimNum, SecDateTEdit]));
  const next = new Map(before);
  for (const check of found)
    if (stamps.has(check.ClaimNum)) next.set(check.ClaimNum, { stamp: stamps.get(check.ClaimNum) ?? null, check });
  return next;
}

/** Nothing for a claim that was not checked, or changed since. */
export function checkOf({ ClaimNum, SecDateTEdit }: Claim, checks: Checks): Check | undefined {
  const checked = checks.get(ClaimNum);
  return checked?.stamp === SecDateTEdit ? checked.check : undefined;
}

export const isPaper = ({ CanSendElect }: Claim): boolean => !CanSendElect;

/** It is on its way, or nobody knows whether it went. It is neither sent nor printed until that is settled. */
export const isOpen = ({ LegacySend }: Claim): boolean =>
  LegacySend?.State === "Sending" || LegacySend?.State === "Unknown";

export type RowState = "open" | "paper" | "unchecked" | "missing" | "warning" | "ready";

export interface RowFacts {
  state: RowState;
  /** What stands under "Warnings, Missing Info": each a sentence or a word of its own. */
  missing: readonly string[];
  warnings: readonly string[];
  /** In place of both, for a claim that is open. */
  text: string;
}

const say = (texts: readonly string[], { References }: Pick<Check, "References">): string[] =>
  texts.filter((text) => text.trim() !== "").map((text) => named(text, References));

/** What keeps a claim from being sent. A claim that can't go always says something. */
export function missingOf(check: Check): string[] {
  if (check.CanSend) return [];
  const missing = say(check.MissingData, check);
  if (missing.length > 0) return missing;
  const incomplete = check.AttachmentsIncompleteProcNums?.length ?? 0;
  if (incomplete > 0)
    return [
      `Attachments not completed by the provider: ${incomplete} ${incomplete === 1 ? "procedure" : "procedures"}`,
    ];
  return ["This claim can't be sent."];
}

export interface Clock {
  today: Day;
  zoned?: (at: number) => Moment;
}

function openText({ LegacySend }: Claim, { today, zoned }: Clock): string {
  if (!LegacySend) return "";
  const begun = momentOf(LegacySend.DateTimeBegun, zoned);
  if (LegacySend.State === "Unknown")
    return `May have been sent (${momentText(begun)}). Settle it before sending again.`;
  const by = LegacySend.UserName ? ` by ${LegacySend.UserName}` : "";
  const on = LegacySend.ComputerName ? ` on ${LegacySend.ComputerName}` : "";
  return `Being sent since ${momentShort(begun, today)}${by}${on}`;
}

const inDoubt = ({ UnconfirmedSend }: Claim, { zoned }: Clock): string[] =>
  UnconfirmedSend === null
    ? []
    : [
        `May have been sent ${momentText(momentOf(UnconfirmedSend, zoned))}. Ask the clearinghouse before sending again even if it is not listed there.`,
      ];

export function factsOf(claim: Claim, checks: Checks, clock: Clock): RowFacts {
  if (isOpen(claim)) return { state: "open", missing: [], warnings: [], text: openText(claim, clock) };
  const doubt = inDoubt(claim, clock);
  const check = checkOf(claim, checks);
  const missing = check ? missingOf(check) : [];
  const warnings = [...doubt, ...(check ? say(check.Warnings, check) : [])];
  if (isPaper(claim)) return { state: "paper", missing: [], warnings: doubt, text: "" };
  const state = !check ? "unchecked" : missing.length > 0 ? "missing" : warnings.length > 0 ? "warning" : "ready";
  return { state, missing, warnings, text: state === "unchecked" ? "Checked when it is sent" : "" };
}

/** The line in the row. The panel has each finding by itself. */
export function factsText({ state, missing, warnings, text }: RowFacts): string {
  if (state === "ready") return "Ready";
  const parts = [
    ...(missing.length > 0 ? [`Missing: ${missing.join(", ")}`] : []),
    ...(warnings.length > 0 ? [`Warning: ${warnings.join(", ")}`] : []),
    ...(text && [text]),
  ];
  return parts.join(" ") || "Ready";
}

const medTypes: Readonly<Record<string, string>> = { Dental: "Dent", Medical: "Med", Institutional: "Inst" };
export const medTypeText = (type: string): string => medTypes[type] ?? type;

const ordinals = ["", "Pri", "Sec", "Ter"];
/** The coverage's place among the patient's. Nothing when it is none of them any more. */
export const ordinalText = (ordinal: number): string => ordinals[ordinal] ?? (ordinal > 0 ? `${ordinal}th` : "");

export interface Names {
  provider: (number: number | null) => string;
  clinic: (number: number | null) => string;
  clearinghouse: (number: number | null) => string;
}

export interface Filter {
  /** Nothing chosen: all that the person may see. */
  clinics?: readonly number[] | undefined;
  tracking?: number | undefined;
  carrier?: string | undefined;
  provider?: string | undefined;
  procedure?: string | undefined;
}

const has = (text: string, part: string | undefined): boolean =>
  !part?.trim() || text.toLowerCase().includes(part.trim().toLowerCase());

export function shownOf(claims: readonly Claim[], filter: Filter, names: Names): Claim[] {
  const { clinics, tracking, carrier, provider, procedure } = filter;
  return claims.filter(
    (claim) =>
      (!clinics || clinics.length === 0 || clinics.includes(claim.ClinicNum ?? 0)) &&
      (!tracking || claim.CustomTracking === tracking) &&
      has(claim.CarrierName, carrier) &&
      has(names.provider(claim.ProvTreat), provider) &&
      has(claim.ProcCodes.join(", "), procedure),
  );
}

/** How many claims wait in each clinic, for the list of clinics. The tracking status counts, the other filters don't. */
export function countByClinic(claims: readonly Claim[], tracking?: number): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const { ClinicNum, CustomTracking } of claims) {
    if (tracking && CustomTracking !== tracking) continue;
    counts.set(ClinicNum ?? 0, (counts.get(ClinicNum ?? 0) ?? 0) + 1);
  }
  return counts;
}

/** Next Unsent: the next clinic with claims after the last one chosen, else the first one before. Nothing when there is no other. */
export function nextUnsent(
  clinics: readonly number[],
  chosen: readonly number[],
  counts: ReadonlyMap<number, number>,
): number | undefined {
  const last = Math.max(-1, ...chosen.map((one) => clinics.indexOf(one)));
  const others = clinics.filter((one) => one !== 0 && !chosen.includes(one) && (counts.get(one) ?? 0) > 0);
  return others.find((one) => clinics.indexOf(one) > last) ?? others[0];
}

export interface Counts {
  /** Would go or print now. */
  ready: number;
  paper: number;
  missing: number;
  warning: number;
  unchecked: number;
  open: number;
}
export function countStates(claims: readonly Claim[], checks: Checks, clock: Clock): Counts {
  const counts: Counts = { ready: 0, paper: 0, missing: 0, warning: 0, unchecked: 0, open: 0 };
  for (const claim of claims) {
    const { state } = factsOf(claim, checks, clock);
    counts[state]++;
    if (state === "paper") counts.ready++;
  }
  return counts;
}

/** A claim as a list or a question names it. */
export const claimName = ({ PatName, DateService, CarrierName }: Claim): string =>
  [PatName, shortDate(DateService), CarrierName.trim()].filter(Boolean).join(", ");

/**
 * The claims of a print or a send. Marked ones are those, without what is open. When none is marked: of the claims shown the electronic ones
 * for a send, those on paper for a print.
 */
export interface Chosen {
  claims: readonly Claim[];
  /** Marked, but not to be touched now. The person is told of each; the others stay marked. */
  stopped: readonly Claim[];
  /** None was marked, so the person is asked before all of them go. */
  isAll: boolean;
}
export function chosenOf(shown: readonly Claim[], marked: ReadonlySet<number>, doing: "send" | "print"): Chosen {
  const picked = shown.filter(({ ClaimNum }) => marked.has(ClaimNum));
  if (picked.length > 0)
    return { claims: picked.filter((one) => !isOpen(one)), stopped: picked.filter(isOpen), isAll: false };
  const fits = (claim: Claim) => isPaper(claim) === (doing === "print") && !isOpen(claim);
  return { claims: shown.filter(fits), stopped: [], isAll: true };
}

/** How many Send says it sends: without those that are known to miss something. */
export const countToSend = (chosen: Chosen, checks: Checks): number =>
  chosen.claims.filter((claim) => !isPaper(claim) && checkOf(claim, checks)?.CanSend !== false).length;
