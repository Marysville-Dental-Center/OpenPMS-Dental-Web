// SPDX-License-Identifier: AGPL-3.0-or-later
// Predeterminations (FormPredeterminationSetup.cs): which codes are asked about, and what the server does until the answer is there.

import { useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ChoiceField, TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { AddCode } from "../CodesField";
import { codeOf, withCode } from "../codes";
import { useTyping } from "../draft";
import { preAuthOf } from "../lists/carrier";
import { rowOf } from "../preferences/edit";
import { SettingsPage } from "../preferences/SettingsPage";
import type { Preferences } from "../preferences/usePreferences";
import setup from "../Setup.module.css";
import { type FollowUp, followUpFault, followUpOf, followUpTo } from "./clearing";
import styles from "./Insurance.module.css";
import { predeterminationPage } from "./pages";

const steps = [
  ["Marked", "A planned code of this list, or one the carrier asks for, gets a ? in the column Predet"],
  ["Decided", "The provider says yes or no at the patient"],
  ["Sent", "After the quiet time it is made and sent by itself"],
  ["Followed up", "A task is filed if the portion rises or no answer comes"],
] as const;

export const Predeterminations = () => (
  <SettingsPage
    page={predeterminationPage}
    where="Setup > Family / Insurance"
    actions={(settings) => (
      <>
        <Card title="What happens" level={3}>
          <ol className={styles.steps}>
            {steps.map(([name, text]) => (
              <li key={name}>
                <strong>{name}</strong>
                <span className={setup.quiet}>{text}</span>
              </li>
            ))}
          </ol>
        </Card>
        <Candidates settings={settings} />
      </>
    )}
  >
    {() => <FollowUpCard />}
  </SettingsPage>
);

const candidates = "PredetCandidateCodes";

/** One more for the list, and which of it don't exist: they may stand there, but one should know. */
function Candidates({ settings: { lists, see, isLocked, change } }: { settings: Preferences }) {
  const codes = lists?.ProcedureCodes ?? [];
  const typed = see.now(candidates);
  const { unknown } = preAuthOf(typed, (code) => !lists || codeOf(codes, code) !== undefined);
  const row = rowOf(candidates);
  return (
    <>
      {row && !isLocked && (
        <AddCode
          label="Add a candidate procedure code"
          codes={codes}
          onPick={(code) => void change(row, withCode(typed, code))}
        />
      )}
      {unknown.length > 0 && <p role="status">{`These procedure codes do not exist yet: ${unknown.join(", ")}.`}</p>}
    </>
  );
}

/** The job of the server. It has its own permission, and is saved by itself. */
function FollowUpCard() {
  const { isKnown, may } = useRights();
  const isAllowed = may("WorkflowSetup");
  const answer = useApi(
    "listWorkflowJobs",
    { Query: { JobType: "PredeterminationFollowUp" } },
    { isOn: isKnown && isAllowed, old: { types: ["workflow.job.*"] } },
  );
  const jobs = (answer.data?.data.Items ?? []).toSorted((one, other) => one.JobNum - other.JobNum);
  const [job] = jobs;
  const why = !isAllowed
    ? "The API's predetermination settings need the Workflow Setup permission."
    : answer.error
      ? faultText(answer.error)
      : answer.data && !job
        ? "The server has no predetermination follow-up job yet. It makes one when it starts."
        : null;
  return (
    <Card title="Follow-up, kept by the server" level={3}>
      {why ? <p>{why}</p> : job ? <Job key={job.JobNum} number={job.JobNum} /> : <Loading />}
    </Card>
  );
}

function Job({ number }: { number: number }) {
  const inputs = { Path: { JobNum: number } };
  const answer = useApi("getWorkflowJob", inputs, { old: { types: ["workflow.job.*"] } });
  const tree = useApi("getTaskListTree", {}, { old: { types: ["tasklist.*"] } });
  if (answer.error) return <p role="alert">{faultText(answer.error)}</p>;
  if (!answer.data || (!tree.data && !tree.error)) return <Loading />;
  const settings = answer.data.data.Settings as Readonly<Record<string, unknown>>;
  const all = tree.data?.data.Items ?? [];
  const lists = all
    .filter(({ IsArchived, DateType }) => !IsArchived && DateType === "None")
    .map(({ TaskListNum, Descript }) => ({ value: TaskListNum ?? 0, text: Descript ?? "" }))
    .toSorted((one, other) => one.text.localeCompare(other.text));
  return (
    <Form
      number={number}
      settings={settings}
      etag={answer.data.etag}
      taskLists={lists}
      // One that is archived or of a date isn't offered, but has its name.
      nameOf={(list) => all.find(({ TaskListNum }) => TaskListNum === list)?.Descript || "A deleted task list"}
      onSaved={() => void answer.refetch()}
    />
  );
}

const words: readonly (readonly [name: Exclude<keyof FollowUp, "TaskListNum">, label: string])[] = [
  ["PortionRiseTolerance", "Portion rise in dollars that files a task"],
  ["DaysBeforeAppointment", "No answer: task, work days before the visit"],
  ["DefaultDaysToAnswer", "Days to answer, until measured"],
  ["AnswersMeasured", "Answers measured per payer"],
  ["AnswersNeeded", "Answers needed to measure"],
];

function Form({
  number,
  settings,
  etag,
  taskLists,
  nameOf,
  onSaved,
}: {
  number: number;
  settings: Readonly<Record<string, unknown>>;
  etag: string | null;
  taskLists: readonly { value: number; text: string }[];
  nameOf: (taskList: number) => string;
  onSaved: () => void;
}) {
  const { mine: draft, isChanged, set: put, newest, reset } = useTyping(followUpOf(settings));
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("updateWorkflowJob");
  const tell = useTell();
  useUnsaved(isChanged);
  const set = (change: Partial<FollowUp>) => {
    put(change);
    setFault(null);
  };
  const store = async () => {
    const wrong = followUpFault(draft);
    if (wrong) return setFault(wrong);
    const now = newest();
    if (now.fault) return setFault(now.fault);
    const Settings = followUpTo(now.mine, settings);
    const saved = await save({ Path: { JobNum: number }, Body: { Settings } }, { etag });
    onSaved();
    if (!saved.ok) return setFault(faultText(saved.error));
    tell({ kind: "done", text: "The follow-up is saved." });
  };
  const isThere = draft.TaskListNum === 0 || taskLists.some(({ value }) => value === draft.TaskListNum);
  return (
    <>
      <p className={setup.quiet}>
        The server files the follow-up tasks: a portion that rose, and no answer before the appointment.
      </p>
      <div className={styles.line}>
        {words.map(([name, label]) => (
          <TextField
            key={name}
            label={label}
            letters={8}
            align="right"
            inputMode={name === "PortionRiseTolerance" ? "decimal" : "numeric"}
            value={draft[name]}
            onChange={(value) => set({ [name]: value })}
          />
        ))}
        <ChoiceField
          label="Task list"
          value={draft.TaskListNum}
          choices={[
            { value: 0, text: "The front desk's (the server's default)" },
            ...taskLists,
            ...(isThere ? [] : [{ value: draft.TaskListNum, text: nameOf(draft.TaskListNum) }]),
          ]}
          onChange={(TaskListNum) => set({ TaskListNum })}
        />
      </div>
      {fault && <p role="alert">{fault}</p>}
      {isChanged && (
        <div className={styles.line}>
          <Button kind="primary" busy={isSaving} onPress={() => void store()}>
            Save the follow-up
          </Button>
          <Button onPress={() => reset()}>Discard the follow-up</Button>
        </div>
      )}
    </>
  );
}
