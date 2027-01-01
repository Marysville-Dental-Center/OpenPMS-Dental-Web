// SPDX-License-Identifier: AGPL-3.0-or-later
// What was changed in a task, by whom and when (FormTaskHist.cs).
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import type { Practice } from "./answers";
import { historyOf } from "./historyOf";
import styles from "./Tasks.module.css";

export function History({ TaskNum, practice, onClose }: { TaskNum: number; practice: Practice; onClose: () => void }) {
  const answer = useApi("getTaskEdit", { Path: { TaskNum }, Query: { Parts: ["History"] } });
  const trouble = answer.error && !answer.data ? troubleOf(answer.error) : null;
  const rows = answer.data ? historyOf(answer.data.data, practice) : null;
  return (
    <Panel title="Task History" onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty title="Nothing was changed yet" />
      ) : (
        <ul className={styles.notes}>
          {rows.map((row) => (
            <li key={row.number}>
              <div className={styles.main}>
                <p>
                  <strong>{row.user}</strong>{" "}
                  <span className={styles.quiet}>{`${row.changed} · created ${row.created}`}</span>
                </p>
                {row.changes.map((one) => (
                  <p key={one}>{one}</p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
