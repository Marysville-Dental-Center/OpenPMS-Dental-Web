// SPDX-License-Identifier: AGPL-3.0-or-later
// What the sections of the page are made of: a card with a list from edge to edge, and buttons that say why they can't be used.
import type { ReactNode } from "react";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { type Arrangement, type Column, inOrder, isShown } from "../../ui/grid/arrange";
import { Icon, type IconName } from "../../ui/Icon";
import { MenuButton } from "../../ui/Menu";
import { Nothing } from "../../ui/States";
import styles from "./Account.module.css";
import { type Action, asMenu, blockOf, buttonsOf, type Doing, inOneMenu } from "./actions";

/** A card with a list: as high as its rows, so that the page scrolls and not the list. `none` stands there instead when it is empty. */
export function Part({
  title,
  actions,
  none,
  foot,
  children,
}: {
  title: string;
  actions?: ReactNode;
  none?: string | false;
  /** Below the list. */
  foot?: string;
  children: ReactNode;
}) {
  return (
    <Card title={title} actions={actions} isFlush>
      {none ? (
        <div className={styles.none}>
          <Nothing>{none}</Nothing>
        </div>
      ) : (
        children
      )}
      {foot && !none && <p className={styles.foot}>{foot}</p>}
    </Card>
  );
}

/** `isTall`: a long list, which scrolls by itself. */
export const List = ({ isTall, children }: { isTall?: boolean; children: ReactNode }) => (
  <div className={isTall ? `${styles.list} ${styles.tall}` : styles.list}>{children}</div>
);

/** With a color of the practice as a strip at the left edge of each row. */
export function striped<Row>(
  columns: readonly Column<Row>[],
  colorOf: (row: Row) => string | undefined,
  arrangement: Arrangement = {},
): readonly Column<Row>[] {
  const first = inOrder(columns, arrangement).find((column) => isShown(column, arrangement));
  return columns.map((column) => {
    if (column !== first) return column;
    const show = (row: Row) => {
      const color = colorOf(row);
      return (
        <>
          {color && <i className={styles.strip} style={{ backgroundColor: color }} />}
          {column.show ? column.show(row) : column.text(row)}
        </>
      );
    };
    return { ...column, show };
  });
}

/** In these columns a check mark stands for the X that is copied. */
export const ticked = <Row,>(columns: readonly Column<Row>[], ...ids: readonly string[]): readonly Column<Row>[] =>
  columns.map((column) => {
    if (!ids.includes(column.id)) return column;
    const show = (row: Row) =>
      column.text(row) && (
        <>
          <Icon name="check" />
          <span className="only-read">Yes</span>
        </>
      );
    return { ...column, show };
  });

/** A button for one action. Where it is shorter than the name in Open PMS, the name is read out and shown with it. */
export function ActionButton({
  action,
  icon,
  onPress,
  runs,
}: {
  action: Action;
  icon?: IconName;
  /** Does it. Without it the action isn't there yet. */
  onPress?: (() => void) | undefined;
  /** The same for what is in its menu. */
  runs?: Doing;
}) {
  const { missing } = useRights();
  const { notYet, ...rest } = action;
  const { why, needs } = blockOf(onPress ? rest : action, missing);
  const button = (
    <Button
      kind={action.isMain ? "primary" : "plain"}
      needs={needs}
      why={action.short !== action.name && why ? `${action.name}. ${why}` : why}
      {...(icon && { icon })}
      {...(onPress && { onPress })}
    >
      {action.short}
    </Button>
  );
  if (!action.menu) return button;
  return (
    <span className={styles.split}>
      {button}
      <MenuButton
        kind={action.isMain ? "primary" : "plain"}
        icon="down"
        iconOnly
        entries={asMenu(action.menu, missing, runs)}
      >
        {`More for ${action.short}`}
      </MenuButton>
    </span>
  );
}

/** What one does here: the three buttons, and all else under "...". */
export function PageActions({
  actions,
  runs,
}: {
  actions: readonly Action[];
  /** What can be done here already, by its id. */
  runs: Doing;
}) {
  const { missing } = useRights();
  const buttons = buttonsOf(actions, missing);
  return (
    <>
      {buttons.map((one) => (
        <ActionButton key={one.id} action={one} onPress={runs[one.id]} runs={runs} />
      ))}
      <MenuButton
        entries={inOneMenu(
          actions.filter((one) => !buttons.includes(one)),
          missing,
          runs,
        )}
        icon="more"
        iconOnly
      >
        More actions
      </MenuButton>
    </>
  );
}

/** "Add" at the head of a list, for what its records are made with. Nothing when it isn't there for anybody. */
export function Add({ action, runs, onPress }: { action: Action | undefined; runs?: Doing; onPress?: () => void }) {
  const { missing } = useRights();
  if (!action) return null;
  if (!action.menu) return <ActionButton action={{ ...action, short: "Add" }} icon="add" onPress={onPress} />;
  return (
    <MenuButton entries={asMenu(action.menu, missing, runs)} icon="add" iconAfter={undefined}>
      Add
    </MenuButton>
  );
}
