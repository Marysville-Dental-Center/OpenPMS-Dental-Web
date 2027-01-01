// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PanelProps } from "../../../app/panels";
import { ProcedurePanel } from "../procedure/ProcedurePanel";

export default function Procedure({ inputs: { ProcNum }, onClose }: PanelProps<"procedure">) {
  return <ProcedurePanel key={ProcNum} ProcNum={ProcNum} onClose={onClose} />;
}
