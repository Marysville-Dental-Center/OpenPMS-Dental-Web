// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Chart > EHR (FormEhrSetup.cs): each of its windows by the word in the address. docs/pages/setup-ehr.md.
import type { ComponentType } from "react";
import { useAddress } from "../../../app/address";
import { Link } from "../../../app/Link";
import { CdsUsers } from "../ehr/CdsUsers";
import { Education } from "../ehr/Education";
import styles from "../ehr/Ehr.module.css";
import { Identifiers } from "../ehr/Registry";
import { Reminders } from "../ehr/Reminders";
import { Settings } from "../ehr/Settings";
import { Manufacturers, ProviderKeys, Units, Vaccines } from "../ehr/SmallLists";
import { Triggers } from "../ehr/Triggers";
import { SetupFrame } from "../SetupFrame";

const views: readonly (readonly [id: string, name: string, View: ComponentType])[] = [
  ["triggers", "CDS Triggers", Triggers],
  ["users", "CDS Users", CdsUsers],
  ["settings", "EHR Settings", Settings],
  ["reminders", "Reminder Rules", Reminders],
  ["education", "Educational Resources", Education],
  ["vaccines", "Vaccine Def", Vaccines],
  ["manufacturers", "Drug Manufacturer", Manufacturers],
  ["units", "Drug Unit", Units],
  ["providers", "Provider Keys", ProviderKeys],
  ["identifiers", "Internal OID Registry", Identifiers],
];

export default function SetupEhr() {
  const [{ view }] = useAddress();
  const [now, , View] = views.find(([id]) => id === view) ?? views[0] ?? ["", "", Triggers];
  return (
    <SetupFrame>
      <nav aria-label="EHR" className={styles.tabs}>
        {views.map(([id, name]) => (
          <Link
            key={id}
            to={id === "triggers" ? "/setup/ehr" : `/setup/ehr?view=${id}`}
            aria-current={id === now ? "page" : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
      <View key={now} />
    </SetupFrame>
  );
}
