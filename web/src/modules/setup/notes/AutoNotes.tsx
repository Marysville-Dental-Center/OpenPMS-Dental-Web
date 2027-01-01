// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto Notes (FormAutoNotes.cs, FormAutoNoteEdit.cs): the tree of them, one that is open, and the prompts that one can put into it.
import { useMemo, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import { bookOf, insertAt } from "../../../app/autoNotes";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, Fields, NoteField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain, versionFor, versionShown } from "../asking";
import { AddCode } from "../CodesField";
import { withCode } from "../codes";
import { ListPage } from "../ListPage";
import {
  type AutoNote,
  builtIn,
  type Control,
  type Folder,
  foldersOf,
  notesIn,
  promptText,
  sampleOf,
  treeOf,
} from "./autoNote";
import { ExportPanel, ImportPanel } from "./FilePanels";
import styles from "./Notes.module.css";
import { PromptPanel } from "./PromptPanel";

type Given = Lists<"AutoNotes" | "AutoNoteControls" | "Defs">;

export function AutoNotes() {
  const { lists, error, refetch } = useLists("AutoNotes", "AutoNoteControls", "Defs");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const [typed, setTyped] = useState("");
  const [isCollapsed, setCollapsed] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  /** The category of a new one, or none of these. */
  const [fresh, setFresh] = useState<number | null>(null);
  const [isChanged, setChanged] = useState(false);
  const ask = useAsk();
  const tree = useMemo(
    () => (lists ? treeOf(lists.AutoNotes, lists.Defs, typed) : { key: 0, name: "", folders: [], notes: [] }),
    [lists, typed],
  );
  const note = lists?.AutoNotes.find(({ AutoNoteNum }) => AutoNoteNum === chosen);
  const leave = async (then: () => void) => {
    const text = "What you changed in this note is lost.";
    if (isChanged && !(await ask({ title: "Leave without saving?", text, yes: "Leave", isCareful: true }))) return;
    setChanged(false);
    then();
  };
  const show = (key: number | null) => {
    setChosen(key);
    setFresh(null);
  };
  return (
    <ListPage
      title="Auto Notes"
      where="Setup > Chart"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("AutoNoteQuickNoteEdit")}
      onAdd={() => void leave(() => setFresh(note?.Category ?? 0))}
      actions={
        <>
          <Button
            {...missing("AutoNoteQuickNoteEdit")}
            onPress={() => void open(<ImportPanel onClose={close} />, { name: "import" })}
          >
            Import
          </Button>
          <Button
            onPress={() =>
              lists &&
              void open(
                <ExportPanel
                  tree={treeOf(lists.AutoNotes, lists.Defs, "")}
                  controls={lists.AutoNoteControls}
                  onClose={close}
                />,
                { name: "export" },
              )
            }
          >
            Export
          </Button>
        </>
      }
    >
      {lists && (
        <div className={styles.parts}>
          <nav aria-label="Auto notes" className={styles.tree}>
            <TextField
              label="Find a note"
              labelHidden
              placeholder="Find a note"
              type="search"
              value={typed}
              onChange={setTyped}
            />
            <CheckField label="Collapse All" checked={isCollapsed} onChange={setCollapsed} />
            <Tree
              // What is found is to be seen: then all are open.
              key={typed.trim() ? "found" : isCollapsed ? "closed" : "all"}
              isOpen={!isCollapsed || typed.trim() !== ""}
              folder={tree}
              now={fresh === null ? chosen : null}
              onShow={(key) => void leave(() => show(key))}
            />
            {notesIn(tree).length === 0 && <p>{typed.trim() ? "No note with these words." : "There is none yet."}</p>}
          </nav>
          {fresh !== null || note ? (
            <Editor
              key={fresh === null ? chosen : "new"}
              note={fresh === null ? note : undefined}
              category={fresh ?? 0}
              lists={lists}
              onChanged={setChanged}
              onDone={(key) => {
                setChanged(false);
                show(key);
              }}
              onPrompt={(control) =>
                void open(
                  <PromptPanel
                    key={control?.AutoNoteControlNum ?? 0}
                    control={control}
                    notes={lists.AutoNotes}
                    readOnly={missing("AutoNoteQuickNoteEdit").needs !== undefined}
                    onClose={close}
                  />,
                  { name: "prompt" },
                )
              }
            />
          ) : (
            <p className={styles.quiet}>
              Choose a note at the left. The categories are in Definitions &gt; Auto Note Categories.
            </p>
          )}
        </div>
      )}
    </ListPage>
  );
}

function Tree({
  folder,
  now,
  isOpen,
  onShow,
}: {
  folder: Folder;
  now: number | null;
  isOpen: boolean;
  onShow: (key: number) => void;
}) {
  return (
    <ul>
      {folder.folders.map((one) => (
        <li key={one.key}>
          <details open={isOpen}>
            <summary>{one.name}</summary>
            <div className={styles.inside}>
              <Tree folder={one} now={now} isOpen={isOpen} onShow={onShow} />
            </div>
          </details>
        </li>
      ))}
      {folder.notes.map(({ AutoNoteNum, AutoNoteName }) => (
        <li key={`note ${AutoNoteNum}`}>
          <button
            type="button"
            className={styles.name}
            aria-current={now === AutoNoteNum || undefined}
            onClick={() => onShow(AutoNoteNum)}
          >
            {AutoNoteName.trim() || "No name"}
          </button>
        </li>
      ))}
    </ul>
  );
}

interface Draft {
  AutoNoteName: string;
  MainText: string;
  Category: number | null;
  ProcCodes: string;
}

function Editor({
  note,
  category,
  lists,
  onChanged,
  onDone,
  onPrompt,
}: {
  note: AutoNote | undefined;
  category: number;
  lists: Given;
  onChanged: (isChanged: boolean) => void;
  /** The note that is there now, or none. */
  onDone: (key: number | null) => void;
  onPrompt: (control: Control | undefined) => void;
}) {
  /** As it is stored. */
  const [base, setBase] = useState<Draft>(() => ({
    AutoNoteName: note?.AutoNoteName ?? "",
    MainText: note?.MainText ?? "",
    Category: (note ? note.Category : category) || null,
    ProcCodes: note?.ProcCodes ?? "",
  }));
  const first = useMemo(() => ({ ...base, MainText: base.MainText.replaceAll(/\r\n?/g, "\n") }), [base]);
  const [draft, setDraft] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const caret = useRef<number | null>(null);
  const create = useSave("createAutoNote");
  const update = useSave("updateAutoNote");
  const erase = useSave("deleteAutoNote");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const { missing, may } = useRights();
  const readOnly = !may("AutoNoteQuickNoteEdit");
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(isChanged);
  const codes = useLists("ProcedureCodes").lists?.ProcedureCodes ?? [];
  const fields = useLists("SheetFieldDefs").lists?.SheetFieldDefs ?? [];
  const set = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    setFault(null);
    onChanged(JSON.stringify(next) !== JSON.stringify(first));
  };
  const book = useMemo(
    () => bookOf(lists.AutoNotes, lists.AutoNoteControls),
    [lists.AutoNotes, lists.AutoNoteControls],
  );
  const controls = lists.AutoNoteControls.toSorted((one, other) => one.Descript.localeCompare(other.Descript));
  const hasOwn = controls.some(({ Descript }) => Descript === builtIn);
  const insert = (name: string) => {
    const words = promptText(name);
    const at = caret.current ?? draft.MainText.length;
    set({ MainText: insertAt(draft.MainText, words, at) });
    caret.current = at + words.length;
  };
  const Path = { AutoNoteNum: note?.AutoNoteNum ?? 0 };
  const version = (change: object) =>
    versionFor<Partial<AutoNote>>(() => read("getAutoNote", { Path }, {}), base, change);

  const store = async () => {
    if (!draft.AutoNoteName.trim()) return setFault("Please enter a name.");
    const Body = { ...draft, MainText: draft.MainText.replaceAll("\n", "\r\n") };
    if (!note) {
      const saved = await create.save({ Body });
      if (!saved.ok) return setFault(faultText(saved.error));
      again("AutoNotes");
      tell({ kind: "done", text: `${draft.AutoNoteName} is saved.` });
      return onDone(saved.data.AutoNoteNum ?? null);
    }
    const change = Object.fromEntries(
      (Object.keys(draft) as (keyof Draft)[])
        .filter((name) => draft[name] !== first[name])
        .map((name) => [name, Body[name]]),
    );
    const { etag, fault: old } = await version(change);
    if (old) {
      again("AutoNotes");
      return setFault(old);
    }
    const saved = await update.save({ Path, Body: change }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    again("AutoNotes");
    tell({ kind: "done", text: `${draft.AutoNoteName} is saved.` });
    const { AutoNoteName = "", MainText = "", Category = null, ProcCodes = "" } = saved.data;
    const stored = { AutoNoteName, MainText, Category: Category || null, ProcCodes };
    setBase(stored);
    setDraft({ ...stored, MainText: MainText.replaceAll(/\r\n?/g, "\n") });
    onDone(note.AutoNoteNum);
  };
  const remove = async () => {
    if (!note) return;
    const some = fields.filter(({ FieldValue }) => FieldValue === `AutoNoteNum:${note.AutoNoteNum}`).length;
    const text =
      some > 0
        ? "There are sheet field definitions associated with this autonote. Delete this autonote and the associated fields?"
        : "It is gone for everybody. Notes that were written with it stay.";
    if (!(await ask({ title: "Delete this autonote?", text, yes: "Delete", isDanger: true }))) return;
    const { etag, fault: old } = await versionShown<Partial<AutoNote>>(() => read("getAutoNote", { Path }, {}), base);
    if (old) return setFault(old);
    const saved = await erase.save({ Path }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    again("AutoNotes");
    if (some > 0) again("SheetFieldDefs");
    onDone(null);
  };
  return (
    <>
      <section aria-label={note ? "Auto Note Edit" : "A new auto note"} className={styles.stack}>
        {fault && <Bar kind="danger">{fault}</Bar>}
        <Fields>
          <TextField
            label="Name"
            required
            maxLength={50}
            value={draft.AutoNoteName}
            readOnly={readOnly}
            onChange={(AutoNoteName) => set({ AutoNoteName })}
          />
          <PickField
            label="Category"
            none="None"
            canBeNone
            value={draft.Category}
            readOnly={readOnly}
            choices={foldersOf(lists.Defs)}
            onChange={(Category) => set({ Category })}
          />
          <TextField
            label="Procedure codes"
            isWide
            maxLength={4000}
            value={draft.ProcCodes}
            readOnly={readOnly}
            hint="Codes and ranges separated by commas, like EX001-EX004, EX010. When a patient with one of these procedures is marked arrived, this auto note goes into the visit's group note, once."
            onChange={(ProcCodes) => set({ ProcCodes })}
          />
          {!readOnly && (
            <AddCode
              label="Add a procedure code"
              codes={codes}
              onPick={(code) => set({ ProcCodes: withCode(draft.ProcCodes, code) })}
            />
          )}
        </Fields>
        <div
          onSelect={(event) => {
            if (event.target instanceof HTMLTextAreaElement) caret.current = event.target.selectionStart;
          }}
        >
          <NoteField
            kind={null}
            label="Text"
            rows={9}
            value={draft.MainText}
            readOnly={readOnly}
            onChange={(MainText) => set({ MainText })}
          />
        </div>
        <div className={styles.line}>
          <Button
            kind="primary"
            busy={create.isSaving || update.isSaving}
            {...missing("AutoNoteQuickNoteEdit")}
            {...(!readOnly && !isChanged && { why: "Nothing is changed." })}
            onPress={() => void store()}
          >
            Save
          </Button>
          <Button
            onPress={() => {
              setDraft(first);
              setFault(null);
              onDone(note?.AutoNoteNum ?? null);
            }}
          >
            Cancel
          </Button>
          {note && (
            <Button
              kind="danger"
              busy={erase.isSaving}
              {...missing("AutoNoteQuickNoteEdit")}
              onPress={() => void remove()}
            >
              Delete
            </Button>
          )}
        </div>
        <Card title="How it reads" level={3}>
          <p className={styles.quiet}>With the first answer of each prompt</p>
          <p className={styles.sample}>
            {sampleOf(draft.MainText, book).map(({ text, kind }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a piece is its place in the text
              <span key={at} className={kind === "text" ? undefined : styles[kind]}>
                {kind === "missing" ? `no prompt "${text}"` : text}
              </span>
            ))}
          </p>
        </Card>
      </section>
      <section aria-label="Available Prompts" className={styles.prompts}>
        <div className={styles.head}>
          <h3>Available Prompts</h3>
          <Button icon="add" iconOnly {...missing("AutoNoteQuickNoteEdit")} onPress={() => onPrompt(undefined)}>
            Add a prompt
          </Button>
        </div>
        <ul>
          {!hasOwn && (
            <li
              className={styles.prompt}
              title="It lists the completed procedures of the note, one per line. While none is complete, it stays in the note and fills in when they are set complete."
            >
              <Insert name={builtIn} readOnly={readOnly} onInsert={insert} />
            </li>
          )}
          {controls.map((control) => (
            <li key={control.AutoNoteControlNum} className={styles.prompt}>
              <Insert name={control.Descript} readOnly={readOnly} onInsert={insert} />
              <Button kind="subtle" icon="edit" iconOnly onPress={() => onPrompt(control)}>
                {`Edit the prompt ${control.Descript}`}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const Insert = ({
  name,
  readOnly,
  onInsert,
}: {
  name: string;
  readOnly: boolean;
  onInsert: (name: string) => void;
}) => (
  <button
    type="button"
    className={styles.insert}
    disabled={readOnly}
    aria-label={`Insert ${name}`}
    onClick={() => onInsert(name)}
  >
    {name}
  </button>
);
