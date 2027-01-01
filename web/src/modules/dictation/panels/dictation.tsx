// SPDX-License-Identifier: AGPL-3.0-or-later
// The place "Dictation and visit notes", which any module opens: the dictations that wait, or the recording of a visit. To dictate into a note needs the
// note itself, so that stands beside it (`useDictation` in app/dictation).

import type { VisitAppointment } from "../../../app/dictation/settings";
import { VisitPanel } from "../../../app/dictation/VisitPanel";
import { DictationsPanel } from "../../../app/dictation/Waiting";
import type { PanelProps } from "../../../app/panels";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** `{}`: what waits. With an appointment: Record Visit; `patient` is the name, as "Demo, Ines". */
    dictation: Record<string, never> | { visit: VisitAppointment; patient: string };
  }
}

export default function Dictation({ inputs, onClose }: PanelProps<"dictation">) {
  return "visit" in inputs && typeof inputs.visit === "object" ? (
    <VisitPanel appointment={inputs.visit as VisitAppointment} patient={String(inputs.patient)} onClose={onClose} />
  ) : (
    <DictationsPanel onClose={onClose} />
  );
}
