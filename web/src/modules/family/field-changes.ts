// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient field of the practice, changed where it stands: what may be typed, what is asked, and what the save is.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { type Day, readDate, shortDate } from "../../ui/dates";
import { readMoney, toDollars } from "../../ui/money";
import type { Lists } from "./lists";

type Stored = Schemas["PatField"] | undefined;
type Def = Pick<ListRows["PatFieldDefs"], "PatFieldDefNum" | "FieldName" | "FieldType">;

export type FieldChange =
  | { kind: "none" }
  | { kind: "fault"; fault: string }
  | { kind: "create"; body: Schemas["PatFieldCreate"]; asks?: string }
  | { kind: "update"; PatFieldNum: number; body: Schemas["PatFieldUpdate"]; asks?: string }
  | { kind: "delete"; PatFieldNum: number; asks?: string };

/** What is stored for what was typed. Blank stands for no value. */
function read(type: Def["FieldType"], typed: string, today: Day): { value: string } | { fault: string } {
  if (type === "Checkbox") return { value: typed === "1" ? "1" : "" };
  if (type === "Date") {
    const { value, fault } = readDate(typed, today);
    return fault === null ? { value: shortDate(value) } : { fault: "Invalid date" };
  }
  if (type === "Currency") {
    const { value, fault } = readMoney(typed);
    if (fault !== null) return { fault: "Invalid currency" };
    return { value: value === null ? "" : toDollars(value).toFixed(2) };
  }
  return { value: typed };
}

/** What can be picked: without hidden ones, but with the patient's own. */
export function choicesOf(PatFieldDefNum: number, value: string, lists: Lists) {
  return lists
    .all("PatFieldPickItems")
    .filter((item) => item.PatFieldDefNum === PatFieldDefNum && (!item.IsHidden || item.Name === value))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
}

export const noWayBack = "You will not be able to revert this change because the previous value is hidden.  Continue?";

export function changeOf(
  def: Def,
  { PatNum, stored, typed }: { PatNum: number; stored: Stored; typed: string },
  lists: Lists,
  today: Day,
): FieldChange {
  const before = stored?.FieldValue ?? "";
  // An amount that was stored as 25 isn't changed by looking at it.
  if (typed === before) return { kind: "none" };
  const type = def.FieldType;
  const result = read(type, typed, today);
  if ("fault" in result) return { kind: "fault", fault: result.fault };
  const { value } = result;
  const { PatFieldNum } = stored ?? {};
  if (PatFieldNum === undefined)
    return value ? { kind: "create", body: { PatNum, FieldName: def.FieldName, FieldValue: value } } : { kind: "none" };
  if (value === before) return { kind: "none" };
  const isLeavingHidden =
    type === "PickList" &&
    choicesOf(def.PatFieldDefNum, before, lists).some((item) => item.Name === before && item.IsHidden);
  const asks = isLeavingHidden ? { asks: noWayBack } : {};
  return value
    ? { kind: "update", PatFieldNum, body: { FieldValue: value }, ...asks }
    : { kind: "delete", PatFieldNum, ...asks };
}
