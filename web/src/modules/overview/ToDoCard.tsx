// SPDX-License-Identifier: AGPL-3.0-or-later
// The card To do: forms lead to where they are filled, a task is done with its box.
import { useEffect, useRef } from "react";
import { Link } from "../../app/Link";
import { useOpenPanel } from "../../app/panels";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import { Rows, TickRow } from "../../ui/Rows";
import { Loading, Nothing } from "../../ui/States";
import styles from "./Overview.module.css";
import type { Overview } from "./reading";
import { Missing } from "./Said";
import { useFinish } from "./useFinish";
import { pageOf } from "./useOpens";

export function ToDoCard({ forms, tasks, PatNum }: Pick<Overview, "forms" | "tasks"> & { PatNum: number }) {
  const openPanel = useOpenPanel();
  const { finish, isSaving } = useFinish();
  const formsDue = forms.is === "There" ? forms.facts : [];
  const open = tasks.is === "There" ? tasks.facts : [];

  // A task that is done leaves the list. Whoever works with keys goes on at the one that comes in its place.
  const card = useRef<HTMLDivElement>(null);
  const ticked = useRef<number | null>(null);
  useEffect(() => {
    if (ticked.current === null || open.some(({ TaskNum }) => TaskNum === ticked.current)) return;
    ticked.current = null;
    if (document.activeElement === document.body)
      (card.current?.querySelector("input") ?? card.current?.querySelector("button"))?.focus();
  }, [open]);

  const isReading = forms.is === "Reading" && tasks.is === "Reading";
  const isEmpty = forms.is === "There" && tasks.is === "There" && formsDue.length + open.length === 0;
  return (
    <div ref={card} className={styles.fill}>
      <Card
        title="To do"
        icon="tasks"
        actions={
          <Button icon="add" iconOnly onPress={() => void openPanel("task", { PatNum })}>
            Add task
          </Button>
        }
      >
        {isReading && <Loading />}
        {isEmpty && <Nothing>Nothing to do.</Nothing>}
        {formsDue.length + open.length > 0 && (
          <Rows label="To do">
            {formsDue.map(({ EFormDefNum, title, about }) => (
              <li key={`form ${EFormDefNum}`} className={styles.form}>
                <Icon name="forms" />
                <div>
                  <Link to={pageOf("patient-forms", PatNum)}>{title}</Link>
                  <p className={styles.small}>{about}</p>
                </div>
              </li>
            ))}
            {open.map((task) => (
              <TickRow
                key={`task ${task.TaskNum}`}
                title={task.title}
                about={task.about}
                checked={false}
                onChange={() => {
                  if (isSaving) return;
                  ticked.current = task.TaskNum;
                  void finish(task);
                }}
                onOpen={() => void openPanel("task", { TaskNum: task.TaskNum })}
              />
            ))}
          </Rows>
        )}
        {!isReading && forms.is !== "There" && <Missing what="Forms" card={forms} />}
        {!isReading && tasks.is !== "There" && <Missing what="Tasks" card={tasks} />}
      </Card>
    </div>
  );
}
