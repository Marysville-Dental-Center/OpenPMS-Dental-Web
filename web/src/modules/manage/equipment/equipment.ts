// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of equipment for the property tax, and one piece of it as it is edited (FormEquipment, FormEquipmentEdit).
import type { Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";

export type Equipment = Schemas["Equipment"];
/** By the day that it was bought, by the day that it was sold, or both. */
export type Mode = "Purchased" | "Sold" | "All";

const isIn = (day: Day | null | undefined, from: Day | null, to: Day | null): boolean =>
  Boolean(day) && (from === null || (day ?? "") >= from) && (to === null || (day ?? "") <= to);

/** By the day of purchase; `search` is part of the serial number, the description or the location. */
export function shownOf(
  all: readonly Equipment[],
  { mode, from, to, search }: { mode: Mode; from: Day | null; to: Day | null; search: string },
): readonly Equipment[] {
  const wanted = search.trim().toLowerCase();
  return all
    .filter((one) => {
      if (mode === "Purchased") return isIn(one.DatePurchased, from, to);
      if (mode === "Sold") return isIn(one.DateSold, from, to);
      return isIn(one.DatePurchased, from, to) || isIn(one.DateSold, from, to);
    })
    .filter((one) =>
      [one.SerialNumber, one.Description, one.Location].some((text) => (text ?? "").toLowerCase().includes(wanted)),
    )
    .sort(
      (one, other) =>
        (one.DatePurchased ?? "").localeCompare(other.DatePurchased ?? "") ||
        (one.EquipmentNum ?? 0) - (other.EquipmentNum ?? 0),
    );
}

export interface Fields {
  Description: string;
  SerialNumber: string;
  ModelYear: string;
  DatePurchased: Day | null;
  DateSold: Day | null;
  cost: Cents | null;
  value: Cents | null;
  Location: string;
  Status: string;
}
export const fieldsOf = (one: Equipment): Fields => ({
  Description: one.Description ?? "",
  SerialNumber: one.SerialNumber ?? "",
  ModelYear: one.ModelYear ?? "",
  DatePurchased: one.DatePurchased ?? null,
  DateSold: one.DateSold ?? null,
  cost: one.PurchaseCost ? toCents(one.PurchaseCost) : null,
  value: one.MarketValue ? toCents(one.MarketValue) : null,
  Location: one.Location ?? "",
  Status: one.Status ?? "",
});

export const faultsOf = (mine: Fields): Faults<Fields> => ({
  Description: mine.Description.trim() ? null : "Please enter a description.",
  DatePurchased: mine.DatePurchased ? null : "Please enter date purchased.",
});

/** The amounts as the API has them; the other fields have its names. */
export function bodyOf<F extends Partial<Fields>>({ cost, value, ...others }: F) {
  return {
    ...others,
    ...(cost !== undefined && { PurchaseCost: toDollars(cost ?? 0) }),
    ...(value !== undefined && { MarketValue: toDollars(value ?? 0) }),
  };
}

/** Four letters or digits without 0, as the Windows app makes them. The API refuses one that is in use. */
export function newSerial(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  const letters = "123456789ABCDEFGHIJKLMNOPQRSTUVWXY";
  const one = () => letters[Math.floor(random() * letters.length)] ?? "1";
  for (let tries = 0; tries < 1000; tries++) {
    const made = one() + one() + one() + one();
    if (!taken.has(made.toLowerCase())) return made;
  }
  return "";
}
