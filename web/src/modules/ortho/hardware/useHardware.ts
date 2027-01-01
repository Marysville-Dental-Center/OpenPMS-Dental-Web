// SPDX-License-Identifier: AGPL-3.0-or-later
// The hardware of a patient, and what is done with it. Each is one save, and its answer brings the teeth as they are afterwards.
import { useQueryClient } from "@tanstack/react-query";
import type { Operations } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, type Saved, useSave } from "../../../app/saving";
import type { Item } from "./pieces";

export type Adding = Omit<Operations["addOrthoHardwares"]["Body"], "PatNum">;
const pieces = (count: number) => `${count} ${count === 1 ? "piece" : "pieces"}`;
const numbersOf = (items: readonly Item[]) => items.flatMap(({ OrthoHardwareNum }) => OrthoHardwareNum ?? []);

export function useHardware(PatNum: number) {
  const inputs: Omit<Operations["getChartModule"], "Answer"> = {
    Path: { PatNum },
    Query: { Parts: ["ToothChart", "Ortho"] },
  };
  // The page has opened the patient already; this is no second opening.
  const answer = useApi("getChartModule", inputs, { isReread: true });
  const memory = useQueryClient();
  const tell = useTell();
  const add = useSave("addOrthoHardwares");
  const hide = useSave("setOrthoHardwaresHidden");
  const remove = useSave("deleteOrthoHardwares");
  const update = useSave("updateOrthoHardware");
  const screens = [{ name: "getChartModule" as const, inputs }];

  const said = (saved: Saved<never> | { ok: boolean; error?: unknown }, done: string, undo?: () => void): boolean => {
    if (saved.ok) {
      tell({ kind: "done", text: done, ...(undo && { undo }) });
      return true;
    }
    const error = "error" in saved ? saved.error : null;
    void memory.invalidateQueries({ queryKey: ["getChartModule", inputs], exact: true });
    const { title, text } = troubleOf(error);
    const words = `${title}. ${text}`.replaceAll("..", ".").trim();
    tell({ kind: "danger", text: isInDoubt(error) ? words : `Nothing was saved. ${words}` });
    return false;
  };
  const setHidden = async (items: readonly Item[], IsHidden: boolean): Promise<void> => {
    const saved = await hide.save({ Body: { OrthoHardwareNums: numbersOf(items), IsHidden } }, { screens });
    said(
      saved,
      `${pieces(items.length)} ${IsHidden ? "hidden" : "shown again"}`,
      () => void setHidden(items, !IsHidden),
    );
  };
  return {
    answer,
    screens,
    isSaving: add.isSaving || hide.isSaving || remove.isSaving || update.isSaving,
    setHidden,
    add: async (what: Adding, how = "added"): Promise<boolean> => {
      const saved = await add.save({ Body: { PatNum, ...what } }, { screens });
      return said(saved, saved.ok ? `${pieces(saved.data.Items.length)} ${how}` : "");
    },
    remove: async (items: readonly Item[]): Promise<boolean> =>
      said(
        await remove.save({ Body: { OrthoHardwareNums: numbersOf(items) } }, { screens }),
        `${pieces(items.length)} deleted`,
      ),
    update: async (
      OrthoHardwareNum: number,
      Body: Operations["updateOrthoHardware"]["Body"],
      etag: string | null,
    ): Promise<boolean> =>
      said(await update.save({ Path: { OrthoHardwareNum }, Body }, { etag, screens }), "Hardware saved"),
  };
}
export type HardwareActs = ReturnType<typeof useHardware>;
