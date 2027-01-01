// SPDX-License-Identifier: AGPL-3.0-or-later
// `openPanel("report", { RecallNums })`, and with `AptNums` of the confirmation list: some rows of another page's list, with columns that one
// chooses. They are numbers of patients' records, and too many for an address.
import type { PanelProps } from "../../../app/panels";
import { RawReport } from "../RawReport";

declare module "../../../app/panels" {
  interface PanelInputs {
    report: { RecallNums: readonly number[] } | { AptNums: readonly number[] };
  }
}

export default function Report({ inputs, onClose }: PanelProps<"report">) {
  return "RecallNums" in inputs ? (
    <RawReport
      report="RecallsRaw"
      title="Recall Report"
      option="RecallNums"
      numbers={inputs.RecallNums}
      onClose={onClose}
    />
  ) : (
    <RawReport
      report="ConfirmationsRaw"
      title="Confirmation Report"
      option="AptNums"
      numbers={inputs.AptNums}
      onClose={onClose}
    />
  );
}
