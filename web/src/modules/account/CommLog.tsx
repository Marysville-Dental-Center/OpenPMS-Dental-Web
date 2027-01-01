// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { useOpenPanel } from "../../app/panels";
import { Button } from "../../ui/Button";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Account.module.css";
import { type CommInputs, type CommRow, commColumns, commKey, commShown, commStrip } from "./comm-log";
import { openingOfCommunication, useOpening } from "./opening";
import { List, Part, striped } from "./Part";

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
  const openPanel = useOpenPanel();
  const inputs = useMemo(() => ({ lists, people, PatNum, isFamily }), [lists, people, PatNum, isFamily]);
  const rows = useMemo(() => commShown(all, inputs, { ofFamily, ofAutomation }), [all, inputs, ofFamily, ofAutomation]);
  const columns = useMemo(() => striped(commColumns(inputs), commStrip(lists)), [inputs, lists]);
  return (
    <Part
      title="Communications Log"
      actions={
        <>
          <CheckField label="Show Family Comm Entries" checked={ofFamily} onChange={onOfFamily} />
          <CheckField label="Show Automated Commlogs" checked={ofAutomation} onChange={onOfAutomation} />
          <Button icon="add" onPress={() => void openPanel("commlog", { PatNum })}>
            Commlog
          </Button>
        </>
      }
    >
      {hasOlder && (
        <p role="status" className={styles.quiet}>
          (older entries are being loaded)
        </p>
      )}
      <List isTall>
        <Grid
          key={`${PatNum} ${isFamily} ${ofFamily} ${ofAutomation}`}
          label="Communications Log"
          rows={rows}
          columns={columns}
          rowKey={commKey}
          startsAtEnd
          startsCompact
          onOpen={(row) => open(openingOfCommunication(row))}
          empty="No communication."
        />
      </List>
    </Part>
  );
}
