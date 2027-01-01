// SPDX-License-Identifier: AGPL-3.0-or-later
// The referrals of a patient, from any page; those of one procedure, from that procedure.
import type { PanelProps } from "../../../app/panels";
import { ReferralPanel } from "../referral/ReferralPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /**
     * `ProcNum`: only those of this procedure, and a new one is for it. `RefAttachNum`: the one that is open at first. `start`: a new one to somebody is
     * open at first, with these in its fields; without a ReferralNum one chooses whom. `onMade`: a new one was saved.
     */
    "referrals-patient": {
      PatNum: number;
      ProcNum?: number;
      RefAttachNum?: number;
      start?: { ReferralNum: number | null; Note: string; ProvNum?: number };
      onMade?: () => void;
    };
  }
}

export default function ReferralsPatient({ inputs, onClose }: PanelProps<"referrals-patient">) {
  return <ReferralPanel {...inputs} onClose={onClose} />;
}
