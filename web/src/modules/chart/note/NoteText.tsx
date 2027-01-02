// SPDX-License-Identifier: AGPL-3.0-or-later
// The text of a group note where one types it: in its row, and in its panel. Both work on the same draft. A locked note is added to.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { AutoNotePanel } from "../../../app/AutoNote";
import { bookOf, hasPrompts, insertAt, withProcedures } from "../../../app/autoNotes";
import { useApi } from "../../../app/data";
import { fitted, notePlace } from "../../../app/dictation/jobs";
import { useDictation } from "../../../app/dictation/useDictation";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { nameOf, usePatients } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { NoteField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Failed, Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import { type Live, useNow } from "../live";
import { completedLines } from "./completed";
import { type Draft, useDrafts } from "./drafts";
import { MergePanel } from "./MergePanel";
import { cameLater, faultOf, isSame, plain, withAddition, withLater } from "./merge";
import styles from "./Note.module.css";
import { type NoteFacts, whyNotAppend, whyNotType } from "./rights";
import { SignBox, useSigning } from "./Sign";
import { SignPanel } from "./SignPanel";
import type { GroupWindow } from "./useGroupNotes";
import { type Merging, type NoteSaved, type NoteSignature, type Theirs, useNoteSaves } from "./useNoteSaves";

export const factsOfWindow = (window: GroupWindow): NoteFacts => ({
  isGroupNote: true,
  status: window.ProcStatus,
  isLocked: window.IsLocked ?? false,
  day: window.ProcDate ?? null,
  dayOfEntry: window.DateEntryC,
  attached: window.Procedures.map((one) => one.ProcStatus),
  signers: [window.IsSigned && window.UserNum, window.IsSigned2 && window.UserNum2].flatMap((one) => one || []),
});

/** The draft of a note, and what can be done with it. */
export function useNoteEdit({
  live,
  PatNum,
  isAudit,
  window,
  procNums = window.ProcNums,
  isInPanel = false,
}: {
  live: Live;
  PatNum: number;
  isAudit: boolean;
  window: GroupWindow;
  /** The procedures as they are chosen now, where they can be changed beside the text. */
  procNums?: readonly number[];
  /** Dictation takes the panel's place then, and stands beside the page otherwise. */
  isInPanel?: boolean;
}) {
  const { open } = useSidePanel();
  const { User } = useSession().session;
  const rights = useRights();
  const { drafts, all } = useDrafts();
  const { saveNote, append, isSaving } = useNoteSaves();
  const { ProcNum } = window;
  const ProcNoteNum = window.ProcNoteNum ?? 0;
  const draft = all.find((one) => one.ProcNum === ProcNum);
  const facts = factsOfWindow(window);
  const stored = plain(window.Note);
  const text = draft?.text ?? stored;
  const fault = faultOf(text);

  const { lines, lists } = useNow(live);
  const book = useLists("AutoNotes", "AutoNoteControls").lists;
  /** For the prompt Completed Procedures, which answers itself, also when the note is saved. */
  const procedures = completedLines(procNums, lines, lists);
  const filled = (words: string) =>
    book ? withProcedures(words, procedures, bookOf(book.AutoNotes, book.AutoNoteControls)) : words;
  const type = (next: string) => {
    const begun = drafts.of(ProcNum)?.begun ?? { note: stored, ProcNoteNum };
    drafts.type({ PatNum, ProcNum, text: next, begun });
  };
  const textNow = () => drafts.of(ProcNum)?.text ?? stored;
  const why = blockedText(whyNotType(facts, isAudit, User.UserNum, rights));
  const caret = useRef<number | null>(null);
  const [patient] = usePatients([PatNum]).rows ?? [];
  const about = {
    ...{ PatNum, ProcNum, isInPanel },
    where: `Group note, ${shortDate(window.ProcDate ?? null)}`,
    patient: patient ? nameOf(patient) : "",
  };
  const dictation = useDictation({
    ...about,
    place: notePlace("GroupNote", ProcNum),
    text,
    why,
    onInsert: (words) => {
      const now = textNow();
      const at = caret.current ?? now.length;
      type(insertAt(now, fitted(now, at, words), at));
    },
  });

  // What one's own work has added to the note meanwhile is no other user's change to be asked about: the draft gets it, and goes on from there.
  const withOwn = (now: Draft | undefined, { note, signers, ...newest }: Omit<Theirs, "time">): string | null =>
    now && newest.ProcNoteNum !== now.begun.ProcNoteNum && newest.UserNum === User.UserNum && signers.length === 0
      ? withAddition(filled(now.begun.note), now.text, note)
      : null;
  // While its save runs the note may be read anew already, with the words that were just sent; and after it the old one shows until it is read anew.
  const isBehind = draft !== undefined && (draft.isSent || draft.replaced?.includes(ProcNoteNum) === true);
  const added = withOwn(isBehind ? undefined : draft, {
    note: stored,
    ProcNoteNum,
    UserNum: window.UserNum ?? null,
    signers: facts.signers,
  });
  useEffect(() => {
    if (added !== null) drafts.type({ PatNum, ProcNum, text: added, begun: { note: stored, ProcNoteNum } });
  }, [added, drafts, PatNum, ProcNum, stored, ProcNoteNum]);

  /** The text as it is sent, and the dictations in it. What comes in while the save runs isn't among them. */
  const begin = () => {
    drafts.sends(ProcNum, true);
    /** For a save that broke off without any answer of its own. */
    const fails = (error: unknown): never => {
      drafts.sends(ProcNum, false);
      throw error;
    };
    return { text: textNow(), inserts: dictation.inserted(), fails };
  };
  /**
   * What came of a save: the draft goes, or stays and says why, or two notes are to be made one. What came in since it was sent stays as a draft
   * in any case. `theirs`: what the note is then, if not the draft.
   */
  const settle = (saved: NoteSaved, sent: ReturnType<typeof begin>, theirs?: Partial<Theirs>): boolean => {
    const now = drafts.of(ProcNum);
    if (saved.kind === "saved") {
      // Words that were dictated and didn't come into the note wait on in Dictations.
      dictation.saved(theirs?.note ?? sent.text, sent.inserts);
      const note = theirs?.note ?? filled(sent.text);
      const isSameText = !now || isSame(now.text, sent.text);
      const later = isSameText ? null : theirs ? withLater(sent.text, now.text, note) : now.text;
      const newest = saved.ProcNoteNum ?? theirs?.ProcNoteNum ?? now?.begun.ProcNoteNum ?? ProcNoteNum;
      if (later === null || isSame(later, note)) drafts.drop(ProcNum);
      else drafts.goesOn({ ProcNum, text: later, begun: { note, ProcNoteNum: newest } });
    } else drafts.sends(ProcNum, false);
    if (saved.kind === "doubt" && now) drafts.doubt(ProcNum);
    if (saved.kind === "merge" && now) merge(saved.theirs);
    return saved.kind === "saved";
  };
  const save = async (merging?: Merging, theirs?: Theirs): Promise<boolean> => {
    const now = drafts.of(ProcNum);
    if (!now || now.isSent || faultOf(now.text)) return false;
    const kept = merging?.choice === "KeepTheirs" ? theirs?.note : merging?.merged;
    const sent = begin();
    const saved = await saveNote(ProcNum, filled(now.text), now.begun.ProcNoteNum, merging).catch(sent.fails);
    const own = saved.kind === "merge" ? withOwn(drafts.of(ProcNum), saved.theirs) : null;
    if (saved.kind !== "merge" || own === null)
      return settle(saved, sent, kept === undefined ? undefined : { ...theirs, note: kept });
    const { note, ProcNoteNum: newest } = saved.theirs;
    drafts.type({ PatNum, ProcNum, text: own, begun: { note, ProcNoteNum: newest } });
    drafts.sends(ProcNum, false);
    return save();
  };
  const merge = (theirs: Theirs) => {
    const now = drafts.of(ProcNum);
    if (!now) return;
    void open(
      (close) => (
        <MergePanel
          live={live}
          begun={now.begun.note}
          mine={now.text}
          theirs={theirs}
          mayChange={whyNotType({ ...facts, signers: theirs.signers }, isAudit, User.UserNum, rights)}
          // Saved once more by somebody, the panel opens anew with that.
          onChoose={async (merging) => {
            if (await save(merging, theirs)) close();
          }}
          onClose={close}
        />
      ),
      { name: `merge ${ProcNum} ${theirs.ProcNoteNum}`, comesBack: true },
    );
  };
  return {
    draft,
    text,
    fault,
    facts,
    isSaving,
    /** Somebody has saved it since one began. */
    isOlder: draft !== undefined && !isBehind && added === null && draft.begun.ProcNoteNum !== ProcNoteNum,
    why,
    whyNotAppend: blockedText(whyNotAppend(facts, isAudit, User.UserNum, rights)),
    type,
    procedures,
    filled,
    /** The words of an auto note, where the cursor was. */
    insert: (words: string, at: number | null) => type(insertAt(textNow(), words, at)),
    /** Where the cursor was last in its field. */
    caret,
    dictation,
    /** What a dictation says of this note: whose it is, and which. */
    about,
    drop: () => drafts.drop(ProcNum),
    begin,
    settle,
    save,
    append: async (addition: string, signature?: NoteSignature) =>
      (await append(ProcNum, addition, ProcNoteNum, signature)).kind === "saved",
  };
}

export type NoteEdit = ReturnType<typeof useNoteEdit>;

/** The field with its buttons. */
export function NoteText({
  edit,
  isInRow,
  onSign,
  onAutoNote,
}: {
  edit: NoteEdit;
  isInRow?: boolean;
  /** Opens the composer, for a new auto note or for the prompts that are still open. */
  onAutoNote: (asked: AskedNote) => void;
  /** Opens Sign Note. Not where the boxes stand below. */
  onSign?: () => void;
}) {
  const sign = async () => {
    // What is signed is the note as it is stored.
    if (!draft || (await edit.save())) onSign?.();
  };
  const { draft, text, fault, why, caret, dictation } = edit;
  return (
    <div className={styles.editor} onSelect={(event) => (caret.current = caretOf(event.target))}>
      {edit.isOlder && (
        <Bar kind="warning">This note was saved by somebody since you began. You choose when you save.</Bar>
      )}
      <NoteField
        kind="Procedure"
        label="Notes"
        labelHidden={isInRow ?? false}
        value={text}
        onChange={edit.type}
        rows={isInRow ? 3 : 8}
        readOnly={why !== undefined}
        fault={fault}
      />
      {why ? (
        <p className={styles.quiet}>{why}</p>
      ) : (
        <div className={styles.row}>
          <Button
            kind="primary"
            busy={edit.isSaving}
            onPress={() => void edit.save()}
            {...(!draft && { why: "Nothing is changed." })}
          >
            {isInRow ? "Save" : "Save Notes"}
          </Button>
          <Button onPress={() => onAutoNote({ insert: (words) => edit.insert(words, caret.current) })}>
            Auto Note
          </Button>
          {hasPrompts(text) && <Button onPress={() => onAutoNote({ text, insert: edit.type })}>Edit Auto Note</Button>}
          {dictation.isOffered && <Button {...dictation.button}>Dictate</Button>}
          {onSign && (
            <Button busy={edit.isSaving} onPress={() => void sign()} {...(!text.trim() && { why: "Has no note" })}>
              {draft ? "Save and Sign" : "Sign"}
            </Button>
          )}
          {draft && (
            <Button kind="subtle" onPress={edit.drop}>
              Drop
            </Button>
          )}
          {draft && <Mark kind="attention">{draft.isInDoubt ? "Maybe saved" : "Unsaved"}</Mark>}
          {isInRow && <span className={styles.quiet}>Ctrl+Enter saves, Esc drops</span>}
        </div>
      )}
    </div>
  );
}

/** What the composer is opened for. With a text it goes through its open prompts, and gives the whole of it back. */
export interface AskedNote {
  text?: string;
  insert: (words: string) => void;
}

/** Where the cursor stands in a field. */
export const caretOf = (target: EventTarget): number | null =>
  target instanceof HTMLTextAreaElement ? target.selectionStart : null;

/** The composer beside the page. */
export function useComposer(procedures: readonly string[]) {
  const { open, close } = useSidePanel();
  return ({ text, insert }: AskedNote) =>
    void open(<AutoNotePanel text={text} procedures={procedures} onInsert={insert} onClose={close} />, {
      name: "auto note",
      comesBack: true,
    });
}

/** What is added to a locked note, until it is saved. */
export function useAddition(edit: NoteEdit) {
  const [text, setText] = useState("");
  const signing = useSigning();
  const isThere = text.trim() !== "";
  const { ProcNum, ...about } = edit.about;
  const dictation = useDictation({
    ...about,
    place: notePlace("AppendNote", ProcNum),
    text,
    // A note that isn't locked has no such field: nothing that waits may go there unseen.
    why: edit.facts.isLocked ? edit.whyNotAppend : "This note isn't locked.",
    onInsert: (words) => setText((before) => before + fitted(before, before.length, words)),
  });
  return {
    text,
    setText,
    signing,
    isThere,
    dictation,
    /** The words of an auto note, behind what is there. */
    add: (words: string) => setText((before) => before + words),
    drop: () => {
      setText("");
      signing.sign([]);
    },
    save: async (): Promise<boolean> => {
      const inserts = dictation.inserted();
      if (!isThere || !(await edit.append(edit.filled(text), signing.signature))) return false;
      dictation.saved(text, inserts);
      // What came in meanwhile is the next addition.
      setText((now) => cameLater(text, now).trimStart());
      signing.used();
      return true;
    },
  };
}

/** Its field, and the box to sign what is added: for who is signed in, as their name goes before it. */
export function Addition({
  edit,
  addition: { text, setText, signing, isThere },
  lists,
}: {
  edit: NoteEdit;
  addition: ReturnType<typeof useAddition>;
  lists: Lists;
}) {
  const { whyNotAppend: why, facts } = edit;
  const goes = facts.signers.length > 0 ? " The signature above goes." : "";
  return (
    <>
      <NoteField
        kind="Procedure"
        label="Appended Note"
        rows={3}
        value={text}
        onChange={setText}
        readOnly={why !== undefined}
        hint={why ?? `Time and name go before it.${goes}`}
      />
      {isThere && <SignBox signing={signing} lists={lists} label="Sign as" why={why} isOwnOnly />}
    </>
  );
}

/** Below the row of a group note, once it is open. It is read anew for that, so that one begins from the note as it is. */
export function NoteInRow({
  onShown,
  ...props
}: {
  live: Live;
  PatNum: number;
  ProcNum: number;
  isAudit: boolean;
  /** It is there, or gone again. */
  onShown: (ProcNum: number, is: boolean) => void;
}) {
  const { ProcNum } = props;
  useEffect(() => {
    onShown(ProcNum, true);
    return () => onShown(ProcNum, false);
  }, [ProcNum, onShown]);
  const { data, error, refetch } = useApi(
    "getProcedureGroupNote",
    { Path: { ProcNum: props.ProcNum } },
    { shown: { PatNums: [props.PatNum] }, isReread: true },
  );
  if (data) return <Typing {...props} window={data.data} />;
  if (!error) return <Loading>Reading the group note</Loading>;
  return (
    <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
      <p>{troubleOf(error).text}</p>
    </Failed>
  );
}

function Typing(props: Parameters<typeof useNoteEdit>[0]) {
  const edit = useNoteEdit(props);
  const { lists } = useNow(props.live);
  const { open } = useSidePanel();
  const addition = useAddition(edit);
  const { isLocked } = edit.facts;
  const key = `Procedure ${props.window.ProcNum}`;
  const compose = useComposer(edit.procedures);
  // Of the last row that shows, its field and buttons would stand below the list's edge.
  const own = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In braces: newer browsers answer with a promise, which an effect must not give back.
    own.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const sign = () =>
    void open(<SignPanel live={props.live} keys={[key]} isAudit={props.isAudit} />, { name: `sign ${key}` });
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void (isLocked ? addition.save() : edit.save());
    else if (event.key === "Escape" && isLocked && addition.text) addition.drop();
    else if (event.key === "Escape" && edit.draft) edit.drop();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the field in it
    <div ref={own} className={styles.inRow} onKeyDown={onKeyDown}>
      {isLocked ? (
        <>
          <Addition edit={edit} addition={addition} lists={lists} />
          <div className={styles.row}>
            <Button
              kind="primary"
              busy={edit.isSaving}
              onPress={() => void addition.save()}
              {...(edit.whyNotAppend ? { why: edit.whyNotAppend } : !addition.isThere && { why: "Nothing is typed." })}
            >
              Save
            </Button>
            <Button
              onPress={() => compose({ insert: addition.add })}
              {...(edit.whyNotAppend && { why: edit.whyNotAppend })}
            >
              Auto Note
            </Button>
            {addition.dictation.isOffered && <Button {...addition.dictation.button}>Dictate</Button>}
            {edit.facts.signers.length > 0 && (
              <span className={styles.quiet}>
                {`Signed: ${edit.facts.signers.map((signer) => lists.user(signer)?.UserName).join(", ")}`}
              </span>
            )}
          </div>
        </>
      ) : (
        <NoteText edit={edit} isInRow onSign={sign} onAutoNote={compose} />
      )}
    </div>
  );
}
