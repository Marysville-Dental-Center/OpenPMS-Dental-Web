// SPDX-License-Identifier: AGPL-3.0-or-later
// Materials Used of procedures, for other pages: Materials in Edit Procedure.
import type { PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { MaterialsPanel } from "../supplies/MaterialsPanel";
import { usePractice } from "../supplies/usePractice";

declare module "../../../app/panels" {
  interface PanelInputs {
    supplies: { ProcNums: readonly number[] };
  }
}

export default function Materials({ inputs, onClose }: PanelProps<"supplies">) {
  const practice = usePractice();
  if (practice.isThere)
    return <MaterialsPanel ProcNums={inputs.ProcNums} practice={practice} onDone={() => {}} onClose={onClose} />;
  const { title, text, request } = practice.error ? troubleOf(practice.error) : {};
  return (
    <Panel title="Materials Used" onClose={onClose} isWide>
      {practice.error ? (
        <Failed title={title ?? ""} request={request} onRetry={practice.retry}>
          <p>{text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
