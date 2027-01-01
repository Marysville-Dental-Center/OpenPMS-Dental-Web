// SPDX-License-Identifier: AGPL-3.0-or-later
// Allocate Unearned: money that was paid ahead goes to what one chooses, on a payment of 0. Each part is two splits: one takes it from
// Unearned, and one puts it on the charge. The charges are those of a transfer, where only what is attached counts.
import type { Schemas } from "../../../api/types";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import { type Charge, chargeKey, type Split, splitOn } from "./splits";

/** What the account shows as Unearned. */
export const unearnedOf = ({ Unearned }: Pick<Schemas["AccountCharges"], "Unearned">): Cents =>
  Unearned.filter((one) => !one.IsHidden).reduce((all, one) => all + cents(one.Amount), 0);

const isUnearned = ({ Type, UnearnedType, LeftAttached }: Charge): boolean =>
  Type === "PaySplit" && Boolean(UnearnedType) && cents(LeftAttached) < 0;

/**
 * `chosen`: for each charge, by its `chargeKey`, how much it gets at most. Money with the charge's own provider goes first, then the oldest;
 * what the entries of Unearned don't cover comes from the usual type, without a provider.
 */
export function allocate(
  charges: readonly Charge[],
  chosen: ReadonlyMap<string, Cents>,
  unearned: Cents,
  lists: Lists,
): readonly Split[] {
  const sources = charges.filter(isUnearned).map((charge) => ({ charge, left: -cents(charge.LeftAttached) }));
  const splits: Split[] = [];
  let all = unearned;
  const open = charges.flatMap((charge) => {
    const most = Math.min(chosen.get(chargeKey(charge)) ?? 0, cents(charge.LeftAttached));
    return charge.Type !== "PaySplit" && most > 0 ? [{ charge, left: most }] : [];
  });
  const move = (from: Split, charge: Charge, part: Cents) => {
    splits.push({ ...from, amount: -part }, splitOn(charge, part, lists));
    all -= part;
  };
  for (const one of open) {
    const isOwn = ({ charge }: { charge: Charge }) => (charge.ProvNum ?? 0) === (one.charge.ProvNum ?? 0);
    for (const source of [...sources.filter(isOwn), ...sources.filter((other) => !isOwn(other))]) {
      const part = Math.min(one.left, source.left, all);
      if (part <= 0) continue;
      const from = splitOn(source.charge, part, lists);
      move({ ...from, UnearnedType: source.charge.UnearnedType ?? 0 }, one.charge, part);
      one.left -= part;
      source.left -= part;
    }
  }
  for (const { charge, left } of open) {
    const part = Math.min(left, all);
    if (part <= 0) continue;
    const UnearnedType = Number(lists.text("PrepaymentUnearnedType")) || 0;
    const none = { ProvNum: 0, ClinicNum: 0, ProcNum: 0, AdjNum: 0, PayPlanNum: 0, PayPlanChargeNum: 0 };
    move(
      { ...splitOn(charge, part, lists), ...none, PatNum: charge.PatNum, PayPlanDebitType: "Unknown", UnearnedType },
      charge,
      part,
    );
  }
  return splits;
}
