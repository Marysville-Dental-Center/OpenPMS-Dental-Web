// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Advanced Setup, by the word in the address. docs/pages/setup-advanced.md.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { DataPaths } from "../advanced/DataPaths";
import { HieSetup } from "../advanced/Hie";
import { ScheduledProcesses } from "../advanced/ScheduledProcesses";
import { SshHostKeys } from "../advanced/SshHostKeys";
import { PreferencePage } from "../manage/PreferencePage";
import { featuresPage } from "../manage/pages";
import { SetupFrame } from "../SetupFrame";

const ShowFeatures = () => (
  <PreferencePage page={featuresPage} where="Setup > Advanced Setup > Show Features" right="ShowFeatures" />
);
const pages: Readonly<Record<string, ComponentType>> = {
  "data-paths": DataPaths,
  hie: HieSetup,
  "scheduled-processes": ScheduledProcesses,
  "show-features": ShowFeatures,
  "ssh-host-keys": SshHostKeys,
};

export default function SetupAdvancedPage({ page = "show-features" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-advanced" isPart />}</SetupFrame>;
}
