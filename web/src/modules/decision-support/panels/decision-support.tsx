// SPDX-License-Identifier: AGPL-3.0-or-later
// `openPanel("decision-support", { PatNum })`
import type { PanelProps } from "../../../app/panels";
import { SupportPanel } from "../SupportPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    "decision-support": { PatNum: number };
  }
}

export default function DecisionSupport({ inputs: { PatNum }, onClose }: PanelProps<"decision-support">) {
  return <SupportPanel key={PatNum} PatNum={PatNum} onClose={onClose} />;
}
