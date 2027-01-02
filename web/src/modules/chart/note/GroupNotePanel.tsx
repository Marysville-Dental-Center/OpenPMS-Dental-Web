// SPDX-License-Identifier: AGPL-3.0-or-later
// The group note (FormProcGroup in the Windows app): its text, its day and provider, and the procedures it is for. A locked one is added to.
import { useRef, useState } from "react";
import { AutoNotePanel } from "../../../app/AutoNote";
import { hasPrompts, insertAt } from "../../../app/autoNotes";
import { useApi } from "../../../app/data";
import { fitted, notePlace } from "../../../app/dictation/jobs";
import { useDictation } from "../../../app/dictation/useDictation";
import { useSidePanel } from "../../../app/panel";
import { nameOf, usePatients } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import { isTrue, type Lists } from "../lists";
import { type Live, useNow } from "../live";
import { dateAndTime, dayOf, type Line } from "../rows";
import { counted } from "../saves";
import { completedLines } from "./completed";
import { faultOf } from "./merge";
import styles from "./Note.module.css";
import { Addition, type AskedNote, caretOf, NoteText, useAddition, useNoteEdit } from "./NoteText";
import { promptsLeft, sameSigner, whyNotRearrange, whyNotSecond } from "./rights";
import { SignBox, type Stored, useSigning } from "./Sign";
import { draftOf, type GroupDraft, type GroupWindow, newDraft, useGroupNotes, whyNotAttach } from "./useGroupNotes";

const providerChoices = (lists: Lists, now: number | null) =>
  [...new Set([...(now ? [now] : []), ...lists.providers.map((one) => one.ProvNum)])].map((value) => ({
    value,
    text: lists.provider(value)?.Abbr ?? String(value),
  }));

// ---- The two boxes -------------------------------------------------------------------------------------------------------------------

function useBoxes(lists: Lists) {
  const first = useSigning();
  const second = useSigning();
  const faultOfSigned = (text: string, [one, two]: readonly [number | null, number | null]): string | null => {
    if (!first.isSigned && !second.isSigned) return null;
    if (hasPrompts(text) && lists.isOn("ProcNoteSigsBlockedAutoNoteIncomplete")) return promptsLeft;
    const signers = [
      first.isSigned ? first.user.UserNum : first.isCleared ? null : one,
      second.isSigned ? second.user.UserNum : second.isCleared ? null : two,
    ];
    return signers[0] !== null && signers[0] === signers[1] ? sameSigner : null;
  };
  return {
    signings: { first, second },
    isChanged: first.signature !== undefined || second.signature !== undefined,
    /** Why the note can't be saved with what is signed. `stored`: who has signed it already. */
    faultOf: faultOfSigned,
    used: () => {
      first.used();
      second.used();
    },
  };
}

const storedOf = (
  UserNum: number | null | undefined,
  signed: GroupWindow["Signed"],
  { EntryDateTime }: GroupWindow,
): Stored => ({ UserNum: UserNum ?? null, day: dayOf(EntryDateTime), isValid: signed?.IsValid ?? null });

function Boxes({
  boxes: {
    signings: { first, second },
  },
  lists,
  stored = [null, null],
  isTextChanged = false,
  why = [undefined, undefined],
}: {
  boxes: ReturnType<typeof useBoxes>;
  lists: Lists;
  stored?: readonly [Stored | null, Stored | null];
  isTextChanged?: boolean;
  why?: readonly [string | undefined, string | undefined];
}) {
  // The practice says whether there is a second one. One that is signed shows in any case.
  const hasSecond = isTrue(lists.setting("GroupNoteShowSecondSignature")) || stored[1] !== null;
  return (
    <>
      <SignBox
        signing={first}
        lists={lists}
        label={hasSecond ? "Signature 1" : "Signature"}
        stored={stored[0]}
        isTextChanged={isTextChanged}
        why={why[0]}
      />
      {hasSecond && (
        <SignBox
          signing={second}
          lists={lists}
          label="Signature 2"
          stored={stored[1]}
          isTextChanged={isTextChanged}
          why={why[1]}
        />
      )}
    </>
  );
}

/** The composer in the place of the panel, which keeps all that is typed in it. */
const Composing = ({
  asked: { text, insert },
  procedures,
  onClose,
}: {
  asked: AskedNote;
  procedures: readonly string[];
  onClose: () => void;
}) => <AutoNotePanel text={text} procedures={procedures} onInsert={insert} onClose={onClose} />;

// ---- A new one -------------------------------------------------------------------------------------------------------------------------

export function NewGroupNote({ live, PatNum, lines }: { live: Live; PatNum: number; lines: readonly Line[] }) {
  const { close } = useSidePanel();
  const { lists, lines: all } = useNow(live);
  const today = useToday();
  const { create, isSaving } = useGroupNotes(PatNum);
  const [start] = useState(() => newDraft(lines, lists.isOn("ProcGroupNoteDoesAggregate")));
  const [draft, setDraft] = useState<GroupDraft>(start);
  const boxes = useBoxes(lists);
  const [asked, setAsked] = useState<AskedNote | null>(null);
  const caret = useRef<number | null>(null);
  const procedures = completedLines(draft.procNums, all, lists);
  const fault = faultOf(draft.note) ?? boxes.faultOf(draft.note, [null, null]);
  // As the API fills it in when nothing is chosen: the last day of its procedures.
  const day =
    lines
      .map((line) => line.day ?? "")
      .toSorted()
      .at(-1) || today;
  const [patient] = usePatients([PatNum]).rows ?? [];
  const dictation = useDictation({
    ...{ PatNum, place: notePlace("GroupNote", null), isInPanel: true, text: draft.note },
    where: "New group note",
    // With its save this panel closes, so nothing comes in any more.
    ...(isSaving && { why: "The note is being saved." }),
    patient: patient ? nameOf(patient) : "",
    onInsert: (words) =>
      setDraft((now) => {
        const at = caret.current ?? now.note.length;
        return { ...now, note: insertAt(now.note, fitted(now.note, at, words), at) };
      }),
  });
  const save = async (isLocked = false) => {
    if (fault) return false;
    const joined = start.joined.filter((one) => draft.procNums.includes(one));
    const isSaved = await create({ ...draft, joined }, start.procNums, { isLocked, ...boxes.signings });
    if (isSaved) {
      boxes.used();
      dictation.saved(draft.note);
    }
    return isSaved;
  };
  if (dictation.panel) return dictation.panel;
  if (asked) return <Composing asked={asked} procedures={procedures} onClose={() => setAsked(null)} />;
  return (
    <Panel
      title="Group Note"
      about={`New, for ${counted(draft.procNums.length, "procedure")}`}
      onClose={close}
      onSave={async () => {
        const isSaved = await save();
        if (isSaved) close();
        return isSaved;
      }}
      isSaving={isSaving}
      isUnsaved={draft !== start || boxes.isChanged}
      buttons={
        lists.isOn("ProcLockingIsAllowed") && (
          <Button busy={isSaving} onPress={() => void save(true).then((isSaved) => isSaved && close())}>
            Save and Lock
          </Button>
        )
      }
    >
      <div className={styles.editor} onSelect={(event) => (caret.current = caretOf(event.target))}>
        <NoteField
          kind="Procedure"
          label="Notes"
          rows={8}
          value={draft.note}
          onChange={(note) => setDraft({ ...draft, note })}
          readOnly={isSaving}
          fault={fault}
          {...(!start.note && { hint: "Left empty, the practice's default note goes in." })}
        />
        <div className={styles.row}>
          <Button
            onPress={() =>
              setAsked({
                insert: (words) => setDraft((now) => ({ ...now, note: insertAt(now.note, words, caret.current) })),
              })
            }
          >
            Auto Note
          </Button>
          {hasPrompts(draft.note) && (
            <Button
              onPress={() => setAsked({ text: draft.note, insert: (note) => setDraft((now) => ({ ...now, note })) })}
            >
              Edit Auto Note
            </Button>
          )}
          {dictation.isOffered && <Button {...dictation.button}>Dictate</Button>}
          <ExamSheets PatNum={PatNum} />
        </div>
      </div>
      <Boxes boxes={boxes} lists={lists} />
      <Structure live={live} day={day} draft={draft} onChange={setDraft} />
    </Panel>
  );
}

// ---- One that is there -----------------------------------------------------------------------------------------------------------------

interface OfNote {
  live: Live;
  PatNum: number;
  isAudit: boolean;
  /** Begins with the composer: for a new auto note, or for the prompts that are still open. */
  composes?: "new" | "open" | undefined;
}

export function GroupNotePanel(props: OfNote & { ProcNum: number }) {
  const { close } = useSidePanel();
  const shown = { PatNums: [props.PatNum] };
  const { data, error, refetch } = useApi(
    "getProcedureGroupNote",
    { Path: { ProcNum: props.ProcNum } },
    { shown, isReread: true },
  );
  if (data) return <Open {...props} window={data.data} />;
  return (
    <Panel title="Group Note" onClose={close}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading>Reading the group note</Loading>
      )}
    </Panel>
  );
}

function Open(props: OfNote & { window: GroupWindow }) {
  const { live, PatNum, isAudit, composes, window } = props;
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const { User } = useSession().session;
  const rights = useRights();
  const groups = useGroupNotes(PatNum);
  const [rest, setRest] = useState<Partial<Omit<GroupDraft, "note">> | null>(null);
  /** The note as it was when one began to change its day, provider or procedures. */
  const [begun, setBegun] = useState<GroupWindow | null>(null);
  const edit = useNoteEdit({ ...props, procNums: rest?.procNums ?? window.ProcNums, isInPanel: true });
  const [asked, setAsked] = useState<AskedNote | null>(() => {
    if (!composes || edit.why !== undefined) return null;
    return composes === "new"
      ? { insert: (words) => edit.insert(words, null) }
      : { text: edit.text, insert: edit.type };
  });
  const addition = useAddition(edit);
  const boxes = useBoxes(lists);

  const { draft, facts } = edit;
  const second = window.IsSigned2 ? (window.UserNum2 ?? null) : null;
  // With another text both signatures go by themselves.
  const first = window.IsSigned ? (window.UserNum ?? null) : null;
  const fault = edit.fault ?? boxes.faultOf(edit.text, draft ? [null, null] : [first, second]);
  const arranging = whyNotRearrange(facts, isAudit, User.UserNum, rights);
  const isSaving = edit.isSaving || groups.isSaving;
  const whole: GroupDraft = { ...draftOf(window), ...rest, note: edit.text };

  /** The day, provider and procedures, with the text when that is changed too: one save for all of it. */
  const saveAll = async (isLocked = false) => {
    if (!rest && !isLocked && !boxes.isChanged) return edit.save();
    if (fault) return false;
    const from = begun ?? window;
    const before = draft ? { ...from, Note: draft.begun.note, ProcNoteNum: draft.begun.ProcNoteNum } : from;
    const mayType = edit.why === undefined;
    const sent = edit.begin();
    const result = await groups
      .save(
        before,
        // Of a colleague's newer day or procedures nothing goes along.
        { ...draftOf(before), ...rest, note: draft ? edit.filled(whole.note) : before.Note },
        { isLocked, mayType, ...boxes.signings },
      )
      .catch(sent.fails);
    // Refused, and said so. The page reads it again, and the next save goes by what stands there then.
    if (result.kind === "not" || result.kind === "saved") setBegun(null);
    const isSaved = edit.settle(result, sent);
    if (isSaved) {
      setRest((now) => (now === rest ? null : now));
      boxes.used();
    }
    return isSaved;
  };
  const dictating = edit.dictation.panel ?? addition.dictation.panel;
  if (dictating) return dictating;
  if (asked) return <Composing asked={asked} procedures={edit.procedures} onClose={() => setAsked(null)} />;
  const isInvalid = window.ProcStatus === "D";
  const removing = isAudit
    ? arranging
    : window.IsLocked
      ? [
          rights.missing("ProcDelete", { day: window.DateEntryC ?? undefined }),
          rights.missing("GroupNoteEditSigned"),
        ].find((one) => blockedText(one))
      : arranging;
  const signed = facts.signers.map((signer) => lists.user(signer)?.UserName).filter(Boolean);
  return (
    <Panel
      title="Group Note"
      about={
        <span className={styles.row}>
          {[shortDate(window.ProcDate ?? null), lists.user(window.UserNum)?.UserName, dateAndTime(window.EntryDateTime)]
            .filter(Boolean)
            .join(", ")}
          {window.IsLocked && !isInvalid && <Mark>Locked</Mark>}
          {isInvalid && <Mark kind="danger">Invalid</Mark>}
          {signed.length > 0 && <Mark kind="good">{`Signed: ${signed.join(", ")}`}</Mark>}
        </span>
      }
      onClose={close}
      onSave={() => (window.IsLocked ? addition.save() : saveAll())}
      isSaving={isSaving}
      isUnsaved={rest !== null || addition.isThere || boxes.isChanged}
      buttons={
        !isInvalid && (
          <>
            <Button
              kind="danger"
              busy={isSaving}
              onPress={() =>
                void groups.remove(window).then((isGone) => {
                  if (!isGone) return;
                  edit.drop();
                  close();
                })
              }
              {...removing}
            >
              {window.IsLocked ? "Invalidate" : "Delete"}
            </Button>
            {lists.isOn("ProcLockingIsAllowed") && !window.IsLocked && (
              <Button busy={isSaving} onPress={() => void saveAll(true)} {...arranging}>
                Lock
              </Button>
            )}
          </>
        )
      }
    >
      {window.IsLocked ? (
        <>
          <p className={styles.words}>{window.Note}</p>
          {!isInvalid && (
            <>
              <Addition edit={edit} addition={addition} lists={lists} />
              <div className={styles.row}>
                <Button
                  onPress={() => setAsked({ insert: addition.add })}
                  {...(edit.whyNotAppend && { why: edit.whyNotAppend })}
                >
                  Auto Note
                </Button>
                {addition.dictation.isOffered && <Button {...addition.dictation.button}>Dictate</Button>}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <NoteText edit={edit} onAutoNote={setAsked} />
          <div className={styles.row}>
            <ExamSheets PatNum={PatNum} />
          </div>
          {fault && !edit.fault && <Bar kind="warning">{fault}</Bar>}
          <Boxes
            boxes={boxes}
            lists={lists}
            isTextChanged={draft !== undefined}
            stored={[
              window.IsSigned ? storedOf(window.UserNum, window.Signed, window) : null,
              window.IsSigned2 ? storedOf(window.UserNum2, window.Signed2, window) : null,
            ]}
            why={[edit.why, blockedText(whyNotSecond(facts, second, isAudit, User.UserNum, rights))]}
          />
        </>
      )}
      <Structure
        live={live}
        day={window.ProcDate ?? null}
        draft={whole}
        onChange={({ note: _, ...next }) => {
          setBegun(begun ?? window);
          setRest(changedOnly(draftOf(begun ?? window), next));
        }}
        why={blockedText(arranging)}
      />
    </Panel>
  );
}

/** In a tab of its own: the note stays open beside them. */
const ExamSheets = ({ PatNum }: { PatNum: number }) => (
  <Button
    kind="subtle"
    icon="open"
    onPress={() => window.open(`/patients/${PatNum}/exam-sheets`, "_blank", "noopener")}
  >
    Exam Sheets
  </Button>
);

/** What one has changed oneself. The others follow what is stored. */
function changedOnly(before: GroupDraft, next: Omit<GroupDraft, "note">): Partial<Omit<GroupDraft, "note">> | null {
  const isSameList = [...before.procNums].sort().join() === [...next.procNums].sort().join();
  const changed = {
    ...(next.day !== before.day && { day: next.day }),
    ...(next.provider !== before.provider && { provider: next.provider }),
    ...(!isSameList && { procNums: next.procNums }),
  };
  return Object.keys(changed).length > 0 ? changed : null;
}

// ---- Day, provider, procedures ---------------------------------------------------------------------------------------------------------

const columns: readonly Column<Line>[] = [
  { id: "date", head: "Date", width: 84, text: (line) => shortDate(line.day), sortBy: (line) => line.day },
  { id: "status", head: "Stat", width: 40, text: (line) => line.status },
  { id: "tooth", head: "Th", width: 40, text: (line) => line.tooth },
  { id: "surfaces", head: "Surf", width: 48, text: (line) => line.surfaces },
  { id: "description", head: "Description", width: 130, grow: 1, text: (line) => line.description },
];
const rowKey = (line: Line) => line.row.ObjectNum;

function Structure({
  live,
  day,
  draft,
  onChange,
  why,
}: {
  live: Live;
  /** The day it has when none is chosen. */
  day: string | null;
  draft: GroupDraft;
  onChange: (draft: GroupDraft) => void;
  /** Why it can only be read. */
  why?: string | undefined;
}) {
  const { lines, lists } = useNow(live);
  const today = useToday();
  const [isAdding, setAdding] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const mayBeLater = lists.isOn("FutureTransDatesAllowed");
  const all = [...lines.values()];
  const attached = draft.procNums.flatMap((one) => lines.get(`Procedure ${one}`) ?? []);
  const others = all.filter(
    (line) => !draft.procNums.includes(line.row.ObjectNum) && whyNotAttach(line, today, mayBeLater) === null,
  );
  const shown = isAdding ? others : attached;
  const numbers = shown.map(rowKey).filter((one) => marked.has(one));
  const change = (procNums: readonly number[]) => {
    onChange({ ...draft, procNums });
    setMarked(new Set());
    setAdding(false);
  };
  return (
    <>
      <Fields>
        <DateField
          label="Date"
          value={draft.day ?? day}
          readOnly={why !== undefined}
          onChange={ifRead((next) => onChange({ ...draft, day: next }))}
        />
        <ChoiceField
          label="Provider"
          value={draft.provider}
          none="By its procedures"
          readOnly={why !== undefined}
          choices={providerChoices(lists, draft.provider)}
          onChange={(provider) => onChange({ ...draft, provider })}
        />
      </Fields>
      <Section
        title={isAdding ? "Procedures to add" : "Procedures"}
        actions={
          <>
            {isAdding ? (
              <Button
                onPress={() => change([...draft.procNums, ...numbers])}
                {...(numbers.length === 0 && { why: "Mark a row first." })}
              >
                {numbers.length > 0 ? `Add ${numbers.length}` : "Add"}
              </Button>
            ) : (
              <Button
                kind="subtle"
                onPress={() => change(draft.procNums.filter((one) => !marked.has(one)))}
                {...(why ? { why } : numbers.length === 0 && { why: "Mark a row first." })}
              >
                Remove
              </Button>
            )}
            <Button
              kind="subtle"
              icon={isAdding ? "close" : "add"}
              onPress={() => {
                setAdding(!isAdding);
                setMarked(new Set());
              }}
              {...(why && { why })}
            >
              {isAdding ? "Cancel" : "Add Others"}
            </Button>
          </>
        }
      >
        <div className={styles.list}>
          <Grid
            label={isAdding ? "Procedures to add" : "Procedures of the group note"}
            rows={shown}
            columns={columns}
            rowKey={rowKey}
            selection="many"
            selected={marked}
            onSelect={setMarked}
            startsCompact
            empty={isAdding ? "No other procedure can be attached." : "No procedures."}
          />
        </div>
      </Section>
    </>
  );
}
