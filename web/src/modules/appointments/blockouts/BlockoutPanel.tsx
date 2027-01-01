// SPDX-License-Identifier: AGPL-3.0-or-later
// One blockout beside the book: its type, its times, its operatories and a note (FormScheduleBlockEdit.cs).
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { type Faults, type Stored, useForm, wordsFor } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { type Day, longDate } from "../../../ui/dates";
import { CheckField, Fields, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { TimeField } from "../../../ui/TimeField";
import { type Block, minutesOf } from "../book/answers";
import { screensOf } from "../saved";
import styles from "./Blockouts.module.css";
import { blocksScheduling, timeOf, typeOf, typesFor, whyNot } from "./rules";

interface Draft {
  BlockoutType: number | null;
  start: number | null;
  stop: number | null;
  /** Their numbers in a row, as a whole that one can compare. */
  operatories: string;
  Note: string;
}
export interface NewBlockout {
  day: Day;
  start: number;
  stop: number;
  operatory: number;
}
const join = (numbers: readonly number[]) => numbers.toSorted((one, other) => one - other).join();
const split = (text: string) => text.split(",").filter(Boolean).map(Number);
type Some = Pick<Block, "BlockoutType" | "StartTime" | "StopTime" | "OperatoryNums" | "Note">;
const draftOf = (one: Partial<Some>): Draft => ({
  BlockoutType: one.BlockoutType ?? null,
  start: minutesOf(one.StartTime),
  stop: minutesOf(one.StopTime),
  operatories: join(one.OperatoryNums ?? []),
  Note: one.Note ?? "",
});

const checked = (mine: Draft): Faults<Draft> => ({
  BlockoutType: mine.BlockoutType === null ? "Please choose a type." : null,
  start: mine.start === null ? "Incorrect time format" : null,
  stop:
    mine.stop === null
      ? "Incorrect time format"
      : mine.start !== null && mine.stop <= mine.start
        ? "Stop time must be later than start time."
        : null,
  operatories: mine.operatories === "" ? "Please select at least one operatory first." : null,
});

/** One that is there is read anew, so that it has every operatory it stands in, also those that the book doesn't show. */
export function BlockoutPanel({ ScheduleNum, notShown }: { ScheduleNum: number; notShown: readonly number[] }) {
  const { close } = useSidePanel();
  const answer = useApi("getScheduleBlock", { Path: { ScheduleNum } }, { old: { types: ["schedule.*"] } });
  if (!answer.data) {
    return (
      <Panel title="Edit Blockout" isNarrow onClose={close}>
        {answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />}
      </Panel>
    );
  }
  const { data, etag } = answer.data;
  return (
    <Form
      ScheduleNum={ScheduleNum}
      day={data.SchedDate ?? ""}
      stored={{ fields: draftOf(data), etag: etag ?? undefined }}
      notShown={notShown}
    />
  );
}
export function NewBlockoutPanel({ at, notShown }: { at: NewBlockout; notShown: readonly number[] }) {
  const fields = { BlockoutType: null, start: at.start, stop: at.stop, operatories: join([at.operatory]), Note: "" };
  return <Form ScheduleNum={null} day={at.day} stored={{ fields, etag: undefined }} notShown={notShown} />;
}

function Form({
  ScheduleNum,
  day,
  stored,
  notShown,
}: {
  ScheduleNum: number | null;
  day: Day;
  stored: Stored<Draft>;
  notShown: readonly number[];
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const saveAsking = useSaveAsking();
  const { close } = useSidePanel();
  const { missing } = useRights();
  const { lists } = useLists("Defs", "Operatories", "Providers");
  const creating = useSave("createBlockout");
  const updating = useSave("updateBlockout");
  const deleting = useSave("deleteBlockout");
  const isNew = ScheduleNum === null;
  const form = useForm<Draft>({
    stored,
    isNew,
    check: checked,
    words: (error) => (isCancelled(error) ? "Nothing was changed." : wordsFor(error)),
    send: async (mine, changes, etag) => {
      const screens = screensOf(memory);
      const times = {
        ...((isNew || "start" in changes) && { StartTime: timeOf(mine.start ?? 0) }),
        ...((isNew || "stop" in changes) && { StopTime: timeOf(mine.stop ?? 0) }),
      };
      if (isNew) {
        const Body = {
          SchedDate: day,
          StartTime: timeOf(mine.start ?? 0),
          StopTime: timeOf(mine.stop ?? 0),
          BlockoutType: mine.BlockoutType ?? 0,
          OperatoryNums: split(mine.operatories),
          Note: mine.Note,
        };
        return (
          await saveAsking<"createBlockout">((Answers) => creating.save({ Body: { ...Body, Answers } }, { screens }))
        ).saved;
      }
      const Body = {
        ...times,
        ...(mine.BlockoutType !== null && "BlockoutType" in changes && { BlockoutType: mine.BlockoutType }),
        ...("operatories" in changes && { OperatoryNums: split(mine.operatories) }),
        ...("Note" in changes && { Note: mine.Note }),
      };
      return (
        await saveAsking<"updateBlockout">((Answers) =>
          updating.save({ Path: { ScheduleNum }, Body: { ...Body, Answers } }, { etag, screens }),
        )
      ).saved;
    },
    readAgain: async () => {
      if (isNew) return undefined;
      try {
        const { data, etag } = await read("getScheduleBlock", { Path: { ScheduleNum } });
        return { fields: draftOf(data), etag: etag ?? undefined };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const title = isNew ? "Add Blockout" : "Edit Blockout";
  if (!lists)
    return (
      <Panel title={title} isNarrow onClose={close}>
        <Loading />
      </Panel>
    );
  const { mine, before, faults } = form;
  const type = typeOf(lists, mine.BlockoutType);
  const old = typeOf(lists, before.BlockoutType);
  const locked = isNew ? undefined : blockedText(whyNot("edit", old, missing));
  const readOnly = locked !== undefined;
  const types = typesFor(isNew ? "add" : "edit", lists, missing);
  const choices = (old && !types.some((one) => one.DefNum === old.DefNum) ? [old, ...types] : types).map((one) => ({
    value: one.DefNum,
    text: one.ItemName,
    color: fromArgb(one.ItemColor) ?? undefined,
  }));
  const chosen = new Set(split(mine.operatories));
  // One of a clinic that isn't seen here, or that is hidden, isn't in the list, so nobody can have meant to take it off: it stays.
  const offered = lists.Operatories.filter((one) => !one.IsHidden && !notShown.includes(one.OperatoryNum)).toSorted(
    (one, other) => one.ItemOrder - other.ItemOrder,
  );
  const others = [...chosen].filter((number) => !offered.some((one) => one.OperatoryNum === number)).length;
  const save = async () => {
    if (!(await form.save())) return false;
    tell({ kind: "done", text: `${type?.ItemName ?? "The blockout"} is ${isNew ? "added" : "saved"}` });
    close();
    return false;
  };
  const remove = async () => {
    if (isNew) return;
    if (!(await ask({ title: "Delete Blockout?", text: old?.ItemName ?? "", yes: "Delete", isDanger: true }))) return;
    const isGone = await form.sendWith(
      (_, etag) =>
        deleting.save(
          { Path: { ScheduleNum }, Body: {} },
          {
            etag,
            screens: screensOf(memory),
            deletes: [{ name: "getScheduleBlock", inputs: { Path: { ScheduleNum } } }],
          },
        ),
      { isAnyway: true },
    );
    if (!isGone) return;
    tell({ kind: "done", text: `${old?.ItemName ?? "The blockout"} is deleted` });
    close();
  };
  return (
    <Panel
      title={title}
      about={day && longDate(day)}
      isNarrow
      isUnsaved={form.isUnsaved}
      message={
        form.trouble ? <Bar kind="danger">{form.trouble}</Bar> : locked ? <Bar kind="info">{locked}</Bar> : undefined
      }
      onClose={close}
      {...(!readOnly && { onSave: save, isSaving: form.isSaving })}
      buttons={
        !isNew && (
          <Button kind="danger" onPress={() => void remove()} {...whyNot("delete", old, missing)}>
            Delete
          </Button>
        )
      }
    >
      <PickField
        label="Blockout Type"
        value={mine.BlockoutType}
        choices={choices}
        fault={faults.BlockoutType}
        readOnly={readOnly}
        onChange={form.take("BlockoutType")}
      />
      {type && (
        <p className={styles.quiet}>{`Block appointment scheduling: ${blocksScheduling(type) ? "yes" : "no"}`}</p>
      )}
      <Fields>
        <TimeField
          label="Start Time"
          value={mine.start}
          step={30}
          fault={faults.start}
          readOnly={readOnly}
          onChange={form.take("start")}
        />
        <TimeField
          label="Stop Time"
          value={mine.stop}
          step={30}
          fault={faults.stop}
          readOnly={readOnly}
          onChange={form.take("stop")}
        />
      </Fields>
      <fieldset className={styles.operatories}>
        <legend>Operatories</legend>
        {offered.map((one) => (
          <CheckField
            key={one.OperatoryNum}
            label={one.OpName}
            checked={chosen.has(one.OperatoryNum)}
            readOnly={readOnly}
            onChange={(is) =>
              form.set({
                operatories: join(
                  is ? [...chosen, one.OperatoryNum] : [...chosen].filter((number) => number !== one.OperatoryNum),
                ),
              })
            }
          />
        ))}
        {others > 0 && (
          <p className={styles.quiet}>{`It is also in ${others} that aren't shown here, and stays there.`}</p>
        )}
        {faults.operatories && (
          <p className={styles.fault} role="alert">
            {faults.operatories}
          </p>
        )}
      </fieldset>
      <NoteField
        kind="Schedule"
        label="Note"
        rows={3}
        value={mine.Note}
        readOnly={readOnly}
        onChange={form.take("Note")}
      />
    </Panel>
  );
}
