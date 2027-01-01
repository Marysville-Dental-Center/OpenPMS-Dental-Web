// SPDX-License-Identifier: AGPL-3.0-or-later
// From another page: adding insurance for a patient who has none, otherwise what is left of it.
import type { PanelProps } from "../../../app/panels";
import { AddInsurance } from "../insurance/AddInsurance";
import { FamilyPanel } from "../insurance/FamilyPanel";
import { RemainingPanel } from "../insurance/RemainingPanel";

export default function PatientInsurancePanel({ inputs: { PatNum }, onClose }: PanelProps<"patient-insurance">) {
  return (
    <FamilyPanel PatNum={PatNum} title="Insurance" onClose={onClose}>
      {({ answer }) =>
        answer.Insurance?.some((one) => one.PatNum === PatNum && one.Items.length > 0) ? (
          <RemainingPanel PatNum={PatNum} onClose={onClose} isAway />
        ) : (
          <AddInsurance PatNum={PatNum} onClose={onClose} />
        )
      }
    </FamilyPanel>
  );
}
