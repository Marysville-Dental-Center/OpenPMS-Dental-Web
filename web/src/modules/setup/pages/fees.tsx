// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee schedules: the list, groups of clinics, the tools, and insurance plans with the wrong one.
import type { ComponentType } from "react";
import { useAddress } from "../../../app/address";
import { Link } from "../../../app/Link";
import { Segments } from "../../../ui/Segments";
import { groupAt } from "../entries";
import styles from "../fee-schedules/FeeSchedules.module.css";
import { Groups } from "../fee-schedules/Groups";
import { Plans } from "../fee-schedules/Plans";
import { Schedules } from "../fee-schedules/Schedules";
import { Tools } from "../fee-schedules/Tools";
import setup from "../Setup.module.css";
import { Back, SetupFrame } from "../SetupFrame";

type View = "schedules" | "groups" | "tools" | "plans";
const views: Record<View, { text: string; Part: ComponentType }> = {
  schedules: { text: "Fee Schedules", Part: Schedules },
  groups: { text: "Groups", Part: Groups },
  tools: { text: "Fee Tools", Part: Tools },
  plans: { text: "Check Ins Plans", Part: Plans },
};
const address = "/setup/fees";

export default function Fees() {
  const [{ view: typed = "schedules" }, setAddress] = useAddress();
  const view: View = typed in views ? (typed as View) : "schedules";
  const { Part } = views[view];
  const group = groupAt(address);
  const side = (
    <nav aria-label="Setup" className={setup.side}>
      <Back />
      <h2>{group?.title}</h2>
      <ul>
        {(group?.entries ?? []).map((entry) => {
          const isGroups = entry.name === "Fee Schedule Groups";
          const isNow = entry.address === address && isGroups === (view === "groups");
          return (
            <li key={entry.name}>
              <Link
                to={isGroups ? `${address}?view=groups` : entry.address}
                className={setup.entry}
                aria-current={isNow ? "page" : undefined}
              >
                {entry.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
  return (
    <SetupFrame side={side}>
      <div className={styles.top}>
        <Segments
          label="Part of Fee Schedules"
          value={view}
          segments={(Object.keys(views) as View[]).map((value) => ({ value, text: views[value].text }))}
          onChange={(next) => setAddress({ view: next === "schedules" ? undefined : next })}
        />
      </div>
      <Part />
    </SetupFrame>
  );
}
