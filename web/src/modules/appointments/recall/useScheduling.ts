// SPDX-License-Identifier: AGPL-3.0-or-later
// An appointment for the recall of a patient, or for all of a family who are due. They wait on the pinboard, and a time is looked for from the
// day on that they are due, or from today when that has passed (FormApptsOther.cs, FormRecallList.cs).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { useSave } from "../../../app/saving";
import { type Day, useToday } from "../../../ui/dates";
import { skippedText } from "./rows";

export function useScheduling() {
  const memory = useQueryClient();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const today = useToday();
  const tell = useTell();
  const { select } = usePatient();
  const one = useSave("createRecallAppointment");
  const family = useSave("createFamilyRecallAppointments");

  const toBook = async (PatNum: number, AptNums: readonly number[], dateDue: Day | null) => {
    for (const name of ["listRecallList", "getPatientAppointments"])
      void memory.invalidateQueries({ queryKey: [name] });
    for (const number of [...AptNums].reverse()) pin(number);
    await select(PatNum);
    const isAhead = dateDue !== null && dateDue > today;
    router.history.push(`/appointments/book${isAhead ? `?date=${dateDue}` : ""}`);
    if (AptNums[0] !== undefined) await openPanel("appointment-search", { AptNum: AptNums[0] });
  };
  return {
    isSaving: one.isSaving || family.isSaving,
    toBook,
    /** Without a number it is the recall for prophy or perio. */
    schedule: async (PatNum: number, RecallNum: number | null, dateDue: Day | null) => {
      const saved = await one.save({ Body: { PatNum, ...(RecallNum !== null && { RecallNum }) } });
      if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
      else if (saved.data.Appointment?.AptNum) await toBook(PatNum, [saved.data.Appointment.AptNum], dateDue);
    },
    scheduleFamily: async (PatNum: number) => {
      const saved = await family.save({ Body: { PatNum } });
      if (!saved.ok) {
        tell({ kind: "danger", text: wordsFor(saved.error) });
        return;
      }
      const { Items, Skipped = [] } = saved.data;
      // That one member has no recall is nothing to say; that one may not be scheduled is.
      const told = Skipped.filter((each) => each.Reason !== "no_recall_due");
      if (Items.length === 0)
        tell({ kind: "info", text: told[0] ? `${skippedText(told[0].Reason)}.` : "No recall is due." });
      else if (told.length > 0)
        tell({
          kind: "warning",
          text: `Family members skipped: ${told.length}. ${[...new Set(told.map((each) => skippedText(each.Reason)))].join(". ")}.`,
        });
      const numbers = Items.flatMap((each) => each.Appointment.AptNum ?? []);
      if (numbers.length > 0) await toBook(PatNum, numbers, Items.at(-1)?.DateDue ?? null);
    },
  };
}
