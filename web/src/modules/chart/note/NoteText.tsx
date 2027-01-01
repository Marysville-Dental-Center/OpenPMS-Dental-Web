// SPDX-License-Identifier: AGPL-3.0-or-later
// The text of a group note where one types it: in its row, and in its panel. Both work on the same draft. A locked note is added to.
import { type KeyboardEvent, useEffect, useState } from "react";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Failed, Loading } from "../../../ui/States";
import { later } from "../Later";
import { type Live, useNow } from "../live";
import { useDrafts } from "./drafts";
import { MergePanel } from "./MergePanel";
import { faultOf, plain } from "./merge";
import styles from "./Note.module.css";
import { type NoteFacts, whyNotAppend, whyNotType } from "./rights";
import type { GroupWindow } from "./useGroupNotes";
import { type Merging, type NoteSaved, type Theirs, useNoteSaves } from "./useNoteSaves";

const signLater = `The box to sign in isn't there. ${later}`;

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
}: {
  live: Live;
  PatNum: number;
  isAudit: boolean;
  window: GroupWindow;
}) {
  const { open, close } = useSidePanel();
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

  /** What came of a save: the draft goes, or stays and says why, or two notes are to be made one. */
  const settle = (saved: NoteSaved): boolean => {
    const now = drafts.of(ProcNum);
    if (saved.kind === "saved") drafts.drop(ProcNum);
    if (saved.kind === "doubt" && now) drafts.doubt(ProcNum);
    if (saved.kind === "merge" && now) merge(saved.theirs);
    return saved.kind === "saved";
  };
  const save = async (merging?: Merging): Promise<boolean> => {
    const now = drafts.of(ProcNum);
    if (!now || faultOf(now.text)) return false;
    return settle(await saveNote(ProcNum, now.text, now.begun.ProcNoteNum, merging));
  };
  const merge = (theirs: Theirs) => {
    const now = drafts.of(ProcNum);
    if (!now) return;
    void open(
      <MergePanel
        live={live}
        begun={now.begun.note}
        mine={now.text}
        theirs={theirs}
        mayChange={whyNotType({ ...facts, signers: theirs.signers }, isAudit, User.UserNum, rights)}
        // Saved once more by somebody, the panel opens anew with that.
        onChoose={async (merging) => {
          if (await save(merging)) close();
        }}
        onClose={close}
      />,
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
    isOlder: draft !== undefined && draft.begun.ProcNoteNum !== ProcNoteNum,
    why: blockedText(whyNotType(facts, isAudit, User.UserNum, rights)),
    whyNotAppend: blockedText(whyNotAppend(facts, isAudit, User.UserNum, rights)),
    type: (next: string) =>
      drafts.type({ PatNum, ProcNum, text: next, begun: draft?.begun ?? { note: stored, ProcNoteNum } }),
    drop: () => drafts.drop(ProcNum),
    settle,
    save,
    append: async (addition: string) => (await append(ProcNum, addition, ProcNoteNum)).kind === "saved",
  };
}

export type NoteEdit = ReturnType<typeof useNoteEdit>;

/** The field with its buttons. */
export function NoteText({ edit, isInRow }: { edit: NoteEdit; isInRow?: boolean }) {
  const { draft, text, fault, why } = edit;
  return (
    <div className={styles.editor}>
      {edit.isOlder && (
        <Bar kind="warning">This note was saved by somebody since you began. You choose when you save.</Bar>
      )}
      <NoteField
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
          <Button why={later}>Auto Note</Button>
          <Button why={signLater}>Sign</Button>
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

/** What is added to a locked note. */
export function Addition({
  edit,
  value,
  onChange,
}: {
  edit: NoteEdit;
  value: string;
  onChange: (value: string) => void;
}) {
  const { whyNotAppend: why, facts } = edit;
  return (
    <NoteField
      label="Appended Note"
      rows={3}
      value={value}
      onChange={onChange}
      readOnly={why !== undefined}
      hint={
        why ??
        (facts.signers.length > 0
          ? "Time and name go before it. The signature above goes."
          : "Time and name go before it.")
      }
    />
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
  const [addition, setAddition] = useState("");
  const { isLocked } = edit.facts;
  const append = async () => {
    if (addition.trim() && (await edit.append(addition))) setAddition("");
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void (isLocked ? append() : edit.save());
    else if (event.key === "Escape" && isLocked && addition) setAddition("");
    else if (event.key === "Escape" && edit.draft) edit.drop();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the field in it
    <div className={styles.inRow} onKeyDown={onKeyDown}>
      {isLocked ? (
        <>
          <Addition edit={edit} value={addition} onChange={setAddition} />
          <div className={styles.row}>
            <Button
              kind="primary"
              busy={edit.isSaving}
              onPress={() => void append()}
              {...(edit.whyNotAppend ? { why: edit.whyNotAppend } : !addition.trim() && { why: "Nothing is typed." })}
            >
              Save
            </Button>
            <Button why={later}>Auto Note</Button>
            {edit.facts.signers.length > 0 && (
              <span className={styles.quiet}>
                {`Signed: ${edit.facts.signers.map((signer) => lists.user(signer)?.UserName).join(", ")}`}
              </span>
            )}
          </div>
        </>
      ) : (
        <NoteText edit={edit} isInRow />
      )}
    </div>
  );
}
