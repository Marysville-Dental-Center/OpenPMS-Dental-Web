// SPDX-License-Identifier: AGPL-3.0-or-later
// Move Subscribers: everybody of one insurance plan gets another one (FormSubscriberMove).
import { useState } from "react";
import { ApiError, ask as readNow } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Meter } from "../../../ui/Mark";
import { useChosen } from "../merge/Merge";
import { PlanField, planText, usePlanRow } from "../merge/plans";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { useOnlyWith } from "../useCan";
import { useBackupBefore } from "./backup";
import { counted, Ended, endingOf, useEnding } from "./Job";
import { runIn, useFollow } from "./useFollow";

type Run = Schemas["InsPlanMoveRun"];
const read = async (RunNum: number, signal: AbortSignal) =>
  (await readNow("getInsPlanMoveRun", { Path: { RunNum } }, { background: true, signal })).data;
const isGoing = ({ State }: Run) => State === "Running";

export function MoveSubscribers() {
  const { missing } = useRights();
  const { from, into, setFrom, setInto } = useChosen();
  const [{ run: inAddress }, setAddress] = useAddress();
  const { run, error, again } = useFollow(runIn(inAddress), read, isGoing);
  const { ending, setEnding, clear } = useEnding();
  const { save } = useSave("moveInsPlanSubscribers");
  const [one, other] = [usePlanRow(from), usePlanRow(into)];
  const [isStarting, setStarting] = useState(false);
  const before = useBackupBefore();
  /** Everybody gets a new subscription: for that the page needs the server that lists it. */
  const closed = useOnlyWith("/insplans/{PlanNum}/MoveSubscribers", "NewSubscriptions");
  const isBusy = isStarting || (run !== null && isGoing(run));
  const begin = async () => {
    if (!one || !other) return;
    const question = {
      title: `Move the subscribers of ${planText(one)} (#${from}) to ${planText(other)} (#${into})?`,
      text: `${counted(one.SubscriberCount, "subscriber")}. Everybody gets a new subscription; one that somebody had with the other plan before stays as it is. Moving subscribers is irreversible. Patient specific benefits, subscriber notes, benefit notes, and effective dates will not be copied to the other plan. It can take several minutes, so it is better done after business hours.`,
      yes: "Move",
    };
    setStarting(true);
    try {
      const decided = await before(null, question);
      if (decided.is === "no") return;
      clear();
      if (decided.is === "failed") return setEnding(endingOf(decided.error, ""));
      const saved = await save({ Path: { PlanNum: from ?? 0 }, Body: { IntoPlanNum: into ?? 0 } });
      if (saved.ok) return setAddress({ run: String(saved.data.RunNum) }, { replace: true });
      // It runs already, begun here before or by somebody else: then that one is shown.
      const going =
        saved.error instanceof ApiError && saved.error.code === "already_running" && saved.error.problem.RunNum;
      if (going) return setAddress({ run: String(going) }, { replace: true });
      setEnding(
        endingOf(
          saved.error,
          "Look at the subscribers of both plans. To go on, open this page again: while it is still at work, Move only shows it.",
        ),
      );
    } finally {
      setStarting(false);
    }
  };
  const why =
    closed.why ??
    (from === null || !one
      ? "Please pick a valid plan to move subscribers from."
      : into === null || !other
        ? "Please pick a valid plan to move subscribers to."
        : from === into
          ? "Can not move a plan into itself."
          : undefined);
  return (
    <ToolsFrame
      title="Move Subscribers"
      blocked={missing("InsPlanChangeSubsc")}
      actions={
        <Button kind="primary" busy={isBusy} why={why} onPress={() => void begin()}>
          Move
        </Button>
      }
    >
      <Ended ending={ending} onClose={clear} />
      {error !== null && <Trouble error={error} onRetry={again} />}
      {run && <Progress run={run} />}
      <Card title="Plan to move subscribers from">
        <PlanField value={from} row={one} readOnly={isBusy} onChange={setFrom} />
        <p className={styles.quiet}>
          {one?.IsHidden
            ? `It is hidden. ${counted(one.SubscriberCount, "subscriber")} stand on it still: also those who were moved, as its claims need them.`
            : `${one ? `${counted(one.SubscriberCount, "subscriber")}. ` : ""}It keeps its claims and is hidden at the end.`}
        </p>
      </Card>
      <Card title="Plan to move subscribers to">
        <PlanField value={into} row={other} readOnly={isBusy} onChange={setInto} />
        <p className={styles.quiet}>The planned procedures of the patients are estimated again with it.</p>
      </Card>
    </ToolsFrame>
  );
}

function Progress({ run }: { run: Run }) {
  const moved = `Count of Subscribers Moved: ${run.SubscribersMoved}.`;
  if (isGoing(run))
    return (
      <Bar kind="info">
        {`Moving: ${run.Done} of ${run.Total}. The server goes on by itself, also when this page is closed.`}
        <Meter
          label="Subscribers gone through"
          text={`${run.Done} / ${run.Total}`}
          value={run.Done}
          max={Math.max(run.Total, 1)}
        />
      </Bar>
    );
  return run.State === "Done" ? (
    <Bar kind="done">{moved}</Bar>
  ) : (
    <Bar kind="warning">
      {["It stopped before the end.", run.Message, moved, "Move once more goes on with those that are left."]
        .filter(Boolean)
        .join(" ")}
    </Bar>
  );
}
