// SPDX-License-Identifier: AGPL-3.0-or-later
// Security (FormSecurity.cs): users, groups and their permissions, Windows accounts, badges, alert categories, and what goes for everybody.
import type { ComponentType } from "react";
import { useAddress } from "../../../app/address";
import { Link } from "../../../app/Link";
import { Segments } from "../../../ui/Segments";
import { groupAt } from "../entries";
import setup from "../Setup.module.css";
import { Back, SetupFrame } from "../SetupFrame";
import { Accounts } from "../security/Accounts";
import { Alerts } from "../security/Alerts";
import { Badges } from "../security/Badges";
import { Global } from "../security/Global";
import { Groups } from "../security/Groups";
import styles from "../security/Security.module.css";
import { Users } from "../security/Users";

type View = "users" | "groups" | "accounts" | "global" | "badges" | "alerts";
const views: Record<View, { text: string; Part: ComponentType }> = {
  users: { text: "Users", Part: Users },
  groups: { text: "User Groups", Part: Groups },
  accounts: { text: "Windows Accounts", Part: Accounts },
  global: { text: "Global Security Settings", Part: Global },
  badges: { text: "Security Badges", Part: Badges },
  alerts: { text: "Alert Categories", Part: Alerts },
};
const ofSecurity: readonly View[] = ["users", "groups", "accounts", "global"];
/** Entries of the old menu that are a part of this page. */
const byName: Readonly<Record<string, View>> = {
  Security: "users",
  "Security Add User": "users",
  "Security Badges": "badges",
  "Alert Categories": "alerts",
};

const address = "/setup/security";
const addressOf = (view: View) => (view === "users" ? address : `${address}?view=${view}`);

export default function Security() {
  const [{ view: typed = "users" }, setAddress] = useAddress();
  const view: View = typed in views ? (typed as View) : "users";
  const { Part } = views[view];
  const isMain = ofSecurity.includes(view);
  const entries = (groupAt(address)?.entries ?? []).filter(({ name }) => name !== "Security Add User");
  const side = (
    <nav aria-label="Setup" className={setup.side}>
      <Back />
      <h2>Users and Security</h2>
      <ul>
        {entries.map(({ name, address: own }) => {
          const part = byName[name];
          const isNow = part !== undefined && (part === view || (part === "users" && isMain));
          return (
            <li key={name}>
              <Link to={part ? addressOf(part) : own} className={setup.entry} aria-current={isNow ? "page" : undefined}>
                {name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
  return (
    <SetupFrame side={side}>
      <div className={styles.head}>
        <div>
          <h2>{isMain ? "Security" : views[view].text}</h2>
          <p className={styles.hint}>Setup &gt; Users and Security</p>
        </div>
        {isMain && (
          <Segments
            label="Part of Security"
            value={view}
            segments={ofSecurity.map((value) => ({ value, text: views[value].text }))}
            onChange={(next) => setAddress({ view: next === "users" ? undefined : next })}
          />
        )}
      </div>
      <Part />
    </SetupFrame>
  );
}
