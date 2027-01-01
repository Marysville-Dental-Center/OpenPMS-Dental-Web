// SPDX-License-Identifier: AGPL-3.0-or-later
// `openPanel("patient-dashboard", { PatNum, SheetDefNum }, { staysOpen: true })`
import type { PanelProps } from "../../../app/panels";
import { DashboardPanel } from "../dashboard/DashboardPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** `SheetDefNum`: a layout of the type PatientDashboardWidget. */
    "patient-dashboard": { PatNum: number; SheetDefNum: number };
  }
}

export default function PatientDashboard({
  inputs: { PatNum, SheetDefNum },
  onClose,
}: PanelProps<"patient-dashboard">) {
  return <DashboardPanel PatNum={PatNum} SheetDefNum={SheetDefNum} onClose={onClose} />;
}
