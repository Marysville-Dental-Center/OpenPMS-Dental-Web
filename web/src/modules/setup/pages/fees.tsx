// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee schedules: the list, groups of clinics, the tools, and insurance plans with the wrong one.
import type { ComponentType } from "react";
import { useAddress } from "../../../app/address";
import { Segments } from "../../../ui/Segments";
import styles from "../fee-schedules/FeeSchedules.module.css";
import { Groups } from "../fee-schedules/Groups";
import { Plans } from "../fee-schedules/Plans";
import { Schedules } from "../fee-schedules/Schedules";
import { Tools } from "../fee-schedules/Tools";
import { SetupFrame } from "../SetupFrame";

type View = "schedules" | "groups" | "tools" | "plans";
const views: Record<View, { text: string; Part: ComponentType }> = {
  schedules: { text: "Fee Schedules", Part: Schedules },
  groups: { text: "Groups", Part: Groups },
  tools: { text: "Fee Tools", Part: Tools },
  plans: { text: "Check Ins Plans", Part: Plans },
};

export default function Fees() {
  const [{ view: typed = "schedules" }, setAddress] = useAddress();
  const view: View = typed in views ? (typed as View) : "schedules";
  const { Part } = views[view];
  return (
    <SetupFrame>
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
