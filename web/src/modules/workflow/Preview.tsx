// SPDX-License-Identifier: AGPL-3.0-or-later
// What a job would do now, line by line, with the text of each message. The server renders it; nothing is sent.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Loading } from "../../ui/States";
import { Limit, type Named } from "./data";
import type { JsonObject } from "./form";
import { Trouble } from "./parts";
import styles from "./Workflow.module.css";
import { countsText, type InPractice, momentText, word } from "./words";

type Item = Schemas["WorkflowPreviewItem"];
interface Line extends Item {
  at: number;
}

const would = (outcome: Item["Outcome"]): string => word(outcome.replace(/^Would/, ""));

const columnsOf = (inPractice: InPractice, templates: readonly Named[]): readonly Column<Line>[] => [
  {
    id: "patient",
    head: "Patient",
    width: 130,
    grow: 1,
    isWrapped: true,
    text: ({ PatientName, PatNum }) => PatientName ?? (PatNum ? `#${PatNum}` : ""),
    look: () => ({ isBold: true }),
  },
  { id: "step", head: "Step", width: 84, isWrapped: true, text: ({ Step }) => Step ?? "" },
  { id: "channel", head: "Channel", width: 70, text: ({ Channel }) => word(Channel) },
  { id: "to", head: "Sent to", width: 110, isWrapped: true, text: ({ Recipient }) => Recipient ?? "" },
  {
    id: "template",
    head: "Template",
    width: 110,
    isWrapped: true,
    text: ({ TemplateNum }) =>
      TemplateNum ? (templates.find(({ value }) => value === TemplateNum)?.text ?? `#${TemplateNum}`) : "",
  },
  { id: "would", head: "Would", width: 64, text: ({ Outcome }) => would(Outcome) },
  {
    id: "reason",
    head: "Reason",
    width: 110,
    isWrapped: true,
    text: ({ Reason }) => (Reason === "None" ? "" : word(Reason)),
  },
  {
    id: "when",
    head: "When",
    width: 100,
    isWrapped: true,
    text: ({ ScheduledFor }) => momentText(ScheduledFor, inPractice),
    sortBy: ({ ScheduledFor }) => (ScheduledFor ? Date.parse(ScheduledFor) : 0),
  },
];

export function Preview({
  JobNum,
  settings,
  templates,
}: {
  JobNum: number;
  /** Not saved yet. */
  settings?: JsonObject | undefined;
  templates: readonly Named[];
}) {
  const { save, isSaving } = useSave("previewWorkflowJob");
  const inPractice = useInPractice();
  const [shown, setShown] = useState<{ first: Schemas["WorkflowPreview"]; items: readonly Line[]; hasMore: boolean }>();
  const [error, setError] = useState<unknown>();
  const has = useRef(false);
  const read = useCallback(
    async (Offset: number) => {
      setError(undefined);
      const answer = await save({
        Path: { JobNum },
        Query: { Offset, Limit },
        Body: { IncludeText: true, ...(settings && { Settings: settings }) },
      });
      if (!answer.ok) return setError(answer.error);
      const { Items, Next } = answer.data;
      setShown((now) => ({
        first: Offset === 0 || !now ? answer.data : now.first,
        items: [...(Offset === 0 ? [] : (now?.items ?? [])), ...Items.map((one, at) => ({ ...one, at: Offset + at }))],
        hasMore: Boolean(Next) && Items.length > 0,
      }));
    },
    [save, JobNum, settings],
  );
  // Once for each time that it opens: each preview is a line in the audit trail for every patient in it.
  useEffect(() => {
    if (has.current) return;
    has.current = true;
    void read(0);
  }, [read]);
  if (!shown)
    return error ? (
      <Trouble error={error} onRetry={() => void read(0)} />
    ) : (
      <Loading>Asking what the job would do</Loading>
    );
  const { first, items, hasMore } = shown;
  return (
    <div className={styles.stack}>
      <p>{`As of ${momentText(first.AsOf, inPractice)}, a run would do: ${countsText(first.Counts)}. Nothing is sent by a preview.`}</p>
      <div className={styles.tall}>
        <Grid
          label="What a run would do"
          rows={items}
          columns={columnsOf(inPractice, templates)}
          rowKey={({ at }) => at}
          details={({ Subject, Text }) =>
            Text || Subject
              ? () => (
                  <div className={styles.message}>
                    {Subject && <strong>{`${Subject}\n`}</strong>}
                    {Text}
                  </div>
                )
              : undefined
          }
          empty="A run would do nothing now."
        />
      </div>
      {Boolean(error) && <Trouble error={error} onRetry={() => void read(items.length)} />}
      {hasMore && (
        <div className={styles.line}>
          <Button busy={isSaving} onPress={() => void read(items.length)}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}
