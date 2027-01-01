// SPDX-License-Identifier: AGPL-3.0-or-later
import { nameOf, usePatients } from "../../app/patient";
import { shortDate } from "../../ui/dates";

/** The patient for whom something is brought in, as the panel names them: "Sample, Jane, born 03/12/1985". */
export function useWho(patNum: number): string {
  const patient = usePatients([patNum]).rows?.[0];
  return patient
    ? [nameOf(patient), patient.Birthdate && `born ${shortDate(patient.Birthdate)}`].filter(Boolean).join(", ")
    : `patient #${patNum}`;
}
