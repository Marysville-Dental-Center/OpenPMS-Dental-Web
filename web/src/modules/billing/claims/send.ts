// SPDX-License-Identifier: AGPL-3.0-or-later
// Sending the claims that were chosen: what was found before, what goes together, and what is known afterwards.
import { ApiError } from "../../../api/client";
import { named } from "../../../app/recordNames";
import { isInDoubt } from "../../../app/saving";
import { namedOfProblem } from "../named";
import { type Check, type Checks, type Claim, checkOf, claimName, isPaper, missingOf } from "./waiting";

/** One thing that the checks found, as the panel "Problems found before sending" shows it. */
export interface Problem {
  severity: "Error" | "Warning";
  text: string;
  place?: string | undefined;
  howToFix?: string | undefined;
  /** A rule of the connection, such as the clearinghouse's own, and none of the claim's format. */
  isConnection: boolean;
}

export function problemsOf(check: Check): Problem[] {
  const say = (text: string) => named(text, check.References);
  const found = (check.Findings ?? []).filter(({ Text }) => Text.trim() !== "");
  const problems: Problem[] = found.map(({ Kind, IsWarning, Text, Message, Place, HowToFix }) => ({
    severity: IsWarning ? "Warning" : "Error",
    text: say(Message || Text),
    isConnection: Kind === "Connection",
    ...(Place && { place: say(Place) }),
    ...(HowToFix && { howToFix: say(HowToFix) }),
  }));
  // What keeps the claim back without being a finding, and a server that doesn't name its findings yet.
  const isSaid = (severity: Problem["severity"]) => problems.some((one) => one.severity === severity);
  if (!isSaid("Error"))
    problems.unshift(...missingOf(check).map((text): Problem => ({ severity: "Error", text, isConnection: false })));
  if (!check.Findings)
    problems.push(
      ...check.Warnings.filter((text) => text.trim() !== "").map(
        (text): Problem => ({ severity: "Warning", text: say(text), isConnection: false }),
      ),
    );
  return problems;
}

export interface Shown extends Problem {
  /** It was there before the claim was checked again, and is gone now. */
  isResolved: boolean;
}

/** After another check what was corrected stays on the screen and says so, below what is left. */
export function afterRecheck(before: readonly Shown[], now: readonly Problem[]): Shown[] {
  const same = (a: Problem, b: Problem) => a.severity === b.severity && a.text === b.text && a.place === b.place;
  return [
    ...now.map((one) => ({ ...one, isResolved: false })),
    ...before.filter((old) => !now.some((one) => same(one, old))).map((one) => ({ ...one, isResolved: true })),
  ];
}

/** The claims of a send after they were checked. */
export interface Sorted {
  /** Nothing keeps them, and nothing is asked. */
  good: readonly Claim[];
  /** The connection warns of something: they go when the person says so. */
  warned: readonly Claim[];
  /** They stay in the list until they are corrected. */
  kept: readonly Claim[];
}
export function sortChecked(claims: readonly Claim[], checks: Checks): Sorted {
  const good: Claim[] = [];
  const warned: Claim[] = [];
  const kept: Claim[] = [];
  for (const claim of claims) {
    const check = checkOf(claim, checks);
    if (!check?.CanSend || isPaper(claim)) kept.push(claim);
    else if (problemsOf(check).some((one) => one.isConnection)) warned.push(claim);
    else good.push(claim);
  }
  return { good, warned, kept };
}

/** Only then the panel opens; else the claims go at once. */
export const hasProblems = ({ warned, kept }: Sorted): boolean => warned.length + kept.length > 0;

/** "5 claims checked. 3 can go, 1 has an error, 1 has a warning." */
export function sortedText({ good, warned, kept }: Sorted): string {
  const count = (number: number, what: string) => `${number} ${number === 1 ? "has" : "have"} ${what}`;
  const all = good.length + warned.length + kept.length;
  const parts = [
    `${good.length} can go`,
    ...(kept.length > 0 ? [count(kept.length, kept.length === 1 ? "an error" : "errors")] : []),
    ...(warned.length > 0 ? [count(warned.length, warned.length === 1 ? "a warning" : "warnings")] : []),
  ];
  return `${all} ${all === 1 ? "claim" : "claims"} checked. ${parts.join(", ")}.`;
}

/** Which buttons the panel has, by what was found. */
export interface SendButtons {
  /** All that may go. */
  all?: { label: string; claims: readonly Claim[] };
  /** Those without a warning. */
  good?: { label: string; claims: readonly Claim[] };
}
export function sendButtons({ good, warned }: Sorted): SendButtons {
  const all = [...good, ...warned];
  if (all.length === 0) return {};
  const claims = (count: number) => `${count} ${count === 1 ? "claim" : "claims"}`;
  if (warned.length === 0) return { all: { label: `Send ${claims(all.length)}`, claims: all } };
  const warnings = warned.length === 1 ? "with the warning" : "with the warnings";
  return {
    all: { label: good.length === 0 ? "Send anyway" : `Send ${all.length}, ${warnings}`, claims: all },
    ...(good.length > 0 && { good: { label: `Send only the ${good.length}`, claims: good } }),
  };
}

/** One batch is of one clinic, one clearinghouse and one kind of claim, in the order of the list. */
export function batchesOf(claims: readonly Claim[], { hasClinics }: { hasClinics: boolean }): Claim[][] {
  const batches = new Map<string, Claim[]>();
  for (const claim of claims) {
    const key = [hasClinics ? (claim.ClinicNum ?? 0) : "", claim.ClearinghouseNum ?? 0, claim.MedType].join("|");
    const batch = batches.get(key);
    if (batch) batch.push(claim);
    else batches.set(key, [claim]);
  }
  return [...batches.values()];
}

/** What became of a batch that the API did not take. */
export interface Refused {
  /** These no longer wait: they leave the marks. The others stay marked for the next click. */
  off: readonly number[];
  /** Nobody knows whether it went. */
  isUnknown: boolean;
  /** Something is missing: the claims are checked again, and the panel shows what. */
  isToCheck: boolean;
  text: string;
}

const goneCodes = new Set(["claim_received", "already_sent", "claim_not_waiting", "sent_meanwhile"]);

/** In the words of the API, except where the answer itself was lost. */
export function refusedOf(error: unknown, claims: readonly Claim[]): Refused {
  const isOne = claims.length === 1;
  const nums = claims.map(({ ClaimNum }) => ClaimNum);
  const result = { off: [], isUnknown: false, isToCheck: false };
  if (isInDoubt(error) || !(error instanceof ApiError))
    return {
      ...result,
      isUnknown: true,
      text: `It is not known whether ${isOne ? "this claim was" : "these claims were"} sent. Do not send again yet. Wait a few minutes, then look at the list and at the history.`,
    };
  const { code, problem } = error;
  if (code === "acknowledgement_unavailable")
    return {
      ...result,
      off: nums,
      text: `${isOne ? "The claim was" : "The claims were"} sent, but the clearinghouse's answer can't be read now. Do not send again.`,
    };
  const named = (problem.references ?? []).flatMap(({ kind, num }) => (kind === "Claim" ? [num] : []));
  const off = goneCodes.has(code) ? nums.filter((num) => named.includes(num)) : [];
  const words = [namedOfProblem(problem) || `${problem.title}.`, ...(isOne ? [] : ["Nothing was sent."])];
  if (off.length > 0 && off.length < claims.length) words.push("The other claims are still marked.");
  return { ...result, off, isToCheck: code === "claims_invalid", text: words.join(" ") };
}

/** What the page says when all is done. */
export function sentText(sent: number, kept: number): string {
  const claims = `${sent} ${sent === 1 ? "claim" : "claims"} sent.`;
  return kept > 0 ? `${claims} ${kept} ${kept === 1 ? "stays" : "stay"} in the list.` : claims;
}

/** Of claims on one line each, at most fifteen, for a question that names them. */
export function namesOf(claims: readonly Claim[], most = 15): string[] {
  const lines = claims.slice(0, most).map(claimName);
  return claims.length > most ? [...lines, `and ${claims.length - most} more`] : lines;
}
