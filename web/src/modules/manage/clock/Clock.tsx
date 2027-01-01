// SPDX-License-Identifier: AGPL-3.0-or-later
// The time clock of one employee: where they stand, Clock In, Clock Out, and what the server has of today (docs/pages/time-clock.md).
import { useState } from "react";
import { serverNow, useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { isPrefOn, type ListRows } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { timeText, useToday } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Locked } from "../../../ui/States";
import styles from "./Clock.module.css";
import { ServerTime } from "./ServerTime";
import {
  isMade,
  type Out,
  outsOf,
  type Span,
  type Standing,
  type State,
  spansOf,
  standingOf,
  standingText,
} from "./standing";
import { type Outcome, usePunch } from "./usePunch";

const kinds = { in: "good", break: "attention", out: "plain", never: "plain" } as const;

export interface ClockProps {
  EmployeeNum: number;
  name: string;
  Prefs: readonly ListRows["Prefs"][];
  /** One's own, or somebody else's. */
  isOwn: boolean;
  /** Where one can clock in; none in a practice without clinics. */
  clinics: readonly { value: number; text: string }[];
  clinic: number | undefined;
  /** The address of their schedule (`scheduleOf`). */
  schedule: string;
}

export function Clock(props: ClockProps) {
  const { missing } = useRights();
  // With the security of time cards on, another's clock needs the permission (ControlManage.gridEmp_CellClick).
  const blocked = props.isOwn || !isPrefOn(props.Prefs, "TimecardSecurityEnabled") ? {} : missing("TimecardsEditAll");
  if (blocked.needs || blocked.why) return <Locked {...blocked} />;
  return <Open {...props} />;
}

function Open({ EmployeeNum, name, Prefs, clinics, clinic, schedule }: ClockProps) {
  const today = useToday();
  useNow(); // A clock-out entered ahead of time comes by itself.
  const hasBreaks = isPrefOn(Prefs, "ClockEventAllowBreak");
  const states = useApi("listClockStates", { Query: { EmployeeNums: [EmployeeNum] } });
  const card = useApi("getClockEventTimecard", { Query: { EmployeeNum, DateStart: today, DateEnd: today } });
  const [out, setOut] = useState<Out | null>(null);
  const [where, setWhere] = useState(clinic ?? clinics[0]?.value);
  const read = async () => {
    const [now] = await Promise.all([states.refetch(), card.refetch()]);
    return now.isSuccess;
  };
  const { outcome, isBusy, punch, look, clear } = usePunch({
    EmployeeNum,
    ClinicNum: where,
    isTimeSent: isPrefOn(Prefs, "LocalTimeOverridesServerTime"),
    hasBreaks,
    read,
  });

  const state = states.data?.data.Items.find((one) => one.EmployeeNum === EmployeeNum);
  if (states.isPending) return <Loading />;
  if (states.error && !states.data && !outcome) {
    const { title, text, request } = troubleOf(states.error);
    return (
      <Failed title={title} request={request} onRetry={() => void states.refetch()}>
        <p>{text}</p>
      </Failed>
    );
  }
  const standing = state ? standingOf(state, serverNow() ?? Date.now()) : null;
  // What is shown may be old, so either can be right.
  const isUnsure = states.isError || standing === null;
  const mayIn = isUnsure || standing !== "in";
  const mayOut = isUnsure || standing === "in";
  const spans = card.data && !card.isError ? spansOf(card.data.data.ClockEvents, hasBreaks) : null;

  return (
    <div className={styles.clock}>
      <div className={styles.who}>
        <strong>{name}</strong>
        {state && standing && <Status kind={kinds[standing]}>{standingText(state, standing, hasBreaks)}</Status>}
      </div>
      <ServerTime />
      {outcome && (
        <Said {...{ outcome, state, standing, hasBreaks }} isBusy={isBusy} onLook={() => void look()} onClose={clear} />
      )}
      {states.isError && !outcome && (
        <Bar kind="warning">The server gives no answer. Where you stand with the time clock may be old.</Bar>
      )}
      {mayOut && (
        <div className={styles.outs}>
          <span className={styles.small}>Clock Out For:</span>
          <Segments<Out | "">
            label="Clock Out For"
            value={out ?? ""}
            segments={outsOf(hasBreaks)}
            onChange={(value) => setOut(value || null)}
          />
        </div>
      )}
      {mayIn && clinics.length > 0 && (
        <PickField
          label="Clinic"
          value={where ?? null}
          choices={clinics}
          onChange={(value) => setWhere(value ?? undefined)}
        />
      )}
      <div className={styles.buttons}>
        {mayIn && (
          <Button kind="primary" icon="clock" busy={isBusy} onPress={() => void punch("In")}>
            Clock In
          </Button>
        )}
        {mayOut && (
          <Button
            kind={mayIn ? "plain" : "primary"}
            icon="clock"
            busy={isBusy}
            {...(out === null && { why: "Please select a status first." })}
            onPress={() => out && void punch(out).then((isDone) => isDone && setOut(null))}
          >
            Clock Out
          </Button>
        )}
        {isBusy && <span role="status">Processing clock event...</span>}
      </div>
      {spans && <TheDay spans={spans} />}
      <div className={styles.ways}>
        <Link to={`/time-cards/${EmployeeNum}`}>View Time Card</Link>
        {hasBreaks && <Link to={`/time-cards/${EmployeeNum}?view=breaks`}>View Breaks</Link>}
        <Link to={schedule}>View Schedule</Link>
      </div>
    </div>
  );
}

/** The word about the last punch. After a lost answer it says what the server has now, and so changes with it. */
function Said({
  outcome,
  state,
  standing,
  hasBreaks,
  isBusy,
  onLook,
  onClose,
}: {
  outcome: Outcome;
  state: State | undefined;
  standing: Standing | null;
  hasBreaks: boolean;
  isBusy: boolean;
  onLook: () => void;
  onClose: () => void;
}) {
  if (outcome.is === "recorded")
    return outcome.hasPayPeriod ? (
      <Bar kind="done" onClose={onClose}>
        {outcome.text}
      </Bar>
    ) : (
      <Bar kind="warning" onClose={onClose}>
        {`${outcome.text} No dates exist for this pay period. Time clock events will not display until pay periods have been created for this date range.`}
      </Bar>
    );
  if (outcome.is === "refused")
    return (
      <Bar kind="danger" onClose={onClose}>
        {outcome.text}
      </Bar>
    );
  const act = outcome.punch === "In" ? "Clock In" : "Clock Out";
  const at = timeText(outcome.pressed);
  const look = (
    <Button busy={isBusy} onPress={onLook}>
      Look again
    </Button>
  );
  if (!outcome.isRead || !state || !standing)
    return (
      <Bar kind="warning" actions={look}>
        {`You pressed ${act} at ${at}, and the answer was lost. It may be recorded or not. Look again before you press it once more.`}
      </Bar>
    );
  if (isMade(outcome.punch, state, standing))
    return (
      <Bar kind="done" onClose={onClose}>
        {`The answer was lost, but the server has it: ${standingText(state, standing, hasBreaks)}.`}
      </Bar>
    );
  return (
    <Bar kind="danger" actions={look}>
      {`You pressed ${act} at ${at}, and the answer was lost. The server has not recorded it so far. Press ${act} again. The time is then that of the second press; the time card can be corrected.`}
    </Bar>
  );
}

function TheDay({ spans }: { spans: readonly Span[] }) {
  return (
    <div className={styles.today}>
      <span className={styles.small}>Today</span>
      {spans.length === 0 ? (
        <p>Nothing is recorded yet.</p>
      ) : (
        <ul aria-label="Today">
          {spans.map((one) => (
            <li key={one.key}>
              <span>{one.isBreak ? "Break" : "Clocked in"}</span>
              <span>{`${one.from} - ${one.to}`}</span>
              <span>{one.isBreak ? "" : one.for}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
