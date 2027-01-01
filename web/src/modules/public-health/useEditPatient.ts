// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient of the list is edited beside the group, and what then changed of the sex, the grade or the birth date goes into their screening
// (gridScreenPats_CellDoubleClick of FormScreenGroupEdit).
import { useEffect, useRef } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";

type Patient = Schemas["Patient"];
const read = async (PatNum: number): Promise<Patient> => (await ask("getPatient", { Path: { PatNum } })).data;
const nothing = (grade: Patient["GradeLevel"]): boolean => !grade || grade === "Unknown";

/** What a screening takes over. A chart that says nothing of the grade or the birth date leaves what somebody entered in the screening. */
export function takenOver(before: Patient, now: Patient): Schemas["ScreenChange"] | null {
  const isNewDay = now.Birthdate !== before.Birthdate && Boolean(now.Birthdate);
  const changes = {
    ...(now.Gender !== before.Gender && { Gender: now.Gender }),
    ...(now.GradeLevel !== before.GradeLevel && !nothing(now.GradeLevel) && { GradeLevel: now.GradeLevel }),
    // The server takes the day from the chart, and works out the age anew.
    ...(isNewDay && { BirthdateFromPatient: true, Age: 0 }),
  };
  return Object.keys(changes).length > 0 ? (changes as Schemas["ScreenChange"]) : null;
}

/** `screensOf`: the numbers of this patient's screenings in the group, as they are when the patient's panel closes. */
export function useEditPatient(screensOf: (PatNum: number) => readonly number[], onChanged: () => void) {
  const openPanel = useOpenPanel();
  const { panel } = useSidePanel();
  const tell = useTell();
  const { save } = useSave("updateScreen");
  const edited = useRef<Patient | null>(null);
  const isOpen = panel !== null;
  const done = async (before: Patient) => {
    try {
      const changes = takenOver(before, await read(before.PatNum ?? 0));
      if (!changes) return;
      for (const ScreenNum of screensOf(before.PatNum ?? 0)) {
        const { etag } = await ask("getScreen", { Path: { ScreenNum } });
        const saved = await save({ Path: { ScreenNum }, Body: changes }, { etag });
        if (!saved.ok) throw saved.error;
        tell({ kind: "done", text: "The screening has what was changed in the patient's chart." });
      }
      onChanged();
    } catch (error) {
      const { title, text } = troubleOf(error);
      const words = [title, text].filter(Boolean).join(" ");
      tell({ kind: "danger", text: `The screening doesn't have what was changed in the patient's chart: ${words}` });
    }
  };
  const last = useRef(done);
  last.current = done;
  useEffect(() => {
    const before = edited.current;
    if (isOpen || !before) return;
    edited.current = null;
    void last.current(before);
  }, [isOpen]);
  return async (PatNum: number) => {
    try {
      const before = await read(PatNum);
      if (await openPanel("patient-edit", { PatNum })) edited.current = before;
    } catch (error) {
      tell({ kind: "danger", text: troubleOf(error).title });
    }
  };
}
