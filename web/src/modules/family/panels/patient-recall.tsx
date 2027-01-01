// SPDX-License-Identifier: AGPL-3.0-or-later
// The recalls of a patient, from any page that shows one of them.
import type { PanelProps } from "../../../app/panels";
import { RecallPanel } from "../recall/RecallPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** `RecallNum`: the one that is open at first. */
    "patient-recall": { PatNum: number; RecallNum?: number };
  }
}

export default function PatientRecall({ inputs: { PatNum, RecallNum }, onClose }: PanelProps<"patient-recall">) {
  return <RecallPanel PatNum={PatNum} RecallNum={RecallNum} onClose={onClose} />;
}
