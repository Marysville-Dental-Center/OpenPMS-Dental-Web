// SPDX-License-Identifier: AGPL-3.0-or-later
// Which claim of a patient a claim of the ERA is for, when it isn't found by itself.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import { amountText, centsOf } from "./amounts";
import type { EraClaim } from "./era";

export type Choice = Schemas["EraClaimChoices"]["Claims"][number];

export const titleOf = ({ IsReversal, SplitWith }: EraClaim): string =>
  IsReversal
    ? "Pick Original Claim for this Claim Reversal"
    : SplitWith.length > 0
      ? "Pick Original Claim for this Split Claim"
      : "Pick a claim";

/** Only one that is likely is marked by itself. */
export function likelyOf(claims: readonly Choice[]): number | null {
  const likely = claims.filter(({ IsLikely }) => IsLikely);
  return likely.length === 1 ? (likely[0]?.ClaimNum ?? null) : null;
}

export interface Line {
  code: string;
  fee: string;
  status: string;
  isMatch: boolean;
  eraCode: string;
  eraFee: string;
}

/** The procedures of the claim beside the payer's: first what the payer has and the claim hasn't, then what fits, then the claim's rest. */
export function linesOf(claim: EraClaim, choice: Choice): Line[] {
  const ours = choice.Procedures.filter(
    ({ ProcNum, Status }) =>
      ProcNum !== 0 && (Status === "Received" || Status === "NotReceived" || Status === "Preauth"),
  );
  const own = ({ CodeSent, FeeBilled, Status }: (typeof ours)[number]) => ({
    code: CodeSent,
    fee: showMoney(toCents(FeeBilled)),
    status: Status === "Received" ? "Recd" : "",
  });
  const pairs = claim.Procedures.map((theirs) => ({
    theirs,
    our: ours.find(({ SegmentIndex }) => SegmentIndex === theirs.SegmentIndex),
  }));
  const line = ({ theirs, our }: (typeof pairs)[number]): Line => ({
    ...(our ? own(our) : { code: "", fee: "", status: "" }),
    isMatch: our !== undefined,
    eraCode: theirs.CodeBilled,
    eraFee: amountText(theirs, "Fee"),
  });
  return [
    ...pairs.filter(({ our }) => !our).map(line),
    ...pairs.filter(({ our }) => our).map(line),
    ...ours
      .filter(({ SegmentIndex }) => !pairs.some(({ our }) => our && our.SegmentIndex === SegmentIndex))
      .map((our) => ({ ...own(our), isMatch: false, eraCode: "", eraFee: "" })),
  ];
}

/** A payment taken back has the fee with a minus. Null: it can't be read. */
function feeOf(claim: EraClaim): Cents | null {
  const fee = centsOf(claim, "Fee");
  return fee !== null && claim.IsReversal ? Math.abs(fee) : fee;
}

/** Every procedure of the payer has its own on the claim, and their fees are the payer's fee. */
function doesSplitFit(claim: EraClaim, { Procedures }: Choice): boolean {
  let sum = 0;
  for (const { SegmentIndex } of claim.Procedures) {
    const our = Procedures.find((one) => one.ProcNum !== 0 && one.SegmentIndex === SegmentIndex);
    if (!our) return false;
    sum += toCents(our.FeeBilled);
  }
  const fee = centsOf(claim, "Fee");
  return fee === null || sum === fee;
}

function isOtherDate(
  { DateServiceFrom: from, DateServiceTo: to }: EraClaim,
  { ClaimType, DateService }: Choice,
): boolean {
  if (!from && !to) return false;
  const start = from ?? to ?? "";
  if (ClaimType === "PreAuth" && Number(start.slice(0, 4)) <= 1900) return false;
  return !DateService || DateService < start || DateService > (to ?? start);
}

/** What doesn't fit, one question after the other; each may be passed over. */
export function doubtsOf(claim: EraClaim, choice: Choice): string[] {
  const fee = feeOf(claim);
  const doubts: string[] = [];
  if (claim.SplitWith.length > 0) {
    if (!doesSplitFit(claim, choice))
      doubts.push(
        `The procedures on the selected claim do not match this split ERA claim.\nExpected from ERA: ${showMoney(fee)} in matching procedures\nContinue anyway?`,
      );
  } else if (fee !== null && toCents(choice.ClaimFee) !== fee)
    doubts.push(
      `Claim fee on claim does not match ERA.\nClaim fee on claim: ${showMoney(toCents(choice.ClaimFee))}\nExpected from ERA: ${showMoney(fee)}\nContinue anyway?`,
    );
  if (isOtherDate(claim, choice)) {
    const { DateServiceFrom: from, DateServiceTo: to } = claim;
    const range = from && to && to > from ? `${shortDate(from)} to ${shortDate(to)}` : shortDate(from ?? to);
    doubts.push(
      `Date of service on claim does not match service date range on ERA.\nDate of service on claim: ${shortDate(choice.DateService)}\nExpected from ERA: ${range}\nContinue anyway?`,
    );
  }
  return doubts;
}
