// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with a job or a template where it stands in its list. The lists have no versions, so each is read just before.
import { useCallback } from "react";
import { ask as read } from "../../api/client";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { useJobs, useTemplates } from "./data";
import { type Job, type Template, whyNotOn, wordsFor } from "./words";

async function versionOf(
  get: () => Promise<{ etag: string | null }>,
): Promise<{ etag: string | null } | { error: unknown }> {
  try {
    return { etag: (await get()).etag };
  } catch (error) {
    return { error };
  }
}

export function useJobActs() {
  const tell = useTell();
  const ask = useAsk();
  const { refetch } = useJobs(false);
  const update = useSave("updateWorkflowJob");
  const remove = useSave("deleteWorkflowJob");
  const run = useSave("runWorkflowJob");
  const say = useCallback(
    (error: unknown) => {
      tell({ kind: "danger", text: wordsFor(error) });
      return false;
    },
    [tell],
  );

  const setOn = async ({ JobNum, Name, Availability }: Job, isOn: boolean): Promise<boolean> => {
    const why = isOn ? whyNotOn(Availability) : undefined;
    if (why) {
      tell({ kind: "warning", text: why });
      return false;
    }
    const Path = { JobNum };
    const version = await versionOf(() => read("getWorkflowJob", { Path }));
    if ("error" in version) return say(version.error);
    const saved = await update.save({ Path, Body: { Enabled: isOn } }, version);
    void refetch();
    if (!saved.ok) return say(saved.error);
    tell({ kind: "done", text: `${Name} is ${isOn ? "on" : "off"}.` });
    return true;
  };

  const deleteJob = async ({ JobNum, Name }: Job): Promise<boolean> => {
    const Path = { JobNum };
    // Before the question: what somebody changes while it stands isn't deleted along.
    const version = await versionOf(() => read("getWorkflowJob", { Path }));
    if ("error" in version) return say(version.error);
    const isSure = await ask({
      title: `Delete the job ${Name}?`,
      text: "What it did stays in the history. Templates that belong only to this job are deleted with it.",
      yes: "Delete",
      no: "Keep it",
      isDanger: true,
    });
    if (!isSure) return false;
    const saved = await remove.save({ Path }, version);
    void refetch();
    return saved.ok || say(saved.error);
  };

  const runNow = async ({ JobNum }: Job, note: string): Promise<boolean> => {
    const isSure = await ask({
      title: "Run this job now?",
      text: "It sends and files what a scheduled run would, under the same rules (quiet hours, consent, the send switch).",
      yes: "Run now",
      no: "Cancel",
    });
    if (!isSure) return false;
    const Note = note.trim();
    const saved = await run.save({ Path: { JobNum }, Body: { ...(Note && { Note }) } });
    void refetch();
    if (!saved.ok) return say(saved.error);
    tell({ kind: "done", text: "The run is queued. See it under Runs." });
    return true;
  };

  return { setOn, deleteJob, runNow, isBusy: update.isSaving || remove.isSaving || run.isSaving };
}

export function useDeleteTemplate() {
  const tell = useTell();
  const ask = useAsk();
  const { refetch } = useTemplates(false);
  const { save, isSaving } = useSave("deleteWorkflowTemplate");
  const deleteTemplate = async ({ TemplateNum }: Template, name: string): Promise<boolean> => {
    const Path = { TemplateNum };
    const version = await versionOf(() => read("getWorkflowTemplate", { Path }));
    if ("error" in version) {
      tell({ kind: "danger", text: wordsFor(version.error) });
      return false;
    }
    const isSure = await ask({
      title: `Delete the template ${name}?`,
      text: "Messages already sent keep their text.",
      yes: "Delete",
      no: "Keep it",
      isDanger: true,
    });
    if (!isSure) return false;
    const saved = await save({ Path }, version);
    void refetch();
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
    return saved.ok;
  };
  return { deleteTemplate, isBusy: isSaving };
}
