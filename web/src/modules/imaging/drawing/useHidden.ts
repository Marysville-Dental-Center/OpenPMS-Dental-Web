// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { useRights } from "../../../app/rights";
import type { Hidden } from "./masks";

/** Until it is known what the person may see, both are hidden. */
export function useHidden(): Hidden {
  const { isKnown, may } = useRights();
  const birthdate = !(isKnown && may("PatientDOBView"));
  const ssn = !(isKnown && may("PatientSSNView"));
  return useMemo(() => ({ birthdate, ssn }), [birthdate, ssn]);
}
