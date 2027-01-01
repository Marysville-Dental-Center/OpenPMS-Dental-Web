// SPDX-License-Identifier: AGPL-3.0-or-later
// What the parts of Workflow read. Its events aren't named at the operations in the specification, so they stand here.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { defsOf, isPrefOn, useLists } from "../../app/lists";
import { useRights } from "../../app/rights";
import type { Reference } from "./form";
import type { Job, JobType } from "./words";

const ofJobs = { types: ["workflow.job.*", "workflow.run.*"] } as const;
const ofTemplates = { types: ["workflow.template.*"] } as const;
/** The most that the lists here show at a time. */
export const Limit = 100;

export const useJobs = (isOn = true) => useApi("listWorkflowJobs", { Query: { Limit } }, { isOn, old: ofJobs });
export const useJobTypes = (isOn = true) => useApi("listWorkflowJobTypes", {}, { isOn, old: { types: [] } });
export const useTemplates = (isOn = true) =>
  useApi("listWorkflowTemplates", { Query: { Limit } }, { isOn, old: ofTemplates });

export const useRuns = (offset: number) =>
  useApi("listWorkflowRuns", { Query: { Offset: offset, Limit } }, { old: ofJobs, keepsLast: true });

/** The features that a server lists for the jobs. */
export function useFeatures(): ReadonlySet<string> {
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  return useMemo(
    () =>
      new Set(
        (parts ?? [])
          .flatMap(({ Resources }) => Resources)
          .filter(({ Path }) => Path === "/workflow/jobs")
          .flatMap(({ Features }) => Features ?? []),
      ),
    [parts],
  );
}

/** The jobs whose kind the server tells of. One of another kind can't be set up, and only its runs show. */
export function shownJobs(jobs: readonly Job[], types: readonly JobType[]): { shown: readonly Job[]; others: number } {
  const known = new Set(types.map(({ JobType }) => JobType));
  const shown = jobs.filter(({ JobType }) => known.has(JobType));
  return { shown, others: jobs.length - shown.length };
}

export interface Named {
  value: number;
  text: string;
}
export type Records = Readonly<Record<Reference, readonly Named[]>>;

export function templateName({ Name, Step, Channel, Language }: Schemas["WorkflowTemplate"]): string {
  return `${Name?.trim() || [Step, Channel].filter(Boolean).join(" ")} (${Language})`;
}

/** The practice's records that a setting can name. */
export function useRecords(): { records: Records; hasClinics: boolean } {
  const { may } = useRights();
  const isAllowed = may("WorkflowSetup");
  const { lists } = useLists("Clinics", "Userods", "Defs", "Prefs");
  const tree = useApi("getTaskListTree", {}, { isOn: isAllowed }).data?.data.Items;
  const templates = useTemplates(isAllowed).data?.data.Items;
  const jobs = useJobs(isAllowed).data?.data.Items;
  return useMemo(() => {
    const byNum = new Map((tree ?? []).map((one) => [one.TaskListNum, one]));
    /** "Front desk / Calls": two lists may have the same name. */
    const pathOf = (TaskListNum: number): string => {
      const names: string[] = [];
      for (let one = byNum.get(TaskListNum); one && names.length < 10; one = byNum.get(one.Parent ?? 0))
        names.unshift(one.Descript);
      return names.join(" / ");
    };
    return {
      hasClinics: lists ? !isPrefOn(lists.Prefs, "EasyNoClinics") : false,
      records: {
        clinic: (lists?.Clinics ?? [])
          .filter(({ IsHidden }) => !IsHidden)
          .map((one) => ({ value: one.ClinicNum, text: one.Abbr || one.Description })),
        user: (lists?.Userods ?? [])
          .filter(({ IsHidden }) => !IsHidden)
          .map((one) => ({ value: one.UserNum, text: one.UserName })),
        taskPriority: defsOf(lists?.Defs ?? [], "TaskPriorities").map((one) => ({
          value: one.DefNum,
          text: one.ItemName,
        })),
        taskList: (tree ?? [])
          .filter(({ IsArchived }) => !IsArchived)
          .map(({ TaskListNum }) => ({ value: TaskListNum, text: pathOf(TaskListNum) }))
          .toSorted((one, other) => one.text.localeCompare(other.text, "en-US")),
        template: (templates ?? []).map((one) => ({ value: one.TemplateNum, text: templateName(one) })),
        job: (jobs ?? []).map((one) => ({ value: one.JobNum, text: one.Name })),
      },
    };
  }, [lists, tree, templates, jobs]);
}
