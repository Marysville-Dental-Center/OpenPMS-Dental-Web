// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of Super Family: one for each family, its guarantor and the others below.
import type { Schemas } from "../../api/types";
import type { Lists } from "./lists";
import { fieldValue } from "./patient-rows";
import { nameLF } from "./words";

type Member = NonNullable<Schemas["FamilyModule"]["SuperFamilyMembers"]>[number];

export interface SuperFamilyRow {
  PatNum: number;
  name: string;
  /** The others of the family, each cut at 40 letters. */
  others: readonly string[];
  isHead: boolean;
  hasSuperBilling: boolean;
  fields: Readonly<Record<string, string>>;
}

const strategies = ["NameAsc", "NameDesc", "PatNumAsc", "PatNumDesc"] as const;
const cut = (text: string) => (text.length > 40 ? `${text.slice(0, 37)}...` : text);

/** The head's family, then the others as the practice has chosen, and at the end those who are inactive. */
function order(SuperFamily: number, lists: Lists): (one: Member, other: Member) => number {
  const strategy = strategies[Number(lists.text("SuperFamSortStrategy") || 2)] ?? "PatNumAsc";
  const way = strategy.endsWith("Desc") ? -1 : 1;
  const isInactive = (one: Member) => Number(one.PatStatus === "Inactive");
  const byName = (one: Member, other: Member) => nameLF(one).localeCompare(nameLF(other), "en-US");
  return (one, other) =>
    Number(other.PatNum === SuperFamily) - Number(one.PatNum === SuperFamily) ||
    isInactive(one) - isInactive(other) ||
    way * (strategy.startsWith("Name") ? byName(one, other) : one.PatNum - other.PatNum);
}

/** What stands in a column of a custom field. */
function shownField(name: string, value: string, lists: Lists): string {
  const def = lists.all("PatFieldDefs").find((one) => one.FieldName === name);
  if (def?.FieldType !== "PickList") return fieldValue(def?.FieldType, value);
  const item = lists
    .all("PatFieldPickItems")
    .find((one) => one.PatFieldDefNum === def.PatFieldDefNum && one.Name === value);
  return item?.Abbreviation?.trim() ? item.Abbreviation : value;
}

export function superFamilyRows(
  { Family, SuperFamilyMembers: members = [] }: Schemas["FamilyModule"],
  lists: Lists,
): readonly SuperFamilyRow[] {
  const { SuperFamily } = Family;
  if (!SuperFamily) return [];
  const inOrder = members.toSorted(order(SuperFamily, lists));
  return inOrder
    .filter((one) => one.PatNum === one.Guarantor)
    .map((one) => ({
      PatNum: one.PatNum,
      name: nameLF(one),
      others: inOrder
        .filter((other) => other.Guarantor === one.PatNum && other.PatNum !== one.PatNum && !other.IsMerged)
        .map((other) => cut(nameLF(other))),
      isHead: one.PatNum === SuperFamily,
      hasSuperBilling: one.HasSuperBilling,
      fields: Object.fromEntries(
        (one.PatFields ?? []).map(({ FieldName, FieldValue }) => [FieldName, shownField(FieldName, FieldValue, lists)]),
      ),
    }));
}
