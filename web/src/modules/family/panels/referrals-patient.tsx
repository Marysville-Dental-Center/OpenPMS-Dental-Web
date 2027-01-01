// SPDX-License-Identifier: AGPL-3.0-or-later
// The referrals of a patient, from any page; those of one procedure, from that procedure.
import type { PanelProps } from "../../../app/panels";
import { ReferralPanel } from "../referral/ReferralPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** `ProcNum`: only those of this procedure, and a new one is for it. `RefAttachNum`: the one that is open at first. */
    "referrals-patient": { PatNum: number; ProcNum?: number; RefAttachNum?: number };
  }
}

export default function ReferralsPatient({ inputs, onClose }: PanelProps<"referrals-patient">) {
  return <ReferralPanel {...inputs} onClose={onClose} />;
}
