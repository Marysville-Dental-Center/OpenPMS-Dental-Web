// SPDX-License-Identifier: AGPL-3.0-or-later
// What comes before a new appointment: may there be one for this patient, is it the right patient, and does one wait already that could be used
// (FormApptsOther.butNew_Click, MakeAppointment).
import { ask as read } from "../../../api/client";
import { wordsFor } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { nameOf } from "../../../app/patient";
import { usePins } from "../../../app/pins";
import { useChoose } from "../../../ui/Dialog";
import { unscheduledOf, waitingText, whyNone } from "./rows";
import { useMerged } from "./useMerged";

export interface Making {
  PatNum: number;
  /** One that waits is used. Null: a new one. */
  AptNum: number | null;
}

/** `const made = await beforeMaking(912)`; null: none is made. */
export function useMaking(): (PatNum: number, how?: { isNote?: boolean }) => Promise<Making | null> {
  const tell = useTell();
  const merged = useMerged();
  const choose = useChoose();
  const pins = usePins();
  const { lists } = useLists("Providers", "Defs");
  const before = async (PatNum: number, isNote: boolean): Promise<Making | null> => {
    const { data } = await read("getPatientAppointments", { Path: { PatNum } });
    const { Patient } = data;
    if (Patient.IsScheduleRestricted) {
      tell({ kind: "warning", text: whyNone(Patient) ?? "" });
      return null;
    }
    const other = await merged(Patient);
    if (other !== null) return before(other, isNote);
    const why = whyNone(Patient);
    if (why) {
      tell({ kind: "warning", text: why });
      return null;
    }
    const waiting = isNote ? [] : unscheduledOf(data, pins);
    if (waiting.length === 0) return { PatNum, AptNum: null };
    const answer = await choose({
      title: `Unscheduled appointments for ${nameOf(Patient)}`,
      text:
        waiting.length === 1
          ? "This patient has an unscheduled appointment, would you like to use it?"
          : `${waiting.length} appointments wait for a time. Use one of them, or make a new one?`,
      choices: [
        ...waiting.map((one) => ({ value: String(one.AptNum), label: `Use: ${waitingText(one, lists)}` })),
        { value: "new", label: "Make a new one" },
      ],
    });
    if (answer === null) return null;
    return { PatNum, AptNum: answer === "new" ? null : Number(answer) };
  };
  return async (PatNum, { isNote = false } = {}) => {
    try {
      return await before(PatNum, isNote);
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
      return null;
    }
  };
}
