// SPDX-License-Identifier: AGPL-3.0-or-later
// The people and the insurance of a family, for a form that asks for one of them: first and last names only, as a patient may be filling it. After
// EFormFamily and FrmEFormInsPickExisting of the Windows app. What the API says beyond that stays out of it.
import type { Schemas } from "../../../api/types";

export interface Person {
  PatNum: number;
  name: string;
}
export interface Insurance {
  /** As it is stored: `InsSubNum:12` */
  value: string;
  carrier: string;
  subscriber: string;
  SubscriberID: string;
  isPending: boolean;
}
export interface Family {
  people: readonly Person[];
  insurances: readonly Insurance[];
}

const nameOf = (one: Pick<Schemas["PatientNames"], "FName" | "LName"> | null | undefined): string =>
  one ? `${one.FName} ${one.LName}`.trim() : "";

export function familyOf({ Family = [], InsSubs, InsPendings = [] }: Schemas["InsPlansToChoose"]): Family {
  const seen = new Set<string>();
  // The same one that waits for several of the family stands there once.
  const waiting = InsPendings.filter(({ PatNumSubscriber, SubscriberID, CarrierName }) => {
    const what = [PatNumSubscriber, SubscriberID.replace(/[- ]/g, ""), CarrierName.trim()].join("|").toLowerCase();
    return !seen.has(what) && seen.add(what);
  });
  return {
    people: Family.map((one) => ({ PatNum: one.PatNum, name: nameOf(one) })),
    insurances: [
      ...InsSubs.filter(({ IsPlanGone, IsPlanHidden }) => !IsPlanGone && !IsPlanHidden).map((one) => ({
        value: `InsSubNum:${one.InsSubNum}`,
        carrier: one.CarrierName,
        subscriber: nameOf(one.SubscriberName),
        SubscriberID: one.SubscriberID ?? "",
        isPending: false,
      })),
      ...waiting.map((one) => ({
        value: `InsPendingNum:${one.InsPendingNum}`,
        carrier: one.CarrierName,
        subscriber: nameOf(one.SubscriberName),
        SubscriberID: one.SubscriberID,
        isPending: true,
      })),
    ],
  };
}

/** Below the choice on the form. */
export const summaryOf = ({ carrier, subscriber, isPending }: Insurance): string =>
  `${carrier} (subscriber: ${subscriber})${isPending ? " (pending)" : ""}`;
