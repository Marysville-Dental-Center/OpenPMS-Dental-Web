// SPDX-License-Identifier: AGPL-3.0-or-later
// Task Search (FormTaskSearch.cs): fields at the left, what was found beside them, while one types.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useSidePanel } from "../../app/panel";
import { nameOf, usePatient, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useSettled } from "../../app/usePatientSearch";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { fromArgb } from "../../ui/colors";
import { DateField } from "../../ui/DateField";
import { CheckField, ChoiceField, Fields, TextField } from "../../ui/Field";
import { Status } from "../../ui/Mark";
import { Empty, Loading } from "../../ui/States";
import { type Practice, userName } from "./answers";
import { NewTask } from "./NewTask";
import { ask, codeOf } from "./reading";
import { marked, nothingSought, type Sought, searchBody, searchFault, taskOnClipboard } from "./search";
import { TaskPanel } from "./TaskPanel";
import styles from "./Tasks.module.css";
import { dayAndTime } from "./times";
import { useMe } from "./use";

type Found = Schemas["TaskSearchRow"];
/** For "All" in a list of choices. */
const all = 0;

export function SearchPage({ practice }: { practice: Practice }) {
  const [, setAddress] = useAddress();
  const { open, close } = useSidePanel();
  const { PatNum } = usePatient();
  const me = useMe(practice);
  const [sought, setSought] = useState<Sought>(nothingSought);
  const [unread, setUnread] = useState<Partial<Record<keyof Sought, boolean>>>({});
  const [withHidden, setWithHidden] = useState(false);
  const settled = useSettled(sought, 400);
  const isAsked = !searchFault(settled) && !Object.values(unread).some(Boolean);
  const Body = useMemo(() => searchBody(settled), [settled]);
  const answer = useQuery({
    queryKey: ["task search", Body],
    enabled: isAsked,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => (await ask("searchTasks", { Body }, { signal })).data,
  });
  const rows = answer.data?.Items ?? [];
  const patients = usePatients([...new Set([PatNum, sought.patient])].filter((one) => one !== null)).rows;
  const nameFor = (number: number | null) => {
    const row = patients?.find((one) => one.PatNum === number);
    return row ? nameOf(row) : "";
  };
  const set = (change: Partial<Sought>) => setSought({ ...sought, ...change });
  const show = (TaskNum: number) =>
    void open(<TaskPanel TaskNum={TaskNum} onClose={close} />, { name: `task ${TaskNum}` });

  // A number that was copied for this: the task itself, not the search. Some browsers ask the person first.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on coming in
  useEffect(() => {
    let isHere = true;
    const read = async () => {
      const number = taskOnClipboard((await navigator.clipboard?.readText?.()) ?? "");
      if (number && isHere) show(number);
    };
    read().catch(() => {});
    return () => {
      isHere = false;
    };
  }, []);

  const users = practice.Userods.filter(
    ({ IsHidden, UserNum }) => (withHidden || !IsHidden) && UserNum !== me.UserNum,
  ).map(({ UserNum, UserName }) => ({ value: UserNum, text: UserName }));
  const priorities = practice.Defs.filter(({ Category }) => Category === "TaskPriorities").map(
    ({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }),
  );
  const date = (name: "createdFrom" | "createdTo" | "completedFrom" | "completedTo", label: string) => (
    <DateField
      label={label}
      value={sought[name]}
      onChange={(day, wrong) => {
        set({ [name]: day });
        setUnread({ ...unread, [name]: wrong !== null });
      }}
    />
  );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const start = { list: undefined, isRepeating: false, isReminder: false, patient: sought.patient };
  return (
    <div className={styles.page}>
      <PageHead
        title="Task Search"
        about={answer.data && `${rows.length}${answer.data.HasMore ? " or more" : ""} found`}
        actions={
          <>
            <Button onPress={() => setAddress({ show: undefined })}>Back to the lists</Button>
            <Button onPress={() => setSought(nothingSought)}>Clear</Button>
            <Button icon="add" onPress={() => void open(<NewTask start={start} onClose={close} />)}>
              Add Task
            </Button>
          </>
        }
      />
      <div className={styles.search}>
        <section className={styles.fields} aria-label="What to look for">
          <Fields>
            <TextField
              label="Including"
              value={sought.including}
              hint='Words, or several "in quotation marks"'
              onChange={(including) => set({ including })}
            />
            <TextField label="Excluding" value={sought.excluding} onChange={(excluding) => set({ excluding })} />
            <ChoiceField
              label="Users"
              value={sought.user ?? all}
              choices={[{ value: all, text: "All" }, { value: me.UserNum, text: `Me (${me.name})` }, ...users]}
              onChange={(user) => set({ user: user || null })}
            />
            <ChoiceField
              label="Priority"
              value={sought.priority ?? all}
              choices={[{ value: all, text: "All" }, ...priorities]}
              onChange={(priority) => set({ priority: priority || null })}
            />
            <TextField label="Task List" value={sought.list} onChange={(list) => set({ list })} />
            <TextField
              label="Task Num"
              value={sought.numbers}
              fault={searchFault(sought)}
              hint="Several apart by commas"
              onChange={(numbers) => set({ numbers })}
            />
            {date("createdFrom", "Created from")}
            {date("createdTo", "Created to")}
            {date("completedFrom", "Completed from")}
            {date("completedTo", "Completed to")}
          </Fields>
          <div className={styles.line}>
            <span>Patient: {sought.patient ? nameFor(sought.patient) : "All"}</span>
            {sought.patient ? (
              <Button onPress={() => set({ patient: null })}>All patients</Button>
            ) : (
              <Button {...(!PatNum && { why: "Select a patient first." })} onPress={() => set({ patient: PatNum })}>
                {`Only ${nameFor(PatNum) || "the selected one"}`}
              </Button>
            )}
          </div>
          <div>
            <CheckField
              label="Include Completed"
              checked={sought.withCompleted}
              onChange={(withCompleted) => set({ withCompleted })}
            />
            <CheckField
              label="Include Task Notes"
              checked={sought.withNotes}
              onChange={(withNotes) => set({ withNotes })}
            />
            <CheckField
              label="Include Attachments"
              checked={sought.withAttachments}
              onChange={(withAttachments) => set({ withAttachments })}
            />
            <CheckField label="Show Hidden Users" checked={withHidden} onChange={setWithHidden} />
            <CheckField
              label="Limit Results (50)"
              checked={sought.isLimited}
              onChange={(isLimited) => set({ isLimited })}
            />
          </div>
        </section>
        <section aria-label="What was found" aria-busy={answer.isFetching} className={styles.main}>
          {trouble ? (
            <Bar kind="warning">
              {codeOf(answer.error) === "task_list_not_found"
                ? "Task List not found."
                : `${trouble.title}. ${trouble.text}`}
            </Bar>
          ) : !answer.data ? (
            <Loading />
          ) : rows.length === 0 ? (
            <Empty title="No task fits" />
          ) : (
            <ul className={styles.rows} aria-label="Tasks">
              {rows.map((row) => (
                <Line key={row.TaskNum} {...{ row, practice }} including={settled.including} onOpen={show} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Marked({ text, including }: { text: string; including: string }) {
  return marked(text, including).map((piece) =>
    piece.isFound ? <mark key={piece.at}>{piece.text}</mark> : <span key={piece.at}>{piece.text}</span>,
  );
}

function Line({
  row,
  practice,
  including,
  onOpen,
}: {
  row: Found;
  practice: Practice;
  including: string;
  onOpen: (TaskNum: number) => void;
}) {
  const priority = practice.Defs.find(({ DefNum }) => DefNum === row.PriorityDefNum);
  return (
    <li className={`${styles.row} ${styles.found}`}>
      <div className={styles.main}>
        <button type="button" className={styles.title} onClick={() => onOpen(row.TaskNum)}>
          <Marked text={row.Descript} including={including} />
        </button>
        <p className={styles.quiet}>{row.TaskListPath || "In no list"}</p>
        {row.Notes.map((note) => (
          <p key={note.TaskNoteNum} className={styles.note}>
            {`${userName(practice.Userods, note.UserNum)}, ${dayAndTime(note.DateTimeNote)}: `}
            <Marked text={note.Note ?? ""} including={including} />
          </p>
        ))}
      </div>
      <div className={styles.aside}>
        {priority && (
          <Status isMark color={fromArgb(priority.ItemColor)}>
            {priority.ItemName}
          </Status>
        )}
        <span>{dayAndTime(row.DateTimeOriginal || row.DateTimeEntry)}</span>
        {row.TaskStatus === "Done" && <span>{`Done ${dayAndTime(row.DateTimeFinished)}`}</span>}
        <span>{userName(practice.Userods, row.UserNum)}</span>
      </div>
    </li>
  );
}
