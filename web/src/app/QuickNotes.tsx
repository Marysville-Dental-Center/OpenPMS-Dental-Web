// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's Quick Paste Notes at a note (FrmQuickPaste.xaml.cs as it opens from a field): a click or Enter puts one in where the cursor is.
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChoiceField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import type { NoteHelpProps } from "../ui/noteHelp";
import { usePopover } from "../ui/popover";
import popover from "../ui/popover.module.css";
import { Failed, Loading } from "../ui/States";
import { useLists } from "./lists";
import { insertIn } from "./noteTyping";
import { troubleOf } from "./problems";
import styles from "./QuickNotes.module.css";
import { expansionIn, foundIn, lineOf, type Shelves, shelvesFor, shelvesOf } from "./quickTexts";

interface QuickNotesProps extends NoteHelpProps {
  isOpen: boolean;
  onInsert: (words: string) => void;
  /** `goesBack`: to the note. Not when somebody has clicked elsewhere. */
  onClose: (goesBack: boolean) => void;
}

export default function QuickNotes({ field, kind, isOpen, onInsert, onClose }: QuickNotesProps) {
  const { lists, error, refetch } = useLists("QuickPasteCats", "QuickPasteNotes");
  const shelves = useMemo(() => lists && shelvesOf(lists), [lists]);
  const notes = useMemo(() => shelves && shelvesFor(shelves, kind).flatMap((one) => one.notes), [shelves, kind]);
  useEffect(() => {
    const element = field.current;
    if (!element || !notes) return;
    /** A text may have an abbreviation in it, and would go on for ever. */
    let isOwn = false;
    const expand = (event?: Event) => {
      // What somebody takes back stays back.
      if (isOwn || element.readOnly || (event as InputEvent | undefined)?.inputType?.startsWith("history")) return;
      const found = expansionIn(element.value, notes);
      if (!found) return;
      isOwn = true;
      insertIn(element, found.from, found.to, found.words);
      isOwn = false;
    };
    // Typed while the notes were read.
    if (document.activeElement === element) expand();
    element.addEventListener("input", expand);
    return () => element.removeEventListener("input", expand);
  }, [field, notes]);
  if (!isOpen) return null;
  return (
    <Box field={field} onClose={onClose}>
      {shelves ? (
        <Shelf shelves={shelves} first={shelvesFor(shelves, kind)[0]} onInsert={onInsert} onClose={onClose} />
      ) : error ? (
        <Failed title={troubleOf(error).title} onRetry={refetch}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading>Reading the Quick Paste Notes</Loading>
      )}
    </Box>
  );
}

function Box({ field, onClose, children }: Pick<QuickNotesProps, "field" | "onClose"> & { children: React.ReactNode }) {
  const box = usePopover(field, () => onClose(false));
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label="Quick Paste Notes"
      className={`${popover.box} ${styles.box}`}
      onKeyDown={(event) => {
        // No key of it is one of the note, or of the page behind it.
        event.stopPropagation();
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose(true);
      }}
    >
      {children}
    </div>
  );
}

function Shelf({
  shelves,
  first,
  onInsert,
  onClose,
}: Pick<QuickNotesProps, "onInsert" | "onClose"> & { shelves: Shelves; first: Shelves[number] | undefined }) {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState(first?.category.QuickPasteCatNum ?? 0);
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  // What is typed is looked for in all of them: one doesn't need to know where it is.
  const found = typed.trim()
    ? foundIn(
        shelves.flatMap(({ notes }) => notes),
        typed,
      )
    : (shelves.find(({ category }) => category.QuickPasteCatNum === chosen)?.notes ?? []);
  const now = Math.min(active, found.length - 1);
  useEffect(() => search.current?.focus(), []);
  useEffect(() => {
    document.getElementById(`${id}-${now}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, now]);
  const put = (words: string) => {
    onClose(true);
    onInsert(words);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, PageDown: now + 8, PageUp: now - 8 }[event.key];
    const one = found[now];
    if (to !== undefined) setActive(Math.max(0, Math.min(to, found.length - 1)));
    else if (event.key === "Enter" && one) put(one.Note);
    else return;
    event.preventDefault();
  };
  if (shelves.length === 0)
    return <p>The practice has no Quick Paste Notes yet. They are made in Setup &gt; Forms and Notes.</p>;
  const nameOf = (category: number | null) =>
    shelves.find((one) => one.category.QuickPasteCatNum === category)?.category.Description;
  return (
    <>
      <div className={styles.top}>
        <div className={styles.search}>
          <Icon name="search" />
          <input
            ref={search}
            type="text"
            role="combobox"
            aria-label="Search Quick Paste Notes"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={found[now] ? `${id}-${now}` : undefined}
            aria-autocomplete="list"
            placeholder="Search all"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <ChoiceField
          label="Category"
          labelHidden
          value={chosen}
          choices={shelves.map(({ category }) => ({ value: category.QuickPasteCatNum, text: category.Description }))}
          onChange={(category) => {
            setChosen(category);
            setTyped("");
            setActive(0);
            search.current?.focus();
          }}
        />
      </div>
      <div id={id} role="listbox" tabIndex={-1} aria-label="Quick Paste Notes" className={styles.list}>
        {found.map((one, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the search has the focus and its keys
          <div
            key={one.QuickPasteNoteNum}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === now}
            title={one.Note}
            className={`${styles.note} ${index === now ? styles.active : ""}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => put(one.Note)}
          >
            <b>{one.Abbreviation && `?${one.Abbreviation}`}</b>
            <span className={styles.words}>{lineOf(one.Note)}</span>
            {typed.trim() && <span className={styles.about}>{nameOf(one.QuickPasteCatNum)}</span>}
          </div>
        ))}
      </div>
      <p role="status" className={found.length === 0 ? styles.nothing : "only-read"}>
        {found.length === 0 ? (typed.trim() ? "Nothing found." : "Nothing in this category.") : `${found.length} notes`}
      </p>
    </>
  );
}
