// SPDX-License-Identifier: AGPL-3.0-or-later
// The laboratories, and how many days each needs for a kind of work. When a lab case is due is counted from that.
import { useMemo } from "react";
import { useApi } from "../../app/data";
import { type Stored, useForm } from "../../app/form";
import { useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import type { Laboratory } from "./cases";
import styles from "./LabCase.module.css";
import {
  fieldsOfLab,
  type LaboratoryFields,
  labFaults,
  newService,
  type Service,
  servicesBody,
  texts,
} from "./laboratory";
import { useLaboratories } from "./useCase";

const keyOf = (one: Laboratory) => one.LaboratoryNum ?? 0;
const columns: readonly Column<Laboratory>[] = [
  { id: "description", head: "Description", width: 160, grow: 1, text: (one) => one.Description ?? "" },
  { id: "phone", head: "Phone", width: 120, text: (one) => one.Phone ?? "" },
  { id: "hidden", head: "Hidden", width: 72, align: "center", text: (one) => (one.IsHidden ? "X" : "") },
  { id: "notes", head: "Notes", width: 200, grow: 2, text: (one) => one.Notes ?? "", hint: (one) => one.Notes },
];

export function Laboratories() {
  const { laboratories, error, refetch } = useLaboratories();
  const { open } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const show = (number: number | null) =>
    void open(<LaboratoryPanel number={number} />, { name: `laboratory ${number ?? "new"}` });
  const trouble = error ? troubleOf(error) : null;
  return (
    <div className={styles.list}>
      <PageHead
        title="Laboratories"
        actions={
          <Button icon="add" kind="primary" {...blocked} onPress={() => show(null)}>
            Add
          </Button>
        }
      />
      {laboratories ? (
        <div className={styles.grid}>
          <Grid
            label="Laboratories"
            rows={laboratories}
            columns={columns}
            rowKey={keyOf}
            onOpen={(one) => show(keyOf(one))}
            menu={([one]) => (one ? [{ text: "Edit", icon: "edit", onSelect: () => show(keyOf(one)) }] : [])}
            empty="No laboratories are entered yet."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the laboratories</Loading>
      )}
    </div>
  );
}

// ---- One laboratory ------------------------------------------------------------------------------------------------------------------

const nobody = {};

function LaboratoryPanel({ number }: { number: number | null }) {
  const { close } = useSidePanel();
  const answer = useApi(
    "getLaboratoryWhole",
    { Path: { LaboratoryNum: number ?? 0 } },
    { isOn: number !== null, old: { types: ["laboratory.*", "labturnaround.*"] } },
  );
  const { lists, error: listError, refetch } = useLists("SheetDefs");
  const whole = answer.data;
  const stored = useMemo(
    () => ({ fields: fieldsOfLab(whole?.data ?? nobody), etag: whole?.etag ?? undefined }),
    [whole],
  );
  if (!lists || (number !== null && !whole)) {
    const error = answer.error ?? listError;
    const retry = () => {
      refetch();
      if (number !== null) void answer.refetch();
    };
    return (
      <Panel title="Laboratory" onClose={close}>
        {error ? <Failed title={troubleOf(error).title} onRetry={retry} /> : <Loading />}
      </Panel>
    );
  }
  const readAgain = async () => {
    const { data, error } = await answer.refetch();
    if ((error as { status?: number } | null)?.status === 404) return null;
    return data && { fields: fieldsOfLab(data.data), etag: data.etag ?? undefined };
  };
  const slips = lists.SheetDefs.filter((one) => one.SheetType === "LabSlip").map((one) => ({
    value: one.SheetDefNum,
    text: one.Description,
  }));
  return <LaboratoryEdit number={number} stored={stored} slips={slips} readAgain={readAgain} />;
}

function LaboratoryEdit({
  number,
  stored,
  slips,
  readAgain,
}: {
  number: number | null;
  stored: Stored<LaboratoryFields>;
  slips: readonly { value: number; text: string }[];
  readAgain: () => Promise<Stored<LaboratoryFields> | null | undefined>;
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const why = blockedText(useRights().missing("Setup"));
  const isLocked = why !== undefined;
  const { save } = useSave("saveLaboratory");
  const { save: erase } = useSave("deleteLaboratory");
  const form = useForm<LaboratoryFields>({
    stored,
    isNew: number === null,
    check: labFaults,
    send: (mine, changes, etag) => {
      const Turnarounds = servicesBody(mine.Turnarounds);
      const Body = number === null ? { ...mine, Turnarounds } : { ...changes, LaboratoryNum: number, Turnarounds };
      return save({ Body }, { etag });
    },
    readAgain,
  });
  const { mine, faults, set } = form;
  const remove = async () => {
    const isYes = await ask({
      title: "Delete this entire Laboratory?",
      text: "One that lab cases use can't be deleted; it can be hidden.",
      yes: "Delete",
      isDanger: true,
    });
    if (
      isYes &&
      (await form.sendWith((_, etag) => erase({ Path: { LaboratoryNum: number ?? 0 } }, { etag }), { isAnyway: true }))
    )
      close();
  };
  const change = (at: number, next: Partial<Service>) =>
    set({ Turnarounds: mine.Turnarounds.map((one, other) => (other === at ? { ...one, ...next } : one)) });
  return (
    <Panel
      title={number === null ? "New Laboratory" : "Edit Laboratory"}
      message={
        (why || form.trouble) && (
          <>
            {why && <Bar kind="info">{`You can only look at this. ${why}`}</Bar>}
            {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
          </>
        )
      }
      buttons={
        number !== null &&
        !isLocked && (
          <Button kind="danger" onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
      {...(!isLocked && {
        onSave: async () => {
          if (await form.save()) close();
          return false;
        },
      })}
      isSaving={form.isSaving}
      isUnsaved={form.isUnsaved}
      onClose={close}
    >
      <Fields>
        {texts.map(([field, label]) => (
          <TextField
            key={field}
            label={label}
            required={field === "Description"}
            isWide={field === "Description" || field === "Address" || field === "Email"}
            maxLength={255}
            readOnly={isLocked}
            value={mine[field]}
            fault={faults[field]}
            onChange={(text) => set({ [field]: text })}
          />
        ))}
        <ChoiceField
          label="Lab Slip"
          isWide
          readOnly={isLocked}
          value={mine.Slip ?? 0}
          none="The layout is gone"
          choices={[{ value: 0, text: "Default" }, ...slips]}
          onChange={(Slip) => set({ Slip: Slip || null })}
        />
        <NoteField label="Notes" rows={3} readOnly={isLocked} value={mine.Notes} onChange={(Notes) => set({ Notes })} />
      </Fields>
      <CheckField
        label="Hidden"
        readOnly={isLocked}
        checked={mine.IsHidden}
        onChange={(IsHidden) => set({ IsHidden })}
      />
      <Section
        title="Turnaround"
        actions={
          !isLocked && (
            <Button icon="add" onPress={() => set({ Turnarounds: [...mine.Turnarounds, newService] })}>
              Add
            </Button>
          )
        }
      >
        <p className={styles.quiet}>Actual Days count, without weekends and holidays. A case is due at 5:00 PM.</p>
        {mine.Turnarounds.map((one, at) => (
          <div key={one.LabTurnaroundNum ?? `new ${at}`} className={styles.service}>
            <TextField
              label="Service Description"
              maxLength={255}
              readOnly={isLocked}
              value={one.Description}
              onChange={(Description) => change(at, { Description })}
            />
            <TextField
              label="Days Published"
              inputMode="numeric"
              readOnly={isLocked}
              value={one.DaysPublished}
              onChange={(DaysPublished) => change(at, { DaysPublished })}
            />
            <TextField
              label="Actual Days"
              inputMode="numeric"
              readOnly={isLocked}
              value={one.DaysActual}
              onChange={(DaysActual) => change(at, { DaysActual })}
            />
            {!isLocked && (
              <Button
                kind="subtle"
                icon="delete"
                iconOnly
                onPress={() => set({ Turnarounds: mine.Turnarounds.filter((_, other) => other !== at) })}
              >
                {`Delete ${one.Description || "this service"}`}
              </Button>
            )}
          </div>
        ))}
        {faults.Turnarounds && <p role="alert">{faults.Turnarounds}</p>}
      </Section>
    </Panel>
  );
}
