// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee schedules: which show, their order, and what one can't be saved with (FormFeeScheds.cs, FrmFeeSchedEdit.xaml.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type FeeSched = ListRows["FeeScheds"];
export type Type = Schemas["FeeScheduleType"];

export const types: readonly { value: Type; text: string }[] = [
  { value: "Normal", text: "Normal" },
  { value: "CoPay", text: "CoPay" },
  { value: "OutNetwork", text: "Out of Network" },
  { value: "FixedBenefit", text: "FixedBenefit" },
  { value: "ManualBlueBook", text: "ManualBlueBook" },
];
export const typeName = (type: Type): string => types.find(({ value }) => value === type)?.text ?? type;

/** The value of the preference "AllowedFeeSchedsAutomate" for the Blue Book. */
export const blueBook = "2";

export interface Sieve {
  /** Null: all of them, but those of the manual Blue Book only while that is in use. */
  type: Type | null;
  withHidden: boolean;
  hasBlueBook: boolean;
}

const inOrder = (rows: readonly FeeSched[]) =>
  [...rows].sort((one, other) => one.ItemOrder - other.ItemOrder || one.FeeSchedNum - other.FeeSchedNum);

export const schedsIn = (rows: readonly FeeSched[], { type, withHidden, hasBlueBook }: Sieve): readonly FeeSched[] =>
  inOrder(rows).filter(
    ({ FeeSchedType, IsHidden }) =>
      (withHidden || !IsHidden) && (type ? FeeSchedType === type : hasBlueBook || FeeSchedType !== "ManualBlueBook"),
  );

export const keysOf = (rows: readonly FeeSched[]): readonly number[] =>
  inOrder(rows).map(({ FeeSchedNum }) => FeeSchedNum);

export const byTypeAndName = (rows: readonly FeeSched[]): readonly number[] => {
  const place = ({ FeeSchedType }: FeeSched) => types.findIndex(({ value }) => value === FeeSchedType);
  const name = ({ Description }: FeeSched) => Description.toLowerCase();
  return [...rows]
    .sort((one, other) => place(one) - place(other) || (name(one) < name(other) ? -1 : 1))
    .map(({ FeeSchedNum }) => FeeSchedNum);
};

/** Only those whose place is another one. */
export const placesOf = (
  keys: readonly number[],
  rows: readonly FeeSched[],
): { FeeSchedNum: number; ItemOrder: number }[] =>
  keys
    .map((FeeSchedNum, ItemOrder) => ({ FeeSchedNum, ItemOrder }))
    .filter((one) => rows.find(({ FeeSchedNum }) => FeeSchedNum === one.FeeSchedNum)?.ItemOrder !== one.ItemOrder);

export interface Draft {
  Description: string;
  FeeSchedType: Type;
  IsHidden: boolean;
  IsGlobal: boolean;
}

export const draftOf = (row: FeeSched | undefined, type: Type | null): Draft => ({
  Description: row?.Description ?? "",
  FeeSchedType: row?.FeeSchedType ?? type ?? "Normal",
  IsHidden: row?.IsHidden ?? false,
  IsGlobal: row?.IsGlobal ?? true,
});

export function faultOf(
  draft: Draft,
  { isNew, hasBlueBook, hasGroups }: { isNew: boolean; hasBlueBook: boolean; hasGroups: boolean },
): string | null {
  if (!draft.Description) return "Description cannot be blank.";
  if (draft.IsGlobal && hasGroups)
    return "Not allowed to make Fee Schedule global, a Fee Schedule Group exists for this Fee Schedule.";
  if (isNew && draft.FeeSchedType === "ManualBlueBook" && !hasBlueBook)
    return "Manual Blue Book fee schedules can only be created when the Blue Book feature is on.";
  return null;
}
