// SPDX-License-Identifier: AGPL-3.0-or-later
// Deleting marked rows: what goes, in which order, and what is said afterwards (DeleteRows in the Windows app). Which procedures may go is the
// API's to say; it skips the others and names the reason.
import type { Schemas } from "../../../api/types";
import type { Line } from "../rows";
import { counted } from "../saves";

export interface ToDelete {
  procedures: readonly Line[];
  prescriptions: readonly Line[];
  sheets: readonly Line[];
  /** Of a kind that isn't deleted from here. */
  others: readonly Line[];
}

export function toDelete(lines: readonly Line[]): ToDelete {
  const isRx = ({ row }: Line) => row.ObjectType === "Rx" && (row.Rx?.RxType ?? "Rx") === "Rx";
  const isSheet = ({ row }: Line) => row.ObjectType === "Sheet";
  const isProcedure = ({ row }: Line) => row.Procedure !== undefined;
  return {
    procedures: lines.filter(isProcedure),
    prescriptions: lines.filter(isRx),
    sheets: lines.filter(isSheet),
    others: lines.filter((line) => !isProcedure(line) && !isRx(line) && !isSheet(line)),
  };
}

export const deleteQuestion = (count: number): string =>
  count === 1 ? "Delete the selected item?" : `Delete the ${count} selected items?`;

/** The version of each procedure, as far as the rows have one: of what is done, locked or deleted they have none. */
export const etagsOf = (lines: readonly Line[]): Record<string, string> =>
  Object.fromEntries(
    lines.flatMap(({ row }) => (row.Procedure?.ETag ? [[String(row.ObjectNum), row.Procedure.ETag]] : [])),
  );

type Skipped = Schemas["ProceduresDeleted"]["Skipped"][number];

const reasons: Readonly<Record<Skipped["Reason"], string>> = {
  Completed: "completed, existing or locked",
  OrthoCase: "linked to an ortho case: detach it first",
  NotAllowed: "not allowed for you",
  Preauth: "the last of a preauthorization",
  Payments: "has payments",
  Refused: "refused",
};

export interface Outcome {
  deleted: number;
  skipped: readonly Skipped[];
  others: number;
  /** In words, of prescriptions and sheets. */
  faults: readonly string[];
}

/** "3 deleted. 2 skipped: completed, existing or locked. 1 skipped: has payments." */
export function outcomeText({ deleted, skipped, others, faults }: Outcome): string {
  const counts = new Map<string, number>();
  for (const { Reason, Detail } of skipped) {
    const words = Reason === "Refused" && Detail ? Detail.replace(/\.$/, "") : reasons[Reason];
    counts.set(words, (counts.get(words) ?? 0) + 1);
  }
  if (others > 0) counts.set("not a kind of item that is deleted from here", others);
  return [
    `${counted(deleted, "item")} deleted.`,
    ...[...counts].map(([words, count]) => `${count} skipped: ${words}.`),
    ...faults,
  ].join(" ");
}
