// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves what one button of the tooth chart does: one request for all teeth. The teeth are drawn anew with its answer, so nothing is said of it.
import { useSave } from "../../../app/saving";
import { useChartSaves } from "../saves";
import type { Marks } from "./marks";

export function useToothMarks(PatNum: number) {
  const { save, isSaving } = useSave("setToothMarks");
  const { screens, refused } = useChartSaves();
  const mark = async (marks: Marks): Promise<boolean> => {
    if (!marks.Changes?.length && !marks.ClearTypes?.length) return false;
    const saved = await save({ Body: { PatNum, ...marks } }, { screens: screens() });
    if (!saved.ok) refused("Tooth chart", saved.error);
    return saved.ok;
  };
  return { mark, isSaving };
}
