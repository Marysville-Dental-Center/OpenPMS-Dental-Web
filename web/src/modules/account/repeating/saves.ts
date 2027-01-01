// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of repeating charges. Only Add Manual charges anything now; the others say what the next run does.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Operations, Schemas } from "../../../api/types";
import { useSaveAsking } from "../../../app/questions";
import { screensNow, useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

export function useRepeatSaves() {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save } = useSave("saveRepeatCharge", { record: "the repeating charge" });
  const { save: remove } = useSave("deleteRepeatCharge");
  const { save: add } = useSave("addRepeatChargeNow", { record: "the charge" });
  return useMemo(() => {
    const screens = () => ({ screens: screensOf(memory, "getAccountModule") });
    return {
      save: async (body: Schemas["RepeatChargeSave"], etag: string | undefined) => {
        const { saved } = await asking((Answers) =>
          save({ Body: { ...body, Answers } }, { ...(etag && { etag }), ...screens() }),
        );
        if (saved.ok)
          // The patient's billing day is in the patient's record.
          for (const name of ["getRepeatCharge", "getPatient"]) void memory.invalidateQueries({ queryKey: [name] });
        return saved;
      },
      remove: (RepeatChargeNum: number, etag: string) =>
        remove({ Path: { RepeatChargeNum } }, { etag, deletes: screensNow(memory, ["getRepeatCharge"]), ...screens() }),
      addNow: (RepeatChargeNum: number, Body: Operations["addRepeatChargeNow"]["Body"]) =>
        add({ Path: { RepeatChargeNum }, Body }, screens()),
    };
  }, [memory, asking, save, remove, add]);
}
