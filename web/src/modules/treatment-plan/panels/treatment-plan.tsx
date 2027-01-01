// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of a plan, also for other modules. They know its number only, so it finds out itself what kind of plan it is.
import { useQueryClient } from "@tanstack/react-query";
import type { Answer } from "../../../api/client";
import { useApi } from "../../../app/data";
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { isSaved, type Screen } from "../answers";
import { CurrentPlanPanel, gone, Read, SavedPlanPanel } from "../PlanPanels";

export default function TreatmentPlanPanel({ inputs, onClose }: PanelProps<"treatment-plan">) {
  if ("TreatPlanNum" in inputs) return <OfPlan TreatPlanNum={inputs.TreatPlanNum} onClose={onClose} />;
  return (
    <Panel title="New TP" onClose={onClose}>
      <p>Not here yet: use the Windows app. There it is the button New TP in Treatment Plan.</p>
    </Panel>
  );
}

function OfPlan({ TreatPlanNum, onClose }: { TreatPlanNum: number; onClose: () => void }) {
  const memory = useQueryClient();
  // The page of the patient has read all plans already, so there the first question is saved.
  const shown = memory
    .getQueriesData<Answer<Screen>>({ queryKey: ["getTreatPlanModule"] })
    .flatMap(([, answer]) => answer?.data.TreatPlans.map((plan) => ({ ...plan, PatNum: answer.data.PatNum })) ?? [])
    .find((plan) => plan.TreatPlanNum === TreatPlanNum);
  const answer = useApi("getTreatPlan", { Path: { TreatPlanNum } }, { isOn: shown === undefined });
  const plan = shown ?? answer.data?.data;
  if (!plan?.PatNum || !plan.TPStatus)
    return (
      <Panel title="Treatment Plan" onClose={onClose}>
        <Read data={undefined} error={answer.error} retry={() => void answer.refetch()} gone={gone}>
          {() => null}
        </Read>
      </Panel>
    );
  const Of = isSaved({ TPStatus: plan.TPStatus }) ? SavedPlanPanel : CurrentPlanPanel;
  return <Of PatNum={plan.PatNum} TreatPlanNum={TreatPlanNum} onClose={onClose} />;
}
