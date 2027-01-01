// SPDX-License-Identifier: AGPL-3.0-or-later
// To whom, or to which list, a task goes (FormTaskListSelect.cs). One types a part of the name; Enter takes what is marked.
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { CheckField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Empty, Failed, Loading } from "../../ui/States";
import type { Practice, Tree } from "./answers";
import { type About, type Choice, choicesFor, notChosen, onlyWithInbox } from "./listsOf";
import styles from "./Tasks.module.css";

const columns: readonly Column<Choice>[] = [
  { id: "name", head: "Task List", width: 150, grow: 4, text: (row) => row.name },
  { id: "path", head: "In", width: 110, grow: 3, text: (row) => row.path },
];
const rowKey = (row: Choice) => row.number;
const noTree: Tree = [];

export function ChooseList({
  about,
  inbox,
  users,
  offered,
  mayTakeSeveral,
  button,
  isBusy,
  onChoose,
  onCancel,
}: {
  about: About;
  inbox: number | null;
  users: Practice["Userods"];
  /** The list that is marked at first: the one of whom one answers. */
  offered?: number | null;
  /** A new task can go to several at once. */
  mayTakeSeveral?: boolean;
  /** What the button does: "Send", "Choose". */
  button: string;
  isBusy?: boolean;
  onChoose: (lists: readonly Choice[]) => void;
  onCancel: () => void;
}) {
  const answer = useApi("getTaskListTree", {});
  const tree = answer.data?.data.Items ?? noTree;
  const [typed, setTyped] = useState("");
  const [hasAll, setAll] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<Key> | null>(null);
  const [isAsked, setAsked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const rows = useMemo(
    () => choicesFor(tree, users, { about, hasAll, typed, inbox }),
    [tree, users, about, hasAll, typed, inbox],
  );
  const selected = useMemo(() => {
    const still = rows.filter(({ number }) => chosen?.has(number)).map(({ number }) => number);
    const first = rows.find(({ number }) => number === offered) ?? rows[0];
    return new Set<Key>(still.length > 0 ? still : first ? [first.number] : []);
  }, [rows, chosen, offered]);

  const take = () => {
    const lists = rows.filter(({ number }) => selected.has(number));
    if (lists.length > 0) onChoose(lists);
    else setAsked(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") take();
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const at = rows.findIndex(({ number }) => selected.has(number));
      const next = rows[Math.max(0, Math.min(at + (event.key === "ArrowDown" ? 1 : -1), rows.length - 1))];
      if (next) setChosen(new Set([next.number]));
    } else return;
    event.preventDefault();
  };
  const trouble = answer.error && !answer.data ? troubleOf(answer.error) : null;
  return (
    <>
      <TextField
        ref={field}
        label={about === "None" && !hasAll ? "Send to" : "Task List"}
        value={typed}
        hint={about === "None" && !hasAll ? onlyWithInbox : undefined}
        fault={isAsked && selected.size === 0 ? notChosen(hasAll ? "Patient" : about) : null}
        onChange={(next) => {
          setTyped(next);
          setChosen(null);
        }}
        onKeyDown={onKeyDown}
      />
      <CheckField label="Include all task lists" checked={hasAll} onChange={setAll} />
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : answer.data ? (
        <div className={styles.choices}>
          <Grid
            label="Task lists"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            selection={mayTakeSeveral ? "many" : "one"}
            hasChecks={mayTakeSeveral ?? false}
            selected={selected}
            onSelect={setChosen}
            onOpen={(row) => onChoose([row])}
            startsCompact
            empty={<Empty title="No list has this in its name" />}
          />
        </div>
      ) : (
        <Loading />
      )}
      <div className={styles.line}>
        <Button kind="primary" onPress={take} busy={isBusy ?? false}>
          {button}
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </>
  );
}
