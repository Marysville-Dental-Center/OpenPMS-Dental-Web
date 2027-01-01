// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient who was merged into another one: then that one is meant, unless somebody says no (AppointmentL.GetPatientMergePrompt).
import { nameOf, usePatient } from "../../../app/patient";
import { useAsk } from "../../../ui/Dialog";
import type { Answer } from "./rows";

/** The number of the other one, who is selected by then. Null: there is none, or it stays with this one. */
export function useMerged(): (patient: Pick<Answer["Patient"], "MergedInto">) => Promise<number | null> {
  const ask = useAsk();
  const { select } = usePatient();
  return async ({ MergedInto }) => {
    for (const one of MergedInto) {
      if (one.PatStatus !== "Patient" && one.PatStatus !== "Inactive") continue;
      const isOther = await ask({
        title: "Switch to the other patient?",
        text: `The currently selected patient has been merged into another patient. Switch to patient ${nameOf(one)} #${one.PatNum}?`,
        yes: "Switch",
        no: "Keep this one",
      });
      if (!isOther) continue;
      await select(one.PatNum);
      return one.PatNum;
    }
    return null;
  };
}
