// SPDX-License-Identifier: AGPL-3.0-or-later
// What holds for all jobs: the sending switch, the quiet hours and the server's own settings of Workflow.

import { type ComponentProps, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { otherText, useBegun } from "../../app/begun";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { type Permission, useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField } from "../../ui/Field";
import { Loading } from "../../ui/States";
import { ApartFields, useWrongFields } from "../../ui/wrong";
import { type Records, useRecords } from "./data";
import type { JsonObject } from "./form";
import { Refused, Trouble } from "./parts";
import { SchemaForm, useForm } from "./SchemaForm";
import { calendarSchema, sendingSchema, settingKey, settingsForm } from "./schemas";
import styles from "./Workflow.module.css";
import { faultsOf, wordsFor } from "./words";

export function Settings() {
  const { records, hasClinics } = useRecords();
  return (
    <div className={styles.sections}>
      <Sending records={records} />
      <QuietHours records={records} hasClinics={hasClinics} />
      <Catalog records={records} />
    </div>
  );
}

type Saved = { ok: true } | { ok: false; error: unknown };

/** One card with its form and its own Save. What is wrong in one holds up no other. */
const Part = (props: ComponentProps<typeof PartOf>) => (
  <ApartFields>
    <PartOf {...props} />
  </ApartFields>
);

function PartOf({
  title,
  schema,
  value,
  records,
  isFixed,
  etag,
  onSave,
}: {
  title: string;
  schema: JsonObject;
  value: JsonObject;
  records: Records;
  isFixed: boolean;
  etag: string | null | undefined;
  /** Nothing when somebody thought better of it. `etag`: of what one began to change. */
  onSave: (changes: JsonObject, whole: JsonObject, etag: string | null | undefined) => Promise<Saved | null>;
}) {
  const form = useForm(schema, value);
  const fields = useWrongFields();
  const [trouble, setTrouble] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const tell = useTell();
  useUnsaved(form.isChanged && !isBusy);
  const { from, first, refused } = useBegun(form.isChanged, { value, etag });
  const isOther = form.isChanged && JSON.stringify(first.value) !== JSON.stringify(value);
  const done = async () => {
    const unread = fields.refuse();
    setTrouble(unread ?? undefined);
    const checked = form.check();
    if (!checked || unread) return;
    setBusy(true);
    const saved = await onSave(checked.changes, checked.value, from.etag);
    setBusy(false);
    if (!saved) return;
    if (saved.ok) {
      form.setTyped({});
      tell({ kind: "done", text: `${title}: saved.` });
      return;
    }
    if (saved.error === noReason) return form.refuse(noReason);
    refused(saved.error);
    const { byKey, rest } = faultsOf(saved.error, form.keys);
    form.refuse(byKey);
    setTrouble([wordsFor(saved.error), ...rest].join(" "));
  };
  return (
    <Card title={title}>
      <div className={styles.stack}>
        <Refused>{trouble}</Refused>
        {isOther && (
          <Bar kind="warning">{`${otherText()} Undo shows what they saved; saving again puts yours in its place.`}</Bar>
        )}
        <SchemaForm form={form} records={records} isFixed={isFixed} />
        {!isFixed && (
          <div className={styles.buttons}>
            <Button
              kind="primary"
              busy={isBusy}
              why={form.isChanged ? undefined : "Nothing was changed."}
              onPress={() => void done()}
            >
              Save
            </Button>
            {form.isChanged && <Button onPress={() => form.setTyped({})}>Undo</Button>}
          </div>
        )}
      </div>
    </Card>
  );
}

const State = ({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) => (
  <Card title={title}>{error ? <Trouble error={error} onRetry={onRetry} /> : <Loading />}</Card>
);

function Sending({ records }: { records: Records }) {
  const answer = useApi("getWorkflowSending", {}, { old: { types: ["workflow.sending.*"] } });
  const { may } = useRights();
  const { save } = useSave("updateWorkflowSending");
  const ask = useAsk();
  const data = answer.data?.data;
  const value = useMemo(() => {
    const { Enabled, Mode, StopsManualMessages, TestRecipients = [], Reason = null } = data ?? {};
    return { Enabled, Mode, StopsManualMessages, TestRecipients, Reason } as JsonObject;
  }, [data]);
  if (!data) return <State title="Sending" error={answer.error} onRetry={() => void answer.refetch()} />;
  return (
    <Part
      title="Sending"
      schema={sendingSchema}
      value={value}
      records={records}
      isFixed={!may("WorkflowSetup")}
      etag={answer.data?.etag}
      onSave={async (changes, { Reason }, etag) => {
        const isTurnedOff = changes.Enabled === false && data.Enabled;
        if (isTurnedOff) {
          if (typeof Reason !== "string" || !Reason.trim()) return { ok: false, error: noReason };
          const isSure = await ask({
            title: "Turn off every outgoing workflow message now?",
            text: "What is due meanwhile is skipped, not sent later.",
            yes: "Turn off",
            no: "Keep sending",
            isDanger: true,
          });
          if (!isSure) return null;
        }
        const Body = { ...changes, ...(isTurnedOff && { Reason }) } as Schemas["WorkflowSendingUpdate"];
        const saved = await save({ Body }, { etag });
        await answer.refetch();
        return saved;
      }}
    />
  );
}

/** Said at the field, and nothing is sent. */
const noReason = { Reason: "Say why sending is turned off." };

function QuietHours({ records, hasClinics }: { records: Records; hasClinics: boolean }) {
  const [clinic, setClinic] = useState<number | null>(null);
  const ClinicNum = clinic ?? undefined;
  const inputs = ClinicNum === undefined ? {} : { Query: { ClinicNum } };
  const answer = useApi("getWorkflowCalendar", inputs, { old: { types: ["workflow.calendar.*"] } });
  const { may } = useRights();
  const { save } = useSave("updateWorkflowCalendar");
  const ask = useAsk();
  const data = answer.data?.data;
  const value = useMemo(() => {
    const { QuietHours = [], Channels = [], QuietDates = [] } = data ?? {};
    return { QuietHours, Channels, QuietDates } as unknown as JsonObject;
  }, [data]);
  const isOwn = clinic !== null && data?.ClinicNum === clinic && !data.UsePracticeCalendar;
  const send = async (Body: Schemas["WorkflowCalendarUpdate"], etag = answer.data?.etag) => {
    const saved = await save({ ...inputs, Body }, { etag });
    await answer.refetch();
    return saved;
  };
  const tell = useTell();
  return (
    <>
      {hasClinics && (
        <div className={styles.line}>
          <ChoiceField
            label="Quiet hours of"
            value={clinic === null ? "" : String(clinic)}
            choices={[
              { value: "", text: "The whole practice" },
              ...records.clinic.map(({ value: number, text }) => ({ value: String(number), text })),
            ]}
            onChange={(next) => setClinic(next ? Number(next) : null)}
          />
          {clinic !== null && data && (
            <span className={styles.quiet}>
              {isOwn ? "This clinic has its own." : "This clinic has the practice's. A change gives it its own."}
            </span>
          )}
          {isOwn && may("WorkflowSetup") && (
            <Button
              onPress={async () => {
                const isSure = await ask({
                  title: "Use the practice's quiet hours here?",
                  text: "The clinic's own are removed.",
                  yes: "Use the practice's",
                  no: "Keep its own",
                });
                if (!isSure) return;
                const saved = await send({ UsePracticeCalendar: true });
                if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
              }}
            >
              Use the practice's
            </Button>
          )}
        </div>
      )}
      {data ? (
        <Part
          key={clinic ?? 0}
          title="Quiet hours"
          schema={calendarSchema}
          value={value}
          records={records}
          isFixed={!may("WorkflowSetup")}
          etag={answer.data?.etag}
          onSave={(changes, _, etag) => send(changes as Schemas["WorkflowCalendarUpdate"], etag)}
        />
      ) : (
        <State title="Quiet hours" error={answer.error} onRetry={() => void answer.refetch()} />
      )}
    </>
  );
}

const Query = { Part: "Workflow" } as const;

function Catalog({ records }: { records: Records }) {
  const catalog = useApi("getSettingsCatalog", { Query }, { old: { types: [] } });
  const values = useApi("getSettingValues", { Query }, { old: { types: ["settings.*"] } });
  const { may } = useRights();
  const { save } = useSave("updateSettingValues");
  const entries = catalog.data?.data.Items;
  const now = values.data?.data.Values;
  const groups = useMemo(
    () => (entries && now ? settingsForm(entries, now, (one) => may(one as Permission)) : undefined),
    [entries, now, may],
  );
  if (!groups || !entries)
    return (
      <State
        title="Alerts and other settings"
        error={catalog.error ?? values.error}
        onRetry={() => {
          void catalog.refetch();
          void values.refetch();
        }}
      />
    );
  return groups.map(({ title, schema, value }) => (
    <Part
      key={title}
      title={title}
      schema={schema}
      value={value}
      records={records}
      isFixed={false}
      etag={values.data?.etag}
      onSave={async (changes, _, etag) => {
        const Values = Object.fromEntries(
          Object.entries(changes).map(([name, one]) => [settingKey(name, entries), one]),
        );
        const saved = await save({ Query, Body: { Values } }, { etag });
        await values.refetch();
        return saved;
      }}
    />
  ));
}
