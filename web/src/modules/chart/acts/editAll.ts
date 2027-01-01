// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit All: date, provider and clinic of several procedures at once (FormProcEditAll in the Windows app). A field that is empty changes nothing.
import type { Operations } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import type { Line } from "../rows";
import { etagsOf } from "./deleting";

export interface EditAll {
  day: Day | null;
  provider: number | null;
  clinic: number | null;
}

/** What all of them have; null where they differ. */
function shared<T>(values: readonly (T | null | undefined)[]): T | null {
  const [first] = values;
  return first !== undefined && first !== null && values.every((one) => one === first) ? first : null;
}

export const startOf = (lines: readonly Line[]): EditAll => ({
  day: shared(lines.map(({ row }) => row.Date)),
  provider: shared(lines.map(({ row }) => row.ProvNum)),
  clinic: shared(lines.map(({ row }) => row.ClinicNum)),
});

/** While one is on a claim the date is closed, until somebody wants to change it all the same. */
export const isOnClaim = (lines: readonly Line[]): boolean =>
  lines.some(({ row }) => row.Procedure?.IsOnClaim || (row.Procedure?.PreauthClaimNums?.length ?? 0) > 0);

/** What stands in the way before it is sent. */
export function faultOf({ day }: EditAll, lines: readonly Line[], today: Day, mayBeLater: boolean): string | null {
  const isLater = day !== null && day > today && !mayBeLater;
  return isLater && lines.some(({ row }) => row.Procedure?.ProcStatus === "C" && row.Date !== day)
    ? "Completed procedures can't have future dates."
    : null;
}

/**
 * Only what somebody has chosen here, by the versions that they began with (`lines`). Null: nothing is changed, and nothing is sent. What all had
 * alike and nobody touched is never sent: a colleague may have changed it in one of them.
 */
export function bodyOf(
  { day, provider, clinic }: EditAll,
  lines: readonly Line[],
  start: EditAll = startOf(lines),
): Operations["updateProcedures"]["Body"] | null {
  const change = {
    ...(day !== null && day !== start.day && lines.some(({ row }) => row.Date !== day) && { ProcDate: day }),
    ...(provider !== null &&
      provider !== start.provider &&
      lines.some(({ row }) => row.ProvNum !== provider) && { ProvNum: provider }),
    ...(clinic !== null &&
      clinic !== start.clinic &&
      lines.some(({ row }) => (row.ClinicNum ?? 0) !== clinic) && { ClinicNum: clinic }),
  };
  if (Object.keys(change).length === 0) return null;
  return { ProcNums: lines.map(({ row }) => row.ObjectNum), ...change, Source: "EditAll", ETags: etagsOf(lines) };
}
