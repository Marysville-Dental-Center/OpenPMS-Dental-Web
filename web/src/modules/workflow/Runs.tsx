// SPDX-License-Identifier: AGPL-3.0-or-later
// What the jobs did, newest first, and below the chosen run each of its items.
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Status } from "../../ui/Mark";
import { Loading } from "../../ui/States";
import { Limit, useJobs, useJobTypes, useRuns } from "./data";
import { Items } from "./Items";
import { Trouble } from "./parts";
import styles from "./Workflow.module.css";
import {
  canCancel,
  countsText,
  type InPractice,
  momentText,
  runMarks,
  type WorkflowRun,
  word,
  wordsFor,
} from "./words";

const columnsOf = (
  nameOf: (run: WorkflowRun) => string,
  inPractice: InPractice,
  onCancel: (run: WorkflowRun) => void,
): readonly Column<WorkflowRun>[] => [
  {
    id: "job",
    head: "Job",
    width: 170,
    grow: 2,
    isWrapped: true,
    text: nameOf,
    look: () => ({ isBold: true }),
  },
  { id: "by", head: "Started by", width: 84, text: ({ Trigger }) => word(Trigger) },
  {
    id: "state",
    head: "State",
    width: 126,
    text: ({ State }) => word(State),
    show: ({ State }) => <Status kind={runMarks[State]}>{word(State)}</Status>,
  },
  ...(
    [
      ["queued", "Queued", "DateTimeQueued"],
      ["started", "Started", "DateTimeStart"],
      ["ended", "Ended", "DateTimeEnd"],
    ] as const
  ).map(
    ([id, head, key]): Column<WorkflowRun> => ({
      id,
      head,
      width: 104,
      isWrapped: true,
      text: (run) => momentText(run[key], inPractice),
      sortBy: (run) => (run[key] ? Date.parse(run[key]) : 0),
    }),
  ),
  {
    id: "items",
    head: "Items",
    width: 150,
    grow: 2,
    isWrapped: true,
    text: ({ Counts }) => countsText(Counts),
    hint: ({ Errors }) => Errors?.map(({ Message }) => Message).join("\n") || undefined,
  },
  {
    id: "cancel",
    head: "Stop",
    width: 104,
    text: () => "",
    show: (run) =>
      canCancel(run) && (
        <span data-details="" className={styles.inLine}>
          <Button onPress={() => onCancel(run)}>Cancel run</Button>
        </span>
      ),
  },
];

export function Runs() {
  const [{ run: chosen, page }, setAddress] = useAddress();
  const offset = Math.max(0, Number(page) || 0) * Limit;
  const answer = useRuns(offset);
  const jobs = useJobs().data?.data.Items;
  const types = useJobTypes().data?.data.Items;
  const inPractice = useInPractice();
  const cancel = useSave("cancelWorkflowRun");
  const ask = useAsk();
  const tell = useTell();
  const names = useMemo(() => new Map(jobs?.map((one) => [one.JobNum, one.Name])), [jobs]);
  const titles = useMemo(() => new Map(types?.map((one) => [one.JobType, one.Title])), [types]);
  const nameOf = ({ JobNum, JobType }: WorkflowRun) => names.get(JobNum) ?? titles.get(JobType) ?? word(JobType);
  const data = answer.data?.data;
  const now = data?.Items.find(({ RunNum }) => String(RunNum) === chosen);

  const stop = async ({ RunNum }: WorkflowRun) => {
    const isSure = await ask({
      title: "Cancel this run?",
      text: "It finishes the item it is on and stops.",
      yes: "Cancel run",
      no: "Let it run",
    });
    if (!isSure) return;
    const saved = await cancel.save({ Path: { RunNum } });
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
    void answer.refetch();
  };
  if (!data)
    return answer.error ? (
      <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading>Loading the runs</Loading>
    );
  return (
    <>
      <div className={styles.list} aria-busy={answer.isPlaceholderData}>
        <Grid
          label="Runs"
          rows={data.Items}
          columns={columnsOf(nameOf, inPractice, (run) => void stop(run))}
          rowKey={({ RunNum }) => RunNum}
          selected={new Set(now ? [now.RunNum] : [])}
          onSelect={(keys) => setAddress({ run: keys.size > 0 ? String([...keys][0]) : undefined }, { replace: true })}
          menu={([run]) => (run && canCancel(run) ? [{ text: "Cancel run", onSelect: () => void stop(run) }] : [])}
          empty="No job has run yet."
        />
      </div>
      {(offset > 0 || data.Next) && (
        <div className={styles.line}>
          <Button
            why={offset === 0 ? "These are the newest." : undefined}
            onPress={() =>
              setAddress({ run: undefined, page: offset > Limit ? String(offset / Limit - 1) : undefined })
            }
          >
            Newer
          </Button>
          <Button
            why={data.Next ? undefined : "There are no older ones."}
            onPress={() => setAddress({ run: undefined, page: String(offset / Limit + 1) })}
          >
            Older
          </Button>
        </div>
      )}
      {now ? (
        <RunItems key={now.RunNum} run={now} name={`${nameOf(now)}, ${momentText(now.DateTimeQueued, inPractice)}`} />
      ) : (
        data.Items.length > 0 && <p className={styles.quiet}>Choose a run to see what it did, line by line.</p>
      )}
    </>
  );
}

function RunItems({ run, name }: { run: WorkflowRun; name: string }) {
  const [count, setCount] = useState(Limit);
  const answer = useApi(
    "listWorkflowRunItems",
    { Path: { RunNum: run.RunNum }, Query: { Limit: count } },
    { old: { types: ["workflow.run.*"] }, keepsLast: true },
  );
  const data = answer.data?.data;
  return (
    <section className={styles.below} aria-label="Items">
      <div className={styles.line}>
        <h2>Items</h2>
        <span className={styles.quiet}>{name}</span>
        {run.Note && <span className={styles.quiet}>{run.Note}</span>}
      </div>
      {run.Errors?.map(({ Code, Message }) => (
        <p key={Code} className={styles.fault}>
          {Message}
        </p>
      ))}
      {answer.error && !data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !data ? (
        <Loading>Loading the items</Loading>
      ) : (
        <>
          <Items label="Items" items={data.Items} empty="This run has no items." />
          {data.Next && (
            <More count={data.Items.length} isBusy={answer.isPlaceholderData} onMore={() => setCount(count + Limit)} />
          )}
        </>
      )}
    </section>
  );
}

/** At most so many the server gives in one answer. */
const most = 1000;

export const More = ({ count, isBusy, onMore }: { count: number; isBusy: boolean; onMore: () => void }) => (
  <div className={styles.line}>
    <Button busy={isBusy} why={count >= most ? "These are as many as can be shown here." : undefined} onPress={onMore}>
      Show more
    </Button>
    <span className={styles.quiet}>{`The newest ${count.toLocaleString("en-US")}`}</span>
  </div>
);
