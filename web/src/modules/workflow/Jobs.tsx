// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's jobs: what each is, whether it is on, how it went and when it runs next.
import { useInPractice } from "../../app/clock";
import { useSidePanel } from "../../app/panel";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Status } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Loading } from "../../ui/States";
import { useJobActs } from "./acts";
import { shownJobs, useJobs, useJobTypes } from "./data";
import { JobPanel } from "./JobPanel";
import { LineSwitch, Trouble } from "./parts";
import { whyNoPreview } from "./previews";
import styles from "./Workflow.module.css";
import { type Job, jobStates, momentText, triggerText, whyNotOn, word } from "./words";

export function Jobs() {
  const answer = useJobs();
  const types = useJobTypes();
  const inPractice = useInPractice();
  const acts = useJobActs();
  const { open, close } = useSidePanel();
  const error = answer.error ?? types.error;
  if (!answer.data || !types.data)
    return error ? (
      <Trouble
        error={error}
        onRetry={() => {
          void answer.refetch();
          void types.refetch();
        }}
      />
    ) : (
      <Loading>Loading the jobs</Loading>
    );
  const { shown, others } = shownJobs(answer.data.data.Items, types.data.data.Items);
  const titles = new Map(types.data.data.Items.map((one) => [one.JobType, one.Title]));
  const show = ({ JobNum }: Job, view?: "preview" | "run") =>
    void open(<JobPanel key={JobNum} JobNum={JobNum} startsWith={view ?? "form"} onClose={close} />, {
      name: `workflow job ${JobNum} ${view ?? ""}`,
    });
  const entries = (job: Job): MenuEntries => [
    { text: "Edit", keys: "Enter", onSelect: () => show(job) },
    { text: "Preview", why: whyNoPreview(job.JobType), onSelect: () => show(job, "preview") },
    { text: "Run now...", onSelect: () => show(job, "run") },
    "line",
    { text: "Delete...", isDanger: true, onSelect: () => void acts.deleteJob(job).then((isGone) => isGone && close()) },
  ];
  const columns: readonly Column<Job>[] = [
    {
      id: "name",
      head: "Name",
      width: 140,
      grow: 2,
      isWrapped: true,
      text: ({ Name }) => Name,
      look: () => ({ isBold: true }),
    },
    {
      id: "type",
      head: "Type",
      width: 110,
      grow: 1,
      isWrapped: true,
      text: ({ JobType }) => titles.get(JobType) ?? word(JobType),
    },
    {
      id: "on",
      head: "On",
      width: 52,
      text: ({ Enabled }) => (Enabled ? "On" : "Off"),
      show: (job) => (
        <span data-details="" className={styles.inLine}>
          <LineSwitch
            name={job.Name}
            isOn={job.Enabled}
            why={job.Enabled ? undefined : whyNotOn(job.Availability)}
            onChange={(isOn) => void acts.setOn(job, isOn)}
          />
        </span>
      ),
    },
    {
      id: "state",
      head: "State",
      width: 84,
      text: ({ State }) => jobStates[State].text,
      show: ({ State }) => <Status kind={jobStates[State].mark}>{jobStates[State].text}</Status>,
    },
    {
      id: "last",
      head: "Last run",
      width: 96,
      isWrapped: true,
      text: ({ LastRunAt, LastRunState }) =>
        [momentText(LastRunAt, inPractice), word(LastRunState)].filter(Boolean).join(" "),
      sortBy: ({ LastRunAt }) => (LastRunAt ? Date.parse(LastRunAt) : 0),
      show: ({ LastRunAt, LastRunState }) =>
        LastRunAt ? (
          <span className={styles.two}>
            <span>{momentText(LastRunAt, inPractice)}</span>
            <span>{word(LastRunState)}</span>
          </span>
        ) : (
          "-"
        ),
    },
    {
      id: "next",
      head: "Next run",
      width: 96,
      isWrapped: true,
      text: ({ NextRunAt }) => momentText(NextRunAt, inPractice) || "-",
      sortBy: ({ NextRunAt }) => (NextRunAt ? Date.parse(NextRunAt) : Number.POSITIVE_INFINITY),
      hint: ({ Trigger }) => triggerText(Trigger),
    },
    {
      id: "more",
      head: "More",
      width: 48,
      text: () => "",
      show: (job) => (
        <span data-details="" className={styles.inLine}>
          <MenuButton kind="subtle" icon="more" iconAfter={undefined} iconOnly entries={entries(job)}>
            {`More for ${job.Name}`}
          </MenuButton>
        </span>
      ),
    },
  ];
  return (
    <>
      <div className={styles.list}>
        <Grid
          label="Jobs"
          rows={shown}
          columns={columns}
          rowKey={({ JobNum }) => JobNum}
          onSelect={(keys) => {
            const job = shown.find(({ JobNum }) => keys.has(JobNum));
            if (job) show(job);
          }}
          onOpen={(job) => show(job)}
          menu={([job]) => (job ? entries(job) : [])}
          empty="There are no jobs yet."
        />
      </div>
      {others > 0 && (
        <p className={styles.quiet}>
          {others === 1
            ? "One more job is of a kind that this server doesn't offer. It does nothing."
            : `${others} more jobs are of kinds that this server doesn't offer. They do nothing.`}
        </p>
      )}
    </>
  );
}
