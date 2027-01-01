// SPDX-License-Identifier: AGPL-3.0-or-later
// Rows that are marked, and where a row leads.
import type { useOpenPanel } from "../../app/panels";
import type { Key } from "../../ui/grid/select";
import type { Line, Row } from "./rows";

/** A group note stands for its procedures: marked alone, it marks them too, as far as they show. Not in audit. */
export function withProcedures(
  marked: ReadonlySet<Key>,
  lines: ReadonlyMap<string, Line>,
  isAudit: boolean,
): ReadonlySet<Key> {
  const [key] = marked;
  const line = marked.size === 1 ? lines.get(String(key)) : undefined;
  if (isAudit || !line?.isGroupNote) return marked;
  const group = (line.row.Procedure?.GroupProcNums ?? []).map((number) => `Procedure ${number}`);
  return new Set([...marked, ...group.filter((one) => lines.has(one))]);
}

/** The marked rows that show. */
export const linesMarked = (marked: ReadonlySet<Key>, lines: ReadonlyMap<string, Line>): readonly Line[] =>
  [...marked].flatMap((key) => lines.get(String(key)) ?? []);

/** Why a button for one row is grey. */
export const whyNotOne = (count: number): string | undefined =>
  count === 0 ? "Mark a row first." : count > 1 ? "Mark only one row." : undefined;

/** Why a button for marked rows is grey, if it is. */
export const whyNotAny = (count: number, isAudit: boolean): string | undefined =>
  isAudit ? "Not allowed in audit mode." : count === 0 ? "Mark a row first." : undefined;

/** Opens the place where a row is changed. Nothing for a kind that has no such place yet, and for a group note. */
export function placeFor(
  { row: { ObjectType, ObjectNum }, isGroupNote }: { row: Pick<Row, "ObjectType" | "ObjectNum">; isGroupNote: boolean },
  openPanel: ReturnType<typeof useOpenPanel>,
  PatNum: number,
  /** From a panel one comes back to it; from the list there is nothing to come back to. */
  back: { comesBack?: boolean } = { comesBack: true },
): (() => void) | undefined {
  if (isGroupNote) return undefined;
  switch (ObjectType) {
    case "Procedure":
      return () => void openPanel("procedure", { ProcNum: ObjectNum }, back);
    case "Appointment":
      return () => void openPanel("appointment", { AptNum: ObjectNum }, back);
    case "Commlog":
      return () => void openPanel("commlog", { CommlogNum: ObjectNum }, back);
    case "LabCase":
      return () => void openPanel("lab-case", { LabCaseNum: ObjectNum }, back);
    case "Rx":
      return () => void openPanel("prescriptions", { PatNum, RxNum: ObjectNum }, back);
    case "ChartLetter":
      return () => void openPanel("letters", { DocNum: ObjectNum }, back);
    default:
      return undefined;
  }
}
