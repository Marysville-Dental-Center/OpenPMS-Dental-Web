// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Empty } from "../../../ui/States";
import { AllTools } from "../AllTools";
import { FamilyBalancer } from "../jobs/FamilyBalancer";
import { MoveSubscribers } from "../jobs/MoveSubscribers";
import type { JobName } from "../jobs/names";
import { StatusSetter } from "../jobs/StatusSetter";
import { ClosePaymentPlans, ProcedureLock, TelephoneNumbers } from "../jobs/small";
import { ToolsFrame } from "../ToolsFrame";

const pageOf: Readonly<Record<JobName, ComponentType>> = {
  "close-payment-plans": ClosePaymentPlans,
  "family-balancer": FamilyBalancer,
  "move-subscribers": MoveSubscribers,
  "patient-status-setter": StatusSetter,
  "procedure-lock-tool": ProcedureLock,
  "telephone-numbers": TelephoneNumbers,
};

export default function Tools({ page }: PageProps) {
  if (page === undefined) return <AllTools />;
  const Page = (pageOf as Readonly<Record<string, ComponentType | undefined>>)[page];
  if (Page) return <Page key={page} />;
  return (
    <ToolsFrame title="Tools">
      <Empty title="There is no such tool">
        <p>The others stand at the left.</p>
      </Empty>
    </ToolsFrame>
  );
}
