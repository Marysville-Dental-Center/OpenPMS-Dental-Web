// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick Paste Notes (FrmQuickPaste.xaml.cs, FrmQuickPasteCat.xaml.cs, FrmQuickPasteNoteEdit.xaml.cs). The whole list is one record: each change
// is saved at once, with all of it.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { faultText, useConfirming, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "./Notes.module.css";
import {
  alphabetized,
  type Category,
  categoriesOf,
  inOrder,
  movedCategory,
  type Note,
  noteFault,
  requestOf,
  types,
  withNote,
  withoutNote,
} from "./quick";

const long = 120;
const shortened = (text: string) => {
  const line = text.replaceAll(/\s*[\r\n]+\s*/g, " ");
  return line.length > long ? `${line.slice(0, long)}…` : line;
};

export function QuickPaste() {
  const { data, error, refetch } = useApi("getAllQuickPasteNotes", {}, { old: { types: ["quickpastecat.*"] } });
  const { save, isSaving } = useSave("setQuickPasteNotes");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const [chosen, setChosen] = useState(0);
  const confirming = useConfirming();
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const all = data ? categoriesOf(data.data) : [];
  const now = all.find(({ key }) => key === chosen) ?? all[0];
  const allowed = missing("AutoNoteQuickNoteEdit");
  const mayEdit = may("AutoNoteQuickNoteEdit");

  /** Nothing when it is saved, otherwise what is wrong; undefined when somebody said no. */
  const store = async (next: readonly Category[]): Promise<string | null | undefined> => {
    const saved = await confirming(
      (Confirm) =>
        save(
          { Body: requestOf(next), ...(Confirm.length > 0 && { Query: { Confirm: ["abbreviation_in_use"] } }) },
          // newest: the panel gets what it was opened with, and keeps that
          { etag: data?.etag },
        ),
      { abbreviation_in_use: "Another quick paste note has this abbreviation already. Use it all the same?" },
    );
    await refetch();
    again("QuickPasteCats", "QuickPasteNotes");
    if (!saved) return undefined;
    return saved.ok ? null : faultText(saved.error);
  };
  const storeNow = async (next: readonly Category[]) => {
    const wrong = await store(next);
    if (wrong) said(wrong);
  };
  const editNote = (note?: Note) =>
    now &&
    void open(
      <NotePanel
        key={note?.key ?? 0}
        note={note}
        category={now.key}
        categories={all}
        readOnly={!mayEdit}
        isSaving={isSaving}
        onSave={(category, next) => store(withNote(all, category, next))}
        onDelete={note && (() => store(withoutNote(all, note.key)))}
        onClose={close}
      />,
      { name: "note" },
    );
  const editCategory = (category?: Category) =>
    void open(
      <CategoryPanel
        key={category?.key ?? 0}
        category={category}
        readOnly={!mayEdit}
        isSaving={isSaving}
        onSave={(next) => {
          if (category) return store(all.map((one) => (one === category ? { ...one, ...next } : one)));
          // A new one stands before the one that is open.
          const at = now ? all.indexOf(now) : all.length;
          return store([...all.slice(0, at), { key: 0, notes: [], ...next }, ...all.slice(at)]);
        }}
        onClose={close}
      />,
      { name: "category" },
    );
  const removeCategory = async (category: Category) => {
    const text = `${category.name}, with ${category.notes.length} notes.`;
    const title = "Are you sure you want to delete the entire category and all notes in it?";
    if (await ask({ title, text, yes: "Delete", isDanger: true })) void storeNow(all.filter((one) => one !== category));
  };
  const alphabetize = async (by: "abbreviation" | "text") => {
    if (!now) return;
    const text = `Quick Paste Notes will be ordered alphabetically by ${by === "text" ? "note" : by}. This cannot be undone. Continue?`;
    if (await ask({ title: `Alphabetize ${now.name}?`, text, yes: "Alphabetize" }))
      void storeNow(alphabetized(all, now.key, by));
  };
  const at = now ? all.indexOf(now) : -1;
  return (
    <ListPage
      title="Quick Paste Notes"
      where="Setup > Forms and Notes"
      about="Type ? and the abbreviation in any note, and the text takes its place."
      isReady={data !== undefined}
      error={error}
      onRetry={() => void refetch()}
      allowed={now ? allowed : { why: "Add a category first." }}
      onAdd={() => editNote()}
      actions={
        <MenuButton
          {...allowed}
          {...(mayEdit && !now && { why: "There is no category yet." })}
          entries={[
            { text: "By abbreviation", onSelect: () => void alphabetize("abbreviation") },
            { text: "By note", onSelect: () => void alphabetize("text") },
          ]}
        >
          Alphabetize
        </MenuButton>
      }
    >
      <div className={styles.quick}>
        <nav aria-label="Categories" className={styles.tree}>
          <ul>
            {all.map(({ key, name }) => (
              <li key={key}>
                <button
                  type="button"
                  className={styles.name}
                  aria-current={key === now?.key || undefined}
                  onClick={() => setChosen(key)}
                >
                  {name.trim() || "No name"}
                </button>
              </li>
            ))}
          </ul>
          <div className={styles.line}>
            <Button icon="add" {...allowed} onPress={() => editCategory()}>
              Add category
            </Button>
            {now && (
              <MenuButton
                label={`More for ${now.name}`}
                entries={[
                  { text: mayEdit ? "Edit the category" : "Look at the category", onSelect: () => editCategory(now) },
                  {
                    text: "Up",
                    ...allowed,
                    ...(at === 0 && { why: "It is the first one." }),
                    onSelect: () => void storeNow(movedCategory(all, now.key, -1)),
                  },
                  {
                    text: "Down",
                    ...allowed,
                    ...(at === all.length - 1 && { why: "It is the last one." }),
                    onSelect: () => void storeNow(movedCategory(all, now.key, 1)),
                  },
                  { text: "Delete", isDanger: true, ...allowed, onSelect: () => void removeCategory(now) },
                ]}
              >
                More
              </MenuButton>
            )}
          </div>
        </nav>
        {now && now.notes.length > 0 ? (
          <EditList
            label={`Notes of ${now.name}`}
            rows={now.notes}
            columns={[
              {
                id: "abbr",
                head: "Abbr",
                width: "7rem",
                kind: "show",
                show: ({ abbreviation }) => (abbreviation.trim() ? `?${abbreviation}` : "(none)"),
              },
              { id: "note", head: "Note", kind: "show", show: ({ text }) => shortened(text) },
            ]}
            rowKey={({ key }) => key}
            nameOf={({ abbreviation, text }) => (abbreviation ? `?${abbreviation}` : shortened(text).slice(0, 40))}
            onOpen={editNote}
            onOrder={mayEdit ? (keys) => void storeNow(inOrder(all, now.key, keys)) : undefined}
          />
        ) : (
          <p className={styles.quiet}>There is no note in this category yet.</p>
        )}
      </div>
    </ListPage>
  );
}

interface NoteDraft {
  category: number;
  abbreviation: string;
  text: string;
}

function NotePanel({
  note,
  category,
  categories,
  readOnly,
  isSaving,
  onSave,
  onDelete,
  onClose,
}: {
  note: Note | undefined;
  category: number;
  categories: readonly Category[];
  readOnly: boolean;
  isSaving: boolean;
  onSave: (category: number, note: Note) => Promise<string | null | undefined>;
  onDelete: (() => Promise<string | null | undefined>) | undefined;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const erase = async () => {
    if (!onDelete) return;
    const text = "What was written with it stays.";
    if (!(await ask({ title: "Delete note?", text, yes: "Delete", isCareful: true }))) return;
    const wrong = await onDelete();
    if (wrong === null) onClose();
    else setFault(wrong ?? null);
  };
  return (
    <RecordPanel<NoteDraft>
      title={note ? "Edit Quick Paste Note" : "Add Quick Paste Note"}
      first={{ category, abbreviation: note?.abbreviation ?? "", text: note?.text ?? "" }}
      readOnly={readOnly}
      faultOf={noteFault}
      onSave={({ category: to, abbreviation, text }) => onSave(to, { key: note?.key ?? 0, abbreviation, text })}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        onDelete &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        {
          kind: "text",
          name: "abbreviation",
          label: "Abbreviation",
          hint: "Without the question mark",
          maxLength: 255,
        },
        {
          kind: "choice",
          name: "category",
          label: "Category",
          choices: categories.map(({ key, name }) => ({ value: key, text: name })),
        },
        { kind: "note", name: "text", label: "Note", rows: 10 },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

interface CategoryDraft {
  name: string;
  types: readonly number[];
}

function CategoryPanel({
  category,
  readOnly,
  isSaving,
  onSave,
  onClose,
}: {
  category: Category | undefined;
  readOnly: boolean;
  isSaving: boolean;
  onSave: (draft: CategoryDraft) => Promise<string | null | undefined>;
  onClose: () => void;
}) {
  return (
    <RecordPanel<CategoryDraft>
      title={category ? "Edit Quick Paste Category" : "Add Quick Paste Category"}
      first={{ name: category?.name ?? "", types: category?.types ?? [] }}
      readOnly={readOnly}
      faultOf={({ name }) => (name ? null : "Description cannot be blank")}
      onSave={onSave}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        { kind: "text", name: "name", label: "Description", required: true },
        {
          kind: "own",
          label: "types",
          show: (_, set) => (
            <fieldset className={styles.ticks} disabled={readOnly}>
              <legend>Default for these types of text</legend>
              {types.map(({ value, text }) => (
                <CheckField
                  key={value}
                  label={text}
                  checked={draft.types.includes(value)}
                  onChange={(isOn) =>
                    set({
                      types: isOn
                        ? [...draft.types, value].toSorted((one, other) => one - other)
                        : draft.types.filter((one) => one !== value),
                    })
                  }
                />
              ))}
            </fieldset>
          ),
        },
      ]}
    />
  );
}
