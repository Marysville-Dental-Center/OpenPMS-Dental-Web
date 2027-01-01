// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of a patient's exam sheets, after FormExamSheets of the Windows app.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Exam = Schemas["Sheet"] & { SheetNum: number };
export type Layout = Pick<ListRows["SheetDefs"], "SheetDefNum" | "SheetType" | "Description">;

/** The practice's own layouts of this kind, in the order of its list. The program has none of its own. */
export const examLayouts = <L extends Layout>(all: readonly L[]): readonly L[] =>
  all.filter(({ SheetType }) => SheetType === "ExamSheet");

/** By date, the newest at the end, as the window has them. */
export function examsOf(sheets: readonly Schemas["Sheet"][], SheetDefNum: number | null): readonly Exam[] {
  const at = ({ DateTimeSheet }: Exam) => (DateTimeSheet ? Date.parse(DateTimeSheet) : 0);
  return sheets
    .filter((one): one is Exam => one.SheetNum !== undefined)
    .filter((one) => SheetDefNum === null || one.SheetDefNum === SheetDefNum)
    .sort((one, other) => at(one) - at(other) || one.SheetNum - other.SheetNum);
}

/** What kind of exam: its layout as it is called now. Nothing where that is gone. */
export const typeOf = ({ SheetDefNum }: Exam, layouts: readonly Layout[]): string =>
  layouts.find((one) => one.SheetDefNum === SheetDefNum)?.Description ?? "";

export const addressOf = (SheetNum: number, PatNum: number): string => `/forms/${SheetNum}?PatNum=${PatNum}`;
/** A new one is filled on the page of all forms, and stored with its first save. */
export const newAddress = (SheetDefNum: number, PatNum: number): string =>
  `/forms/0?PatNum=${PatNum}&SheetDefNum=${SheetDefNum}`;
