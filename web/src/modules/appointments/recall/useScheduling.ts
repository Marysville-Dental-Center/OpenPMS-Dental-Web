// SPDX-License-Identifier: AGPL-3.0-or-later
// An appointment for the recall of a patient, or for all of a family who are due. They wait on the pinboard, and a time is looked for from the
// day on that they are due, or from today when that has passed (FormApptsOther.cs, FormRecallList.cs).
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, ask as read } from "../../../api/client";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { useSave } from "../../../app/saving";
import { type Day, useToday } from "../../../ui/dates";
import { useFindTime } from "../find/useFindTime";
import { useMerged } from "../patient/useMerged";
import { skippedText } from "./rows";

/** Said of somebody who was merged into another patient: no longer a patient of the practice, or without a recall that is due. */
const maybeMerged: ReadonlySet<string> = new Set(["patient_status", "no_recall_due"]);

export interface ToSchedule {
  PatNum: number;
  /** Without a number it is the recall for prophy or perio. */
  RecallNum: number | null;
  DateDue: Day | null;
  /** Of several: whose could not be made. */
  name?: string;
}

export function useScheduling() {
  const memory = useQueryClient();
  const findTime = useFindTime();
  const today = useToday();
  const tell = useTell();
  const { select } = usePatient();
  const merged = useMerged();
  const one = useSave("createRecallAppointment");
  const family = useSave("createFamilyRecallAppointments");

  const toBook = async (PatNum: number, AptNums: readonly number[], dateDue: Day | null) => {
    for (const name of ["listRecallList", "getPatientAppointments"])
      void memory.invalidateQueries({ queryKey: [name] });
    for (const number of [...AptNums].reverse()) pin(number);
    await select(PatNum);
    const isAhead = dateDue !== null && dateDue > today;
    if (AptNums[0] !== undefined) findTime(AptNums[0], isAhead ? dateDue : null);
  };
  const readPatient = async (PatNum: number) => (await read("getPatientAppointments", { Path: { PatNum } })).data;
  /** The other patient's own recall, as the one that was asked for went with the record that is no longer used. */
  const ofOther = async (PatNum: number, error: unknown): Promise<ToSchedule | null> => {
    if (!(error instanceof ApiError) || !maybeMerged.has(error.code)) return null;
    const { Patient } = await readPatient(PatNum);
    const other = await merged(Patient);
    return other === null ? null : dueOf(other);
  };
  const dueOf = async (PatNum: number): Promise<ToSchedule> => {
    const { Family } = await readPatient(PatNum);
    const DateDue = Family.find((each) => each.PatNum === PatNum)?.Recall?.DateDue ?? null;
    return { PatNum, RecallNum: null, DateDue };
  };
  const make = async (wanted: ToSchedule): Promise<{ made: ToSchedule; AptNum: number } | { error: unknown }> => {
    const { PatNum, RecallNum } = wanted;
    const saved = await one.save({ Body: { PatNum, ...(RecallNum !== null && { RecallNum }) } });
    if (saved.ok) return { made: wanted, AptNum: saved.data.Appointment?.AptNum ?? 0 };
    try {
      const other = await ofOther(PatNum, saved.error);
      return other ? await make(other) : { error: saved.error };
    } catch {
      return { error: saved.error };
    }
  };
  /** One after the other. When one can't be made, the others wait, and those that are made go along to the book. */
  const scheduleAll = async (rows: readonly ToSchedule[]) => {
    const made: { PatNum: number; AptNum: number; DateDue: Day | null }[] = [];
    for (const row of rows) {
      const done = await make(row);
      if ("error" in done) {
        const words = wordsFor(done.error);
        const before = made.length === 0 ? "" : `${made.length} of ${rows.length} are on the pinboard. `;
        tell({ kind: "danger", text: rows.length === 1 ? words : `${before}${row.name ?? "The next one"}: ${words}` });
        break;
      }
      if (done.AptNum) made.push({ PatNum: done.made.PatNum, AptNum: done.AptNum, DateDue: done.made.DateDue });
    }
    const [first] = made;
    if (first)
      await toBook(
        first.PatNum,
        made.map((each) => each.AptNum),
        first.DateDue,
      );
  };
  const schedule = (PatNum: number, RecallNum: number | null, DateDue: Day | null) =>
    scheduleAll([{ PatNum, RecallNum, DateDue }]);
  return {
    isSaving: one.isSaving || family.isSaving,
    /** Where nobody has the due date before them: it is looked up, so that the book opens at the right day. */
    makeRecall: async (PatNum: number) => {
      try {
        await scheduleAll([await dueOf(PatNum)]);
      } catch (error) {
        tell({ kind: "danger", text: wordsFor(error) });
      }
    },
    toBook,
    schedule,
    scheduleAll,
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
