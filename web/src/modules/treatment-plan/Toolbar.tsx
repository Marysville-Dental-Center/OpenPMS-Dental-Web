// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons of the page, where the Windows app has them. None of them works yet: each changes something, or leads to a place that isn't
// built.
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Later, laterEntry } from "./Later";
import type { Lists } from "./lists";
import styles from "./TreatmentPlan.module.css";

const before = ["PreAuthorization", "Discount", "Update Fees", "Lab Case"];
const after = ["Print TP", "Email TP", "Sign TP", "Add Procs"];
const ofRows = ["Save TP", "Delete", "Plan Appt", "Plan + Release", "Schedule"];

export function Toolbar({ lists }: { lists: Lists }) {
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Treatment Plan">
      {before.map((name) => (
        <Later key={name} kind="subtle">
          {name}
        </Later>
      ))}
      {lists.consents.length > 0 ? (
        <MenuButton kind="subtle" entries={lists.consents.map((name) => laterEntry(name))}>
          Consent
        </MenuButton>
      ) : (
        <Later kind="subtle">Consent</Later>
      )}
      {after.map((name) => (
        <Later key={name} kind="subtle" {...(name === "Print TP" && { icon: "print" as const })}>
          {name}
        </Later>
      ))}
      {lists.links.length > 0 && <span className={styles.divider} />}
      {lists.links.map((name) => (
        <Later key={name} kind="subtle">
          {name}
        </Later>
      ))}
    </div>
  );
}

/** What is done with the selected procedures. */
export const RowButtons = () => ofRows.map((name) => <Later key={name}>{name}</Later>);

/** On a tablet all of it is one menu. */
export function ToolMenu({ lists }: { lists: Lists }) {
  const entries: MenuEntries = [
    ...before.map((name) => laterEntry(name)),
    ...(lists.consents.length > 0
      ? lists.consents.map((name) => laterEntry(`Consent: ${name}`))
      : [laterEntry("Consent")]),
    ...after.map((name) => laterEntry(name)),
    ...(lists.links.length > 0 ? (["line"] as const) : []),
    ...lists.links.map((name) => laterEntry(name)),
  ];
  return <MenuButton entries={entries}>More</MenuButton>;
}

/** The priorities that can be set, in the practice's colors. */
export const settable = (lists: Lists) => [
  { DefNum: 0, name: "no priority", color: undefined },
  ...[...lists.priorities.values()].filter((priority) => !priority.isHidden),
];

export function Priorities({ lists }: { lists: Lists }) {
  return (
    <div className={styles.priorities}>
      {settable(lists).map(({ DefNum, name, color }) => (
        <Later key={DefNum}>
          {color && <span className={styles.dot} style={{ backgroundColor: color }} aria-hidden="true" />}
          {name}
        </Later>
      ))}
    </div>
  );
}
