// SPDX-License-Identifier: AGPL-3.0-or-later
// Suppliers, and one of them with the sign-in for its website (FormSuppliers, FormSupplierEdit).
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { changesOf, useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { NoteField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading, Locked } from "../../../ui/States";
import styles from "./Supplies.module.css";
import { supplyWords } from "./words";

type Shown = Schemas["SupplierShown"];
const keyOf = (one: Shown) => one.SupplierNum ?? 0;

const columns: readonly Column<Shown>[] = [
  { id: "name", head: "Name", width: 130, grow: 1, text: (one) => one.Name ?? "" },
  { id: "phone", head: "Phone", width: 116, text: (one) => one.Phone ?? "" },
  { id: "customer", head: "CustomerID", width: 96, text: (one) => one.CustomerId ?? "" },
  { id: "website", head: "Website", width: 150, grow: 1, text: (one) => one.Website ?? "" },
  { id: "user", head: "UserName", width: 96, text: (one) => one.UserName },
  { id: "note", head: "Note", width: 150, grow: 2, text: (one) => one.Note ?? "" },
];

export function SuppliersTab() {
  const { missing } = useRights();
  const blocked = missing("SupplierEdit");
  return blocked.needs ? <Locked {...blocked} /> : <List />;
}

function List() {
  const { open, close } = useSidePanel();
  const answer = useApi("listSuppliersShown", {});
  const rows = answer.data?.data.Items;
  const readAgain = async (number: number): Promise<Shown | null | undefined> => {
    const { data, isError } = await answer.refetch();
    return isError ? undefined : (data?.data.Items.find((one) => one.SupplierNum === number) ?? null);
  };
  const edit = (supplier: Shown | null) =>
    void open(<SupplierPanel supplier={supplier} readAgain={readAgain} onClose={close} />, {
      name: `supplier ${supplier?.SupplierNum ?? "new"}`,
    });
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <div className={styles.main}>
      <div className={styles.filters}>
        <div className={styles.end}>
          <Button kind="primary" icon="add" onPress={() => edit(null)}>
            Add
          </Button>
        </div>
      </div>
      {rows ? (
        <div className={styles.grid}>
          <Grid
            label="Suppliers"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            onOpen={edit}
            menu={([one]) => (one ? [{ text: "Edit", icon: "edit", onSelect: () => edit(one) }] : [])}
            empty="No suppliers yet."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}

interface Fields {
  Name: string;
  Phone: string;
  CustomerId: string;
  Website: string;
  UserName: string;
  Note: string;
  /** `null`: it stays as it is kept. An empty text takes it away. */
  Password: string | null;
}
const fieldsOf = (one: Shown | null): Fields => ({
  Name: one?.Name ?? "",
  Phone: one?.Phone ?? "",
  CustomerId: one?.CustomerId ?? "",
  Website: one?.Website ?? "",
  UserName: one?.UserName ?? "",
  Note: one?.Note ?? "",
  Password: null,
});

function SupplierPanel({
  supplier,
  readAgain,
  onClose,
}: {
  supplier: Shown | null;
  readAgain: (SupplierNum: number) => Promise<Shown | null | undefined>;
  onClose: () => void;
}) {
  const SupplierNum = supplier?.SupplierNum ?? 0;
  const ask = useAsk();
  const tell = useTell();
  const { save: create } = useSave("createSupplier");
  const { save: update } = useSave("updateSupplier");
  const { save: remove } = useSave("deleteSupplier");
  const before = useMemo(() => fieldsOf(supplier), [supplier]);
  const form = useForm<Fields>({
    stored: { fields: before, etag: supplier?.ETag },
    isNew: supplier === null,
    check: (mine) => ({ Name: mine.Name.trim() ? null : "Please enter a name." }),
    send: async ({ Password, ...mine }, changes, etag) => {
      const secret = Password === null ? {} : { Password };
      if (!supplier) return await create({ Body: { ...mine, ...secret } });
      const { Password: _, ...others } = changes;
      return await update({ Path: { SupplierNum }, Body: { ...others, ...secret } }, { etag });
    },
    readAgain: async () => {
      const found = await readAgain(SupplierNum);
      return found && { fields: fieldsOf(found), etag: found.ETag };
    },
    words: supplyWords,
  });
  const { mine, set, faults } = form;
  const done = (text: string) => {
    void readAgain(SupplierNum);
    tell({ kind: "done", text });
    onClose();
  };
  const onDelete = async () => {
    if (!(await ask({ title: "Delete?", text: `${mine.Name} is deleted.`, yes: "Delete" }))) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path: { SupplierNum } }, { etag }), { isAnyway: true });
    if (isDone) done("The supplier is deleted.");
  };
  const text = (field: "Phone" | "CustomerId" | "Website" | "UserName", label: string) => (
    <TextField
      label={label}
      {...(field !== "Website" && { maxLength: 255 })}
      value={mine[field]}
      onChange={(value) => set({ [field]: value })}
    />
  );
  return (
    <Panel
      title="Supplier"
      onClose={onClose}
      isUnsaved={form.isUnsaved || (supplier === null && changesOf(before, mine) !== null)}
      isSaving={form.isSaving}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) done("The supplier is saved.");
        return isDone;
      }}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        supplier && (
          <Button kind="danger" onPress={() => void onDelete()}>
            Delete
          </Button>
        )
      }
    >
      <div className={styles.form}>
        <TextField
          label="Name"
          required
          maxLength={255}
          value={mine.Name}
          fault={faults.Name}
          onChange={(Name) => set({ Name })}
        />
        {text("Phone", "Phone")}
        {text("CustomerId", "Customer Id")}
        {text("Website", "Website")}
        {text("UserName", "User Name")}
        <Password
          SupplierNum={supplier?.HasPassword ? SupplierNum : null}
          value={mine.Password}
          onChange={(value) => set({ Password: value })}
        />
        <NoteField label="Note" value={mine.Note} onChange={(Note) => set({ Note })} />
      </div>
    </Panel>
  );
}

/** A kept password is there, and is shown only when somebody asks for it: each look is a line in the audit trail. It stays in no memory. */
function Password({
  SupplierNum,
  value,
  onChange,
}: {
  /** Of one that is kept; `null`: none is. */
  SupplierNum: number | null;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { save: look, isSaving } = useSave("showSupplierPassword");
  const [shown, setShown] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const isKept = SupplierNum !== null && value === null;
  const show = async () => {
    if (SupplierNum === null) return;
    const saved = await look({ Path: { SupplierNum } });
    if (saved.ok) setShown(saved.data.Password);
    setTrouble(saved.ok ? null : supplyWords(saved.error));
  };
  return (
    <Section title="Password">
      {isKept ? (
        <>
          <p className={styles.plain}>{shown === null ? "One is kept." : <code>{shown}</code>}</p>
          {trouble && <Bar kind="danger">{trouble}</Bar>}
          <div className={styles.buttons}>
            {shown === null ? (
              <Button busy={isSaving} onPress={() => void show()}>
                Show
              </Button>
            ) : (
              <Button onPress={() => setShown(null)}>Hide</Button>
            )}
            <Button
              onPress={() => {
                setShown(null);
                onChange("");
              }}
            >
              Enter another
            </Button>
          </div>
          <p className={styles.quiet}>Each look is recorded in the audit trail.</p>
        </>
      ) : (
        <>
          <TextField
            label="Password for the website"
            maxLength={255}
            value={value ?? ""}
            hint={SupplierNum !== null ? "Blank takes the kept one away" : undefined}
            onChange={onChange}
          />
          {SupplierNum !== null && (
            <div>
              <Button onPress={() => onChange(null)}>Keep the old one</Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
