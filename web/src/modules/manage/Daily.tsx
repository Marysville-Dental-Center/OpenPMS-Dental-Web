// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons of the group Daily, as ways to the pages (ControlManage: groupBox3). Each page says itself which permission it needs.
import { useRouter } from "@tanstack/react-router";
import { isPrefOn, type Lists, useLists } from "../../app/lists";
import { addressFor, isBuilt } from "../../app/places";
import { Card } from "../../ui/Card";
import type { IconName } from "../../ui/Icon";
import { Mark } from "../../ui/Mark";
import { LinkRow, Rows } from "../../ui/Rows";

type Practice = Lists<"Prefs" | "Programs">;

interface Way {
  place: string;
  name: string;
  icon: IconName;
  /** Not every practice uses it. Without it the button is always there. */
  isUsed?: (practice: Practice) => boolean;
}

export const ways: readonly Way[] = [
  { place: "claims-send", name: "Send Claims", icon: "insurance" },
  { place: "insurance-payments", name: "Batch Ins", icon: "insurance" },
  { place: "billing", name: "Billing", icon: "letter" },
  { place: "deposits", name: "Deposits", icon: "account" },
  { place: "supplies", name: "Supply Inventory", icon: "treatmentPlan" },
  {
    place: "collections",
    name: "Collections",
    icon: "call",
    isUsed: ({ Programs }) => Programs.some((one) => one.ProgName === "Transworld" && one.Enabled),
  },
  { place: "maintenance", name: "Maintenance", icon: "settings" },
  { place: "tasks", name: "Tasks", icon: "tasks" },
  { place: "backup", name: "Backup", icon: "lock" },
  { place: "accounting", name: "Accounting", icon: "forms" },
  { place: "email", name: "Emails", icon: "mail" },
  { place: "eras", name: "ERAs", icon: "insurance" },
  {
    place: "plan-import",
    name: "Import Ins Plans",
    icon: "family",
    isUsed: ({ Prefs }) => !isPrefOn(Prefs, "EasyHidePublicHealth"),
  },
  { place: "workflow", name: "Workflow", icon: "chain" },
  { place: "daycare", name: "Daycare", icon: "family", isUsed: ({ Prefs }) => isPrefOn(Prefs, "ChildDaycare") },
];

export function Daily() {
  const router = useRouter();
  const { lists } = useLists("Prefs", "Programs");
  // Until the practice's settings are there, or without them, those show that every practice has.
  const shown = ways.filter(({ isUsed }) => !isUsed || (lists && isUsed(lists)));
  return (
    <Card title="Daily" icon="appointments">
      <Rows label="Daily">
        {shown.map(({ place, name, icon }) => (
          <LinkRow
            key={place}
            icon={icon}
            title={name}
            aside={!isBuilt(place) && <Mark>Windows app</Mark>}
            onOpen={() => router.history.push(addressFor(place) ?? `/where/${place}`)}
          />
        ))}
      </Rows>
    </Card>
  );
}
