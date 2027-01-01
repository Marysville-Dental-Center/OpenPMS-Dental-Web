// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Account, by the word in the address.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { Dunnings } from "../account/Dunnings";
import { PayPlanTemplates } from "../account/PayPlanTemplates";
import { Allocations, CardProcedures, ElectronicBilling } from "../account/Settings";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  allocations: Allocations,
  "default-cc-procedures": CardProcedures,
  "dunning-messages": Dunnings,
  "electronic-billing": ElectronicBilling,
  "pay-plan-templates": PayPlanTemplates,
};

export default function SetupAccount({ page = "allocations" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-account" isPart />}</SetupFrame>;
}
