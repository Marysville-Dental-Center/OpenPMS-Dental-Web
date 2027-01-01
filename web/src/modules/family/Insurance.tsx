// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { insuranceTable, type PlanRow } from "./insurance-rows";
import { later, laterEntry } from "./later";
import { useLinks } from "./links";
import type { Lists } from "./lists";
import { note, pending } from "./looks";
import { Part, Whole } from "./Part";

const rowKey = (row: PlanRow) => row.key;
const rowLook = (row: PlanRow) => row.look;

const opens = { plan: "Edit insurance plan", pending: "Review pending insurance", discount: "Edit discount plan" };

export function Insurance({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const today = useToday();
  const links = useLinks();
  const table = useMemo(() => insuranceTable(answer, lists, today), [answer, lists, today]);
  const columns = useMemo<readonly Column<PlanRow>[]>(
    () => [
      {
        id: "label",
        head: "Field",
        width: table.title === "Discount Plan" ? 170 : 150,
        text: (row) => row.label,
        isWrapped: true,
      },
      ...table.columns.map(
        ({ id, head, kind }): Column<PlanRow> => ({
          id,
          head,
          width: 170,
          grow: 1,
          text: (row) => row.values[id] ?? "",
          look: (row) => (kind === "pending" ? pending(row.look?.ground) : row.isNote ? note() : undefined),
          isWrapped: true,
        }),
      ),
    ],
    [table],
  );
  const ofPlans = useMemo<MenuEntries>(
    () => [
      ...table.columns.map(({ head, kind }) => laterEntry(`${opens[kind]}: ${head}`, { icon: "edit" })),
      ...(table.columns.some(({ kind }) => kind === "plan")
        ? [laterEntry("Insurance history", { icon: "history" })]
        : []),
    ],
    [table],
  );
  const menu = useCallback(
    (chosen: readonly PlanRow[]): MenuEntries => [
      ...ofPlans,
      ...links(chosen.flatMap((row) => Object.values(row.values))),
    ],
    [ofPlans, links],
  );
  const hasPlans = answer.Insurance?.some((one) => one.PatNum === answer.PatNum && one.Items.length > 0);
  const hasLost = answer.InvalidPatPlans?.some((one) => one.PatNum === answer.PatNum);
  const more: MenuEntries = [
    ...ofPlans,
    laterEntry("Plans for family"),
    laterEntry("Drop discount plan", answer.DiscountPlanSub ? {} : { why: "This patient has no discount plan." }),
  ];
  return (
    <Part
      title={table.title}
      actions={
        <>
          <Button icon="add" {...later}>
            Add insurance
          </Button>
          <Button {...later}>Discount plan</Button>
          <MenuButton kind="subtle" icon="more" iconOnly entries={more}>
            More for insurance
          </MenuButton>
        </>
      }
    >
      {answer.DiscountPlanSub && hasPlans && (
        <p>This patient has insurance too. It doesn't show while there is a discount plan.</p>
      )}
      {hasLost && <p>An insurance of this patient doesn't show: its plan or its subscriber is gone.</p>}
      <Whole>
        <Grid
          label={table.title}
          rows={table.rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          menu={menu}
          empty="No insurance."
        />
      </Whole>
    </Part>
  );
}
