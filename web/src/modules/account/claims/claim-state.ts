// SPDX-License-Identifier: AGPL-3.0-or-later
// How far a claim is, and what can be done with it now. Whether somebody may is asked of the rights; the API decides both again.

import type { Permission, Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { Lists } from "../lists";
import { cents, date } from "../words";
import { canCorrect } from "./claim-payment";
import type { ClaimProc, Data } from "./claim-rows";
import { isWaitingForSeat } from "./seat";

/** In the order of the Windows app. */
const statuses = [
  ["U", "Unsent"],
  ["H", "Hold Until Prior Received"],
  ["W", "Waiting to Send"],
  ["P", "Probably Sent"],
  ["S", "Sent - Verified"],
  ["R", "Received"],
  ["I", "Hold for In Process"],
] as const;

const types: Readonly<Record<string, string>> = {
  P: "Primary",
  S: "Secondary",
  PreAuth: "PreAuth",
  Other: "Other",
  Cap: "Capitation",
  Med: "Medical",
};
export const typeText = (ClaimType: string | undefined): string => types[ClaimType ?? ""] ?? ClaimType ?? "";

/** What the status can be set to. A primary claim waits for no other, unless the practice allows it or it does already. */
export function statusChoices({ Claim }: Data, lists: Lists): readonly { value: string; text: string }[] {
  const mayHold =
    Claim.ClaimType !== "P" || Claim.ClaimStatus === "H" || lists.isOn("PriClaimAllowSetToHoldUntilPriReceived");
  return statuses.filter(([value]) => value !== "H" || mayHold).map(([value, text]) => ({ value, text }));
}
export const statusName = (ClaimStatus: string | undefined): string =>
  statuses.find(([value]) => value === ClaimStatus)?.[1] ?? "";

export interface Step {
  name: string;
  /** The day on which it was reached. */
  day: string;
  state: "done" | "now" | "open";
}

/** The way of a claim in three steps. Before it is sent the first one says why it waits. */
export function steps({ Claim }: Data): readonly Step[] {
  const at = Claim.ClaimStatus === "R" ? 2 : Claim.ClaimStatus === "S" || Claim.ClaimStatus === "P" ? 1 : 0;
  const names = [at === 0 ? statusName(Claim.ClaimStatus) : "Waiting to Send", "Sent", "Received"];
  const days = ["", at > 0 ? date(Claim.DateSent) : "", at > 1 ? date(Claim.DateReceived) : ""];
  return names.map((name, index) => ({
    name,
    day: days[index] ?? "",
    state: index < at ? "done" : index === at ? "now" : "open",
  }));
}

export const isOut = ({ Claim }: Data): boolean => Claim.ClaimStatus === "S" || Claim.ClaimStatus === "R";

/** Once it was sent, changing it needs a permission of its own, for its day. */
export function editBlock(data: Data, { missing }: Pick<Rights, "missing">): Blocked {
  if (!isOut(data)) return {};
  const permission: Permission = data.Claim.ClaimType === "PreAuth" ? "PreAuthSentEdit" : "ClaimSentEdit";
  return missing(permission, { day: data.Claim.DateSent ?? undefined });
}

const first = (...blocks: readonly Blocked[]): Blocked => blocks.find((one) => one.needs || one.why) ?? {};
const because = (isSo: boolean, why: string): Blocked => (isSo ? { why } : {});

const inProcess = "Cannot receive a claim with a status of 'Hold for In Process'.";
export const isInsPaid = ({ Status }: Pick<ClaimProc, "Status">): boolean =>
  Status === "Received" || Status === "Supplemental" || Status === "CapComplete" || Status === "CapClaim";

export type ClaimAction =
  | "save"
  | "send"
  | "resend"
  | "byTotal"
  | "byProcedure"
  | "supplemental"
  | "correct"
  | "finalize"
  | "recalculate"
  | "split"
  | "delete";

/** By procedure, as the amounts of most EOBs are; as a total where that is the only way. */
export const usualPayment = ({
  byProcedure,
  byTotal,
}: Record<"byProcedure" | "byTotal", Blocked>): "byProcedure" | "byTotal" =>
  (byProcedure.needs || byProcedure.why) && !byTotal.needs && !byTotal.why ? "byTotal" : "byProcedure";

const noCorrection = (entered: readonly ClaimProc[]): string =>
  entered.length === 0
    ? "No payment is entered yet."
    : entered.some((one) => one.ClaimPaymentNum)
      ? "The payment is on an insurance check. Take it off the check first, under Insurance Payments."
      : "A total payment is changed with Total Payment in this menu.";

/** Why it can't be done now, for each; an empty one can. `isNew`: nobody has saved the claim yet. */
export function claimBlocks(
  data: Data,
  lists: Lists,
  { missing }: Pick<Rights, "missing">,
  {
    isNew = false,
    today,
    heldBy,
  }: { isNew?: boolean; today: string /** Why it is only shown. */; heldBy?: string | undefined },
): Record<ClaimAction, Blocked> {
  const { Claim, ClaimProcs, PatPlans, InsPlans } = data;
  const edit = heldBy ? { why: heldBy } : editBlock(data, { missing });
  const isPreAuth = Claim.ClaimType === "PreAuth";
  const planType = InsPlans.find((one) => one.PlanNum === Claim.PlanNum)?.PlanType;
  const isHeld = because(isWaitingForSeat(data), "It waits for the day on which the work is seated.");
  const pay = first(
    because(isNew, "Save the new claim first."),
    isPreAuth ? {} : missing("InsPayCreate"),
    edit,
    because(Claim.ClaimStatus === "I", inProcess),
  );
  const entered = ClaimProcs.filter((one) => one.Status === "Received" || one.Status === "Supplemental");
  const hasReceived = ClaimProcs.some((one) => one.Status === "Received");
  const isSpread = lists.isOn("ClaimPayByTotalSplitsAuto") && !ClaimProcs.some((one) => one.Status === "CapClaim");
  const isDropped = !PatPlans.some((one) => one.InsSubNum === Claim.InsSubNum);
  return {
    save: edit,
    send: first(
      missing("ClaimSend"),
      because(heldBy !== undefined, heldBy ?? ""),
      isHeld,
      because(isOut(data), "It was sent already: use Resend."),
    ),
    resend: first(
      missing("ClaimSend"),
      because(heldBy !== undefined, heldBy ?? ""),
      isHeld,
      because(!isOut(data), "It was not sent yet."),
    ),
    byTotal: first(
      pay,
      because(isPreAuth, "PreAuthorizations can only be entered by procedure."),
      because(planType === "p", "Payments of a PPO plan are entered by procedure."),
      because(
        isSpread && hasReceived,
        "As Total payments cannot be made on received claims. Use Supplemental payments instead.",
      ),
    ),
    byProcedure: first(pay, because(planType === "c", "Payments of a capitation plan are entered as a total.")),
    supplemental: first(
      pay,
      because(isPreAuth, "PreAuthorizations can only be entered by procedure."),
      because(!hasReceived, "This is only for additional payments on procedures already marked received."),
    ),
    // By the days of what was entered, as each row asks it in the Windows app.
    correct: first(
      because(isNew, "Save the new claim first."),
      edit,
      because(isPreAuth, "Preauthorization estimates are entered with By Procedure."),
      because(Claim.ClaimType === "Cap", "Capitation claims are paid with As Total."),
      because(Claim.ClaimStatus === "I", inProcess),
      because(!entered.some(canCorrect), noCorrection(entered)),
      ...entered
        .filter(canCorrect)
        .flatMap((one) => [
          missing("ClaimProcReceivedEdit", { day: one.DateEntry ?? undefined }),
          missing("InsPayEdit", { day: one.DateCP ?? undefined }),
        ]),
    ),
    finalize: first(
      missing("InsPayCreate"),
      because(heldBy !== undefined, heldBy ?? ""),
      because(isPreAuth, "A preauthorization has no payment."),
      because(Claim.ClaimStatus === "I", "Cannot Finalize Payment with status Hold for In Process."),
      because(lists.isOn("ClaimPaymentBatchOnly"), "Please use Batch Insurance in Manage Module to Finalize Payments."),
      because(!ClaimProcs.some(isInsPaid), "There are no valid received payments for this claim."),
    ),
    recalculate: first(
      edit,
      because(isDropped, "You cannot recalculate estimates for an insurance plan that has been dropped."),
    ),
    split: first(edit, because(isPreAuth, "A preauthorization can't be split.")),
    delete: first(
      isNew || isPreAuth ? {} : missing("ClaimDelete", { day: Claim.SecDateEntry?.slice(0, 10) ?? today }),
      edit,
      because(
        ClaimProcs.some((one) => one.ClaimPaymentNum),
        "You cannot delete this claim while any insurance checks are attached. You will have to detach all insurance checks first.",
      ),
      because(
        ClaimProcs.some((one) => cents(one.InsPayAmt) > 0),
        "You cannot delete this claim while there are insurance payments. Set all Insurance Paid amounts to zero first.",
      ),
      because(
        Claim.ClaimStatus === "R",
        "You cannot delete this claim while status is Received. You will have to change the status first.",
      ),
    ),
  };
}

/** The one thing that is usually done next, for the strong button; a received claim waits for nothing. */
export function mainAction({ Claim }: Data): "send" | "pay" | null {
  if (Claim.ClaimStatus === "S" || Claim.ClaimStatus === "P") return "pay";
  return Claim.ClaimStatus === "R" ? null : "send";
}

/** What is asked before a claim is deleted. */
export function deleteQuestion({ Claim, EraEtransNums }: Data, lists: Lists): string {
  const isPreAuth = Claim.ClaimType === "PreAuth";
  const ofEra = [
    "This claim is attached to at least one ERA.",
    `Deleting the claim will unassociate this claim from the ERA${isPreAuth ? "." : " and the associated ERA will need to be edited before it can be Finalized."}`,
  ];
  const question = isPreAuth
    ? "Delete PreAuthorization?"
    : lists.isCanada
      ? "Warning, try reversing this claim before deleting it. If this is a primary claim, you may also need to reverse and delete the secondary claim. Delete this claim now?"
      : "Delete Claim?";
  return [...(EraEtransNums.length > 0 ? ofEra : []), question].join("\n");
}

/** Which procedures go to a claim of their own, or why not. One has to stay. */
export function splitProcedures(
  { ClaimProcs }: Data,
  chosen: readonly ClaimProc[],
): { ProcNums: number[] } | { refusal: string } {
  if (chosen.length === 0) return { refusal: "Please highlight procedures first." };
  if (chosen.some((one) => !one.ProcNum)) return { refusal: "Only procedures can be selected." };
  if (chosen.some((one) => cents(one.InsPayAmt) !== 0))
    return { refusal: "All selected procedures must have zero insurance payment amounts." };
  const ProcNums = [...new Set(chosen.flatMap(({ ProcNum }) => ProcNum ?? []))];
  if (ClaimProcs.every((one) => one.ProcNum && ProcNums.includes(one.ProcNum)))
    return { refusal: "At least one procedure needs to remain on this claim in order to split it." };
  return { ProcNums };
}
