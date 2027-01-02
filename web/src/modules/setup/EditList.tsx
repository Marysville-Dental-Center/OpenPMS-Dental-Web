// SPDX-License-Identifier: AGPL-3.0-or-later
// A list of settings that is changed in its place: words are typed in the row, colors and switches count at once, and rows are dragged.
// Who has no mouse moves a row with Alt and the arrow keys at its handle.
import { Fragment, type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from "react";
import type { Blocked } from "../../ui/Button";

import { MenuButton, type MenuEntries } from "../../ui/Menu";
import styles from "./Setup.module.css";

type Cell<Row> =
  /** Something to read, or a part of its own. */
  | { kind: "show"; show: (row: Row) => ReactNode }
  /** A click turns it into a field. Nothing when it is saved, otherwise what is wrong. */
  | {
      kind: "text";
      text: (row: Row) => string;
      mayEdit?: (row: Row) => boolean;
      maxLength?: number;
      onSave: (row: Row, text: string) => Promise<string | null>;
    }
  | {
      kind: "switch";
      isOn: (row: Row) => boolean;
      /** Why it can't be changed. */
      why?: (row: Row) => string | undefined;
      onChange: (row: Row, isOn: boolean) => void;
    };
export type EditColumn<Row> = {
  id: string;
  head: string;
  width?: string;
  /** Isn't there where there is little room; "wide": only where there is much. */
  isExtra?: boolean | "wide";
  /** On a phone it has no column: this stands below the name instead. */
  below?: (row: Row) => string;
} & Cell<Row>;

interface Props<Row> {
  label: string;
  rows: readonly Row[];
  columns: readonly EditColumn<Row>[];
  rowKey: (row: Row) => number;
  /** What the row is called, for those who hear the page. */
  nameOf: (row: Row) => string;
  menu?: (row: Row) => MenuEntries;
  /** Opens the row's panel. Then its name is a button. */
  onOpen?: ((row: Row) => void) | undefined;
  /** The keys in their new order. Without it the rows stay where they are. */
  onOrder?: ((keys: readonly number[]) => void) | undefined;
  /** The row whose panel is open. */
  now?: number | null | undefined;
  isQuiet?: (row: Row) => boolean;
  /** Stands among the others, but isn't opened and keeps its place. */
  isFixed?: (row: Row) => boolean;
  /** What stands over the rows that have it in common. They come together. */
  headOf?: ((row: Row) => string) | undefined;
  /** Which column has the name that opens the row, where a box to tick stands before it. */
  nameAt?: number;
}

/** One key put in another place of its list. */
export function moved(keys: readonly number[], from: number, to: number): readonly number[] {
  const key = keys[from];
  if (key === undefined || from === to || to < 0 || to >= keys.length) return keys;
  const rest = keys.filter((_, at) => at !== from);
  return [...rest.slice(0, to), key, ...rest.slice(to)];
}

export function EditList<Row>({
  label,
  rows,
  columns,
  rowKey,
  nameOf: given,
  menu,
  onOpen,
  onOrder,
  now,
  isQuiet,
  isFixed,
  headOf,
  nameAt = 0,
}: Props<Row>) {
  // Old rows can have an empty name, and a button must say what it is for all the same.
  const nameOf = (row: Row) => given(row).trim() || "a row without a name";
  const body = useRef<HTMLTableSectionElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const keys = rows.map(rowKey);
  const order = (from: number, to: number) => {
    const next = moved(keys, from, to);
    if (next !== keys) onOrder?.(next);
  };
  const over = (y: number): number => {
    const all = [...(body.current?.rows ?? [])];
    const at = all.findIndex((one) => y < one.getBoundingClientRect().bottom);
    return at < 0 ? all.length - 1 : at;
  };
  const grip = (at: number) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ from: at, to: at });
    },
    onPointerMove: (event: PointerEvent) => drag && setDrag({ ...drag, to: over(event.clientY) }),
    onPointerUp: () => {
      if (drag) order(drag.from, drag.to);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent) => {
      if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      order(at, at + (event.key === "ArrowUp" ? -1 : 1));
    },
  });
  const extra = (column: EditColumn<Row>) =>
    column.isExtra === "wide" ? styles.wide : column.isExtra ? styles.extra : column.below && styles.hasBelow;
  /** Hidden from everybody where the columns are there. */
  const belowName = (row: Row) => {
    const lines = columns.flatMap(({ id, below }) => (below?.(row) ? [{ id, text: below(row) }] : []));
    return lines.map(({ id, text }) => (
      <span key={id} className={styles.below}>
        {text}
      </span>
    ));
  };
  const shownIn = (row: Row, shown: ReactNode) =>
    (typeof shown === "string" ? shown : given(row)).trim() ? shown : <span className={styles.empty}>No name</span>;
  return (
    <table className={styles.list} aria-label={label}>
      <thead>
        <tr>
          {onOrder && (
            <th className={styles.grip}>
              <span className="only-read">Order</span>
            </th>
          )}
          {columns.map((column) => (
            <th
              key={column.id}
              scope="col"
              className={extra(column)}
              style={column.width ? { width: column.width } : undefined}
            >
              {column.head}
            </th>
          ))}
          {menu && (
            <th className={styles.menu}>
              <span className="only-read">More</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody ref={body}>
        {rows.map((row, at) => {
          const key = rowKey(row);
          const isTarget = drag && drag.from !== drag.to && drag.to === at;
          const before = rows[at - 1];
          const head = headOf?.(row);
          const isFirst = head !== undefined && (!before || headOf?.(before) !== head);
          return (
            <Fragment key={key}>
              {isFirst && (
                <tr className={styles.head}>
                  <th scope="colgroup" colSpan={columns.length + (menu ? 1 : 0)}>
                    {head}
                  </th>
                </tr>
              )}
              <tr
                className={[
                  now === key && styles.now,
                  isQuiet?.(row) && styles.hidden,
                  drag?.from === at && styles.dragged,
                  isTarget && (drag.to > drag.from ? styles.after : styles.before),
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {onOrder && (
                  <td className={styles.grip}>
                    {!isFixed?.(row) && (
                      <button
                        type="button"
                        className={styles.handle}
                        aria-label={`Move ${nameOf(row)}: Alt and the arrow keys, or drag`}
                        {...grip(at)}
                      >
                        <span aria-hidden="true">⠿</span>
                      </button>
                    )}
                  </td>
                )}
                {columns.map((column, place) => (
                  <td key={column.id} className={extra(column)}>
                    {column.kind === "text" ? (
                      <TextCell
                        column={column}
                        row={row}
                        name={`${column.head} of ${nameOf(row)}`}
                        isFirst={place === nameAt}
                      />
                    ) : column.kind === "switch" ? (
                      <SwitchCell
                        name={`${column.head}: ${nameOf(row)}`}
                        isOn={column.isOn(row)}
                        why={column.why?.(row)}
                        onChange={(isOn) => column.onChange(row, isOn)}
                      />
                    ) : place === nameAt && onOpen && !isFixed?.(row) ? (
                      <>
                        <button type="button" className={styles.name} onClick={() => onOpen(row)}>
                          {shownIn(row, column.show(row))}
                        </button>
                        {belowName(row)}
                      </>
                    ) : (
                      column.show(row)
                    )}
                  </td>
                ))}
                {menu && (
                  <td className={styles.menu}>
                    <MenuButton icon="more" iconOnly iconAfter={undefined} kind="subtle" entries={menu(row)}>
                      {`What can be done with ${nameOf(row)}`}
                    </MenuButton>
                  </td>
                )}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function TextCell<Row>({
  column,
  row,
  name,
  isFirst,
}: {
  column: Extract<EditColumn<Row>, { kind: "text" }>;
  row: Row;
  name: string;
  isFirst: boolean;
}) {
  const own = column.text(row);
  const [text, setText] = useState<string | null>(null);
  /** The row as it was when one began to type: a colleague may save another word meanwhile. */
  const [began, setBegan] = useState({ row, own });
  const [fault, setFault] = useState<string | null>(null);
  const isSaving = useRef(false);
  const look = isFirst ? styles.name : styles.word;
  if (column.mayEdit?.(row) === false) return <span className={look}>{own}</span>;
  if (text === null)
    return (
      <button
        type="button"
        className={look}
        aria-label={`${name}: ${own || "empty"}. Change it`}
        onClick={() => {
          setText(own);
          setBegan({ row, own });
        }}
      >
        {own || <span className={styles.empty}>—</span>}
      </button>
    );
  const end = async () => {
    if (isSaving.current) return;
    if (text === began.own) return setText(null);
    isSaving.current = true;
    const wrong = await column.onSave(began.row, text);
    isSaving.current = false;
    setFault(wrong);
    if (!wrong) setText(null);
  };
  return (
    <span className={styles.typing}>
      <input
        // One has just pressed it to write there.
        ref={(field) => {
          if (field && document.activeElement?.closest("td") !== field.closest("td")) field.focus();
        }}
        aria-label={name}
        aria-invalid={fault ? true : undefined}
        value={text}
        maxLength={column.maxLength ?? 255}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setText(event.target.value);
          setFault(null);
        }}
        onBlur={() => void end()}
        onKeyDown={(event) => {
          if (event.key === "Enter") void end();
          else if (event.key === "Escape") {
            event.stopPropagation();
            setText(null);
            setFault(null);
          }
        }}
      />
      {fault && (
        <span role="alert" className={styles.fault}>
          {fault}
        </span>
      )}
    </span>
  );
}

/** As the switch of a page, without words of its own: the head of the column has them. */
export function SwitchCell({
  name,
  isOn,
  why,
  onChange,
}: {
  name: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
} & Pick<Blocked, "why">) {
  return (
    <input
      type="checkbox"
      role="switch"
      className={styles.switch}
      aria-label={name}
      aria-checked={isOn}
      aria-disabled={why ? true : undefined}
      title={why}
      checked={isOn}
      onChange={(event) => !why && onChange(event.target.checked)}
    />
  );
}

/** A practice's color in a row, which opens the browser's own choice. */
export function ColorCell({
  name,
  color,
  onChange,
}: {
  name: string;
  color: string;
  onChange: (color: string) => void;
}) {
  const [now, setNow] = useState(color);
  const [given, setGiven] = useState(color);
  if (color !== given) {
    setGiven(color);
    setNow(color);
  }
  return (
    <input
      type="color"
      className={styles.color}
      aria-label={name}
      value={now}
      // With each step of the choice; it is saved when one leaves it.
      onChange={(event) => setNow(event.target.value)}
      onBlur={() => now !== color && onChange(now)}
    />
  );
}
