// SPDX-License-Identifier: AGPL-3.0-or-later
// One piece of equipment, or a new one (FormEquipmentEdit).
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { Fields as FieldGrid, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import styles from "../supplies/Supplies.module.css";
import { supplyWords } from "../supplies/words";
import { bodyOf, type Equipment, type Fields, faultsOf, fieldsOf, newSerial } from "./equipment";

interface Props {
  /** The serial numbers that are in use, in small letters. */
  taken: ReadonlySet<string>;
  readList: () => void;
  onClose: () => void;
}
interface Stored {
  one: Equipment;
  etag: string | undefined;
}

export function EquipmentPanel({ EquipmentNum, ...rest }: Props & { EquipmentNum: number | null }) {
  return EquipmentNum === null ? (
    <Edit stored={null} readAgain={async () => undefined} {...rest} />
  ) : (
    <One EquipmentNum={EquipmentNum} {...rest} />
  );
}

/** With its version, which the list doesn't have. */
function One({ EquipmentNum, ...rest }: Props & { EquipmentNum: number }) {
  const answer = useApi("getEquipment", { Path: { EquipmentNum } }, { old: { types: ["equipment.*"] } });
  if (answer.data)
    return (
      <Edit
        stored={{ one: answer.data.data, etag: answer.data.etag ?? undefined }}
        readAgain={async () => {
          const { data, error } = await answer.refetch();
          if (error) return error instanceof ApiError && error.status === 404 ? null : undefined;
          return data && { one: data.data, etag: data.etag ?? undefined };
        }}
        {...rest}
      />
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title="Equipment" onClose={rest.onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Edit({
  stored,
  taken,
  readAgain,
  readList,
  onClose,
}: Props & {
  stored: Stored | null;
  /** `null`: it is gone. */
  readAgain: () => Promise<Stored | null | undefined>;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const { save: create } = useSave("createEquipment");
  const { save: update } = useSave("updateEquipment");
  const { save: remove } = useSave("deleteEquipment");
  const one = stored?.one ?? null;
  const Path = { EquipmentNum: one?.EquipmentNum ?? 0 };
  const form = useForm<Fields>({
    stored: {
      fields: one ? fieldsOf(one) : { ...fieldsOf({}), SerialNumber: newSerial(taken), DatePurchased: today },
      etag: stored?.etag,
    },
    isNew: one === null,
    check: faultsOf,
    send: async (mine, changes, etag) => {
      const isAhead = mine.DatePurchased !== null && mine.DatePurchased > today;
      const isSure =
        !isAhead ||
        (await ask({ title: "Date is in the future", text: "Continue anyway?", yes: "Save anyway", no: "Go back" }));
      if (!isSure) return null;
      if (one)
        return await update(
          { Path, Body: bodyOf(changes) },
          { etag, screens: [{ name: "getEquipment", inputs: { Path } }] },
        );
      const { Description, DatePurchased } = mine;
      const Body: Schemas["EquipmentCreate"] = { ...bodyOf(mine), Description, DatePurchased };
      return await create({ Body });
    },
    readAgain: async () => {
      const found = await readAgain();
      return found && { fields: fieldsOf(found.one), etag: found.etag };
    },
    words: supplyWords,
  });
  const { mine, set, take, faults } = form;
  const done = (text: string) => {
    readList();
    tell({ kind: "done", text });
    onClose();
  };
  const onDelete = async () => {
    if (!(await ask({ title: "Delete?", text: `${mine.Description} is deleted.`, yes: "Delete" }))) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true });
    if (isDone) done("The equipment is deleted.");
  };
  return (
    <Panel
      title={one ? "Equipment" : "Add Equipment"}
      about={one?.DateEntry ? `Date Entry: ${shortDate(one.DateEntry)}` : undefined}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) done("The equipment is saved.");
        return isDone;
      }}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        one && (
          <Button
            kind="danger"
            {...missing("EquipmentDelete", { day: one.DateEntry ?? undefined })}
            onPress={() => void onDelete()}
          >
            Delete
          </Button>
        )
      }
    >
      <div className={styles.form}>
        <TextField
          label="Description"
          required
          value={mine.Description}
          fault={faults.Description}
          onChange={(Description) => set({ Description })}
        />
        <FieldGrid>
          <TextField
            label="Serial Number"
            maxLength={255}
            value={mine.SerialNumber}
            after={
              <Button kind="link" onPress={() => set({ SerialNumber: newSerial(taken) })}>
                Generate
              </Button>
            }
            onChange={(SerialNumber) => set({ SerialNumber })}
          />
          <TextField
            label="Model Yr (2 digit)"
            maxLength={2}
            letters={4}
            value={mine.ModelYear}
            onChange={(ModelYear) => set({ ModelYear })}
          />
          <DateField
            label="Date Purchased"
            required
            value={mine.DatePurchased}
            fault={faults.DatePurchased}
            onChange={take("DatePurchased")}
          />
          <DateField label="Date Sold" value={mine.DateSold} fault={faults.DateSold} onChange={take("DateSold")} />
          <MoneyField label="Purchase Cost" value={mine.cost} fault={faults.cost} onChange={take("cost")} />
          <MoneyField label="Estimated Market Value" value={mine.value} fault={faults.value} onChange={take("value")} />
        </FieldGrid>
        <TextField label="Location" value={mine.Location} onChange={(Location) => set({ Location })} />
        <TextField label="Status" value={mine.Status} onChange={(Status) => set({ Status })} />
      </div>
    </Panel>
  );
}
