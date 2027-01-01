// SPDX-License-Identifier: AGPL-3.0-or-later
// The audit trail of one record: an appointment, a prescription, a document, the fees of a code (FrmAuditOneType).
import { useMemo } from "react";
import { ask } from "../../../api/client";
import { useInPractice } from "../../../app/clock";
import { Link } from "../../../app/Link";
import type { PanelProps } from "../../../app/panels";
import { addressFor } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { Button, blockedText } from "../../../ui/Button";
import { Grid } from "../../../ui/grid/Grid";
import { Panel } from "../../../ui/Panel";
import { Loading, Locked, Nothing } from "../../../ui/States";
import { recordColumns, rowKey } from "../audit/columns";
import { Rest } from "../audit/Rest";
import { ofRecord, type Recorded } from "../audit/trail";
import { type ReadPage, useTrail } from "../audit/useTrail";
import styles from "../Tools.module.css";
import { Trouble } from "../ToolsFrame";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** Who did what to this record. `about`: what to call it below the title, as a procedure code; never a patient's name. */
    audit: Recorded & { about?: string };
  }
}

export default function RecordTrail({ inputs, onClose }: PanelProps<"audit">) {
  const { Kind, about } = inputs;
  const PatNum = "PatNum" in inputs ? inputs.PatNum : undefined;
  const Key = "Key" in inputs ? inputs.Key : undefined;
  const { title, rights, before } = ofRecord[Kind];
  const { missingAny, may, isKnown } = useRights();
  const blocked = missingAny(rights);
  const isOff = !isKnown || Boolean(blockedText(blocked));
  const read = useMemo<ReadPage | null>(
    () =>
      isOff
        ? null
        : (page, signal) =>
            ask(
              "getRecordAuditTrail",
              { Query: { Kind, ...(PatNum && { PatNum }), ...(Key && { Key }), ...page } },
              { signal },
            ),
    [isOff, Kind, PatNum, Key],
  );
  const { lines, isReading, error, again } = useTrail(read);
  const inPractice = useInPractice();
  const columns = useMemo(() => recordColumns(inPractice), [inPractice]);
  return (
    <Panel title={title} about={about} isWide buttons={<Button onPress={onClose}>Close</Button>} onClose={onClose}>
      <div className={styles.stack}>
        {isKnown && isOff ? (
          <Locked {...blocked} />
        ) : !lines ? (
          error ? (
            <Trouble error={error} onRetry={again} />
          ) : (
            <Loading>Reading the audit trail</Loading>
          )
        ) : lines.length === 0 ? (
          <Nothing>There is no entry yet.</Nothing>
        ) : (
          <>
            {error !== null && <Rest onRetry={again} />}
            <div className={styles.list} aria-busy={isReading}>
              <Grid label="Audit Trail" rows={lines} columns={columns} rowKey={rowKey} />
            </div>
          </>
        )}
        <p className={styles.quiet}>{before}</p>
        {PatNum && may("AuditTrail") && (
          <p>
            <Link to={`${addressFor("audit")}?patient=${PatNum}`}>Audit Trail of this patient</Link>
          </p>
        )}
      </div>
    </Panel>
  );
}
