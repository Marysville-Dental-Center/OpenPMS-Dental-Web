// SPDX-License-Identifier: AGPL-3.0-or-later
// The visits as a table one types into. Every field is there at once; Tab goes through those of one row, and the arrows up and down go to the
// same field of the next. What is long goes on in the next line, and nothing is cut off.
import { type ComponentProps, type FocusEvent, type KeyboardEvent, use, useEffect, useRef } from "react";
import { shortDate, timeText } from "../../ui/dates";
import { Mark, Status } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { NoteHelp } from "../../ui/noteHelp";
import type { Lists } from "./lists";
import styles from "./Ortho.module.css";
import { type Changes, type Column, dayOf, isChanged, signedWords, type Tab, textIn, type Visit } from "./visits";

/** "12/31/2026", and the time when somebody gave one. */
export function whenShown(visit: Visit): string {
  const [hours = 0, minutes = 0] = visit.time.slice(11, 16).split(":").map(Number);
  const time = hours * 60 + minutes;
  return [shortDate(dayOf(visit)), time > 0 && timeText(time)].filter(Boolean).join(" ");
}

/** Where the keyboard is: an auto note goes in there. */
export interface Place {
  key: number;
  column: Column;
  caret: number | null;
}

interface Inputs {
  tab: Tab;
  visits: readonly Visit[];
  changes: Changes;
  lists: Lists;
  canSign: boolean;
  /** Why this row can't be changed. Nothing: it can. */
  whyNot: (visit: Visit) => string | undefined;
  active: number | null;
  onActive: (key: number) => void;
  onPlace: (place: Place) => void;
  onValue: (visit: Visit, name: string, value: string) => void;
  menu: (visit: Visit) => MenuEntries;
}

/** To the same field one row up or down. In a text of several lines only from its first or last line. */
function goOn(event: KeyboardEvent<HTMLElement>) {
  const field = event.currentTarget;
  const isDown = event.key === "ArrowDown" || (event.key === "Enter" && !event.shiftKey);
  if (!isDown && event.key !== "ArrowUp") return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (field instanceof HTMLTextAreaElement && event.key !== "Enter") {
    const { value, selectionStart, selectionEnd } = field;
    if (isDown ? value.indexOf("\n", selectionEnd) >= 0 : value.lastIndexOf("\n", selectionStart - 1) >= 0) return;
  }
  // In a pick list the arrows choose.
  if (field instanceof HTMLSelectElement && event.key !== "Enter") return;
  event.preventDefault();
  const all = [
    ...(field
      .closest("table")
      ?.querySelectorAll<HTMLElement>(`[data-field="${CSS.escape(field.dataset.field ?? "")}"]`) ?? []),
  ];
  all[all.indexOf(field) + (isDown ? 1 : -1)]?.focus();
}

export function VisitTable(props: Inputs) {
  const { tab, visits, changes, lists, canSign, whyNot, active, onActive, onPlace, onValue, menu } = props;
  const box = useRef<HTMLDivElement>(null);
  const last = visits.at(-1)?.key;
  // It opens at its end, where today is, and goes there when a row is added.
  useEffect(() => {
    if (last !== undefined && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [last]);
  // A note that grows pushes its row out of sight otherwise, and what is typed has to be seen.
  useEffect(() => {
    const typing = document.activeElement;
    if (changes.size > 0 && typing && box.current?.contains(typing))
      typing.closest("tr")?.scrollIntoView?.({ block: "nearest" });
  }, [changes]);
  const columns = tab.columns.filter(({ kind }) => kind !== "signature");
  const signature = tab.columns.find(({ kind }) => kind === "signature")?.head ?? "Signature";

  return (
    <div className={styles.scroll} ref={box}>
      <table className={styles.table}>
        <caption className="only-read">{tab.name}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {columns.map((column) => (
              <th key={column.name} scope="col" className={styles.field} style={{ width: `${column.width / 16}rem` }}>
                {column.head}
              </th>
            ))}
            <th scope="col">{canSign ? signature : <span className="only-read">Saved</span>}</th>
            <th scope="col">
              <span className="only-read">More</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => {
            const change = changes.get(visit.key);
            const isOpen = whyNot(visit) === undefined && !change?.isDeleted;
            const when = whenShown(visit);
            const isUnsaved = isChanged(visit, change);
            const isActive = visit.key === active;
            return (
              <tr
                key={visit.key}
                data-active={isActive || undefined}
                data-deleted={change?.isDeleted || undefined}
                aria-current={isActive || undefined}
                onFocusCapture={() => isActive || onActive(visit.key)}
              >
                <th scope="row">
                  <button type="button" className={styles.date} tabIndex={-1} onClick={() => onActive(visit.key)}>
                    {when}
                  </button>
                </th>
                {columns.map((column) => (
                  <Cell
                    key={column.name}
                    column={column}
                    label={`${column.head}, ${when}`}
                    value={
                      column.kind === "provider"
                        ? (lists.provider(visit.ProvNum)?.Abbr ?? "")
                        : textIn(visit, change, column.name)
                    }
                    isOpen={isOpen}
                    isActive={isActive || (active === null && visit.key === last)}
                    onValue={(value) => onValue(visit, column.name, value)}
                    onPlace={(caret) => onPlace({ key: visit.key, column, caret })}
                  />
                ))}
                <td className={styles.state}>
                  {change?.isDeleted ? (
                    <Mark kind="attention">Deleted, not saved</Mark>
                  ) : isUnsaved ? (
                    <Mark kind="attention">{change.strokes.length > 0 ? "Signed, unsaved" : "Unsaved"}</Mark>
                  ) : (
                    visit.isSigned &&
                    canSign && (
                      <Status {...(visit.fits === false && { kind: "danger" })}>{signedWords(visit) ?? ""}</Status>
                    )
                  )}
                </td>
                <td className={styles.more}>
                  <MenuButton icon="more" iconOnly kind="subtle" entries={menu(visit)}>
                    {`More for ${when}`}
                  </MenuButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  column,
  label,
  value,
  isOpen,
  isActive,
  onValue,
  onPlace,
}: {
  column: Column;
  label: string;
  value: string;
  isOpen: boolean;
  /** Only one row is on the way of the Tab key. */
  isActive: boolean;
  onValue: (value: string) => void;
  onPlace: (caret: number | null) => void;
}) {
  if (!isOpen || column.kind === "provider") return <td className={styles.text}>{value}</td>;
  const ties = {
    "aria-label": label,
    "data-field": column.name,
    tabIndex: isActive ? 0 : -1,
    onKeyDown: goOn,
    autoComplete: "off",
  };
  if (column.kind === "pick") {
    const choices = [...new Set(["", value, ...column.choices])];
    return (
      <td>
        <select
          {...ties}
          className={styles.pick}
          value={value}
          onFocus={() => onPlace(null)}
          onChange={(event) => onValue(event.target.value)}
        >
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      </td>
    );
  }
  const note = (event: FocusEvent<HTMLTextAreaElement> | React.SyntheticEvent<HTMLTextAreaElement>) =>
    onPlace(event.currentTarget.selectionStart);
  return (
    <td>
      {/* The same words behind the field make it as high as they need. */}
      <span className={styles.grow} data-words={`${value} `}>
        <NoteCell
          {...ties}
          value={value}
          onFocus={note}
          onSelect={note}
          onChange={(event) => onValue(event.target.value)}
        />
      </span>
    </td>
  );
}

/** With what helps in every note. */
function NoteCell(props: ComponentProps<"textarea">) {
  const field = useRef<HTMLTextAreaElement>(null);
  const Help = use(NoteHelp);
  return (
    <>
      <textarea {...props} ref={field} rows={1} spellCheck={false} />
      {Help && <Help field={field} kind="Procedure" isSilent />}
    </>
  );
}
