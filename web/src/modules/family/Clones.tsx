// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { usePatient } from "../../app/patient";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { laterEntry, useLocks } from "./later";
import type { Lists } from "./lists";
import { head } from "./looks";
import { Part, Whole } from "./Part";
import { PersonLink } from "./PersonLink";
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
  width: 190,
  text: (row) => row.name,
  show: (row) => (row.isShown ? row.name : <PersonLink PatNum={row.PatNum} name={row.name} />),
  look: (row) => (row.isOriginal ? head() : undefined),
};
const clinicColumn: Column<CloneRow> = { id: "clinic", head: "Clinic", width: 80, text: (row) => row.clinic };
const specialtyColumn: Column<CloneRow> = {
  id: "specialty",
  head: "Specialty",
  width: 100,
  grow: 1,
  text: (row) => row.specialty,
};
const withClinics = [nameColumn, clinicColumn, specialtyColumn];
const withoutClinics = [nameColumn, specialtyColumn];
const rowKey = (row: CloneRow) => row.PatNum;

export function Clones({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const { select } = usePatient();
  const { edit } = useLocks();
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
  const hasClones = rows.length > 1;
  const [selected, setSelected] = useState<ReadonlySet<Key>>(() => new Set([answer.PatNum]));
  const changes = useMemo<MenuEntries>(() => {
    const lock = hasClones ? edit : { why: "This patient has no clones." };
    return [laterEntry("Synchronize clones", lock), laterEntry("Break from the clones", { isDanger: true, ...lock })];
  }, [hasClones, edit]);
  const menu = useCallback(
    ([row]: readonly CloneRow[]): MenuEntries => [
      ...(row && !row.isShown ? [{ text: "Select this patient", onSelect: () => void select(row.PatNum) }] : []),
      ...changes,
    ],
    [select, changes],
  );
  return (
    <Part
      title="Patient Clones"
      actions={
        <>
          <Button icon="add" {...edit}>
            Add clone
          </Button>
          <MenuButton kind="subtle" icon="more" iconOnly entries={changes}>
            More for clones
          </MenuButton>
        </>
      }
    >
      {hasClones ? (
        <Whole>
          <Grid
            label="Patient Clones"
            rows={rows}
            columns={lists.hasClinics ? withClinics : withoutClinics}
            rowKey={rowKey}
            selected={selected}
            onSelect={setSelected}
            menu={menu}
          />
        </Whole>
      ) : (
        <p>This patient has no clones.</p>
      )}
    </Part>
  );
}
