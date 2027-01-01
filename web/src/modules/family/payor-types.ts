// SPDX-License-Identifier: AGPL-3.0-or-later
// The history of a patient's payor types, and the checks before one is saved.
import type { Schemas } from "../../api/types";
import { type Day, readDate } from "../../ui/dates";
import type { Lists } from "./lists";
import { date } from "./words";

type PayorType = Schemas["PayorType"];

export interface PayorTypeRow {
  PayorTypeNum: number;
  code: string;
  description: string;
  start: string;
  /** The day the next one begins, or Current. */
  end: string;
  note: string;
}

/** The newest first. */
export function payorTypeRows(all: readonly PayorType[], lists: Lists): readonly PayorTypeRow[] {
  const byStart = all.toSorted((one, other) => (one.DateStart ?? "").localeCompare(other.DateStart ?? ""));
  return byStart
    .map((one, at) => ({
      PayorTypeNum: one.PayorTypeNum ?? 0,
      code: one.SopCode ?? "",
      description: lists.find("Sops", "SopCode", one.SopCode)?.Description ?? "",
      start: date(one.DateStart),
      end: at === byStart.length - 1 ? "Current" : date(byStart[at + 1]?.DateStart),
      note: one.Note ?? "",
    }))
    .toReversed();
}

/** As it is typed. A new one begins today. */
export interface PayorTypeDraft {
  PayorTypeNum?: number;
  start: string;
  SopCode: string;
  Note: string;
}

export const sameStart =
  "There is already a payor type with the selected start date.  Either change the date of this payor type or edit the existing payor type with this date.";

type Checked = { fault: string } | { body: Required<Schemas["PayorTypeUpdate"]> };

/** In the order of the Windows app; one fault at a time. */
export function checkPayorType(
  { PayorTypeNum, start, SopCode, Note }: PayorTypeDraft,
  others: readonly PayorType[],
  today: Day,
): Checked {
  const { value: DateStart, fault } = readDate(start, today);
  if (fault !== null) return { fault: "Please fix data entry errors first." };
  if (!DateStart) return { fault: "Please enter a date." };
  if (!SopCode) return { fault: "Please select an Sop Code." };
  if (others.some((one) => one.PayorTypeNum !== PayorTypeNum && one.DateStart === DateStart))
    return { fault: sameStart };
  return { body: { DateStart, SopCode, Note } };
}
