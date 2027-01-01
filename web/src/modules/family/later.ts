// SPDX-License-Identifier: AGPL-3.0-or-later
// What this page will do and doesn't yet: it stands in its place and says so, or which permission is missing for it.
import { useMemo } from "react";
import { useRights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";

export const later: Blocked = { why: "Not here yet: use the Windows app." };
/** A program link that isn't a web address: the helper opens no programs. */
export const startsProgram: Blocked = { why: "Opens only from the Windows app" };

export const laterEntry = (text: string, more: Partial<MenuEntry> = {}): MenuEntry => ({
  text,
  ...later,
  onSelect: () => {},
  ...more,
});

/** The same for what needs a permission of its own. */
export function useLocks() {
  const { missing } = useRights();
  return useMemo(
    () => ({
      edit: { ...later, ...missing("PatientEdit") },
      // The first that is missing.
      disband: { ...later, ...missing("PatientEdit"), ...missing("SuperFamilyDisband") },
      ssn: { ...later, ...missing("PatientSSNView") },
      birthdate: { ...later, ...missing("PatientDOBView") },
    }),
    [missing],
  );
}
export type Locks = ReturnType<typeof useLocks>;
