// SPDX-License-Identifier: AGPL-3.0-or-later
// Write Letter beside any page: openPanel("referral-letter", { PatNum, RefAttachNum }).
import type { PanelProps } from "../../../app/panels";
import { ReferralLetter } from "../documents/ReferralLetter";

export default function Letter({ inputs, onClose }: PanelProps<"referral-letter">) {
  return <ReferralLetter key={inputs.RefAttachNum} {...inputs} onClose={onClose} />;
}
