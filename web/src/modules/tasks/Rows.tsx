// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists and tasks of one place, one below the other. Arrow keys go from one to the next, Enter opens, a right click says what can be done.
import { type CSSProperties, type KeyboardEvent, type MouseEvent, memo, useCallback, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import { Icon } from "../../ui/Icon";
import { Mark, Status } from "../../ui/Mark";
import { Menu, type MenuEntries } from "../../ui/Menu";
import type { Point } from "../../ui/popover";
import type { ListRow, Practice, Reference, Tab, TaskRow } from "./answers";
import { earlierNotes, listWords, taskWords } from "./rowsOf";
import styles from "./Tasks.module.css";

export type Hit = { list: ListRow } | { task: TaskRow };

interface Shared {
  tab: Tab;
  practice: Practice;
  today: Day;
  references: readonly Reference[];
  /** A task of a person who has chosen to see them short begins short. */
  isCollapsed: boolean;
  /** The task in the panel. */
  openTask: number | null;
  isFinishAllowed: (row: TaskRow) => boolean;
  onOpen: (hit: Hit) => void;
  onDone: (row: TaskRow, isDone: boolean) => void;
}

/** A quiet button at the end of a row, for those who don't know the right click, or have a finger instead. */
function MoreButton({ name, onOpen }: { name: string; onOpen: (at: Point) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className={styles.more}>
      <Button
        ref={button}
        kind="subtle"
        icon="more"
        iconOnly
        aria={{ "aria-haspopup": "menu" }}
        onPress={() => {
          const box = button.current?.getBoundingClientRect();
          onOpen({ x: box?.left ?? 0, y: box?.bottom ?? 0 });
        }}
      >
        {`What can be done with ${name}`}
      </Button>
    </span>
  );
}

const ListLine = memo(function ListLine({
  row,
  tab,
  onOpen,
  onMenu,
}: Pick<Shared, "tab" | "onOpen"> & { row: ListRow; onMenu: (hit: Hit, at: Point) => void }) {
  const words = listWords(row, tab);
  return (
    <li
      className={`${styles.row} ${styles.ofList}`}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu({ list: row }, { x: event.clientX, y: event.clientY });
      }}
    >
      <Icon name="right" />
      <div className={styles.main}>
        <button type="button" className={styles.title} data-row onClick={() => onOpen({ list: row })}>
          {words.name}
        </button>
        {(words.above || words.dated) && (
          <p className={styles.quiet}>{[words.above, words.dated].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      {words.isArchived && <Mark>Archived</Mark>}
      {words.count > 0 && <Mark kind="accent">{`${words.count} new`}</Mark>}
      <MoreButton name={words.name} onOpen={(at) => onMenu({ list: row }, at)} />
    </li>
  );
});

const TaskLine = memo(function TaskLine({
  row,
  tab,
  practice,
  today,
  references,
  isCollapsed,
  isHere,
  isFinishAllowed,
  onOpen,
  onDone,
  onMenu,
}: Omit<Shared, "openTask"> & { row: TaskRow; isHere: boolean; onMenu: (hit: Hit, at: Point) => void }) {
  const [isOpen, setOpen] = useState(!isCollapsed);
  const words = taskWords(row, tab, practice, references, { today, isOpen });
  const second = [words.about, words.dated, words.list].filter(Boolean).join(" · ");
  const name = words.text.slice(0, 80);
  const mayFinish = isFinishAllowed(row);
  const earlier = isOpen ? earlierNotes(words) : "";
  return (
    <li
      className={`${styles.row} ${isHere ? styles.here : ""}`}
      style={words.color ? ({ "--priority": words.color } as CSSProperties) : undefined}
      onContextMenu={(event: MouseEvent) => {
        event.preventDefault();
        onMenu({ task: row }, { x: event.clientX, y: event.clientY });
      }}
    >
      <input
        type="checkbox"
        className={styles.tick}
        aria-label={`Done: ${name}`}
        title={mayFinish ? "Done, for all users" : "This task is read only."}
        checked={words.isDone}
        disabled={!mayFinish}
        onChange={(event) => onDone(row, event.target.checked)}
      />
      <div className={styles.main}>
        <button
          type="button"
          className={`${styles.title} ${words.isNew ? styles.new : ""} ${words.isDone ? styles.done : ""}`}
          data-row
          aria-current={isHere || undefined}
          onClick={() => onOpen({ task: row })}
        >
          {words.text}
          {words.isNew && (
            <span className={styles.dot}>
              <span className="only-read">, new</span>
            </span>
          )}
        </button>
        {second && <p className={styles.quiet}>{second}</p>}
        {earlier && <p className={styles.quiet}>{earlier}</p>}
        {words.notes.map((note) => (
          <p key={note.number} className={`${styles.note} ${isOpen ? "" : styles.short}`}>
            {!isOpen && words.noteCount > 1 && `${words.noteCount} notes, the last from `}
            <span title={note.exact}>{`${note.author}, ${note.time}: `}</span>
            {note.text}
          </p>
        ))}
        {words.isLong && (
          <button type="button" className={styles.fewer} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
            {isOpen ? "Show less" : "Show all"}
          </button>
        )}
      </div>
      <div className={styles.aside}>
        <span className={styles.marks}>
          {words.hasAttachments && (
            <span title="It has attachments">
              <Icon name="letter" />
              <span className="only-read">Attachments </span>
            </span>
          )}
          {words.isReadOnly && <Mark>Read only</Mark>}
          {words.category && (
            <Status isMark color={words.categoryColor}>
              {words.category}
            </Status>
          )}
          {words.priority && (
            <Status isMark color={words.color}>
              {words.priority}
            </Status>
          )}
        </span>
        <span title={words.exact}>{words.isDone ? `Done ${words.done}` : words.time}</span>
        <span>{words.author}</span>
      </div>
      <MoreButton name={name} onOpen={(at) => onMenu({ task: row }, at)} />
    </li>
  );
});

export function Rows({
  label,
  lists,
  tasks,
  menu,
  openTask,
  isAtTop,
  ...shared
}: Shared & {
  label: string;
  /** Lists of one's own stand there without those above them, so each says where it is. */
  isAtTop: boolean;
  lists: readonly ListRow[];
  tasks: readonly TaskRow[];
  menu: (hit: Hit) => MenuEntries;
}) {
  const [shown, setShown] = useState<{ hit: Hit; at: Point } | null>(null);
  const onMenu = useCallback((hit: Hit, at: Point) => setShown({ hit, at }), []);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const isDown = event.key === "ArrowDown";
    if ((!isDown && event.key !== "ArrowUp") || event.altKey || event.ctrlKey) return;
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-row]")];
    const now = all.findIndex((one) => one.closest("li")?.contains(document.activeElement));
    const next = all[now + (isDown ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  return (
    <>
      <ul aria-label={label} className={styles.rows} onKeyDown={onKeyDown}>
        {lists.map((row) => (
          <ListLine
            key={`list ${row.TaskList.TaskListNum}`}
            {...{ row, onMenu }}
            tab={isAtTop || shared.tab !== "User" ? shared.tab : "Main"}
            onOpen={shared.onOpen}
          />
        ))}
        {tasks.map((row) => (
          <TaskLine key={row.Task.TaskNum} {...{ row, onMenu }} {...shared} isHere={openTask === row.Task.TaskNum} />
        ))}
      </ul>
      {shown && (
        <Menu
          label={"list" in shown.hit ? (shown.hit.list.TaskList.Descript ?? "") : "Task"}
          entries={menu(shown.hit)}
          at={shown.at}
          onClose={() => setShown(null)}
        />
      )}
    </>
  );
}
