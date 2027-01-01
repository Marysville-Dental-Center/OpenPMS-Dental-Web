// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, type Ref, useId } from "react";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { MenuButton } from "../../ui/Menu";
import styles from "./Account.module.css";
import { type Action, asMenu, blockOf } from "./actions";

/** A section of the page: its heading, what can be done with it, and what it shows. It fits into any width and knows no other. */
export function Part({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={styles.part}>
      <div className={styles.partHead}>
        <h2 id={id}>{title}</h2>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** A list as high as its rows: the page scrolls, and not the list. */
export const Whole = ({ children }: { children: ReactNode }) => <div className={styles.whole}>{children}</div>;

/** A long list: it scrolls by itself. */
export const Tall = ({ children, ref }: { children: ReactNode; ref?: Ref<HTMLDivElement> }) => (
  <div ref={ref} className={styles.tall}>
    {children}
  </div>
);

/** All actions in one menu, until the page gives each its place. What opens a menu itself stands with its entries below it. */
export function ActionMenu({ title, actions }: { title: string; actions: readonly Action[] }) {
  const { missing } = useRights();
  const entries = actions.flatMap((one, index) => [
    ...(index > 0 && one.menu ? (["line"] as const) : []),
    ...asMenu([one], missing),
    ...asMenu(one.menu ?? [], missing).map((entry) =>
      entry === "line" ? entry : { ...entry, text: `${one.name} > ${entry.text}` },
    ),
  ]);
  return (
    <MenuButton entries={entries} icon="more" iconOnly kind="subtle">
      {title}
    </MenuButton>
  );
}

/** A button for one action. Where it is shorter than the name in Open PMS, the name is read out and shown with it. */
export function ActionButton({ action }: { action: Action }) {
  const { missing } = useRights();
  const { why, needs } = blockOf(action, missing);
  const isShorter = action.short !== action.name;
  return (
    <Button
      kind={action.isMain ? "primary" : "plain"}
      needs={needs}
      why={isShorter && why ? `${action.name}. ${why}` : why}
    >
      {action.short}
    </Button>
  );
}
