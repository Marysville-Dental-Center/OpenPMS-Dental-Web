// SPDX-License-Identifier: AGPL-3.0-or-later
// The changes of a family that need more than a yes, from any page: a move, another family in the super family, a clone.
import type { PanelProps } from "../../../app/panels";
import { ClonePanel } from "../changes/ClonePanel";
import { MovePanel } from "../changes/MovePanel";
import { SuperFamilyPanel } from "../changes/SuperFamilyPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    "family-changes": { PatNum: number; what: "move" | "super family" | "clone" };
  }
}

export default function FamilyChanges({ inputs: { PatNum, what }, onClose }: PanelProps<"family-changes">) {
  if (what === "clone") return <ClonePanel PatNum={PatNum} onClose={onClose} />;
  if (what === "super family") return <SuperFamilyPanel PatNum={PatNum} onClose={onClose} />;
  return <MovePanel PatNum={PatNum} of={PatNum} onClose={onClose} />;
}
