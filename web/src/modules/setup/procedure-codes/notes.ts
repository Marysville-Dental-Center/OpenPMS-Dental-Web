// SPDX-License-Identifier: AGPL-3.0-or-later
// The notes of a fee schedule: which show for a clinic, and the newest first (FeeSchedNotes.cs).
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";

export interface SchedNote {
  key: number;
  day: Day | null;
  /** None: it goes for all. */
  clinics: readonly number[];
  text: string;
  user: number;
}

/** `clinic` 0: all notes. */
export const notesFor = (rows: readonly Schemas["FeeSchedNote"][], clinic: number): readonly SchedNote[] =>
  rows
    .map(
      ({ FeeSchedNoteNum = 0, DateEntry = null, ClinicNums = "", Note = "", SecUserNumEntry }): SchedNote => ({
        key: FeeSchedNoteNum,
        day: DateEntry && DateEntry > "1880" ? DateEntry : null,
        clinics: ClinicNums.split(",").map(Number).filter(Boolean),
        text: Note,
        user: SecUserNumEntry ?? 0,
      }),
    )
    .filter(({ clinics }) => clinic === 0 || clinics.length === 0 || clinics.includes(clinic))
    .sort((one, other) => (other.day ?? "").localeCompare(one.day ?? "") || other.key - one.key);
