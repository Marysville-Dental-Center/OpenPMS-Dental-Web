// SPDX-License-Identifier: AGPL-3.0-or-later
// Who changed what on the plan, its benefits, its carrier and its employer.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { addMonths, type Day, useToday } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Loading } from "../../../ui/States";
import { NotNow } from "../insurance/FamilyPanel";
import { dateTime, spaced } from "../words";
import { type ChangeRow, changeRows } from "./changes";
import styles from "./Plan.module.css";

const atOnce = 200;

export function AuditTrail({ PlanNum }: { PlanNum: number }) {
  const today = useToday();
  const [from, setFrom] = useState<Day | null>(() => addMonths(today, -1));
  const [to, setTo] = useState<Day | null>(today);
  const [Limit, setLimit] = useState(atOnce);
  const { lists } = useLists("Userods");
  const read = useApi(
    "listInsPlanChanges",
    { Path: { PlanNum }, Query: { ...(from && { DateFrom: from }), ...(to && { DateTo: to }), Limit } },
    { keepsLast: true },
  );
  const answer = read.data?.data;
  const userOf = ({ UserNum }: Schemas["InsPlanChange"]) =>
    lists?.Userods.find((one) => one.UserNum === UserNum)?.UserName ?? (UserNum ? `Unknown(${UserNum})` : "");
  const columns: readonly Column<ChangeRow>[] = [
    {
      id: "date",
      head: "Log Date",
      width: 184,
      text: ({ change }) => dateTime(change.DateTStamp),
      sortBy: ({ change }) => change.DateTStamp,
    },
    { id: "user", head: "User", width: 90, text: ({ change }) => userOf(change) },
    { id: "table", head: "Table", width: 84, text: ({ change }) => spaced(change.LogType) },
    { id: "key", head: "Key", width: 84, align: "right", text: ({ change }) => String(change.FKey) },
    {
      id: "description",
      head: "Description",
      width: 140,
      grow: 1,
      isWrapped: true,
      text: ({ change }) => change.Description,
    },
    { id: "field", head: "Field", width: 120, text: ({ change }) => spaced(change.FieldName) },
    { id: "before", head: "Before", width: 120, grow: 1, isWrapped: true, text: ({ before }) => before },
    { id: "after", head: "After", width: 120, grow: 1, isWrapped: true, text: ({ after }) => after },
  ];
  const count = answer?.Count ?? 0;
  return (
    <Card title="Audit Trail" icon="history">
      <div className={styles.stack}>
        <Fields columns={4}>
          <DateField label="From" value={from} onChange={(value, wrong) => wrong === null && setFrom(value)} />
          <DateField label="To" value={to} onChange={(value, wrong) => wrong === null && setTo(value)} />
        </Fields>
        <p className={styles.quiet}>Logs generated prior to version 17.3.22 will not display descriptions.</p>
        {answer ? (
          <div className={styles.rows}>
            <Grid
              label="Audit Trail"
              rows={changeRows(answer.Items)}
              columns={columns}
              rowKey={(one) => one.key}
              // What a deleted benefit said stands below its line.
              details={({ parts }) =>
                parts.length > 0
                  ? () => (
                      <ul className={styles.names}>
                        {parts.map((one) => (
                          <li key={one.key}>{`${spaced(one.change.FieldName)}: ${one.before}`}</li>
                        ))}
                      </ul>
                    )
                  : undefined
              }
              empty="Nothing was changed in this time."
            />
          </div>
        ) : read.isError ? (
          <NotNow error={read.error} onRetry={() => void read.refetch()} />
        ) : (
          <Loading />
        )}
        {answer && count > answer.Items.length && (
          <div>
            <Button onPress={() => setLimit((now) => Math.min(1000, now + atOnce))}>
              {`Show more (${answer.Items.length} of ${count})`}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
