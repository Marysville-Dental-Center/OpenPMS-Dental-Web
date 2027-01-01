// SPDX-License-Identifier: AGPL-3.0-or-later
// Installment Plan: what the family has agreed to pay each month. It changes no balance; statements and finance charges go by it.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { type Screen, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import { type InstallmentFields, installmentBody, installmentFaults, installmentFields } from "./installment";

const title = "Edit Installment Plan";
/** The specification doesn't say what changes these reads. */
const old = { types: ["installmentplan.*"] };
interface Given {
  /** The guarantor: the plan is the family's. */
  PatNum: number;
  who: string;
  screens: () => readonly Screen[];
  onClose: () => void;
}

/** A family has one at most. The account of somebody else in the family doesn't show it, so it is asked for before one types. */
export function NewInstallment(given: Given) {
  const today = useToday();
  const { PatNum, onClose } = given;
  const { data, error, refetch } = useApi("listInstallmentPlans", { Query: { PatNum } }, { old });
  const [opened, setOpened] = useState<number | null>(null);
  // Only what was there when the panel opened: one's own new plan is no news.
  const [first, setFirst] = useState<number | null>();
  if (data && first === undefined) setFirst(data.data.Items[0]?.InstallmentPlanNum ?? null);
  const fields = installmentFields({ DateAgreement: today, DateFirstPayment: today });
  if (opened !== null) return <StoredInstallment {...given} InstallmentPlanNum={opened} />;
  if (first === null)
    return (
      <Form {...given} number={undefined} stored={{ fields, etag: undefined }} readAgain={async () => undefined} />
    );
  return (
    <Panel title={title} about={given.who} isNarrow onClose={onClose}>
      {first !== undefined ? (
        <>
          <p>Family already has an installment plan.</p>
          <Button onPress={() => setOpened(first)}>Open it</Button>
        </>
      ) : error ? (
        <Failed title="The family's plans cannot be read now." onRetry={() => void refetch()}>
          <p>{wordsOf(error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

export function StoredInstallment({ InstallmentPlanNum, ...given }: Given & { InstallmentPlanNum: number }) {
  const { data, error, refetch } = useApi("getInstallmentPlan", { Path: { InstallmentPlanNum } }, { old });
  if (data)
    return (
      <Form
        {...given}
        number={InstallmentPlanNum}
        stored={{ fields: installmentFields(data.data), etag: data.etag ?? undefined }}
        readAgain={async () => {
          const now = await refetch();
          if (now.error instanceof ApiError && now.error.status === 404) return null;
          return now.data && { fields: installmentFields(now.data.data), etag: now.data.etag ?? undefined };
        }}
      />
    );
  return (
    <Panel title={title} isNarrow onClose={given.onClose}>
      {error ? (
        <Failed title="The plan cannot be shown now." onRetry={() => void refetch()}>
          <p>{wordsOf(error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Form({
  PatNum,
  who,
  number,
  stored,
  readAgain,
  screens,
  onClose,
}: Given &
  Pick<Parameters<typeof useForm<InstallmentFields>>[0], "stored" | "readAgain"> & {
    number: number | undefined;
  }) {
  const ask = useAsk();
  const { save: create } = useSave("createInstallmentPlan", { record: "the installment plan" });
  const { save: update } = useSave("updateInstallmentPlan", { record: "the installment plan" });
  const { save: remove } = useSave("deleteInstallmentPlan", { record: "the installment plan" });
  const form = useForm<InstallmentFields>({
    stored,
    isNew: number === undefined,
    check: installmentFaults,
    send: (mine, changes, etag) =>
      number === undefined
        ? create(
            { Body: { ...installmentBody(mine), PatNum, MonthlyPayment: (mine.MonthlyPayment ?? 0) / 100 } },
            { screens: screens() },
          )
        : update(
            { Path: { InstallmentPlanNum: number }, Body: installmentBody(changes) },
            { etag, screens: screens() },
          ),
    readAgain,
    words: wordsOf,
  });
  const { mine, faults, take } = form;
  const save = async () => {
    // A new one is saved as it opened, too.
    const isSaved =
      number === undefined && !form.isUnsaved
        ? await form.sendWith(() =>
            create(
              { Body: { ...installmentBody(mine), PatNum, MonthlyPayment: (mine.MonthlyPayment ?? 0) / 100 } },
              { screens: screens() },
            ),
          )
        : await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  const deleteIt = async () => {
    if (number === undefined) return;
    const text = "Are you sure you would like to delete this installment plan?";
    if (!(await ask({ title: "Delete the installment plan?", text, yes: "Delete", isDanger: true }))) return;
    const Path = { InstallmentPlanNum: number };
    const isGone = await form.sendWith(
      (_, etag) =>
        remove({ Path }, { etag, screens: screens(), deletes: [{ name: "getInstallmentPlan", inputs: { Path } }] }),
      { isAnyway: true },
    );
    if (isGone) onClose();
  };
  return (
    <Panel
      title={title}
      about={who}
      isNarrow
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={save}
      message={
        form.trouble && (
          <Bar kind="danger" onClose={() => form.say("")}>
            {form.trouble}
          </Bar>
        )
      }
      buttons={
        number !== undefined && (
          <Button kind="danger" onPress={() => void deleteIt()}>
            Delete
          </Button>
        )
      }
    >
      <Fields>
        <DateField
          label="Date of Agreement"
          value={mine.DateAgreement}
          fault={faults.DateAgreement}
          onChange={take("DateAgreement")}
        />
        <DateField
          label="Date of First Payment"
          value={mine.DateFirstPayment}
          fault={faults.DateFirstPayment}
          onChange={take("DateFirstPayment")}
        />
        <MoneyField
          label="Monthly Payment"
          value={mine.MonthlyPayment}
          fault={faults.MonthlyPayment}
          onChange={take("MonthlyPayment")}
        />
        <TextField
          label="APR (for example 0 or 18)"
          inputMode="decimal"
          value={mine.APR}
          fault={faults.APR}
          onChange={take("APR")}
        />
      </Fields>
      <NoteField kind="PayPlan" label="Note" value={mine.Note} fault={faults.Note} onChange={take("Note")} />
    </Panel>
  );
}
