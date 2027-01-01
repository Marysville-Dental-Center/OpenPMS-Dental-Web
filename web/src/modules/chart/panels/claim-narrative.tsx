// SPDX-License-Identifier: AGPL-3.0-or-later
// Write Narrative beside the page of a claim: openPanel("claim-narrative", { PatNum, ClaimNum, ... }).
import type { PanelProps } from "../../../app/panels";
import { ClaimNarrative } from "../documents/ClaimNarrative";

export default function Narrative({ inputs, onClose }: PanelProps<"claim-narrative">) {
  return <ClaimNarrative key={inputs.ClaimNum} {...inputs} onClose={onClose} />;
}
