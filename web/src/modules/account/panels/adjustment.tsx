// SPDX-License-Identifier: AGPL-3.0-or-later
// An adjustment as any page opens it: one that is stored, or a new one with what is known of it.
import type { PanelProps } from "../../../app/panels";
import { NewAdjustment, StoredAdjustment } from "../adjustment/Adjustment";

export default function AdjustmentPanel({ inputs, onClose }: PanelProps<"adjustment">) {
  return "AdjNum" in inputs ? (
    <StoredAdjustment AdjNum={inputs.AdjNum} onClose={onClose} />
  ) : (
    <NewAdjustment given={inputs} onClose={onClose} />
  );
}
