// SPDX-License-Identifier: AGPL-3.0-or-later
// What a sheet needs to know before it is filled: its procedures, where it has a table of them, and which appointment its text names.
import { useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Lists } from "../../app/lists";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { dollars } from "../../ui/money";
import { Panel } from "../../ui/Panel";
import styles from "./Forms.module.css";
import type { Choice, Layout } from "./layouts";
import {
  type Appointment,
  appointmentText,
  numberingOf,
  type Procedure,
  procedureStatus,
  surfaceOf,
  toothOf,
} from "./records";

/** What was chosen so far, by the key of the layout. */
export type Choices = ReadonlyMap<string, Choice>;
export interface Missing {
  layout: Layout;
  what: "procedures" | "appointment";
}
export const noRecords: Records = { procedures: [], appointments: [] };

export async function readRecords(PatNum: number): Promise<Records> {
  const { data } = await ask("getRecordsForSheet", { Path: { PatNum } });
  return { procedures: data.Procedures ?? [], appointments: data.Appointments ?? [] };
}

/** What has still to be chosen: of the first sheet that needs something. */
export function missingIn(layouts: readonly Layout[], choices: Choices, { appointments }: Records): Missing | null {
  for (const layout of layouts) {
    const choice = choices.get(layout.key) ?? {};
    if (layout.asksProcedures && choice.ProcNums === undefined) return { layout, what: "procedures" as const };
    if (layout.namesAppointment && appointments.length > 1 && choice.AptNum === undefined)
      return { layout, what: "appointment" as const };
  }
  return null;
}

/** With one appointment there is nothing to choose. */
export const choiceOf = ({ key }: Layout, choices: Choices, { appointments }: Records): Choice => ({
  ...(appointments.length === 1 && { AptNum: appointments[0]?.AptNum }),
  ...choices.get(key),
});
export interface Records {
  procedures: readonly Procedure[];
  appointments: readonly Appointment[];
}

/** Asks for one thing of one sheet, in the place of the panel that wants it. */
export function Asked({
  layout,
  what,
  records,
  lists,
  onTake,
  onClose,
}: Missing & {
  records: Records;
  lists: Lists<"Prefs" | "ProcedureCodes">;
  onTake: (choice: Choice) => void;
  onClose: () => void;
}) {
  if (what === "procedures")
    return (
      <ChooseProcedures
        {...{ layout, lists, onClose }}
        procedures={records.procedures}
        onTake={(ProcNums) => onTake({ ProcNums })}
      />
    );
  return (
    <Panel
      title="Appointment for the sheet"
      about={layout.name}
      onClose={onClose}
      buttons={<Button onPress={() => onTake({ AptNum: 0 })}>Without an appointment</Button>}
    >
      <p className={styles.quiet}>The sheet names an appointment. Choose which.</p>
      <ul className={styles.names} aria-label="Appointments">
        {records.appointments.map((one) => (
          <li key={one.AptNum}>
            <Button onPress={() => onTake({ AptNum: one.AptNum })}>{appointmentText(one)}</Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ChooseProcedures({
  layout,
  procedures,
  lists,
  onTake,
  onClose,
}: {
  layout: Layout;
  procedures: readonly Procedure[];
  lists: Lists<"Prefs" | "ProcedureCodes">;
  onTake: (ProcNums: readonly number[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(new Set());
  const columns = useMemo((): readonly Column<Procedure>[] => {
    const numbering = numberingOf(lists.Prefs);
    const codes = new Map(lists.ProcedureCodes.map((code) => [code.CodeNum, code]));
    return [
      { id: "date", head: "Date", width: 92, text: (row) => shortDate(row.ProcDate), sortBy: (row) => row.ProcDate },
      { id: "tooth", head: "Th", width: 40, text: (row) => toothOf(row, numbering) },
      { id: "surface", head: "Surf", width: 56, text: (row) => surfaceOf(row, codes) },
      { id: "description", head: "Description", width: 150, grow: 1, text: (row) => row.Description },
      { id: "status", head: "Stat", width: 50, text: procedureStatus },
      {
        id: "amount",
        head: "Amount",
        width: 90,
        align: "right",
        text: (row) => dollars(row.ProcFee),
        sortBy: (row) => row.ProcFee,
      },
      { id: "code", head: "Code", width: 70, text: (row) => row.ProcCode },
    ];
  }, [lists]);
  const count = `${chosen.size} selected`;
  return (
    <Panel
      title="Procedures for the sheet"
      about={`${layout.name} · ${count}`}
      isWide
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={chosen.size === 0 ? "Choose at least one procedure." : undefined}
            onPress={() => onTake(procedures.filter(({ ProcNum }) => chosen.has(ProcNum)).map((one) => one.ProcNum))}
          >
            OK
          </Button>
          <Button onPress={() => onTake([])}>Without procedures</Button>
        </>
      }
    >
      <p className={styles.quiet}>Select one or more procedures to display on the selected sheet.</p>
      <div className={styles.list}>
        <Grid
          label="Procedures of the patient"
          rows={procedures}
          columns={columns}
          rowKey={procedureKey}
          selection="many"
          hasChecks
          selected={chosen}
          onSelect={setChosen}
          startsAtEnd
          empty="This patient has no procedures."
        />
      </div>
    </Panel>
  );
}
const procedureKey = ({ ProcNum }: Procedure) => ProcNum;
