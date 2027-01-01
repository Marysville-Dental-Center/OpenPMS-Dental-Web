// SPDX-License-Identifier: AGPL-3.0-or-later
// The super family: a row for each family, its guarantor and below the others. The practice chooses the columns.
import { useCallback, useMemo } from "react";
import type { Schemas } from "../../api/types";
import { usePatient } from "../../app/patient";
import { ShownPatientLink } from "../../app/ShownPatientLink";
import { Card } from "../../ui/Card";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import type { MenuEntries } from "../../ui/Menu";
import { Nothing } from "../../ui/States";
import { Actions, type Doing } from "./Actions";
import type { CardActions } from "./card-actions";
import type { DisplayField } from "./display-fields";
import styles from "./Family.module.css";
import type { Lists } from "./lists";
import { type SuperFamilyRow, superFamilyRows } from "./super-family";

const rowKey = (row: SuperFamilyRow) => row.PatNum;

function columnFor(field: DisplayField, shownFamily: number): Column<SuperFamilyRow> {
  const shared = {
    id: field.InternalName || `field ${field.Description}`,
    head: field.DescriptionOverride?.trim() || field.Description.trim() || field.InternalName,
  };
  if (field.InternalName === "Name")
    return {
      ...shared,
      // It takes the room that is left, and a long name goes on below.
      width: 150,
      grow: 1,
      isWrapped: true,
      text: (row) => [row.name, ...row.others.map((other) => `   ${other}`)].join("\n"),
      show: (row) => (
        <>
          <span className={styles.name}>
            {row.PatNum === shownFamily ? (
              <strong>{row.name}</strong>
            ) : (
              <ShownPatientLink PatNum={row.PatNum} to={`/patients/${row.PatNum}/family`}>
                {row.name}
              </ShownPatientLink>
            )}
            {row.isHead && <Mark kind="accent">Head</Mark>}
          </span>
          {row.others.length > 0 && <span className={styles.below}>{row.others.join("; ")}</span>}
        </>
      ),
    };
  return {
    ...shared,
    width: field.ColumnWidth || 80,
    align: "center",
    text:
      field.InternalName === "Stmt"
        ? (row) => (row.hasSuperBilling ? "X" : "")
        : (row) => (field.InternalName ? "" : (row.fields[field.Description] ?? "")),
  };
}

export function SuperFamily({
  answer,
  lists,
  actions,
  doing,
}: {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  actions: CardActions;
  doing: Doing;
}) {
  const { select } = usePatient();
  const { Guarantor, SuperFamily: number } = answer.Family;
  const rows = useMemo(() => superFamilyRows(answer, lists), [answer, lists]);
  const columns = useMemo(
    () => lists.fields("SuperFamilyGridCols").map((field) => columnFor(field, Guarantor)),
    [lists, Guarantor],
  );
  const go = useCallback((row: SuperFamilyRow) => void select(row.PatNum), [select]);
  const menu = useCallback(
    ([row]: readonly SuperFamilyRow[]): MenuEntries =>
      row && row.PatNum !== answer.PatNum ? [{ text: "Select this patient", onSelect: () => go(row) }] : [],
    [go, answer.PatNum],
  );
  return (
    <Card
      title="Super family"
      icon="family"
      actions={<Actions of={actions} doing={doing} more="More for the super family" />}
    >
      {number ? (
        <div className={styles.whole}>
          <Grid label="Super family" rows={rows} columns={columns} rowKey={rowKey} onOpen={go} menu={menu} />
        </div>
      ) : (
        <Nothing>This patient is in no super family.</Nothing>
      )}
    </Card>
  );
}
