// SPDX-License-Identifier: AGPL-3.0-or-later
// Some people are kept to clinics of their own: only those can be chosen, and somebody new begins in one of them.
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";

export interface OwnClinics {
  /** The clinic one works in; 0 where there is none. */
  worksIn: number;
  mayChoose: (ClinicNum: number) => boolean;
}

export function ownClinicsOf(me: Pick<Schemas["AuthMe"], "Clinics" | "Device"> | undefined): OwnClinics {
  const own = me?.Clinics;
  const first = own?.IsRestricted ? own.ClinicNums[0] : undefined;
  return {
    worksIn: me?.Device?.ClinicNum || own?.DefaultClinicNum || first || 0,
    mayChoose: (ClinicNum) => !own?.IsRestricted || own.ClinicNums.includes(ClinicNum),
  };
}

export const useOwnClinics = (): OwnClinics => ownClinicsOf(useApi("getAuthMe", {}).data?.data);
