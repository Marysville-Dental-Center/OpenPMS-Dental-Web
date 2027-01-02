// SPDX-License-Identifier: AGPL-3.0-or-later
// What insurance has paid on a claim before this payment of an ERA. Somebody may have typed it from the payer's paper: then the ERA brings the same
// money a second time. The page says the amounts, and a person decides.
import type { Schemas } from "../../../api/types";
import { type Cents, showMoney, toCents } from "../../../ui/money";

/** The question whether what was entered from this very claim of the ERA is to be entered again. */
export const enteredFromThis = "era_claim_already_entered";

export interface Already {
  all: Cents;
  /** Of it what has no link to an ERA: typed by somebody, or from a time when the rows didn't have one. Null where that isn't known. */
  typed: Cents | null;
}

const paid: readonly (string | undefined)[] = ["Received", "Supplemental", "CapClaim"];
export function alreadyOf(rows: readonly Schemas["ClaimProc"][]): Already {
  const sum = (some: readonly Schemas["ClaimProc"][]) =>
    some.reduce((all, { InsPayAmt = 0 }) => all + toCents(InsPayAmt), 0);
  const entered = rows.filter(({ Status }) => paid.includes(Status));
  // A transfer moves money between the rows of the claim.
  return { all: sum(entered), typed: sum(entered.filter((one) => !one.Etrans835AttachNum && !one.IsTransfer)) };
}

/**
 * Whether the claim was received before without this ERA: with money, or with 0.00. Then none of its procedures goes on a claim of its own from here.
 * A row has a link to an ERA, but not to which one: where nothing of this ERA is entered yet, it is another one's.
 */
export const isReceivedOtherwise = (rows: readonly Schemas["ClaimProc"][], isOfThis: boolean): boolean =>
  rows.some((one) => paid.includes(one.Status) && !(isOfThis && one.Etrans835AttachNum));
export const notSplitHere =
  "This claim was received before, without this ERA, so it can't be split here. Enter the ERA on the whole claim.";

/** Whether something was entered that is on no insurance payment yet. Also 0.00, as of a claim that was denied: a payment is made of that, too. */
export const hasUnattached = (rows: readonly Schemas["ClaimProc"][]): boolean =>
  rows.some((one) => paid.includes(one.Status) && !one.ClaimPaymentNum && !one.IsTransfer);

/**
 * In the words of the Windows app. Nothing when there is nothing on the claim. `adds`: what this payment puts on it; `says`: what the payer's message says.
 * Null: it can't be read. `isOfThis`: some of it was entered from this ERA already, so what has a link isn't all from another one.
 */
export function alreadyText(
  already: Already | null,
  adds: Cents | null,
  says: Cents | null,
  isOfThis = false,
): string | null {
  if (!already || already.all === 0) return null;
  const { all, typed } = already;
  const linked = typed === null ? 0 : all - typed;
  const other = isOfThis ? "" : typed ? `, ${showMoney(linked)} of it from another ERA` : ", from another ERA";
  const unknown =
    typed === all
      ? ", and Open PMS doesn't know from which ERA"
      : `, and of ${showMoney(typed ?? 0)} Open PMS doesn't know from which ERA`;
  const from = (linked ? other : "") + (typed ? unknown : "");
  const then = adds === null ? [] : [`With this payment it has ${showMoney(all + adds)}`];
  const message = says === null ? [] : [`the payer's message says ${showMoney(says)}`];
  const rest = [...then, ...message].join("; ");
  return [
    `${showMoney(all)} stands on this claim already${from}.`,
    rest && `${rest[0]?.toUpperCase()}${rest.slice(1)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
