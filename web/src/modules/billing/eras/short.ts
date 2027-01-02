// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims with less insurance payment than their finalized ERAs pay: what the API lists of them, and the words for it. Nothing is added up here but
// the sums of the parts that were read.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { showMoney, toCents } from "../../../ui/money";

type Part = Schemas["EraListData"];
export type Sums = NonNullable<Part["EnteredShort"]>;
/** With the ERA that it is listed with. */
export type ShortClaim = Schemas["EraShortClaim"] & { EtransNum: number; PayerName: string };
export interface Short {
  claims: readonly ShortClaim[];
  sums: Sums;
}

const nothing: Sums = { Claims: 0, Missing: 0, SettledClaims: 0, TakenBackClaims: 0, UnreadableClaims: 0 };
/** Each claim is in one of the parts only, so their sums add up. */
export function shortOf(parts: readonly Part[]): Short {
  const claims = parts.flatMap(({ Items }) =>
    Items.flatMap(({ EtransNum, PayerName = "", EnteredShort = [] }) =>
      EnteredShort.map((one) => ({ ...one, EtransNum: EtransNum ?? 0, PayerName })),
    ),
  );
  const sums = parts.reduce<Sums>(
    (all, { EnteredShort: one = nothing }) => ({
      Claims: all.Claims + one.Claims,
      Missing: (toCents(all.Missing) + toCents(one.Missing)) / 100,
      SettledClaims: all.SettledClaims + one.SettledClaims,
      TakenBackClaims: all.TakenBackClaims + one.TakenBackClaims,
      UnreadableClaims: all.UnreadableClaims + one.UnreadableClaims,
    }),
    nothing,
  );
  return { claims, sums };
}

const claims = (count: number): string => `${count} ${count === 1 ? "claim" : "claims"}`;
export const shortFoot = ({ Claims, Missing, SettledClaims, TakenBackClaims, UnreadableClaims }: Sums): string[] => [
  `${claims(Claims)}, ${showMoney(toCents(Missing))} missing`,
  ...(SettledClaims > 0 ? [`${claims(SettledClaims)} settled`] : []),
  ...(TakenBackClaims > 0
    ? [`${claims(TakenBackClaims)} not listed: a payment below 0 was typed that no ERA has`]
    : []),
  ...(UnreadableClaims > 0 ? [`${claims(UnreadableClaims)} not listed: an amount can't be read`] : []),
];

export const notInEras =
  "Less insurance payment stands on these claims than their ERAs pay. What the payer took back on paper, or what was taken back by an adjustment, stands in no ERA: such a claim is listed too, though it is right. Nothing is changed by this list.";

export const kindText: Record<ShortClaim["Kind"], string> = {
  NotLinked: "No payment there is linked to the ERA",
  Linked: "A payment was changed, or a part is missing",
  SeveralEras: "Several ERAs pay it",
};

/** `day`: in the practice; the API gives the moment in UTC, whose day is the next one in the evening. */
export const settledText = (of: NonNullable<ShortClaim["Settled"]>, user: string, day: string): string =>
  `Right as it is${user && `, ${user}`}, ${shortDate(day)}, with ${showMoney(toCents(of.Missing))} missing`;

export const settleQuestion = ({ PatName, DateService, ErasPay, Entered, Missing }: ShortClaim): string =>
  `${PatName}, ${shortDate(DateService)}: the ERAs pay ${showMoney(toCents(ErasPay))}, ${showMoney(toCents(Entered))} is entered, ${showMoney(toCents(Missing))} is missing. Nothing on the claim changes, and it is counted no more. When more is missing later it counts again. Who said so is kept.`;
