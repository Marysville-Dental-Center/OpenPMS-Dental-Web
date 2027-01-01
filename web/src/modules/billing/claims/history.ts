// SPDX-License-Identifier: AGPL-3.0-or-later
// What was sent, and what came back: the view "History" of Send Claims.
import type { Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";

export type Sent = Schemas["ClaimHistoryItem"];
export type Kind = Schemas["EtransType"];

export interface Question {
  DateFrom: Day;
  DateTo: Day;
  /** None: every kind. */
  Types?: Kind[];
}

const usual: readonly Kind[] = [
  "ClaimSent",
  "ClaimPrinted",
  "Claim_Ren",
  "StatusNotify_277",
  "TextReport",
  "ERA_835",
  "Ack_Interchange",
];
const usualCanada: readonly Kind[] = [
  "ClaimPrinted",
  "Claim_CA",
  "Claim_Ren",
  "Eligibility_CA",
  "ClaimReversal_CA",
  "Predeterm_CA",
  "RequestOutstand_CA",
  "RequestSumm_CA",
  "RequestPay_CA",
  "ClaimCOB_CA",
  "Claim_Ramq",
  "TextReport",
  "ItransNcpl",
];
export const kindsOf = (isCanada: boolean): readonly Kind[] => (isCanada ? usualCanada : usual);

/** The last seven days, as the page opens. */
export const firstQuestion = (today: Day, isCanada: boolean): Question => ({
  DateFrom: addDays(today, -7),
  DateTo: today,
  Types: [...kindsOf(isCanada)],
});

/** As the program writes a kind, without the country that stands behind it. */
export const kindText = (kind: string): string => (kind.endsWith("_CA") ? kind.slice(0, -3) : kind);

export const ackText = (code: string): string =>
  ({ A: "Accepted", R: "Rejected", Recd: "Received" })[code.trim()] ?? "";

/** The newest are read first. Each older part stands before what is there already. */
export const allItems = (parts: readonly Schemas["ClaimHistory"][]): Sent[] =>
  parts.toReversed().flatMap(({ Items }) => Items);

const claimKinds = new Set<Kind>(["ClaimSent", "Claim_Ren", "ClaimPrinted"]);

/** Why these can't be undone together, or nothing. */
export function undoBlocked(items: readonly Sent[]): string | undefined {
  if (items.length === 0) return "Please select at least one item first.";
  if (items.length > 1 && !items.every(({ Etype }) => claimKinds.has(Etype)))
    return "That type of transaction cannot be undone as a group. Please undo one at a time.";
  return undefined;
}
export const undoQuestion =
  "Remove the selected claims from the history list, and change the claim status from 'Sent' back to 'Waiting to Send'?";

export const accountBlocked = (items: readonly Sent[]): string | undefined =>
  items.length === 1 && items[0]?.PatNum ? undefined : "Please select an item with a patient.";

/** Insurance payments have a page of their own, and every other message opens as it came. */
export const opensEra = ({ Etype }: Sent): boolean => Etype === "ERA_835";

export interface Week {
  sent: number;
  accepted: number;
  waiting: number;
  rejected: number;
}
const electronic = new Set<Kind>(["ClaimSent", "Claim_Ren", "Claim_CA", "Claim_Ramq", "Claim_XConnect"]);

/** The line "History, last 7 days" under the claims that wait. Claims on paper get no answer, so they don't count. */
export function weekOf(items: readonly Sent[]): Week {
  const sent = items.filter(({ Etype }) => electronic.has(Etype));
  const count = (code: string) => sent.filter(({ AckCode }) => AckCode.trim() === code).length;
  const accepted = count("A");
  const rejected = count("R");
  return { sent: sent.length, accepted, rejected, waiting: sent.length - accepted - rejected };
}
