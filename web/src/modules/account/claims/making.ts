// SPDX-License-Identifier: AGPL-3.0-or-later
// The steps after New Claim: each new claim opens, then the question about Unearned, and only then the claims of the other plans. What one
// cancels is taken back and nothing more is made of it. It knows no page: it says what comes next.
import type { Operations, Schemas } from "../../../api/types";
import { cents } from "../words";
import type { ClaimKind, Coverages } from "./new-claim";

type Body = Operations["createClaimsFromProcedures"]["Body"];
type Made = Operations["createClaimsFromProcedures"]["Answer"];

export interface Making {
  /** What was sent for the first claims. */
  first: Body;
  /** New claims that nobody has looked at yet, in the order in which they were made. */
  waiting: readonly number[];
  /** The first one that was saved: the others follow it. */
  lead: number | null;
  /** Unearned was asked about, or there is nothing to ask. */
  isUnearnedDone: boolean;
  /** There are plans whose claims are made after the first. */
  hasOthers: boolean;
  /** What the family had paid ahead when the claim was made. */
  unearned?: number;
}

export type Next =
  | { do: "open"; ClaimNum: number }
  | { do: "unearned"; ClaimNum: number }
  | { do: "others"; body: Body }
  | { do: "nothing" };

const numbersOf = (claims: readonly Pick<Schemas["Claim"], "ClaimNum">[]): readonly number[] =>
  claims.flatMap(({ ClaimNum }) => ClaimNum ?? []);

/** Only New Claim goes on to the other plans, and not in Canada. */
export const begin = (
  kind: ClaimKind,
  first: Body,
  made: Made,
  { dental }: Coverages,
  { isCanada }: { isCanada: boolean },
): Making => ({
  first,
  waiting: numbersOf(made.Claims),
  lead: null,
  isUnearnedDone: false,
  hasOthers: kind === "New" && !isCanada && dental.length > 1,
});

export function next({ first, waiting: [ClaimNum], lead, isUnearnedDone, hasOthers }: Making): Next {
  if (ClaimNum !== undefined) return { do: "open", ClaimNum };
  if (lead === null) return { do: "nothing" };
  if (!isUnearnedDone) return { do: "unearned", ClaimNum: lead };
  if (!hasOthers) return { do: "nothing" };
  const { PickMedicalClaim: _, ...rest } = first;
  return { do: "others", body: { ...rest, Step: "Others", LeadClaimNum: lead } };
}

/** The page of a new claim was left: saved, or canceled and so taken back. */
export const closed = (making: Making, ClaimNum: number, { isSaved }: { isSaved: boolean }): Making => ({
  ...making,
  waiting: making.waiting.filter((one) => one !== ClaimNum),
  lead: making.lead ?? (isSaved ? ClaimNum : null),
});

/** Also when one decided against it. */
export const unearnedDone = (making: Making): Making => ({ ...making, isUnearnedDone: true });
/** The claims of the other plans don't open: they wait for the first. */
export const othersDone = (making: Making): Making => ({ ...making, hasOthers: false });

/** Whether there is something to ask about Unearned: money that waits, and a part of the claim that the patient owes. */
export const asksUnearned = (isOn: boolean, unearned: number | undefined, patientPortion: number): boolean =>
  isOn && cents(unearned) > 0 && cents(patientPortion) > 0;

/** What the API says along with the claims: an error that stopped the later ones first. */
export function messagesOf(made: Made): readonly { kind: "danger" | "info"; text: string }[] {
  const error = made.ErrorText ? [made.ErrorTitle, made.ErrorText].filter(Boolean).join(": ") : "";
  return [
    ...(error ? [{ kind: "danger", text: error } as const] : []),
    ...(made.Messages ?? []).map((text) => ({ kind: "info", text }) as const),
  ];
}
