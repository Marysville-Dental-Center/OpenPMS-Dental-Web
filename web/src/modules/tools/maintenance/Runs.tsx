// SPDX-License-Identifier: AGPL-3.0-or-later
// What was run, by whom and how it ended: the server notes each check and tool.
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { addDays, type Day, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Loading, Nothing } from "../../../ui/States";
import { momentText } from "../audit/columns";
import { counted } from "../jobs/Job";
import styles from "../Tools.module.css";
import { Trouble } from "../ToolsFrame";

type Run = Schemas["MaintenanceRun"];
const Limit = 1_000;

export const resultText = ({ Outcome, NumberFound, Mode, ProblemCode }: Run): string => {
  if (Outcome === "Failed") return `Failed${ProblemCode ? `: ${ProblemCode}` : ""}`;
  if (Outcome === "NotFinished") return "Not finished: it still runs, or the server stopped meanwhile";
  return NumberFound ? `${NumberFound} ${Mode === "Fix" ? "fixed" : "found"}` : "Nothing found";
};

export function Runs() {
  const today = useToday();
  const inPractice = useInPractice();
  const [from, setFrom] = useState<Day>(addDays(today, -30));
  const [to, setTo] = useState<Day>(today);
  const { data, error, refetch } = useApi(
    "listMaintenanceRuns",
    { Query: { From: from, To: to, Limit } },
    { old: { types: [] }, keepsLast: true },
  );
  const users = useLists("Userods").lists?.Userods;
  const columns = useMemo<readonly Column<Run & { at: number }>[]>(
    () => [
      {
        id: "started",
        head: "Started",
        width: 130,
        text: ({ StartedAt }) => momentText(StartedAt, inPractice),
        sortBy: ({ StartedAt }) => Date.parse(StartedAt),
      },
      {
        id: "user",
        head: "User",
        width: 90,
        text: ({ UserNum }) =>
          UserNum ? (users?.find((one) => one.UserNum === UserNum)?.UserName ?? `User ${UserNum}`) : "",
      },
      {
        id: "check",
        head: "Check or Tool",
        width: 200,
        grow: 1,
        isWrapped: true,
        text: ({ Check, PatNum }) => `${Check}${PatNum ? ` (patient ${PatNum})` : ""}`,
      },
      { id: "mode", head: "What", width: 80, text: ({ Mode }) => Mode },
      { id: "result", head: "Result", width: 160, grow: 1, isWrapped: true, text: resultText },
    ],
    [inPractice, users],
  );
  const rows = useMemo(() => data?.data.Items.map((one, at) => ({ ...one, at })), [data]);
  return (
    <>
      <div className={styles.filters}>
        <DateField label="From" value={from} onChange={() => {}} onDone={(day) => day && setFrom(day)} />
        <DateField label="To" value={to} onChange={() => {}} onDone={(day) => day && setTo(day)} />
        <Button onPress={() => void refetch()}>Refresh</Button>
      </div>
      {!rows ? (
        error ? (
          <Trouble error={error} onRetry={() => void refetch()} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <div className={styles.list}>
            <Grid
              label="Checks and Tools That Were Run"
              rows={rows}
              columns={columns}
              rowKey={({ at }) => at}
              startsCompact
              empty={<Nothing>Nothing was run on these days.</Nothing>}
            />
          </div>
          <p role="status" className={styles.quiet}>
            {data?.data.Next ? `The newest ${Limit}. Choose fewer days for the others.` : counted(rows.length, "run")}
          </p>
        </>
      )}
    </>
  );
}
