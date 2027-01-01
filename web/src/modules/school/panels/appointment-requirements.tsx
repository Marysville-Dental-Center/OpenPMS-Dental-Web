// SPDX-License-Identifier: AGPL-3.0-or-later
// `openPanel("appointment-requirements", { AptNum, PatNum }, { keepsPage: true })`
import type { PanelProps } from "../../../app/panels";
import { RequirementsOfVisit } from "../RequirementsOfVisit";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** A stored appointment, and whose it is. */
    "appointment-requirements": { AptNum: number; PatNum: number };
  }
}

export default function AppointmentRequirements({
  inputs: { AptNum, PatNum },
  onClose,
}: PanelProps<"appointment-requirements">) {
  return <RequirementsOfVisit key={AptNum} AptNum={AptNum} PatNum={PatNum} onClose={onClose} />;
}
