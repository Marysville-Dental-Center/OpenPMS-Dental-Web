// SPDX-License-Identifier: AGPL-3.0-or-later
// In the menu of a completed procedure: the before and after that shows its work, which the server has made by itself (docs/pages/before-and-after.md).
// The part comes with a later version of the server and is not in the specification yet; without the feature nothing is asked for.
import { useRouter } from "@tanstack/react-router";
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

const missing = {
  Before: "There is no picture from before this treatment.",
  After: "There is no picture from after this treatment.",
  Both: "There are no pictures from before and after this treatment.",
};

/** What the menu says of it, and where it leads: to the ready ones above the images, or to the one that somebody has to look at. */
export function entryFor(one: OfProcedure, PatNum: number, go: (address: string) => void): MenuEntry {
  const [first] = one.ComparisonNums;
  const isReady = one.State === "Ready" && !one.IsShared;
  const words = isReady ? "ready" : one.IsShared ? "shared" : one.State === "ToLookAt" ? "to look at" : "";
  const images = `/patients/${PatNum}/images`;
  return {
    text: ["Before and after", words].filter(Boolean).join(", "),
    ...(first === undefined && {
      why: one.Missing ? missing[one.Missing] : "The pictures from before and after didn't fit together.",
    }),
    onSelect: () => first !== undefined && go(isReady || one.IsShared ? images : `${images}?comparison=${first}`),
  };
}

/** Puts it at the end of the menu of a single row that has one. */
export function useBeforeAfter(PatNum: number): (entries: MenuEntries, lines: readonly Line[]) => MenuEntries {
  const router = useRouter();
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
  const all = (answer as { BeforeAndAfter?: readonly OfProcedure[] } | undefined)?.BeforeAndAfter ?? [];
  return (entries, lines) => {
    const [line] = lines;
    if (!line?.row.Procedure || lines.length > 1 || answer?.PatNum !== PatNum) return entries;
    const one = all.find(({ ProcNum }) => ProcNum === line.row.ObjectNum);
    return one ? [...entries, "line", entryFor(one, PatNum, (to) => router.history.push(to))] : entries;
  };
}
