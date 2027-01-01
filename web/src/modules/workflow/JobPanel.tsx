// SPDX-License-Identifier: AGPL-3.0-or-later
// One job beside the list: its form, what it would do now, and a run by hand. What is typed stays while one looks at the preview.

import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { useBegun } from "../../app/begun";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { useJobActs } from "./acts";
import { type Records, useFeatures, useJobs, useJobTypes, useRecords } from "./data";
import type { JsonObject } from "./form";
import { Preview } from "./Preview";
import { Refused, Trouble } from "./parts";
import { hasPreview, whyNoPreview } from "./previews";
import { SchemaForm, useForm } from "./SchemaForm";
import { jobForm, trimmed } from "./schemas";
import styles from "./Workflow.module.css";
import {
  availabilityText,
  faster,
  faultsOf,
  isFaster,
  isMadeByServer,
  isSetByPractice,
  type Job,
  type JobType,
  practiceText,
  triggerText,
  whyNotOn,
  willBeSetByPractice,
  word,
  wordsFor,
} from "./words";

type View = "form" | "preview" | "run";

export function JobPanel({ JobNum, startsWith, onClose }: { JobNum: number; startsWith: View; onClose: () => void }) {
  const answer = useApi("getWorkflowJob", { Path: { JobNum } }, { old: { types: ["workflow.job.*"] } });
  const types = useJobTypes().data?.data.Items;
  const { records, hasClinics } = useRecords();
  const job = answer.data?.data;
  if (!job || !types)
    return (
      <Panel title="Job" onClose={onClose}>
        {answer.error ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading>Loading the job</Loading>
        )}
      </Panel>
    );
  const type = types.find(({ JobType }) => JobType === job.JobType) ?? {
    JobType: job.JobType,
    Title: word(job.JobType),
    Description: "",
    Category: "Practice" as const,
    Availability: job.Availability ?? "Available",
    Triggers: [job.Trigger.Kind],
    SettingsSchema: {},
  };
  return (
    <OneJob
      job={job}
      etag={answer.data?.etag ?? null}
      type={type}
      records={records}
      hasClinics={hasClinics}
      startsWith={startsWith}
      readAgain={() => answer.refetch()}
      onClose={onClose}
    />
  );
}

/** What of a job is in its form. */
const formOf = ({ Name, Description, StartAt, Trigger, ClinicNum, Settings, ActsAsUserNum }: Job): JsonObject =>
  ({
    Name,
    ...(Description && { Description }),
    StartAt,
    Trigger,
    ...(ClinicNum !== undefined && { ClinicNum }),
    Settings,
    ...(ActsAsUserNum !== undefined && { ActsAsUserNum }),
  }) as unknown as JsonObject;

function OneJob({
  job,
  etag,
  type,
  records,
  hasClinics,
  startsWith,
  readAgain,
  onClose,
}: {
  job: Job;
  etag: string | null;
  type: JobType;
  records: Records;
  hasClinics: boolean;
  startsWith: View;
  readAgain: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [view, setView] = useState(startsWith);
  const [note, setNote] = useState("");
  const [trouble, setTrouble] = useState<string>();
  // The form begins with the job as it was opened. Its version may go on, as with each run, as long as what the form shows is the same.
  const { from: opened, refused } = useBegun(true, { job, etag });
  const isSame = JSON.stringify(formOf(opened.job)) === JSON.stringify(formOf(job));
  const isAdmin = useRights().may("SecurityAdmin");
  const { schema, value } = useMemo(
    () =>
      jobForm(type, formOf(opened.job), {
        hasClinics,
        isAdmin,
        areSettingsFixed: Boolean(opened.job.ActsAsUserNum) && !isAdmin,
        hasOwnTrigger: !isSetByPractice(opened.job),
      }),
    [type, opened, hasClinics, isAdmin],
  );
  const form = useForm(schema, value);
  const { save, isSaving } = useSave("updateWorkflowJob");
  const { refetch } = useJobs(false);
  const acts = useJobActs();
  const ask = useAsk();
  const tell = useTell();
  useUnsaved(form.isChanged && !isSaving);
  const before = () => {
    setTrouble(undefined);
    setView("form");
  };

  const done = async (): Promise<boolean> => {
    setTrouble(undefined);
    const checked = form.check();
    if (!checked) return false;
    const { StartAt, Trigger } = checked.changes;
    const isEarlier = typeof StartAt === "string" && Date.parse(StartAt) < Date.parse(opened.job.StartAt);
    if (
      isEarlier &&
      !(await ask({
        title: "Move the start earlier?",
        text: "The job will act on everything dated since the earlier start, which can send messages for what it skipped.",
        yes: "Move it earlier",
        no: "Go back",
      }))
    )
      return false;
    const Body = { ...checked.changes, ...(Trigger && { Trigger: trimmed(Trigger as JsonObject) }) };
    if (Object.keys(Body).length > 0) {
      const saved = await save(
        { Path: { JobNum: job.JobNum }, Body: Body as Schemas["WorkflowJobUpdate"] },
        { etag: isSame ? etag : opened.etag },
      );
      if (!saved.ok && isFaster(saved.error)) {
        await readAgain();
        refused(saved.error);
        setTrouble(faster);
        return false;
      }
      if (!saved.ok) {
        const { byKey, rest } = faultsOf(saved.error, form.keys);
        form.refuse(byKey);
        setTrouble([wordsFor(saved.error), ...rest].join(" "));
        return false;
      }
      void refetch();
      tell({ kind: "done", text: "The job is saved." });
    }
    onClose();
    return true;
  };

  if (view === "preview")
    return (
      <Panel
        title={`Preview: ${job.Name}`}
        isWide
        isUnsaved={form.isChanged}
        buttons={<Button onPress={before}>Back to the job</Button>}
        onClose={onClose}
      >
        <Preview
          JobNum={job.JobNum}
          settings={"Settings" in form.value && form.isChanged ? (form.value.Settings as JsonObject) : undefined}
          templates={records.template}
        />
      </Panel>
    );
  if (view === "run")
    return (
      <Panel
        title={`Run now: ${job.Name}`}
        isUnsaved={form.isChanged}
        buttons={
          <>
            <Button
              kind="primary"
              busy={acts.isBusy}
              why={job.Enabled ? undefined : "The job is off. Turn it on first."}
              onPress={() => void acts.runNow(job, note).then((isQueued) => isQueued && before())}
            >
              Run now
            </Button>
            <Button onPress={before}>Back to the job</Button>
          </>
        }
        onClose={onClose}
      >
        <div className={styles.stack}>
          {form.isChanged && <p>What you changed isn't saved yet: the job runs as it was saved last.</p>}
          <TextField
            label="Why"
            hint="It is shown with the run. No patient names here."
            maxLength={255}
            value={note}
            onChange={setNote}
          />
        </div>
      </Panel>
    );
  const why = whyNotOn(job.Availability ?? type.Availability);
  return (
    <Panel
      title={`Job: ${job.Name}`}
      about={type.Title}
      message={<Refused>{trouble}</Refused>}
      onSave={done}
      isSaving={isSaving}
      isUnsaved={form.isChanged}
      buttons={
        <>
          <Button why={whyNoPreview(job.JobType)} onPress={() => form.check() && setView("preview")}>
            Preview
          </Button>
          <Button onPress={() => setView("run")}>Run now</Button>
          <MenuButton
            kind="subtle"
            icon="more"
            iconAfter={undefined}
            iconOnly
            entries={[
              {
                text: "Delete...",
                isDanger: true,
                onSelect: () => void acts.deleteJob(job).then((isGone) => isGone && onClose()),
              },
            ]}
          >
            More
          </MenuButton>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        {why && <p className={styles.quiet}>{why}</p>}
        {isSetByPractice(job) && (
          <p className={styles.quiet}>{`When it runs: ${practiceText(job.JobType, job.Trigger)}`}</p>
        )}
        <SchemaForm form={form} records={records} />
      </div>
    </Panel>
  );
}

/** First the kind of job, then its form. A new one is saved off. */
export function AddJobPanel({ onClose }: { onClose: () => void }) {
  const types = useJobTypes();
  const jobs = useJobs().data?.data.Items;
  const [type, setType] = useState<JobType>();
  if (type && jobs) return <NewJob type={type} jobs={jobs} onBack={() => setType(undefined)} onClose={onClose} />;
  const offered = types.data?.data.Items.filter(({ JobType }) => !isMadeByServer(JobType));
  return (
    <Panel title="Add a job" about="A new job is saved off. Look at it once more, then turn it on." onClose={onClose}>
      {offered && jobs ? (
        <ul className={styles.kinds}>
          {offered.map((one) => (
            <li key={one.JobType}>
              <Button
                why={
                  one.AllowsMultiple === false && jobs.some(({ JobType }) => JobType === one.JobType)
                    ? "This kind of job allows one job, and there is one already."
                    : undefined
                }
                onPress={() => setType(one)}
              >
                {one.Title}
              </Button>
              <p>{one.Description}</p>
              <p className={styles.about}>
                {[word(one.Category), one.Availability !== "Available" && availabilityText(one.Availability)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      ) : types.error ? (
        <Trouble error={types.error} onRetry={() => void types.refetch()} />
      ) : (
        <Loading>Loading the kinds of jobs</Loading>
      )}
    </Panel>
  );
}

function NewJob({
  type,
  jobs,
  onBack,
  onClose,
}: {
  type: JobType;
  jobs: readonly Job[];
  onBack: () => void;
  onClose: () => void;
}) {
  const { records, hasClinics } = useRecords();
  const isAdmin = useRights().may("SecurityAdmin");
  const isByPractice = willBeSetByPractice(type.JobType, jobs, useFeatures());
  const { schema, value } = useMemo(
    () =>
      jobForm(
        type,
        {
          Name: type.Title.slice(0, 100),
          Trigger: { Kind: type.Triggers[0] ?? "Manual" },
          ...(type.DefaultSettings && { Settings: type.DefaultSettings as JsonObject }),
        },
        { hasClinics, isAdmin, areSettingsFixed: false, hasOwnTrigger: !isByPractice },
      ),
    [type, hasClinics, isAdmin, isByPractice],
  );
  const form = useForm(schema, value);
  const [trouble, setTrouble] = useState<string>();
  const { save, isSaving } = useSave("createWorkflowJob");
  const { refetch } = useJobs(false);
  const { open } = useSidePanel();
  const tell = useTell();
  useUnsaved(form.isChanged && !isSaving);
  const done = async (): Promise<boolean> => {
    setTrouble(undefined);
    const checked = form.check();
    if (!checked) return false;
    const Trigger = isByPractice ? { Kind: "Schedule" } : trimmed(checked.value.Trigger as JsonObject);
    const saved = await save({
      Body: {
        ...checked.value,
        Trigger,
        JobType: type.JobType,
        Enabled: false,
      } as unknown as Schemas["WorkflowJobCreate"],
    });
    if (!saved.ok) {
      const { byKey, rest } = faultsOf(saved.error, form.keys);
      form.refuse(byKey);
      setTrouble([wordsFor(saved.error), ...rest].join(" "));
      return false;
    }
    void refetch();
    tell({
      kind: "done",
      text: hasPreview(type.JobType)
        ? "The job was saved off. Preview it, then turn it on."
        : "The job was saved off. Turn it on when it is right.",
    });
    const { JobNum } = saved.data;
    onClose();
    void open((close) => <JobPanel key={JobNum} JobNum={JobNum} startsWith="form" onClose={close} />, {
      name: `workflow job ${JobNum} `,
    });
    return true;
  };
  return (
    <Panel
      title={`New job: ${type.Title}`}
      about={isByPractice ? undefined : triggerText({ Kind: type.Triggers[0] ?? "Manual" })}
      message={<Refused>{trouble}</Refused>}
      onSave={done}
      isSaving={isSaving}
      isUnsaved={form.isChanged}
      buttons={<Button onPress={onBack}>Another kind</Button>}
      onClose={onClose}
    >
      <div className={styles.stack}>
        {isByPractice && <p className={styles.quiet}>{`When it runs: ${practiceText(type.JobType)}`}</p>}
        <SchemaForm form={form} records={records} />
      </div>
    </Panel>
  );
}
