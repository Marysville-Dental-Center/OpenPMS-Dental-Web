// SPDX-License-Identifier: AGPL-3.0-or-later
// Scheduled Processes (FormScheduledProcesses.cs, FormScheduledProcessesEdit.cs): at what time of the day the server does its daily work, and
// what its check of insurance does with the answers.
import type { Schemas } from "../../../api/types";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useAsk } from "../../../ui/Dialog";
import { timeText, useToday } from "../../../ui/dates";
import { Mark } from "../../../ui/Mark";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { PreferencePage } from "../manage/PreferencePage";
import { insVerifyPage } from "../manage/pages";
import type { Page } from "../preferences/rows";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { type Table, useTable } from "../table";
import { useWhole } from "../whole";
import { useMoment } from "./times";

type Process = Required<Schemas["ScheduledProcess"]>;
type Action = Schemas["ScheduledActionEnum"];
const actions: readonly { value: Action; text: string; job: string }[] = [
  { value: "RecallSync", text: "Recall Sync", job: "RecallSync" },
  { value: "InsVerifyBatch", text: "Ins Verify Batch", job: "InsuranceCheck" },
  { value: "Statements", text: "Statements", job: "Statements" },
];
const actionOf = (action: Action) => actions.find(({ value }) => value === action);
const table: Table<"ScheduledProcessNum"> = {
  lists: [],
  key: "ScheduledProcessNum",
  get: "getScheduledProcess",
  create: "createScheduledProcess",
  update: "updateScheduledProcess",
  remove: "deleteScheduledProcess",
};

interface Draft {
  ScheduledAction: Action | null;
  minutes: number | null;
}
export function processFault(
  { ScheduledAction, minutes }: Draft,
  others: readonly { ScheduledAction: Action; minutes: number | null }[],
): string | null {
  if (!ScheduledAction) return "A Scheduled Action must be selected.";
  if (minutes === null) return "A valid time to run must be entered.";
  return others.some((one) => one.ScheduledAction === ScheduledAction && one.minutes === minutes)
    ? "There is an identical Action already scheduled for that time and frequency."
    : null;
}

const states: Partial<Record<Schemas["WorkflowRunState"], { text: string; kind: "plain" | "attention" | "danger" }>> = {
  Queued: { text: "Waiting", kind: "plain" },
  Running: { text: "Running", kind: "plain" },
  Succeeded: { text: "Done", kind: "plain" },
  PartlySucceeded: { text: "Done in part", kind: "attention" },
  Failed: { text: "Failed", kind: "danger" },
  Cancelled: { text: "Canceled", kind: "attention" },
};

/** Two of the choices only some servers follow, and name them among their features. */
const ofSome = ["InsBatchVerifyCreateAdjustments", "InsBatchVerifyChangeInsHist"];
export const verifyPage = (features: readonly string[] | undefined): Page => ({
  ...insVerifyPage,
  groups: insVerifyPage.groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) =>
      row.kind !== "way" && ofSome.includes(row.name) && features && !features.includes(row.name)
        ? { ...row, why: () => "Not offered by the server yet" }
        : row,
    ),
  })),
});

export function ScheduledProcesses() {
  const { rows, error, refetch } = useWhole("listScheduledProcesses", {}, { types: ["scheduledprocess.*"] });
  const { missing, may, isKnown } = useRights();
  // When a job ran last is the job's to say, for those who may see the jobs.
  const jobs = useApi(
    "listWorkflowJobs",
    {},
    { isOn: isKnown && may("WorkflowSetup"), old: { types: ["workflow.*"] } },
  );
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  const features = parts?.flatMap(({ Resources }) => Resources).find(({ Path }) => Path === "/workflow/jobs")?.Features;
  const { open, close } = useSidePanel();
  const { save, remove, isSaving } = useTable<"ScheduledProcessNum", Process>(table);
  const ask = useAsk();
  const tell = useTell();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const today = useToday();
  const moment = useMoment();
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const minutesOf = ({ TimeToRun }: Process) => (TimeToRun ? inPractice(TimeToRun).minutes : null);
  const jobOf = ({ ScheduledAction }: Process) =>
    jobs.data?.data.Items.find(({ JobType }) => JobType === actionOf(ScheduledAction)?.job);
  const all = (rows ?? []).toSorted((one, other) => (minutesOf(one) ?? 0) - (minutesOf(other) ?? 0));
  const nameOf = (row: Process) => `${actionOf(row.ScheduledAction)?.text ?? row.ScheduledAction} at ${timeOf(row)}`;
  const timeOf = (row: Process) => {
    const minutes = minutesOf(row);
    return minutes === null ? "" : timeText(minutes);
  };
  const edit = (row?: Process) =>
    void open(
      <RecordPanel<Draft>
        key={row?.ScheduledProcessNum ?? 0}
        title={row ? "Edit Scheduled Process" : "Add Scheduled Process"}
        first={{ ScheduledAction: row?.ScheduledAction ?? null, minutes: row ? minutesOf(row) : null }}
        readOnly={readOnly}
        isSaving={isSaving}
        faultOf={(draft) =>
          processFault(
            draft,
            all
              .filter((one) => one.ScheduledProcessNum !== row?.ScheduledProcessNum)
              .map((one) => ({ ScheduledAction: one.ScheduledAction, minutes: minutesOf(one) })),
          )
        }
        onSave={async ({ ScheduledAction, minutes }) => {
          const fault = await save(row, {
            ...(ScheduledAction !== row?.ScheduledAction && { ScheduledAction }),
            ...(minutes !== (row && minutesOf(row)) && { TimeToRun: timeAt(today, minutes ?? 0) }),
            ...(!row && { FrequencyToRun: "Daily" }),
          });
          refetch();
          return fault;
        }}
        onClose={close}
        fields={() => [
          {
            kind: "choice",
            name: "ScheduledAction",
            label: "Scheduled Action",
            choices: actions.map(({ value, text }) => ({ value, text })),
          },
          {
            kind: "own",
            label: "Time To Run",
            show: ({ minutes }, set) => (
              <TimeField
                label="Time To Run"
                hint="Each day, in the practice's time."
                value={minutes}
                readOnly={readOnly}
                onChange={ifRead((next) => set({ minutes: next }))}
              />
            ),
          },
        ]}
      />,
    );
  const erase = async (row: Process) => {
    const text = "The server doesn't do it at this time any more.";
    if (!(await ask({ title: `Delete ${nameOf(row)}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    refetch();
    if (fault) tell({ kind: "danger", text: fault });
  };
  return (
    <>
      <ListPage
        title="Scheduled Processes"
        where="Setup > Advanced Setup"
        about="The server does them at these times, whether a computer is on or not. Whether they are on at all, Workflow says."
        isReady={rows !== undefined}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        onAdd={() => edit()}
      >
        <EditList<Process>
          label="Scheduled processes"
          rows={all}
          rowKey={({ ScheduledProcessNum }) => ScheduledProcessNum}
          nameOf={nameOf}
          onOpen={edit}
          columns={[
            {
              id: "action",
              head: "Scheduled Action",
              kind: "show",
              show: ({ ScheduledAction }) => actionOf(ScheduledAction)?.text ?? ScheduledAction,
            },
            {
              id: "often",
              head: "Frequency to Run",
              kind: "show",
              isExtra: true,
              show: ({ FrequencyToRun }) => FrequencyToRun,
            },
            { id: "time", head: "Time To Run", kind: "show", show: timeOf },
            {
              id: "last",
              head: "Time of Last Run",
              kind: "show",
              isExtra: true,
              show: (row) => moment(jobOf(row)?.LastRunAt ?? row.LastRanDateTime),
            },
            {
              id: "state",
              head: "How it went",
              kind: "show",
              show: (row) => {
                const job = jobOf(row);
                if (job && !job.Enabled) return <Mark kind="attention">Off in Workflow</Mark>;
                const state = job?.LastRunState ? states[job.LastRunState] : undefined;
                return state && <Mark kind={state.kind}>{state.text}</Mark>;
              },
            },
          ]}
          menu={(row) => [
            { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
            { text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) },
          ]}
        />
        {rows?.length === 0 && (
          <p className={styles.quiet}>No time is set: the server does none of them by the practice's times.</p>
        )}
      </ListPage>
      <PreferencePage page={verifyPage(features)} />
    </>
  );
}
