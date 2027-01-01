// SPDX-License-Identifier: AGPL-3.0-or-later
// The messages' texts: shared ones, and those of one job's step.

import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { useBegun } from "../../app/begun";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { useDeleteTemplate } from "./acts";
import { templateName, useJobs, useRecords, useTemplates } from "./data";
import type { JsonObject } from "./form";
import { Refused, Trouble } from "./parts";
import { SchemaForm, useForm } from "./SchemaForm";
import { templateSchema } from "./schemas";
import styles from "./Workflow.module.css";
import { faster, faultsOf, isFaster, momentText, type Template, word, wordsFor } from "./words";

export function Templates() {
  const answer = useTemplates();
  const jobs = useJobs().data?.data.Items;
  const inPractice = useInPractice();
  const { open, close } = useSidePanel();
  const names = useMemo(() => new Map(jobs?.map((one) => [one.JobNum, one.Name])), [jobs]);
  const { deleteTemplate } = useDeleteTemplate();
  if (!answer.data)
    return answer.error ? (
      <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading>Loading the templates</Loading>
    );
  const rows = answer.data.data.Items;
  const show = ({ TemplateNum }: Template) =>
    void open(<TemplatePanel key={TemplateNum} TemplateNum={TemplateNum} onClose={close} />, {
      name: `workflow template ${TemplateNum}`,
    });
  const columns: readonly Column<Template>[] = [
    {
      id: "name",
      head: "Name",
      width: 200,
      grow: 2,
      isWrapped: true,
      text: (one) => one.Name?.trim() || templateName(one),
      look: () => ({ isBold: true }),
    },
    {
      id: "job",
      head: "Job",
      width: 160,
      grow: 1,
      isWrapped: true,
      text: ({ JobNum }) => (JobNum ? (names.get(JobNum) ?? `#${JobNum}`) : "Shared"),
    },
    { id: "step", head: "Step", width: 110, isWrapped: true, text: ({ Step }) => Step ?? "" },
    { id: "channel", head: "Channel", width: 80, text: ({ Channel }) => word(Channel) },
    { id: "language", head: "Language", width: 80, text: ({ Language }) => Language },
    {
      id: "changed",
      head: "Changed",
      width: 130,
      isWrapped: true,
      text: ({ DateTimeModified }) => momentText(DateTimeModified, inPractice),
      sortBy: ({ DateTimeModified }) => (DateTimeModified ? Date.parse(DateTimeModified) : 0),
    },
  ];
  return (
    <div className={styles.list}>
      <Grid
        label="Templates"
        rows={rows}
        columns={columns}
        rowKey={({ TemplateNum }) => TemplateNum}
        onSelect={(keys) => {
          const one = rows.find(({ TemplateNum }) => keys.has(TemplateNum));
          if (one) show(one);
        }}
        onOpen={show}
        menu={([one]) =>
          one
            ? [
                { text: "Edit", keys: "Enter", onSelect: () => show(one) },
                {
                  text: "Delete...",
                  isDanger: true,
                  onSelect: () => void deleteTemplate(one, templateName(one)).then((isGone) => isGone && close()),
                },
              ]
            : []
        }
        empty="There are no templates yet."
      />
    </div>
  );
}

export function TemplatePanel({ TemplateNum, onClose }: { TemplateNum: number; onClose: () => void }) {
  const answer = useApi("getWorkflowTemplate", { Path: { TemplateNum } }, { old: { types: [] } });
  if (!answer.data)
    return (
      <Panel title="Template" onClose={onClose}>
        {answer.error ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading>Loading the template</Loading>
        )}
      </Panel>
    );
  return (
    <OneTemplate
      template={answer.data.data}
      etag={answer.data.etag}
      readAgain={() => answer.refetch()}
      onClose={onClose}
    />
  );
}

/** Without a template: a new one. */
export function OneTemplate({
  template,
  etag,
  readAgain,
  onClose,
}: {
  template?: Template;
  etag?: string | null;
  readAgain?: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { from: opened, refused } = useBegun(true, { template, etag });
  const { schema, value } = useMemo(() => {
    const { Name, Channel, Language, Subject, Body, BodyHtml } = opened.template ?? { Language: "en", Channel: "Text" };
    const all = { Name, Channel, Language, Subject, Body, BodyHtml } as Record<string, string | null | undefined>;
    return {
      schema: templateSchema(!opened.template),
      value: Object.fromEntries(Object.entries(all).filter(([, one]) => one !== undefined)) as JsonObject,
    };
  }, [opened]);
  const form = useForm(schema, value);
  const { records } = useRecords();
  const create = useSave("createWorkflowTemplate");
  const update = useSave("updateWorkflowTemplate");
  const preview = useSave("previewWorkflowTemplate");
  const { refetch } = useTemplates(false);
  const { deleteTemplate } = useDeleteTemplate();
  const [trouble, setTrouble] = useState<string>();
  const [seen, setSeen] = useState<Schemas["WorkflowTemplatePreview"]>();
  const tell = useTell();
  const isSaving = create.isSaving || update.isSaving;
  useUnsaved(form.isChanged && !isSaving);

  const done = async (): Promise<boolean> => {
    setTrouble(undefined);
    const checked = form.check();
    if (!checked) return false;
    if (template && Object.keys(checked.changes).length === 0) {
      onClose();
      return true;
    }
    const saved = template
      ? await update.save(
          { Path: { TemplateNum: template.TemplateNum }, Body: checked.changes as Schemas["WorkflowTemplateUpdate"] },
          { etag: opened.etag },
        )
      : await create.save({ Body: checked.value as unknown as Schemas["WorkflowTemplateCreate"] });
    if (!saved.ok && template && isFaster(saved.error)) {
      await readAgain?.();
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
    tell({ kind: "done", text: "The template is saved." });
    onClose();
    return true;
  };
  const look = async () => {
    setTrouble(undefined);
    if (!template) return;
    const { Subject, Body, BodyHtml } = form.value as Schemas["WorkflowTemplatePreviewRequest"];
    const answer = await preview.save({
      Path: { TemplateNum: template.TemplateNum },
      Body: { Subject: Subject ?? null, Body: Body ?? null, BodyHtml: BodyHtml ?? null },
    });
    if (answer.ok) setSeen(answer.data);
    else setTrouble(wordsFor(answer.error));
  };
  return (
    <Panel
      title={template ? `Template: ${templateName(template)}` : "New template"}
      message={<Refused>{trouble}</Refused>}
      onSave={done}
      isSaving={isSaving}
      isUnsaved={form.isChanged}
      buttons={
        template && (
          <>
            <Button busy={preview.isSaving} onPress={() => void look()}>
              Preview
            </Button>
            <MenuButton
              kind="subtle"
              icon="more"
              iconAfter={undefined}
              iconOnly
              entries={[
                {
                  text: "Delete...",
                  isDanger: true,
                  onSelect: () =>
                    void deleteTemplate(template, templateName(template)).then((isGone) => isGone && onClose()),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        )
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        {seen && <Seen seen={seen} />}
        <SchemaForm form={form} records={records} />
        {template?.Variables && template.Variables.length > 0 && (
          <Section title="Variables">
            <Facts
              facts={template.Variables.map(({ Name, Description }) => ({ name: `{${Name}}`, value: Description }))}
            />
          </Section>
        )}
      </div>
    </Panel>
  );
}

function Seen({ seen }: { seen: Schemas["WorkflowTemplatePreview"] }) {
  const { Subject, Body, Length, Segments, MissingVariables = [], UnknownVariables = [] } = seen;
  return (
    <Section title="Preview with sample values">
      <div className={styles.message}>
        {Subject && <strong>{`${Subject}\n`}</strong>}
        {Body}
      </div>
      <Facts
        facts={[
          {
            name: "Length",
            value: `${(Length ?? Body.length).toLocaleString("en-US")} characters${Segments ? `, ${Segments} text segment${Segments === 1 ? "" : "s"}` : ""}`,
          },
          ...(MissingVariables.length > 0
            ? [{ name: "Empty for the sample", value: MissingVariables.join(", ") }]
            : []),
          ...(UnknownVariables.length > 0
            ? [{ name: "Not variables of this template", value: UnknownVariables.join(", ") }]
            : []),
        ]}
      />
    </Section>
  );
}
