// SPDX-License-Identifier: AGPL-3.0-or-later
// The date and the note of one completion, in its line (FormCertEmployee).
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Loading, Unread } from "../../../ui/States";
import styles from "./Certifications.module.css";
import type { Completed } from "./certifications";

interface Props {
  CertNum: number;
  EmployeeNum: number;
  onDone: () => Promise<void>;
  onClose: () => void;
}

export function Completion({ done, ...rest }: Props & { done: Completed | null }) {
  return done?.CertEmployeeNum ? (
    <Stored CertEmployeeNum={done.CertEmployeeNum} {...rest} />
  ) : (
    <Edit stored={null} readAgain={async () => undefined} {...rest} />
  );
}

/** With its version, which the list doesn't have. */
function Stored({ CertEmployeeNum, ...rest }: Props & { CertEmployeeNum: number }) {
  const answer = useApi("getCertEmployee", { Path: { CertEmployeeNum } }, { old: { types: ["certemployee.*"] } });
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
  return answer.error ? (
    <Unread onRetry={() => void answer.refetch()}>{troubleOf(answer.error).text}</Unread>
  ) : (
    <Loading />
  );
}

interface Read {
  one: Completed;
  etag: string | undefined;
}
const fieldsOf = ({ DateCompleted = null, Note = "" }: Partial<Completed>): { date: Day | null; note: string } => ({
  date: DateCompleted,
  note: Note,
});

function Edit({
  stored,
  CertNum,
  EmployeeNum,
  readAgain,
  onDone,
  onClose,
}: Props & { stored: Read | null; readAgain: () => Promise<Read | null | undefined> }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { save: create } = useSave("createCertEmployee");
  const { save: update } = useSave("updateCertEmployee");
  const { save: remove } = useSave("deleteCertEmployee");
  const Path = { CertEmployeeNum: stored?.one.CertEmployeeNum ?? 0 };
  const form = useForm({
    stored: { fields: fieldsOf(stored?.one ?? {}), etag: stored?.etag },
    isNew: stored === null,
    check: ({ date }) => ({
      date: !date ? "Please enter a valid date." : date > today ? "Date can not be greater than today." : null,
    }),
    send: ({ date: DateCompleted, note: Note }, _, etag) =>
      stored
        ? update(
            { Path, Body: { DateCompleted, Note } },
            { etag, screens: [{ name: "getCertEmployee", inputs: { Path } }] },
          )
        : create({ Body: { CertNum, EmployeeNum, DateCompleted, Note } }),
    readAgain: async () => {
      const found = await readAgain();
      return found && { fields: fieldsOf(found.one), etag: found.etag };
    },
  });
  const { mine, set, take, faults } = form;
  const onSave = async () => {
    const isDone = await form.save();
    await onDone();
    if (!isDone) return;
    tell({ kind: "done", text: "The completion is saved." });
    onClose();
  };
  const onDelete = async () => {
    const isSure = await ask({
      title: "Delete Certification Completion?",
      text: "The date and the note are deleted.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true });
    await onDone();
    if (isDone) onClose();
  };
  return (
    <div className={styles.stack}>
      <div className={styles.edit}>
        <DateField label="Date" value={mine.date} fault={faults.date} onChange={take("date")} />
        <Button onPress={() => set({ date: today })}>Today</Button>
        <TextField label="Note" maxLength={255} value={mine.note} onChange={take("note")} />
        <Button kind="primary" busy={form.isSaving} onPress={() => void onSave()}>
          Save
        </Button>
        <Button onPress={onClose}>Cancel</Button>
        {stored && (
          <Button kind="danger" busy={form.isSaving} onPress={() => void onDelete()}>
            Delete
          </Button>
        )}
      </div>
      {form.trouble && <p role="alert">{form.trouble}</p>}
    </div>
  );
}
