// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Time Adjustment, and a new one (FormTimeAdjustEdit).
import { useState } from "react";
import { useTimeAt } from "../../../app/clock";
import { useForm } from "../../../app/form";
import { defsOf, type ListRows } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { permissionName, useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateTimeField, type DayTime } from "../../../ui/DateTimeField";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, NoteField, RadioField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { bodyOf, clashOf, type Fields, faultsOf, fieldsOf, newFields } from "./adjust";
import styles from "./Card.module.css";
import type { AdjustRow } from "./card";
import type { HoursLook } from "./hours";
import { cardWords } from "./refusals";

export function AdjustPanel({
  of,
  isOwn,
  look,
  Defs,
  userName,
  readAgain,
  onClose,
}: {
  of: { row: AdjustRow } | { EmployeeNum: number; at: DayTime; ClinicNum: number | null };
  isOwn: boolean;
  look: HoursLook;
  Defs: readonly ListRows["Defs"][];
  /** Who entered it. */
  userName: string;
  /** Reads the card again; `null`: this row is gone. */
  readAgain: (TimeAdjustNum: number | null) => Promise<AdjustRow | null | undefined>;
  onClose: () => void;
}) {
  const row = "row" in of ? of.row : null;
  const TimeAdjustNum = row?.TimeAdjustNum ?? 0;
  const timeAt = useTimeAt();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const { save: create } = useSave("createTimeAdjust");
  const { save: update } = useSave("updateTimeAdjust");
  const { save: remove } = useSave("deleteTimeAdjust");
  const [stored, setStored] = useState(row);
  const form = useForm<Fields>({
    stored: { fields: "row" in of ? fieldsOf(of.row, look) : newFields(of.at), etag: row?.ETag },
    isNew: row === null,
    check: (mine) => faultsOf(mine),
    send: async (mine, _changes, etag) => {
      const body = bodyOf(mine, stored, { look, timeAt });
      if ("row" in of) return await update({ Path: { TimeAdjustNum }, Body: body }, { etag });
      const { EmployeeNum, ClinicNum } = of;
      return await create({ Body: { ...body, EmployeeNum, ClinicNum, TimeEntry: body.TimeEntry ?? null } });
    },
    readAgain: async () => {
      if (row === null) return undefined;
      const found = await readAgain(TimeAdjustNum);
      if (!found) return found;
      setStored(found);
      return { fields: fieldsOf(found, look), etag: found.ETag };
    },
    words: cardWords,
  });
  const { mine, take, faults } = form;
  // Another employee's protected leave, and marking one so.
  const noLeave = isOwn ? {} : missing("ProtectedLeaveAdjustmentEdit");
  const types = defsOf(Defs, "TimeCardAdjTypes", { withHidden: true })
    .filter((one) => !one.IsHidden || one.DefNum === (row?.PtoDefNum ?? null))
    .map((one) => ({ value: one.DefNum, text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName }))
    .sort((one, other) => one.text.localeCompare(other.text));
  const clash = clashOf(mine);
  const done = (text: string) => {
    void readAgain(null);
    tell({ kind: "done", text });
    onClose();
  };
  const onDelete = async () => {
    if (!(await ask({ title: "Delete this adjustment?", text: "It can't be taken back.", yes: "Delete" }))) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path: { TimeAdjustNum } }, { etag }), { isAnyway: true });
    if (isDone) done("The adjustment is deleted.");
  };
  const message = form.trouble || clash;
  return (
    <Panel
      title={row ? "Edit Time Adjustment" : "Add Adjustment"}
      about={userName && `User: ${userName}`}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        if (clash) {
          form.say(clash);
          return false;
        }
        const isDone = await form.save();
        if (isDone) done("The time card is saved.");
        return isDone;
      }}
      message={message && <Bar kind="danger">{message}</Bar>}
      buttons={
        row && (
          <Button kind="danger" onPress={() => void onDelete()}>
            Delete
          </Button>
        )
      }
    >
      <div className={styles.form}>
        <DateTimeField label="Date/Time Entry" value={mine.at} fault={faults.at} onChange={take("at")} />
        <RadioField
          label="Entered"
          value={mine.isAuto ? "auto" : "manual"}
          choices={[
            { value: "manual", text: "Manually entered (protected from auto deletion)" },
            { value: "auto", text: "Automatically entered" },
          ]}
          onChange={(value) => form.set({ isAuto: value === "auto" })}
        />
        <TextField
          label="Hours"
          hint="1:30 or 1.5; with a minus they are taken off"
          letters={8}
          value={mine.hours}
          fault={faults.hours}
          onChange={(hours) => form.set({ hours })}
        />
        <CheckField
          label="Overtime Adjustment (the hours will be shifted from regular time to overtime)"
          checked={mine.isOvertime}
          onChange={(isOvertime) => form.set({ isOvertime })}
        />
        <CheckField
          label={
            noLeave.needs
              ? `Protected Leave (for somebody else it needs the permission "${permissionName("ProtectedLeaveAdjustmentEdit")}")`
              : "Protected Leave"
          }
          checked={mine.isLeave}
          readOnly={noLeave.needs !== undefined}
          onChange={(isLeave) => form.set({ isLeave })}
        />
        <PickField
          label="PTO Type"
          none="None"
          canBeNone
          value={mine.pto}
          choices={types}
          fault={faults.pto}
          onChange={(pto) => form.set({ pto })}
        />
        <NoteField label="Note" value={mine.note} onChange={(note) => form.set({ note })} />
      </div>
    </Panel>
  );
}
