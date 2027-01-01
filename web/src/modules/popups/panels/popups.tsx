// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel that the patient's header opens.
import type { PanelProps } from "../../../app/panels";
import { PopupsPanel } from "../PopupsPanel";

export default function Popups({ inputs: { PatNum }, onClose }: PanelProps<"popups">) {
  return <PopupsPanel key={PatNum} PatNum={PatNum} onClose={onClose} />;
}
