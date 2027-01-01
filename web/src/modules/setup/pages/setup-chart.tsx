// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Chart, by the word in the address.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { AutoCodes } from "../chart/AutoCodes";
import { CodeGroups } from "../chart/CodeGroups";
import { Ortho } from "../chart/Ortho";
import { Perio } from "../chart/Perio";
import { Prescriptions } from "../chart/Prescriptions";
import { ProcButtons } from "../chart/ProcButtons";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  "auto-codes": AutoCodes,
  "code-groups": CodeGroups,
  ortho: Ortho,
  perio: Perio,
  prescriptions: Prescriptions,
  "procedure-buttons": ProcButtons,
};

export default function SetupChart({ page = "procedure-buttons" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-chart" isPart />}</SetupFrame>;
}
