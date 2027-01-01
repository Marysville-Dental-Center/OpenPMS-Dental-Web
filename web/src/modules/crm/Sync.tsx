// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether calls and texts still come in, one line for each place they come from.
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Status } from "../../ui/Mark";
import { Empty, Loading } from "../../ui/States";
import styles from "./Crm.module.css";
import { Trouble } from "./parts";
import { useAround } from "./use";
import { type Around, isDown, momentText, problemText, sourceText, stateText } from "./words";

type Source = Schemas["CommSourceStatus"];
const count = (number: number | null | undefined) => number?.toLocaleString("en-US") ?? "";

const columnsOf = (around: Around): readonly Column<Source>[] => [
  { id: "source", head: "Source", width: 150, grow: 1, isWrapped: true, text: ({ Source }) => sourceText(Source) },
  {
    id: "state",
    head: "State",
    width: 90,
    text: ({ State }) => stateText(State),
    show: (one) => (
      <Status kind={isDown(one) ? "danger" : one.State === "Ok" ? "good" : "plain"}>{stateText(one.State)}</Status>
    ),
  },
  {
    id: "last",
    head: "Last good read",
    width: 150,
    isWrapped: true,
    text: ({ DateTimeLastSuccess }) => momentText(DateTimeLastSuccess, around),
  },
  { id: "problem", head: "Problem", width: 220, grow: 3, isWrapped: true, text: (one) => problemText(one, around) },
  { id: "stored", head: "Stored", width: 84, align: "right", text: ({ StoredRecords }) => count(StoredRecords) },
  {
    id: "unusable",
    head: "Unusable records",
    width: 130,
    align: "right",
    text: ({ UnparsedRecords }) => count(UnparsedRecords),
  },
];

export function Sync() {
  const answer = useApi("getCommStatus", {});
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime);
  if (answer.error && !data) return <Trouble error={answer.error} onRetry={() => void answer.refetch()} />;
  if (!data) return <Loading>Loading the state of the sync</Loading>;
  if (data.Sources.length === 0) return <Empty title="No calls or texts sync yet" />;
  return (
    <>
      <div className={styles.filters}>
        <p className={styles.quiet}>
          These sources are read by the server. One is down when it has had no good read for longer than it should take.
        </p>
        <span className={styles.end}>
          <Button onPress={() => void answer.refetch()}>Refresh</Button>
        </span>
      </div>
      <div className={styles.list}>
        <Grid
          label="Sync"
          rows={data.Sources}
          columns={columnsOf(around)}
          rowKey={({ Source }) => Source}
          selection="none"
        />
      </div>
    </>
  );
}
