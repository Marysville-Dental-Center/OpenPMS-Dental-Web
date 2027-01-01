// SPDX-License-Identifier: AGPL-3.0-or-later
// `openPanel("appointment-observations", { AptNum, PatNum, ClinicNum }, { keepsPage: true })`
import type { PanelProps } from "../../../app/panels";
import { ObservationsOfVisit } from "../ObservationsOfVisit";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** A stored appointment, whose it is, and the clinic whose address counts as the facility's. */
    "appointment-observations": { AptNum: number; PatNum: number; ClinicNum: number | null };
  }
}

export default function AppointmentObservations({ inputs, onClose }: PanelProps<"appointment-observations">) {
  return <ObservationsOfVisit key={inputs.AptNum} {...inputs} onClose={onClose} />;
}
