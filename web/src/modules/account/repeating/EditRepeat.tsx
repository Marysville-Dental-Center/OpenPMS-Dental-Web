// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Repeat Charge: a procedure that is charged again each month, quarter or year. A sentence says what will happen.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { type Form as FormOf, useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import type { Cents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField, PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import styles from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import type { RepeatCharge } from "../repeat-charges";
import { currency } from "../words";
import {
  codeChoices,
  frequencies,
  nowBody,
  partOf,
  type RepeatFields,
  repeatBody,
  repeatFaults,
  repeatFields,
  repeatWords,
  typeChoices,
} from "./repeating";
import { useRepeatSaves } from "./saves";

const title = "Edit Repeat Charge";
interface Given {
  PatNum: number;
  who: string;
  /** Of the patient; null where the practice doesn't bill by it. */
  billingDay: number | null;
  lists: Lists;
  onClose: () => void;
}

export const NewRepeat = (given: Given) => (
  <Form {...given} charge={{ IsEnabled: true }} etag={undefined} readAgain={async () => undefined} />
);

export function StoredRepeat({ RepeatChargeNum, ...given }: Given & { RepeatChargeNum: number }) {
  const charge = useApi("getRepeatCharge", { Path: { RepeatChargeNum } }, { old: { types: ["repeatcharge.*"] } });
  const { onClose, billingDay } = given;
  if (charge.data)
    return (
      <Form
        {...given}
        charge={charge.data.data}
        etag={charge.data.etag ?? undefined}
        readAgain={async () => {
          const { data, error } = await charge.refetch();
          if (error instanceof ApiError && error.status === 404) return null;
          return data && { fields: repeatFields(data.data, billingDay), etag: data.etag ?? undefined };
        }}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {charge.error ? (
        <Failed title="The charge cannot be shown now." onRetry={() => void charge.refetch()}>
          <p>{wordsOf(charge.error)}</p>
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
  billingDay,
  charge,
  etag,
  lists,
  readAgain,
  onClose,
}: Given & {
  charge: RepeatCharge;
  etag: string | undefined;
  readAgain: Parameters<typeof useForm<RepeatFields>>[0]["readAgain"];
}) {
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const { missing } = useRights();
  const saves = useRepeatSaves();
  const number = charge.RepeatChargeNum;
  const isNew = number === undefined;
  const [fields] = useState(() => repeatFields(charge, billingDay));
  const form: FormOf<RepeatFields> = useForm<RepeatFields>({
    stored: { fields: isNew ? fields : repeatFields(charge, billingDay), etag },
    isNew,
    check: (mine, before) => repeatFaults(mine, before, { today, isNew }),
    send: (mine, _, version) => saves.save(repeatBody(PatNum, number, mine, form.before), version),
    readAgain,
  });
  const { mine, faults, take, set } = form;
  const [total, setTotal] = useState<{ amount: Cents; count: string } | null>(null);
  const [isAdding, setAdding] = useState(false);

  const save = async () => {
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  const remove = async () => {
    if (number === undefined) return;
    const isSure = await ask({
      title: "Delete this repeating charge?",
      text: "Nothing more is charged by it. The procedures that it made stay in the account.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    if (await form.sendWith((_, version) => saves.remove(number, version ?? ""), { isAnyway: true })) onClose();
  };
  const create = missing("ProcComplCreate", { day: today });
  const addNow = async () => {
    if (number === undefined || isAdding) return;
    const isSure = await ask({
      title: "Add this charge now?",
      text: `A completed procedure of ${currency(mine.amount)}, ${mine.ProcCode}, goes on the account of ${who || "the patient"} today${mine.UsePrepay ? ", and what was paid ahead goes onto it" : ""}.`,
      yes: "Add",
    });
    if (!isSure) return;
    setAdding(true);
    form.say("");
    const added = await saves.addNow(number, nowBody(mine));
    setAdding(false);
    if (added.ok) return tell({ kind: "done", text: "Procedure added." });
    form.say(
      isInDoubt(added.error)
        ? "No answer came, so the procedure may be added already. Look at the account before you add it again."
        : wordsOf(added.error),
    );
  };
  const words = repeatWords(mine, { who, today, lists });
  const count = Number(total?.count);
  return (
    <Panel
      title={title}
      about={who}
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
        <>
          <Button
            busy={isAdding}
            {...(isNew ? { why: "Save the charge first." } : create)}
            onPress={() => void addNow()}
          >
            Manual
          </Button>
          {!isNew && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <div className={styles.panel}>
        {isNew ? (
          <PickField
            label="Procedure Code"
            value={mine.ProcCode || null}
            fault={faults.ProcCode}
            choices={codeChoices(lists)}
            onChange={(ProcCode) => set({ ProcCode: ProcCode ?? "" })}
          />
        ) : (
          <p>
            <strong>{mine.ProcCode}</strong> {lists.find("ProcedureCodes", "ProcCode", mine.ProcCode)?.Descript}
          </p>
        )}
        <SwitchField label="Enabled" checked={mine.IsEnabled} onChange={take("IsEnabled")} />
        <Fields>
          <MoneyField
            label="Charge Amount"
            value={mine.amount}
            fault={faults.amount}
            onChange={(amount, fault) => take("amount")(amount ?? 0, fault)}
          />
          <PickField
            label="Frequency"
            value={mine.Frequency}
            choices={frequencies}
            onChange={(Frequency) => Frequency && set({ Frequency })}
          />
          <DateField
            label="Date Start"
            required
            value={mine.DateStart}
            fault={faults.DateStart}
            onChange={take("DateStart")}
          />
          <DateField label="Date Stop" value={mine.DateStop} onChange={take("DateStop")} />
          {mine.billingDay !== null && (
            <TextField
              label="Billing Cycle Day"
              value={mine.billingDay ? String(mine.billingDay) : ""}
              fault={faults.billingDay}
              hint="Of the patient, for all repeating charges"
              onChange={(text) => set({ billingDay: Number(text.replace(/\D/g, "").slice(0, 2)) })}
            />
          )}
        </Fields>
        {total ? (
          <Fields>
            <MoneyField
              label="Total Amount"
              value={total.amount || null}
              onChange={ifRead((amount) => setTotal({ ...total, amount: amount ?? 0 }))}
            />
            <TextField
              label="Number of Charges"
              value={total.count}
              onChange={(text) => setTotal({ ...total, count: text.replace(/\D/g, "").slice(0, 4) })}
            />
            <Button
              {...(partOf(total.amount, count) === null && { why: "Enter both." })}
              onPress={() => {
                set({ amount: partOf(total.amount, count) ?? mine.amount });
                setTotal(null);
              }}
            >
              Calculate
            </Button>
          </Fields>
        ) : (
          <div>
            <Button kind="subtle" onPress={() => setTotal({ amount: 0, count: "" })}>
              Calculate Charge Amount from a total
            </Button>
          </div>
        )}
        <CheckField label="Creates Claim" checked={mine.CreatesClaim} onChange={take("CreatesClaim")} />
        <CheckField label="Use Unearned" checked={mine.UsePrepay} onChange={take("UsePrepay")} />
        {mine.UsePrepay && (
          <PickManyField
            label="Unearned Types"
            none="All"
            things="types"
            values={mine.types}
            choices={typeChoices(lists, mine.types)}
            onChange={(types) => set({ types })}
          />
        )}
        <NoteField kind="Procedure" label="Note" value={mine.Note} onChange={take("Note")} />
        <CheckField
          label="Copy note to procedure billing note."
          checked={mine.CopyNoteToProc}
          onChange={take("CopyNoteToProc")}
        />
        {words && <Bar kind="info">{words}</Bar>}
      </div>
    </Panel>
  );
}
