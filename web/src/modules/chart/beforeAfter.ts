// SPDX-License-Identifier: AGPL-3.0-or-later
// At a completed procedure, in its row and its menu: the before and after that shows its work, which the server has made by itself (docs/pages/before-and-after.md).
// The part comes with a later version of the server and is not in the specification yet; without the feature nothing is asked for.
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useApi } from "../../app/data";
import { hasFeature } from "../../app/picking/server";
import type { MenuEntries, MenuEntry } from "../../ui/Menu";
import type { Line } from "./rows";

/** One for each completed procedure that changes how teeth look. */
interface OfProcedure {
  ProcNum: number;
  ComparisonNums: readonly number[];
  State?: "Ready" | "ToLookAt" | "Made";
  IsShared?: boolean;
  /** Which picture isn't there, when there is none. */
  Missing: "Before" | "After" | "Both" | null;
}

const isReady = ({ State, IsShared }: OfProcedure): boolean => State === "Ready" && !IsShared;

const missing = {
  Before: "There is no picture from before this treatment.",
  After: "There is no picture from after this treatment.",
  Both: "There are no pictures from before and after this treatment.",
};

/** What the menu says of it, and where it leads: to the ready ones above the images, or to the one that somebody has to look at. */
export function entryFor(one: OfProcedure, PatNum: number, go: (address: string) => void): MenuEntry {
  const [first] = one.ComparisonNums;
  const words = isReady(one) ? "ready" : one.IsShared ? "shared" : one.State === "ToLookAt" ? "to look at" : "";
  const images = `/patients/${PatNum}/images`;
  return {
    text: ["Before and after", words].filter(Boolean).join(", "),
    ...(first === undefined && {
      why: one.Missing ? missing[one.Missing] : "The pictures from before and after didn't fit together.",
    }),
    onSelect: () => first !== undefined && go(isReady(one) || one.IsShared ? images : `${images}?comparison=${first}`),
  };
}

const none: readonly never[] = [];
/** Those of the patient whose chart is open, by the line of the procedure. */
function useOfLine(PatNum: number): { of: (line: Line | undefined) => OfProcedure | undefined; hasReady: boolean } {
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const inputs = { Path: { PatNum }, Query: { Parts: ["BeforeAndAfter" as "Images"] } };
  const answer = useApi("getChartModule", inputs, {
    isOn: hasFeature(parts, "/imageshares", "ImageShares"),
    isReread: true,
    old: {
      types: ["imageshare.*", "imagecomparison.*", "document.*", "procedure.*", "system.screens_changed"],
      PatNum,
    },
  }).data?.data;
  const all =
    (answer?.PatNum === PatNum && (answer as { BeforeAndAfter?: readonly OfProcedure[] }).BeforeAndAfter) || none;
  return useMemo(
    () => ({
      of: (line) => (line?.row.Procedure ? all.find(({ ProcNum }) => ProcNum === line.row.ObjectNum) : undefined),
      hasReady: all.some(isReady),
    }),
    [all],
  );
}

/** Puts it at the end of the menu of a single row that has one. */
export function useBeforeAfter(PatNum: number): (entries: MenuEntries, lines: readonly Line[]) => MenuEntries {
  const router = useRouter();
  const { of } = useOfLine(PatNum);
  return (entries, lines) => {
    const one = lines.length === 1 ? of(lines[0]) : undefined;
    return one ? [...entries, "line", entryFor(one, PatNum, (to) => router.history.push(to))] : entries;
  };
}

/**
 * For the row itself: where its before and after is ready and nobody has shared it yet. Nothing at all as long as no row has one, so the list stays as
 * it is.
 */
export function useReadyMark(PatNum: number): ReadyMark | undefined {
  const router = useRouter();
  const { of, hasReady } = useOfLine(PatNum);
  return useMemo(() => {
    if (!hasReady) return undefined;
    return (line) => {
      const one = of(line);
      return one && isReady(one) ? entryFor(one, PatNum, (to) => router.history.push(to)) : undefined;
    };
  }, [of, hasReady, PatNum, router]);
}
export type ReadyMark = (line: Line) => MenuEntry | undefined;
