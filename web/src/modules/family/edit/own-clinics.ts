// SPDX-License-Identifier: AGPL-3.0-or-later
// Some people are kept to clinics of their own: only those can be chosen. Somebody new begins in the clinic one works in.
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";

export interface OwnClinics {
  /** `useClinicHere()`: 0 is no clinic, and `undefined` not yet known; then nothing is begun. */
  worksIn: number | undefined;
  mayChoose: (ClinicNum: number) => boolean;
}

export function useOwnClinics(): OwnClinics {
  const own = useApi("getAuthMe", {}).data?.data.Clinics;
  return {
    worksIn: useClinicHere(),
    mayChoose: (ClinicNum) => !own?.IsRestricted || own.ClinicNums.includes(ClinicNum),
  };
}
