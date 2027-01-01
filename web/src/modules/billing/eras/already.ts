// SPDX-License-Identifier: AGPL-3.0-or-later
// What insurance has paid on a claim before this payment of an ERA. Somebody may have typed it from the payer's paper: then the ERA brings the same
// money a second time. The page says the amounts, and a person decides.
import type { Schemas } from "../../../api/types";
import { type Cents, showMoney, toCents } from "../../../ui/money";

export interface Already {
  all: Cents;
  /** Of it what has no link to an ERA; null where that isn't known. */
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

/** Nothing when there is nothing on the claim. `adds`: what this payment puts on it; `says`: what the payer's message says. Null: it can't be read. */
export function alreadyText(already: Already | null, adds: Cents | null, says: Cents | null): string | null {
  if (!already || already.all === 0) return null;
  const { all, typed } = already;
  const from = !typed ? "" : typed === all ? ", not from an ERA" : `, ${showMoney(typed)} of it not from an ERA`;
  const then = adds === null ? [] : [`With this payment it has ${showMoney(all + adds)}`];
  const message = says === null ? [] : [`the payer's message says ${showMoney(says)}`];
  const rest = [...then, ...message].join("; ");
  return [
    `${showMoney(all)} was entered on this claim already${from}.`,
    rest && `${rest[0]?.toUpperCase()}${rest.slice(1)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
