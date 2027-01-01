// SPDX-License-Identifier: AGPL-3.0-or-later
// What is attached to a task: texts that need not stand in it, and documents of its patient (FormTaskAttachments.cs, FormTaskAttachmentEdit.cs).
import { useState } from "react";
import { Inside } from "../../app/Inside";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { addressFor } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { useSure } from "../../app/sure";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { NoteField, TextField } from "../../ui/Field";
import { Tile } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import type { Editing, Practice } from "./answers";
import { attachmentFault } from "./edit";
import { named, stored } from "./names";
import { ask, isGone } from "./reading";
import styles from "./Tasks.module.css";
import { dayOf } from "./times";
import { attachmentCategory } from "./use";

type Attachment = Editing["Attachments"][number];
type Kept = Pick<Attachment, "Description" | "TextValue" | "DocNum">;
const isSame = (one: Kept, other: Kept) =>
  one.Description === other.Description &&
  one.TextValue === other.TextValue &&
  (one.DocNum || null) === (other.DocNum || null);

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

/** The document beside the task, for whoever may open the task (`chosenFor`). */
function useDocument({ Task: { TaskNum = 0 }, PatNum }: Pick<Editing, "Task" | "PatNum">) {
  const { open } = useSidePanel();
  const chosenFor = { For: "Task", TaskNum } as const;
  const beside = { comesBack: true, keepsPage: true };
  return {
    show: (DocNum: number, title: string) =>
      PatNum &&
      void open(
        (close) => (
          <Panel title={title} isWide onClose={close}>
            <Inside id="image-one" {...{ PatNum, DocNum, chosenFor }} />
          </Panel>
        ),
        { name: `document ${DocNum}`, ...beside },
      ),
    choose: (now: number | null, onPick: (picked: Picked) => void) =>
      PatNum &&
      void open(
        (close) => (
          <Panel title="Images of the patient" isWide onClose={close}>
            <Inside
              id="image-picker"
              {...{ PatNum, chosenFor }}
              now={now ? { DocNum: now } : undefined}
              whyNot={(row) => (row.MountNum ? "A mount can't be attached to a task." : undefined)}
              onPick={(_, { DocNum, Description, DateCreated }) => {
                if (DocNum) onPick({ DocNum, Description, DateCreated });
                close();
              }}
              onCancel={close}
            />
          </Panel>
        ),
        { name: "document for the task", ...beside },
      ),
  };
}
interface Picked {
  DocNum: number;
  Description?: string | undefined;
  DateCreated?: string | null | undefined;
}

export function Attachments({
  data,
  category,
  blocked,
  screens,
}: {
  data: Pick<Editing, "Task" | "PatNum" | "Attachments" | "References">;
  /** Where a file goes that is imported here; 0: the practice has chosen none. */
  category: number;
  /** Why none can be added or changed now. */
  blocked: string | undefined;
  screens: readonly Screen[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const { missing } = useRights();
  const { show } = useDocument(data);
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
                    <Edit {...{ one, data, category, screens }} onClose={close} />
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
                {Document && (
                  <>
                    <Button kind="subtle" onPress={() => show(DocNum ?? 0, Description)}>
                      <span>Open</span>
                      <span className="only-read">{` ${Description}`}</span>
                    </Button>
                    <Link to={addressFor("images", "", Document.PatNum) ?? "/"}>Open in Imaging</Link>
                  </>
                )}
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
        <Edit {...{ data, category, screens }} onClose={close} />
      ) : (
        <div className={styles.line}>
          <Button icon="add" {...why} onPress={() => setOpen(0)}>
            Add an attachment
          </Button>
        </div>
      )}
    </>
  );
}

function Edit({
  one: given,
  data,
  category,
  screens,
  onClose,
}: {
  /** Nothing for a new one. */
  one?: Attachment;
  data: Pick<Editing, "Task" | "PatNum" | "References">;
  category: number;
  screens: readonly Screen[];
  onClose: () => void;
}) {
  /** As it was when it was opened: the task is renewed meanwhile. */
  const [one] = useState(given);
  const [shown] = useState(() => named(one?.TextValue ?? "", data.References));
  const [description, setDescription] = useState(one?.Description ?? "");
  const [text, setText] = useState(shown.text);
  const [document, setDocument] = useState<{ DocNum: number; words: string } | null>(() =>
    one?.DocNum
      ? {
          DocNum: one.DocNum,
          words: one.Document
            ? `Document of ${shortDate(dayOf(one.Document.DateCreated))}`
            : "Document could not be found.",
        }
      : null,
  );
  const { show, choose } = useDocument(data);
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
    const wrong = attachmentFault({ description, text, hasDocument: document !== null });
    setFault(wrong);
    if (wrong) return;
    const Body = {
      Description: description,
      TextValue: stored(text, shown.spans),
      ...(document && document.DocNum !== one?.DocNum && { DocNum: document.DocNum }),
    };
    if (!one) {
      const saved = await create.save({ Body: { ...Body, TaskNum: data.Task.TaskNum ?? 0 } }, { screens });
      if (saved.ok) onClose();
      else say(saved.error);
      return;
    }
    const now = await readNow();
    if (!now) return;
    if (!isSame(now.data, one))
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
      (stands) => one !== undefined && isSame(stands, one),
    ).catch((error: unknown) => say(error));
    if (!now) return;
    if (!one || !isSame(now.data, one))
      return setFault("Someone else has changed this attachment just now. Close and open it again.");
    const saved = await erase.save({ Path }, { etag: now.etag, screens });
    if (saved.ok) onClose();
    else say(saved.error);
  };
  return (
    <section className={styles.column} aria-label="Edit Task Attachment">
      <TextField label="Description" value={description} maxLength={255} fault={fault} onChange={setDescription} />
      <NoteField kind="Task" label="Text" value={text} onChange={setText} />
      <p className={styles.quiet}>{document?.words ?? "No document"}</p>
      <div className={styles.line}>
        <Button
          icon="imaging"
          onPress={() =>
            choose(document?.DocNum ?? null, ({ DocNum, Description = "", DateCreated }) => {
              setDocument({ DocNum, words: `Document of ${shortDate(dayOf(DateCreated ?? null))}` });
              setDescription(Description);
              setFault(null);
            })
          }
        >
          Choose a document
        </Button>
        {Boolean(data.PatNum) && (
          <Inside
            id="image-file-in"
            {...{ PatNum: data.PatNum ?? 0, category }}
            origin="TaskAttachment"
            TaskNum={data.Task.TaskNum ?? 0}
            onThere={({ DocNum, name }) => {
              setDocument({ DocNum, words: `Imported: ${name}` });
              setFault(null);
            }}
          />
        )}
        {document && (
          <Button kind="subtle" onPress={() => show(document.DocNum, description || "Document")}>
            View
          </Button>
        )}
      </div>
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
    </section>
  );
}
