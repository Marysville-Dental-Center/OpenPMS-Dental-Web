// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves chart views: one as a whole, their order, and the end of one. The list of views is read again by the event that each of them makes.
import { useQueryClient } from "@tanstack/react-query";
import type { Operations, Schemas } from "../../../api/types";
import { type Saved, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { ChartView } from "../lists";
import { useChartSaves } from "../saves";
import { bodyOfView, moved, type ViewDraft } from "./view";

export function useViewSaves() {
  const memory = useQueryClient();
  const saving = useSave("saveChartView");
  const ordering = useSave("setChartViewOrder");
  const removing = useSave("deleteChartView");
  const { refused, done } = useChartSaves();
  const ask = useAsk();

  const finished = <N extends keyof Operations>(saved: Saved<N>, text: string): boolean => {
    for (const name of ["ChartViews", "DisplayFields"])
      void memory.invalidateQueries({ queryKey: ["getReferenceData", name] });
    if (saved.ok) done(text);
    else refused("Chart view", saved.error);
    return saved.ok;
  };

  return {
    isSaving: saving.isSaving || ordering.isSaving || removing.isSaving,
    /** The view as it is stored, or null when it wasn't. */
    save: async (draft: ViewDraft, etag: string | null): Promise<Schemas["ChartViewWhole"] | null> => {
      const saved = await saving.save({ Body: bodyOfView(draft) }, { etag });
      return finished(saved, `Chart view ${draft.name.trim()}: saved.`) && saved.ok ? saved.data : null;
    },
    move: async (views: readonly ChartView[], { ChartViewNum }: ChartView, by: -1 | 1): Promise<boolean> => {
      const numbers = views.map((one) => one.ChartViewNum);
      const next = moved(numbers, numbers.indexOf(ChartViewNum), by);
      if (next === numbers) return true;
      const saved = await ordering.save({ Body: { ChartViewNums: [...next], MovedChartViewNum: ChartViewNum } });
      return finished(saved, "Chart views: in their new order.");
    },
    remove: async ({ ChartViewNum, Description }: ChartView, etag: string | null): Promise<boolean> => {
      const isYes = await ask({ title: "Delete this chart view?", text: Description, yes: "Delete", isDanger: true });
      if (!isYes) return false;
      return finished(await removing.save({ Path: { ChartViewNum } }, { etag }), `Chart view ${Description}: deleted.`);
    },
  };
}
