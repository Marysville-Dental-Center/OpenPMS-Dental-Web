// SPDX-License-Identifier: AGPL-3.0-or-later
// By which layout something of an appointment is printed: one of the practice's own, or the one that everybody has (SheetDefs.GetCustomForType).
import type { Lists } from "../../../app/lists";

type Kind = "LabelAppointment" | "RoutingSlip";
export type Layout<K extends Kind = Kind> = { SheetDefNum: number } | { BuiltIn: K };
type Own = Lists<"SheetDefs">["SheetDefs"][number];

/** The practice's own, by name. */
export const layoutsOf = (kind: Kind, { SheetDefs }: Lists<"SheetDefs">): readonly Own[] =>
  SheetDefs.filter(({ SheetType }) => SheetType === kind).toSorted(
    (one, other) => one.Description.localeCompare(other.Description, "en-US") || one.SheetDefNum - other.SheetDefNum,
  );
export const layoutBy = <K extends Kind>(kind: K, own: Own | undefined): Layout<K> =>
  own ? { SheetDefNum: own.SheetDefNum } : { BuiltIn: kind };
