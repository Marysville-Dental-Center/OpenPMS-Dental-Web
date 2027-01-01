// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { usePatient } from "../../app/patient";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type RowLook } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { laterEntry, useLocks } from "./later";
import type { Lists } from "./lists";
import { overdue } from "./looks";
import { type MemberRow, memberRows } from "./members";
import { Part, Whole } from "./Part";
import { PersonLink } from "./PersonLink";
import { date } from "./words";

const columns: readonly Column<MemberRow>[] = [
  {
    id: "name",
    head: "Name",
    width: 140,
    grow: 1,
    text: (row) => row.name,
    show: (row) => (row.isShown ? row.name : <PersonLink PatNum={row.PatNum} name={row.name} />),
  },
  { id: "position", head: "Position", width: 76, text: (row) => row.position },
  { id: "gender", head: "Gender", width: 70, text: (row) => row.gender },
  { id: "status", head: "Status", width: 76, text: (row) => row.status },
  { id: "age", head: "Age", width: 60, text: (row) => row.age, sortBy: (row) => row.years },
  {
    id: "recall",
    head: "Recall Due",
    width: 96,
    text: (row) => date(row.recall),
    sortBy: (row) => row.recall,
    look: (row) => (row.isOverdue ? overdue() : undefined),
  },
];
const rowKey = (row: MemberRow) => row.PatNum;
const rowLook = (row: MemberRow): RowLook | undefined => (row.isGuarantor ? { isBold: true } : undefined);

export function FamilyMembers({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const today = useToday();
  const { select } = usePatient();
  const { edit } = useLocks();
  const rows = useMemo(() => memberRows(answer, lists, today), [answer, lists, today]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(() => new Set([answer.PatNum]));
  const changes = useMemo<MenuEntries>(
    () => [
      laterEntry("Edit patient", { icon: "edit", ...edit }),
      laterEntry("Set as guarantor", edit),
      laterEntry("Move to another family", edit),
      laterEntry("Delete family member", { icon: "delete", isDanger: true, ...edit }),
    ],
    [edit],
  );
  const menu = useCallback(
    ([row]: readonly MemberRow[]): MenuEntries => [
      ...(row && !row.isShown ? [{ text: "Select this patient", onSelect: () => void select(row.PatNum) }] : []),
      ...changes,
    ],
    [select, changes],
  );
  return (
    <Part
      title="Family Members"
      actions={
        <>
          <Button icon="add" {...edit}>
            Add
          </Button>
          <MenuButton kind="subtle" icon="more" iconOnly entries={changes}>
            More for family members
          </MenuButton>
        </>
      }
    >
      <Whole>
        <Grid
          label="Family Members"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          selected={selected}
          onSelect={setSelected}
          menu={menu}
        />
      </Whole>
    </Part>
  );
}
