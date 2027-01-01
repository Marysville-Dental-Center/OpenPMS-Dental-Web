// SPDX-License-Identifier: AGPL-3.0-or-later
// What is attached to a task: texts that need not stand in it, and documents of its patient (FormTaskAttachments.cs, FormTaskAttachmentEdit.cs).
import { useState } from "react";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { addressFor } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { useSure } from "../../app/sure";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { NoteField, TextField } from "../../ui/Field";
import { Tile } from "../../ui/Mark";
import type { Editing, Practice } from "./answers";
import { attachmentFault } from "./edit";
import { named, stored } from "./names";
import { ask, isGone } from "./reading";
import styles from "./Tasks.module.css";
import { dayOf } from "./times";
import { attachmentCategory } from "./use";

type Attachment = Editing["Attachments"][number];

/** Why nothing can be attached; what is there can still be looked at. */
export function attachFault(
  practice: Practice,
  { Task, PatNum }: Pick<Editing, "Task" | "PatNum">,
): string | undefined {
  if (!attachmentCategory(practice))
    return "Task attachments have not been set up. Choose an image category in Setup, Manage, Tasks.";
  if (Task.ObjectType !== "Patient") return 'Task Object Type must be set to "Patient".';
  return PatNum ? undefined : "A patient must be attached to task to add attachments.";
}

export function Attachments({
  data,
  blocked,
  screens,
}: {
  data: Pick<Editing, "Task" | "PatNum" | "Attachments" | "References">;
  /** Why none can be added or changed now. */
  blocked: string | undefined;
  screens: readonly Screen[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const { missing } = useRights();
  const why = blocked ? { why: blocked } : {};
  const close = () => setOpen(null);
  return (
    <>
      {data.Attachments.length > 0 && (
        <ul className={styles.notes}>
          {data.Attachments.map((one) => {
            const { TaskAttachmentNum = 0, Description = "", DocNum, TextValue = "", Document } = one;
            if (open === TaskAttachmentNum)
              return (
                <li key={TaskAttachmentNum}>
                  <div className={styles.main}>
                    <Edit {...{ one, data, screens }} onClose={close} />
                  </div>
                </li>
              );
            return (
              <li key={TaskAttachmentNum}>
                <Tile icon={DocNum ? "imaging" : "attach"} />
                <div className={styles.main}>
                  <p>{Description}</p>
                  {Boolean(DocNum) && (
                    <p className={styles.quiet}>
                      {Document
                        ? `Document of ${shortDate(dayOf(Document.DateCreated))}`
                        : "Document could not be found."}
                    </p>
                  )}
                  <p className={styles.text}>{named(TextValue, data.References).text}</p>
                </div>
                {Document && <Link to={addressFor("images", "", Document.PatNum) ?? "/"}>Open in Imaging</Link>}
                <Button
                  kind="subtle"
                  icon="edit"
                  iconOnly
                  {...(blocked ? why : missing("TaskEdit"))}
                  onPress={() => setOpen(TaskAttachmentNum)}
                >
                  {`Change ${Description}`}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {open === 0 ? (
        <Edit {...{ data, screens }} onClose={close} />
      ) : (
        <div className={styles.line}>
          <Button icon="add" {...why} onPress={() => setOpen(0)}>
            Add a text
          </Button>
          <Button why="Not here yet: attach documents in the Windows app.">Add a document</Button>
        </div>
      )}
    </>
  );
}

function Edit({
  one: given,
  data,
  screens,
  onClose,
}: {
  /** Nothing for a new one. */
  one?: Attachment;
  data: Pick<Editing, "Task" | "References">;
  screens: readonly Screen[];
  onClose: () => void;
}) {
  /** As it was when it was opened: the task is renewed meanwhile. */
  const [one] = useState(given);
  const [shown] = useState(() => named(one?.TextValue ?? "", data.References));
  const [description, setDescription] = useState(one?.Description ?? "");
  const [text, setText] = useState(shown.text);
  const [fault, setFault] = useState<string | null>(null);
  const create = useSave("createTaskAttachment");
  const update = useSave("updateTaskAttachment");
  const erase = useSave("deleteTaskAttachment");
  const tell = useTell();
  const sure = useSure();
  const Path = { TaskAttachmentNum: one?.TaskAttachmentNum ?? 0 };
  const say = (error: unknown) => {
    const { title, text: what } = troubleOf(error);
    tell({ kind: "danger", text: isGone(error) ? "The task for this attachment was deleted." : `${title}. ${what}` });
  };
  /** Its version isn't in the answer about the task, so it is read before a save. */
  const readNow = () => ask("getTaskAttachment", { Path }).catch((error: unknown) => say(error));

  const save = async () => {
    const wrong = attachmentFault({ description, text, hasDocument: Boolean(one?.DocNum) });
    setFault(wrong);
    if (wrong) return;
    const Body = { Description: description, TextValue: stored(text, shown.spans) };
    if (!one) {
      const saved = await create.save({ Body: { ...Body, TaskNum: data.Task.TaskNum ?? 0 } }, { screens });
      if (saved.ok) onClose();
      else say(saved.error);
      return;
    }
    const now = await readNow();
    if (!now) return;
    if (now.data.Description !== one.Description || now.data.TextValue !== one.TextValue)
      return setFault("Someone else has changed this attachment just now. Close and open it again.");
    const saved = await update.save({ Path, Body }, { etag: now.etag, screens });
    if (saved.ok) onClose();
    else say(saved.error);
  };
  const remove = async () => {
    const now = await sure(
      {
        title: "Delete this attachment?",
        text: one?.DocNum
          ? "The document linked to this attachment will need to be deleted via the imaging module, if desired."
          : description,
        yes: "Delete",
        isDanger: true,
      },
      () => ask("getTaskAttachment", { Path }),
      (stands) => stands.Description === one?.Description && stands.TextValue === one?.TextValue,
    ).catch((error: unknown) => say(error));
    if (!now) return;
    if (now.data.Description !== one?.Description || now.data.TextValue !== one?.TextValue)
      return setFault("Someone else has changed this attachment just now. Close and open it again.");
    const saved = await erase.save({ Path }, { etag: now.etag, screens });
    if (saved.ok) onClose();
    else say(saved.error);
  };
  return (
    <div className={styles.column}>
      <TextField label="Name" value={description} maxLength={255} fault={fault} onChange={setDescription} />
      <NoteField kind="Task" label="Text" value={text} onChange={setText} />
      <div className={styles.line}>
        <Button kind="primary" onPress={() => void save()} busy={create.isSaving || update.isSaving}>
          Save attachment
        </Button>
        <Button onPress={onClose}>Cancel</Button>
        {one && (
          <Button kind="subtle" icon="remove" onPress={() => void remove()} busy={erase.isSaving}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
