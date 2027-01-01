// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure as any page opens it: from a claim, or from the estimates of a procedure.
import type { PanelProps } from "../../../app/panels";
import { ClaimProcedure } from "../claims/ClaimProcedurePanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** `from`: on the claim one changes what the payer gave, from the procedure only its estimate. */
    "claim-procedure": { ClaimProcNum: number; from: "claim" | "procedure" };
  }
}

export default function ClaimProcedurePanel({ inputs, onClose }: PanelProps<"claim-procedure">) {
  return <ClaimProcedure {...inputs} onClose={onClose} />;
}
