// SPDX-License-Identifier: AGPL-3.0-or-later
// What is in the place that is open: its name with the way up, the lists in it, and the tasks; more of them when one asks.
import { type ReactNode, useState } from "react";
import type { Operations } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import type { MenuEntries } from "../../ui/Menu";
import { Empty, Failed, Loading } from "../../ui/States";
import type { Practice, TaskRow, View } from "./answers";
import { hasLists, type Place } from "./question";
import { type Hit, Rows } from "./Rows";
import { ask } from "./reading";
import { shownOf } from "./rowsOf";
import styles from "./Tasks.module.css";

const titles: Record<Place["tab"], string> = {
  User: "For me",
  New: "New",
  Open: "Open Tasks",
  Patient: "Patient Tasks",
  Main: "All lists",
  Reminders: "Reminders",
  Repeating: "Repeating (setup)",
  Day: "By Date",
  Week: "By Week",
  Month: "By Month",
};

interface More {
  /** The first page that these belong to. */
  after: View;
  tasks: readonly TaskRow[];
}

export function Shown({
  view,
  error,
  isOld,
  place,
  query,
  practice,
  onRetry,
  onGo,
  filter,
  ...rows
}: {
  view: View | undefined;
  error: unknown;
  /** It is the answer of the place before, until the new one is there. */
  isOld: boolean;
  place: Place;
  query: Operations["getTaskView"]["Query"];
  practice: Practice;
  onRetry: () => void;
  onGo: (place: Place) => void;
  /** A line about what is left out. */
  filter: ReactNode;
  isCollapsed: boolean;
  today: Day;
  openTask: number | null;
  isFinishAllowed: (row: TaskRow) => boolean;
  onOpen: (hit: Hit) => void;
  onDone: (row: TaskRow, isDone: boolean) => void;
  menu: (hit: Hit) => MenuEntries;
}) {
  const [more, setMore] = useState<More | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const trouble = error ? troubleOf(error) : null;
  if (!view || (isOld && trouble))
    return trouble ? (
      <Failed title={trouble.title} request={trouble.request} onRetry={onRetry}>
        <p>{trouble.text}</p>
        {place.list && <Button onPress={() => onGo({ ...place, list: null, top: null })}>{titles[place.tab]}</Button>}
      </Failed>
    ) : (
      <Loading />
    );
  const added = more?.after === view ? more.tasks : [];
  const tasks = added.length > 0 ? [...view.Tasks, ...added] : view.Tasks;
  const readMore = async () => {
    setFailed(null);
    try {
      const next = await ask("getTaskView", { Query: { ...query, Offset: tasks.length } });
      setMore({ after: view, tasks: [...added, ...next.data.Tasks] });
    } catch (problem) {
      setFailed(troubleOf(problem).title);
    }
  };
  const path = view.Path;
  const title = path.at(-1)?.TaskList.Descript ?? titles[place.tab];
  const partly = shownOf(tasks.length, view.TaskCount);
  return (
    <section aria-label={title} aria-busy={isOld}>
      <div className={styles.way}>
        {(place.tab !== "User" || path.length > 1) && path.length > 0 && (
          <nav aria-label="Lists above" className={styles.line}>
            {place.tab !== "User" && (
              <button type="button" className={styles.up} onClick={() => onGo({ ...place, list: null, top: null })}>
                {titles[place.tab]}
              </button>
            )}
            {path.slice(0, -1).map(({ TaskList: { TaskListNum = 0, Descript } }) => (
              <button
                key={TaskListNum}
                type="button"
                className={styles.up}
                onClick={() => onGo({ ...place, list: TaskListNum })}
              >
                {Descript}
              </button>
            ))}
          </nav>
        )}
        <h2>{title}</h2>
        {filter}
      </div>
      {trouble && <Bar kind="warning">This list may not be up to date. {trouble.title}.</Bar>}
      {view.Lists.length + tasks.length > 0 ? (
        <Rows
          label={title}
          isAtTop={!place.list}
          tab={place.tab}
          lists={view.Lists}
          tasks={tasks}
          references={view.References}
          {...{ practice }}
          {...rows}
        />
      ) : (
        <Empty title={hasLists(place.tab) && place.list ? "Nothing is open in this list" : "There is nothing here"} />
      )}
      {(partly || failed) && (
        <div className={`${styles.line} ${styles.foot}`}>
          <span>{failed ? `More tasks could not be read: ${failed}.` : partly}</span>
          <Button onPress={() => void readMore()}>Show more</Button>
        </div>
      )}
    </section>
  );
}
