// SPDX-License-Identifier: AGPL-3.0-or-later
// Tasks that come up over any page: what others have just filed for one, and reminders at their time. And the number beside Tasks.
import { useEffect, useRef, useState } from "react";
import { useClinicHere } from "../../../app/clinicHere";
import { useNow, useTimeAt } from "../../../app/clock";
import { useCount } from "../../../app/counts";
import { useApi } from "../../../app/data";
import { useHear } from "../../../app/hear";
import { useOpenPanel } from "../../../app/panels";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Tile } from "../../../ui/Mark";
import { type Mine, type MyTask, type Practice, userName } from "../answers";
import { useDoes } from "../does";
import { comingUp, DueReminders, isHeard, isSeen, mineAsked, newCount } from "../mine";
import { named } from "../names";
import { ask } from "../reading";
import { isReminder } from "../reminder";
import { aboutWords } from "../rowsOf";
import { ring } from "../sound";
import styles from "../Tasks.module.css";
import { howOf, useMe, usePractice } from "../use";

export default function TaskPopups() {
  const { lists } = usePractice();
  return lists ? <Coming practice={lists} /> : null;
}

/** So many cards at once; the others say how many they are. */
const most = 3;
const numberOf = ({ Task }: MyTask): number => Task.TaskNum ?? 0;

function Coming({ practice }: { practice: Practice }) {
  const { usesRepeating } = howOf(practice);
  const me = useMe(practice);
  const { day, minutes } = useNow();
  const now = useTimeAt()(day, minutes);
  const clinic = useClinicHere();
  const asked = mineAsked(clinic);
  const mine = useApi("getMyTasks", asked, { isOn: clinic !== undefined }).data?.data;
  const [shown, setShown] = useState<readonly MyTask[]>([]);
  const [due] = useState(() => new DueReminders());
  const openPanel = useOpenPanel();
  const does = useDoes([]);
  const log = useSave("logTaskAction");
  useCount("tasks", mine && newCount(mine.Items, { usesRepeating, now }));

  const comeUp = (tasks: readonly MyTask[], blockedMakesSound: boolean) => {
    if (tasks.some((one) => isHeard(one, blockedMakesSound))) ring();
    const seen = tasks.filter(isSeen).filter((one) => window.location.pathname !== `/tasks/${numberOf(one)}`);
    if (seen.length === 0) return;
    // The same task again takes the place of its card.
    setShown((before) => [...seen, ...before.filter((one) => !seen.some((next) => numberOf(next) === numberOf(one)))]);
    for (const one of seen)
      if (isReminder(one.Task, usesRepeating))
        void log.save({ Path: { TaskNum: numberOf(one) }, Body: { Action: "ReminderShown" } });
  };
  const last = useRef(comeUp);
  last.current = comeUp;

  useHear(["task.popup"], ({ Key }) => {
    if (!Key) return;
    const take = ({ Items, BlockedMakesSound }: Mine) =>
      last.current(comingUp(Items, { me: me.UserNum, usesRepeating, now }), BlockedMakesSound);
    // What isn't in the answer is done, deleted, or not this person's. Without an answer the task is in the lists all the same.
    ask("getMyTasks", { Query: { ...asked.Query, TaskNums: [Key] } }, { background: true }).then(
      ({ data }) => take(data),
      () => {},
    );
  });
  useEffect(() => {
    if (mine && !usesRepeating) last.current(due.take(mine.Items, now), mine.BlockedMakesSound);
  }, [mine, now, due, usesRepeating]);

  const close = (number: number) => setShown((before) => before.filter((one) => numberOf(one) !== number));
  const open = (one: MyTask) => {
    close(numberOf(one));
    void openPanel("task", { TaskNum: numberOf(one) });
  };
  const finish = async (one: MyTask) => {
    if (await does.setDone({ ...one, About: one.About ?? null }, true)) close(numberOf(one));
  };
  if (shown.length === 0) return null;
  return (
    <div className={styles.over}>
      {shown.slice(0, most).map((one) => (
        <Card
          key={numberOf(one)}
          {...{ one, practice }}
          references={mine?.References ?? []}
          isReminder={isReminder(one.Task, usesRepeating)}
          onOpen={() => open(one)}
          onDone={() => void finish(one)}
          onLater={() => close(numberOf(one))}
        />
      ))}
      {shown.length > most && (
        <div className={`${styles.popup} ${styles.line}`}>
          <span className={styles.main}>{`${shown.length - most} more tasks`}</span>
          <Button onPress={() => setShown([])}>Close all</Button>
        </div>
      )}
    </div>
  );
}

function Card({
  one,
  practice,
  references,
  isReminder,
  onOpen,
  onDone,
  onLater,
}: {
  one: MyTask;
  practice: Practice;
  references: NonNullable<Mine["References"]>;
  isReminder: boolean;
  onOpen: () => void;
  onDone: () => void;
  onLater: () => void;
}) {
  const { Task, TaskListDescript } = one;
  const priority = practice.Defs.find(({ DefNum }) => DefNum === Task.PriorityDefNum);
  const from = userName(practice.Userods, one.LastNoteUserNum ?? Task.UserNum);
  const title = isReminder ? "Reminder" : one.LastNoteUserNum ? `Answer from ${from}` : `New task from ${from}`;
  const second = [TaskListDescript, priority && priority.ItemValue !== "D" && priority.ItemName].filter(Boolean);
  const { text } = named(Task.DescriptOverride || Task.Descript || "", references, { isShort: true });
  const about = aboutWords({ Task, About: one.About ?? null });
  return (
    <section className={styles.popup} aria-label={title}>
      <div className={styles.line}>
        <Tile icon={isReminder ? "alert" : "tasks"} />
        <div className={styles.main}>
          <strong>{title}</strong>
          <p className={styles.quiet}>{second.join(" · ")}</p>
        </div>
      </div>
      <p role="status" className={`${styles.text} ${styles.some}`}>
        {text}
      </p>
      {about && <p className={styles.quiet}>{about}</p>}
      <div className={styles.line}>
        <Button kind="primary" onPress={onOpen}>
          Open
        </Button>
        <Button onPress={onDone}>Done</Button>
        <Button onPress={onLater}>Later</Button>
      </div>
    </section>
  );
}
