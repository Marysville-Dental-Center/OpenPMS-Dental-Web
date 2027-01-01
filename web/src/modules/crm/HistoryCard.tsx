// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything that was between the practice and the contact, newest first, with the notes on it. A note is written in its place.
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { api, currentSession } from "../../api/client";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { NoteField, TextField } from "../../ui/Field";
import { Tile } from "../../ui/Mark";
import { Loading } from "../../ui/States";
import styles from "./Contact.module.css";
import { callWithoutNote, type Line, linesOf } from "./history";
import { PlayButton } from "./Player";
import { Trouble, wordsFor } from "./parts";
import { historyPage, useHistory, useReread, useTexts } from "./use-contact";
import { type Around, type Contact, clockText } from "./words";

const mostLetters = 5000;
/** Why a note can't be saved; nothing when it can. */
const noteFault = (note: string): string | undefined => {
  if (!note.trim()) return "Write the note first.";
  return note.trim().length > mostLetters
    ? `A note is at most ${mostLetters.toLocaleString("en-US")} characters.`
    : undefined;
};

type Box =
  | { is: "add"; line: string; title: string; call?: number | undefined; text?: number | undefined }
  | { is: "edit"; line: string; note: number; body: string; etag: string | null }
  | { is: "number"; line: string; call: number };

export function HistoryCard({
  contact,
  around,
  liveCall,
  onVersions,
  onPictures,
}: {
  contact: Contact;
  around: Around;
  /** They are on a call with the practice now: the note is about it. */
  liveCall: number | undefined;
  onVersions: (NoteNum: number) => void;
  onPictures: (TextNum: number, pictures: readonly number[]) => void;
}) {
  const { ContactNum, IsNoCallerId, Stage } = contact;
  const [page, setPage] = useState(0);
  const answer = useHistory(ContactNum, page);
  const { may } = useRights();
  const mayReadTexts = may("TextMessageView");
  const texts = useTexts(ContactNum, mayReadTexts).data?.data.Items ?? [];
  const me = currentSession()?.User.UserNum;
  const reread = useReread();
  const create = useSave("createCommNote");
  const [note, setNote] = useState("");
  const [fault, setFault] = useState<string>();
  const [box, setBox] = useState<Box | null>(null);
  useUnsaved(note.trim() !== "" && !create.isSaving);

  const entries = answer.data?.data.Items ?? [];
  const waiting = callWithoutNote(contact, entries);
  const save = async (isInInbox: boolean) => {
    const wrong = noteFault(note);
    setFault(wrong);
    if (wrong || create.isSaving) return;
    const call = isInInbox ? undefined : (liveCall ?? waiting?.Key);
    const saved = await create.save({
      Body: { ContactNum, Body: note.trim(), ...(isInInbox && { PutInInbox: true }), ...(call && { CallNum: call }) },
    });
    if (!saved.ok) return setFault(wordsFor(saved.error));
    setNote("");
    await reread();
  };
  const edit = async (line: Line, NoteNum: number) => {
    try {
      // Read anew, for the version with which it is saved.
      const { body, etag } = await readNote(NoteNum);
      setBox({ is: "edit", line: line.key, note: NoteNum, body, etag });
    } catch (error) {
      setFault(wordsFor(error));
    }
  };
  const mayEdit = (author: number) => author === me || may("CommlogEdit");
  const lines = linesOf(entries, mayReadTexts ? texts : [], contact, around, page === 0);
  const close = () => setBox(null);
  const doneWith = async () => {
    close();
    await reread();
  };
  const noteButtons = (line: Line, NoteNum: number, author: number, isEdited: boolean) => (
    <>
      {mayEdit(author) && (
        <Button kind="subtle" onPress={() => void edit(line, NoteNum)}>
          Edit
        </Button>
      )}
      {isEdited && (
        <Button kind="subtle" onPress={() => onVersions(NoteNum)}>
          Earlier versions...
        </Button>
      )}
    </>
  );
  return (
    <Card title="History">
      <div className={styles.history}>
        {(liveCall !== undefined || waiting) && (
          <p className={styles.callBar}>
            {liveCall !== undefined
              ? "On a call with the office now. Write what they say in the note below as you talk."
              : `No note yet for the call answered at ${clockText(waiting?.DateTime ?? "", around)}. Write one below: saving it clears it from the inbox.`}
          </p>
        )}
        {!mayReadTexts && <p className={styles.quiet}>Texts are hidden: they need the permission Text Message View.</p>}
        <div className={styles.newNote}>
          <NoteField
            kind="CommLog"
            label="Write a note"
            rows={2}
            value={note}
            onChange={(next) => {
              setNote(next);
              setFault(undefined);
            }}
            fault={fault}
          />
          <div className={styles.buttons}>
            <Button busy={create.isSaving} onPress={() => void save(false)}>
              Save note
            </Button>
            {!IsNoCallerId && Stage !== "Spam" && (
              <Button busy={create.isSaving} onPress={() => void save(true)}>
                Put in inbox
              </Button>
            )}
          </div>
        </div>
        {answer.error && !answer.data ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : !answer.data ? (
          <Loading>Loading the history</Loading>
        ) : lines.length === 0 ? (
          <p className={styles.quiet}>Nothing yet.</p>
        ) : (
          <ul className={styles.lines} aria-label="History" aria-busy={answer.isPlaceholderData}>
            {lines.map((line) => (
              <li key={line.key}>
                <Tile icon={line.icon} isRound />
                <div className={styles.what}>
                  <strong>{line.title}</strong>
                  {line.about && <span className={line.isProblem ? styles.problem : styles.quiet}>{line.about}</span>}
                  {line.remarks.map(({ note: one, by, text }) => (
                    <span key={one.NoteNum} className={styles.remark}>
                      <span>{`${by}: ${text}`}</span>
                      {noteButtons(line, one.NoteNum, one.AuthorUserNum, by.endsWith("edited"))}
                    </span>
                  ))}
                  {box?.line === line.key && (
                    <BoxFields key={boxKey(box)} box={box} contact={ContactNum} onDone={doneWith} onClose={close} />
                  )}
                </div>
                <span className={styles.actions}>
                  {line.voicemail !== undefined && (
                    <PlayButton sound={{ voicemail: line.voicemail }} name={`${line.title}, ${line.when}`} />
                  )}
                  {line.call !== undefined && (
                    <PlayButton sound={{ call: line.call }} name={`${line.title}, ${line.when}`} />
                  )}
                  {line.pictures.length > 0 && line.text && (
                    <Button kind="subtle" onPress={() => line.text && onPictures(line.text, line.pictures)}>
                      {line.pictures.length === 1 ? "Picture" : "Pictures"}
                    </Button>
                  )}
                  {(line.call ?? line.text) !== undefined && (
                    <Button
                      kind="subtle"
                      onPress={() =>
                        setBox({
                          is: "add",
                          line: line.key,
                          title: line.text ? "Note on this text" : "Note on this call",
                          call: line.call,
                          text: line.text,
                        })
                      }
                    >
                      Add note
                    </Button>
                  )}
                  {line.call !== undefined && IsNoCallerId && (
                    <Button
                      kind="subtle"
                      onPress={() => line.call && setBox({ is: "number", line: line.key, call: line.call })}
                    >
                      Got their number?
                    </Button>
                  )}
                  {line.note && noteButtons(line, line.note.number, line.note.author, true)}
                </span>
                <time className={styles.quiet} dateTime={line.at}>
                  {line.when}
                </time>
              </li>
            ))}
          </ul>
        )}
        {answer.data && (page > 0 || answer.data.data.Next) && (
          <div className={styles.pages}>
            <Button why={page === 0 ? "This is the first page." : undefined} onPress={() => setPage(page - 1)}>
              Newer
            </Button>
            <span className={styles.quiet}>{`${page * historyPage + 1}-${page * historyPage + entries.length}`}</span>
            <Button
              why={answer.data.data.Next ? undefined : "This is the last page."}
              onPress={() => setPage(page + 1)}
            >
              Older
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

async function readNote(NoteNum: number): Promise<{ body: string; etag: string | null }> {
  const { Body, ETag } = await api("getCommNote", { Path: { NoteNum } });
  return { body: Body, etag: ETag ?? null };
}

const boxKey = (box: Box): string => `${box.is} ${box.line} ${box.is === "edit" ? box.note : ""}`;

/** Below the line that it belongs to. */
function BoxFields({
  box,
  contact,
  onDone,
  onClose,
}: {
  box: Box;
  contact: number;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const before = box.is === "edit" ? box.body : "";
  const [text, setText] = useState(before);
  const [fault, setFault] = useState<string>();
  const create = useSave("createCommNote");
  const change = useSave("updateCommNote");
  const assign = useSave("assignCommCallNumber");
  const isSaving = create.isSaving || change.isSaving || assign.isSaving;
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => at.current?.querySelector<HTMLElement>("textarea, input")?.focus(), []);
  useUnsaved(text.trim() !== before.trim() && !isSaving);
  const save = async () => {
    if (isSaving) return;
    const wrong = box.is === "number" ? (text.trim() ? undefined : "Enter the phone number.") : noteFault(text);
    setFault(wrong);
    if (wrong) return;
    const Body = text.trim();
    const saved =
      box.is === "add"
        ? await create.save({
            Body: {
              ContactNum: contact,
              Body,
              ...(box.call && { CallNum: box.call }),
              ...(box.text && { TextNum: box.text }),
            },
          })
        : box.is === "edit"
          ? await change.save({ Path: { NoteNum: box.note }, Body: { Body } }, { etag: box.etag })
          : await assign.save({ Path: { CallNum: box.call }, Body: { Phone: Body } });
    if (saved.ok) await onDone();
    else setFault(wordsFor(saved.error));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") onClose();
    else if (event.key === "Enter" && (box.is === "number" || event.ctrlKey)) void save();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const shared = {
    value: text,
    onChange: (next: string) => {
      setText(next);
      setFault(undefined);
    },
    fault,
  };
  const field: ReactNode =
    box.is === "number" ? (
      <TextField {...shared} label="Their number" inputMode="tel" maxLength={30} />
    ) : (
      <NoteField kind="CommLog" {...shared} label={box.is === "add" ? box.title : "The note"} rows={2} />
    );
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only listens for the keys of the field in it
    <div ref={at} className={styles.box} onKeyDown={onKeyDown}>
      {field}
      <div className={styles.buttons}>
        <Button kind="primary" busy={isSaving} onPress={() => void save()}>
          {box.is === "number" ? "Move this call to that number" : "Save note"}
        </Button>
        <Button onPress={onClose}>Cancel</Button>
      </div>
    </div>
  );
}
