// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims on paper: which may be with the payer already, and what stands when they are printed and not marked as sent.
import type { Schemas } from "../../../api/types";
import { mayBeWithPayer, withPayerText } from "./held";
import { type Claim, claimName } from "./waiting";

type Delivery = Schemas["ClearinghouseDelivery"];
type Zoned = Parameters<typeof withPayerText>[1];

export interface Warned {
  ClaimNum: number;
  text: string;
}
/** `failed`: the newest delivery of each claim, where that one failed. */
export function warnedOf(claims: readonly Claim[], failed: readonly Delivery[], zoned?: Zoned): Warned[] {
  return claims.flatMap((claim) => {
    const parts = failed
      .filter(({ ClaimNum }) => ClaimNum === claim.ClaimNum)
      .flatMap(({ Parts }) => Parts)
      .filter(mayBeWithPayer);
    const text = withPayerText(parts, zoned);
    return text ? [{ ClaimNum: claim.ClaimNum, text }] : [];
  });
}

export const countText = (count: number): string => `${count} ${count === 1 ? "claim" : "claims"}`;
export interface Left {
  claim: Claim;
  fault: string;
}
export const notMarked = (left: readonly Left[]): string =>
  [
    left.length === 1
      ? "This claim was printed, but it is not marked as sent:"
      : "These claims were printed, but they are not marked as sent:",
    ...left.map(({ claim, fault }) => `${claimName(claim)}. ${fault}`.trim()),
    `Do not send ${left.length === 1 ? "it" : "them"} electronically as well. Press Yes again: nothing is printed again.`,
  ].join("\n");
