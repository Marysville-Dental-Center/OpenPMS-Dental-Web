// SPDX-License-Identifier: AGPL-3.0-or-later
// The same person with other specialties: the original first.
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
import styles from "./Family.module.css";
import type { Lists } from "./lists";
import { clinic, nameLF } from "./words";

interface CloneRow {
  PatNum: number;
  name: string;
  clinic: string;
  specialty: string;
  isOriginal: boolean;
  isShown: boolean;
}

const nameColumn: Column<CloneRow> = {
  id: "name",
  head: "Name",
  width: 120,
  grow: 1,
  isWrapped: true,
  text: (row) => row.name,
  show: (row) => (
    <>
      <span className={styles.name}>
        {row.isShown ? (
          <strong>{row.name}</strong>
        ) : (
          <ShownPatientLink PatNum={row.PatNum} to={`/patients/${row.PatNum}/family`}>
            {row.name}
          </ShownPatientLink>
        )}
        {row.isOriginal && <Mark kind="accent">Original</Mark>}
      </span>
      <span className={styles.below}>{`#${row.PatNum}`}</span>
    </>
  ),
};
const clinicColumn: Column<CloneRow> = { id: "clinic", head: "Clinic", width: 70, text: (row) => row.clinic };
const specialtyColumn: Column<CloneRow> = {
  id: "specialty",
  head: "Specialty",
  width: 95,
  text: (row) => row.specialty,
};
const withClinics = [nameColumn, clinicColumn, specialtyColumn];
const withoutClinics = [nameColumn, specialtyColumn];
const rowKey = (row: CloneRow) => row.PatNum;

export function Clones({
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
  const rows = useMemo(
    () =>
      (answer.Clones ?? []).flatMap((one, at) =>
        one.PatStatus === "Deleted"
          ? []
          : {
              PatNum: one.PatNum,
              name: nameLF(one),
              clinic: clinic(lists, one.ClinicNum),
              specialty: lists.definition(one.Specialty)?.ItemName ?? "",
              isOriginal: at === 0,
              isShown: one.PatNum === answer.PatNum,
            },
      ),
    [answer, lists],
  );
  const go = useCallback((row: CloneRow) => void select(row.PatNum), [select]);
  const menu = useCallback(
    ([row]: readonly CloneRow[]): MenuEntries =>
      row && !row.isShown ? [{ text: "Select this patient", onSelect: () => go(row) }] : [],
    [go],
  );
  return (
    <Card title="Patient clones" icon="family" actions={<Actions of={actions} doing={doing} more="More for clones" />}>
      {rows.length > 1 ? (
        <div className={styles.whole}>
          <Grid
            label="Patient clones"
            rows={rows}
            columns={lists.hasClinics ? withClinics : withoutClinics}
            rowKey={rowKey}
            onOpen={go}
            menu={menu}
          />
        </div>
      ) : (
        <Nothing>This patient has no clones.</Nothing>
      )}
    </Card>
  );
}
