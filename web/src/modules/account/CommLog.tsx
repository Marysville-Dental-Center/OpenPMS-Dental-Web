// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useRef } from "react";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Account.module.css";
import { type CommInputs, type CommRow, commColumns, commKey, commLook, commShown } from "./comm-log";
import { openingOfCommunication, useOpening } from "./opening";
import { Part, Tall } from "./Part";
import { useEnd } from "./scroll";

export function CommLog({
  rows: all,
  hasOlder,
  lists,
  people,
  PatNum,
  isFamily,
  ofFamily,
  ofAutomation,
  onOfFamily,
  onOfAutomation,
}: CommInputs & {
  rows: readonly CommRow[];
  hasOlder: boolean;
  ofFamily: boolean;
  ofAutomation: boolean;
  onOfFamily: (shows: boolean) => void;
  onOfAutomation: (shows: boolean) => void;
}) {
  const open = useOpening();
  const box = useRef<HTMLDivElement>(null);
  const inputs = useMemo(() => ({ lists, people, PatNum, isFamily }), [lists, people, PatNum, isFamily]);
  const rows = useMemo(() => commShown(all, inputs, { ofFamily, ofAutomation }), [all, inputs, ofFamily, ofAutomation]);
  const columns = useMemo(() => commColumns(inputs), [inputs]);
  const look = useMemo(() => commLook(lists), [lists]);
  useEnd(
    box,
    useMemo(() => rows.map(commKey), [rows]),
    `${PatNum} ${isFamily} ${ofFamily} ${ofAutomation}`,
  );
  return (
    <Part
      title="Communications Log"
      actions={
        <>
          <CheckField label="Show Family Comm Entries" checked={ofFamily} onChange={onOfFamily} />
          <CheckField label="Show Automated Commlogs" checked={ofAutomation} onChange={onOfAutomation} />
        </>
      }
    >
      {hasOlder && (
        <p role="status" className={styles.quiet}>
          (older entries are being loaded)
        </p>
      )}
      <Tall ref={box}>
        <Grid
          label="Communications Log"
          rows={rows}
          columns={columns}
          rowKey={commKey}
          rowLook={look}
          selection="one"
          onOpen={(row) => open(openingOfCommunication(row))}
          empty="No communication."
        />
      </Tall>
    </Part>
  );
}
