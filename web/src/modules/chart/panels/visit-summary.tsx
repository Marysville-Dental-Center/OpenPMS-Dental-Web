// SPDX-License-Identifier: AGPL-3.0-or-later
// Visit Summary beside any page: openPanel("visit-summary", { PatNum, AptNum, day }).
import type { PanelProps } from "../../../app/panels";
import { VisitSummary } from "../documents/VisitSummary";

export default function Summary({ inputs: { PatNum, AptNum, day }, onClose }: PanelProps<"visit-summary">) {
  return <VisitSummary key={PatNum} PatNum={PatNum} AptNum={AptNum} day={day} onClose={onClose} />;
}
