// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { usePatient } from "../../app/patient";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import type { DisplayField } from "./display-fields";
import styles from "./Family.module.css";
import { laterEntry, useLocks } from "./later";
import type { Lists } from "./lists";
import { head } from "./looks";
import { Part, Whole } from "./Part";
import { PersonLink } from "./PersonLink";
import { type SuperFamilyRow, superFamilyRows } from "./super-family";

const rowKey = (row: SuperFamilyRow) => row.PatNum;

function columnFor(field: DisplayField, shownFamily: number): Column<SuperFamilyRow> {
  const shared = {
    id: field.InternalName || `field ${field.Description}`,
    head: field.DescriptionOverride?.trim() || field.Description.trim() || field.InternalName,
    width: field.ColumnWidth || 80,
  };
  if (field.InternalName === "Name")
    return {
      ...shared,
      grow: 1,
      isWrapped: true,
      text: (row) => [row.name, ...row.others.map((other) => `   ${other}`)].join("\n"),
      show: (row) => (
        <>
          {row.PatNum === shownFamily ? row.name : <PersonLink PatNum={row.PatNum} name={row.name} />}
          {row.others.map((other, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two of one name are possible, and nothing else is known of them
            <span key={at} className={styles.other}>
              {other}
            </span>
          ))}
        </>
      ),
      look: (row) => (row.isHead ? head() : undefined),
    };
  return {
    ...shared,
    align: "center",
    text:
      field.InternalName === "Stmt"
        ? (row) => (row.hasSuperBilling ? "X" : "")
        : (row) => (field.InternalName ? "" : (row.fields[field.Description] ?? "")),
  };
}

export function SuperFamily({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const { select } = usePatient();
  const { edit, disband } = useLocks();
  const { Guarantor, SuperFamily: number } = answer.Family;
  const rows = useMemo(() => superFamilyRows(answer, lists), [answer, lists]);
  const columns = useMemo(
    () => lists.fields("SuperFamilyGridCols").map((field) => columnFor(field, Guarantor)),
    [lists, Guarantor],
  );
  const [selected, setSelected] = useState<ReadonlySet<Key>>(() => new Set([Guarantor]));
  const changes = useMemo<MenuEntries>(() => {
    const none = !number && { needs: undefined, why: "This patient is in no super family." };
    return [
      laterEntry("Remove from super family", { ...edit, ...none }),
      laterEntry("Disband super family", { isDanger: true, ...disband, ...none }),
    ];
  }, [number, edit, disband]);
  const menu = useCallback(
    ([row]: readonly SuperFamilyRow[]): MenuEntries => [
      ...(row && row.PatNum !== answer.PatNum
        ? [{ text: "Select this patient", onSelect: () => void select(row.PatNum) }]
        : []),
      ...changes,
    ],
    [select, changes, answer.PatNum],
  );
  return (
    <Part
      title="Super Family"
      actions={
        <>
          <Button icon="add" {...edit}>
            Add to super family
          </Button>
          <MenuButton kind="subtle" icon="more" iconOnly entries={changes}>
            More for the super family
          </MenuButton>
        </>
      }
    >
      {number ? (
        <Whole>
          <Grid
            label="Super Family"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            selected={selected}
            onSelect={setSelected}
            menu={menu}
          />
        </Whole>
      ) : (
        <p>This patient is in no super family.</p>
      )}
    </Part>
  );
}
