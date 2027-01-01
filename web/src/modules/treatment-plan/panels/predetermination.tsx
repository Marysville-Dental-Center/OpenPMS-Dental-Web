// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PanelProps } from "../../../app/panels";
import { PredeterminationPanel } from "../PredeterminationPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    predetermination: { PatNum: number; TreatPlanNum: number | null };
  }
}

export default function Predetermination({ inputs, onClose }: PanelProps<"predetermination">) {
  return <PredeterminationPanel {...inputs} onClose={onClose} />;
}
