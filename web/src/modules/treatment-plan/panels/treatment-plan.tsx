// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of a plan, also for other modules. They know its number only, so it finds out itself what kind of plan it is.
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import type { Answer } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { isSaved, type Screen } from "../answers";
import { CurrentPlanPanel } from "../CurrentPlanPanel";
import { gone, Read } from "../Read";
import { SavedPlanPanel } from "../SavedPlanPanel";

export default function TreatmentPlanPanel({ inputs, onClose }: PanelProps<"treatment-plan">) {
  if ("TreatPlanNum" in inputs) return <OfPlan TreatPlanNum={inputs.TreatPlanNum} onClose={onClose} />;
  return <NewPlan PatNum={inputs.PatNum} onClose={onClose} />;
}

function NewPlan({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const [, setAddress] = useAddress();
  const path = useLocation({ select: (location) => location.pathname });
  // On the page of the plans the new one is the one that shows then.
  const show = (TreatPlanNum: number) => {
    if (path.endsWith("/treatment-plan")) setAddress({ plan: String(TreatPlanNum) }, { replace: true });
  };
  return <CurrentPlanPanel PatNum={PatNum} TreatPlanNum={null} onCreated={show} onClose={onClose} />;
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
