// SPDX-License-Identifier: AGPL-3.0-or-later
// How the server's own jobs for a setting went (InsuranceCheckSchedule.cs, DataJobs.cs): for those who may see the jobs of Workflow.
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { Mark } from "../../../ui/Mark";

type Job = Schemas["WorkflowJob"];

export const states: Partial<
  Record<Schemas["WorkflowRunState"], { text: string; kind: "plain" | "attention" | "danger" }>
> = {
  Queued: { text: "Waiting", kind: "plain" },
  Running: { text: "Running", kind: "plain" },
  Succeeded: { text: "Done", kind: "plain" },
  PartlySucceeded: { text: "Done in part", kind: "attention" },
  Failed: { text: "Failed", kind: "danger" },
  Cancelled: { text: "Canceled", kind: "attention" },
};

/** Undefined while they aren't known, or for somebody who may not see them. */
export function useJobs(): { jobs: readonly Job[] | undefined; features: readonly string[] | undefined } {
  const { may, isKnown } = useRights();
  const { data } = useApi(
    "listWorkflowJobs",
    {},
    { isOn: isKnown && may("WorkflowSetup"), old: { types: ["workflow.*"] } },
  );
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  return {
    jobs: data?.data.Items,
    features: parts?.flatMap(({ Resources }) => Resources).find(({ Path }) => Path === "/workflow/jobs")?.Features,
  };
}

/** `without`: what is said when there is no such job. */
export function JobState({ job, without }: { job: Job | undefined; without: string }) {
  if (!job) return <Mark kind="attention">{without}</Mark>;
  if (!job.Enabled) return <Mark kind="attention">Off in Workflow</Mark>;
  const state = job.LastRunState ? states[job.LastRunState] : undefined;
  return state ? <Mark kind={state.kind}>{state.text}</Mark> : "Not run yet";
}
