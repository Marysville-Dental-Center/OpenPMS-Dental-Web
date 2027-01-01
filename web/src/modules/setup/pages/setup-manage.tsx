// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Manage, by the word in the address. docs/pages/setup-manage.md.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { Automations } from "../manage/Automations";
import { Email } from "../manage/Email";
import { Inventory } from "../manage/Inventory";
import { Messaging, MessagingButtons } from "../manage/Messaging";
import { Reports } from "../manage/Reports";
import { Tasks } from "../manage/Tasks";
import { TimeCards } from "../manage/TimeCards";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  automation: Automations,
  "e-mail": Email,
  inventory: Inventory,
  messaging: Messaging,
  "messaging-buttons": MessagingButtons,
  reports: Reports,
  tasks: Tasks,
  "time-cards": TimeCards,
};

export default function SetupManagePage({ page = "automation" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-manage" isPart />}</SetupFrame>;
}
