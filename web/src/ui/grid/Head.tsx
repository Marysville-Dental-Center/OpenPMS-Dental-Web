// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { MenuEntries } from "../Menu";
import type { Point } from "../popover";
import { type Arrangement, type Column, isShown, moved, narrowest, usualLetters } from "./arrange";
import styles from "./Grid.module.css";

/** Room beside a heading for the arrow, and beside a cell's text. In pixels at the usual text size. */
const headRoom = 30;
const cellRoom = 14;
const step = 10;

export interface HeadMenu {
  label: string;
  at: Point;
  entries: MenuEntries;
}

/**
 * The heads of the columns. A click sorts, a drag moves the column, its right edge makes it wider, a double click there fits it to the
 * longest text. All of it is also in the menu of the head (right click, or the menu key).
 */
export function Head<Row>({
  ref,
  ordered,
  visible,
  rows,
  arrangement,
  onArrange,
  onMenu,
  checks,
  isCompact,
  keepsOrder,
}: {
  ref: Ref<HTMLDivElement>;
  ordered: readonly Column<Row>[];
  visible: readonly Column<Row>[];
  rows: readonly Row[];
  arrangement: Arrangement;
  onArrange: (arrangement: Arrangement) => void;
  /** The grid draws the menu, because nothing but rows may stand in a grid. */
  onMenu: (menu: HeadMenu) => void;
  checks: { isAll: boolean; onAll: (isAll: boolean) => void } | undefined;
  isCompact: boolean;
  keepsOrder: boolean;
}) {
  const line = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(0);
  const [dropBefore, setDropBefore] = useState<string | null | undefined>(undefined);
  const held = useRef<{ id: string; x: number; width: number; kind: "width" | "place"; isMoving: boolean } | null>(
    null,
  );
  const first = checks ? 2 : 1;
  const at = Math.min(focused, visible.length - 1);

  const cells = () => [...(line.current?.querySelectorAll<HTMLElement>("[data-head]") ?? [])];
  /** Pixels on the screen for one pixel of a width as it is kept. */
  const scale = () =>
    (line.current ? Number.parseFloat(getComputedStyle(line.current).fontSize) || usualLetters : usualLetters) /
    usualLetters;
  const widthOf = (id: string) =>
    (cells().find((cell) => cell.dataset.head === id)?.offsetWidth ?? narrowest) / scale();
  const setWidth = (id: string, width: number) =>
    onArrange({ ...arrangement, widths: { ...arrangement.widths, [id]: Math.max(narrowest, Math.round(width)) } });
  const sort = (column: string, isDown: boolean) => onArrange({ ...arrangement, sorting: { column, isDown } });
  const sorting = keepsOrder ? null : arrangement.sorting;
  const turn = (id: string) => !keepsOrder && sort(id, sorting?.column === id && !sorting.isDown);

  const fitWidth = (column: Column<Row>) => {
    const cell = cells().find((one) => one.dataset.head === column.id);
    const pen = document.createElement("canvas").getContext("2d");
    if (!cell || !pen) return;
    const style = getComputedStyle(cell);
    const size = scale();
    pen.font = `600 ${style.fontSize} ${style.fontFamily}`;
    let widest = pen.measureText(column.head).width / size + headRoom;
    const normal = `400 ${style.fontSize} ${style.fontFamily}`;
    pen.font = normal;
    for (const row of rows) {
      const text = column.text(row);
      if (text) widest = Math.max(widest, pen.measureText(text).width / size + cellRoom);
    }
    setWidth(column.id, Math.ceil(widest));
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>, id: string, kind: "width" | "place") => {
    if (event.button !== 0) return;
    event.stopPropagation();
    held.current = { id, x: event.clientX, width: widthOf(id), kind, isMoving: false };
    if (kind === "width") event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const hold = held.current;
    if (!hold) return;
    const by = event.clientX - hold.x;
    if (hold.kind === "width") {
      hold.isMoving = true;
      setWidth(hold.id, hold.width + by / scale());
      return;
    }
    if (!hold.isMoving && Math.abs(by) < 6) return;
    if (!hold.isMoving) {
      hold.isMoving = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const behind = cells().find((cell) => {
      const box = cell.getBoundingClientRect();
      return event.clientX < box.left + box.width / 2;
    });
    setDropBefore(behind?.dataset.head ?? null);
  };
  const onPointerUp = () => {
    const hold = held.current;
    if (hold?.kind === "place" && hold.isMoving && dropBefore !== undefined && dropBefore !== hold.id)
      onArrange({ ...arrangement, order: moved(ordered, hold.id, dropBefore) });
    setDropBefore(undefined);
    // The click that follows a drag must not sort.
    if (!hold?.isMoving) held.current = null;
  };
  const onClick = (id: string) => {
    if (!held.current?.isMoving) turn(id);
    held.current = null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: visible.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(to, visible.length - 1));
    setFocused(next);
    cells()[next]?.querySelector("button")?.focus();
  };
  const onContextMenu = (event: MouseEvent<HTMLElement>, column: Column<Row>) => {
    event.preventDefault();
    event.stopPropagation();
    const box = event.currentTarget.getBoundingClientRect();
    // The menu key says no place, or the middle of the button.
    const isKey = event.button !== 2;
    onMenu({
      label: `Column ${column.head}`,
      at: { x: isKey ? box.left : event.clientX, y: isKey ? box.bottom : event.clientY },
      entries: entriesFor(column),
    });
  };

  const entriesFor = (column: Column<Row>): MenuEntries => {
    const index = visible.indexOf(column);
    const hide = (id: string, isVisible: boolean) =>
      onArrange({ ...arrangement, shown: { ...arrangement.shown, [id]: isVisible } });
    const place = (before: string | null) => onArrange({ ...arrangement, order: moved(ordered, column.id, before) });
    const isSorted = sorting?.column === column.id;
    const hidden = ordered.filter((one) => !isShown(one, arrangement));
    return [
      ...(keepsOrder
        ? []
        : ([
            { text: "Sort up", isChecked: isSorted && !sorting.isDown, onSelect: () => sort(column.id, false) },
            { text: "Sort down", isChecked: isSorted && sorting.isDown, onSelect: () => sort(column.id, true) },
            {
              text: "Don't sort",
              why: sorting ? undefined : "The list isn't sorted.",
              onSelect: () => onArrange({ ...arrangement, sorting: null }),
            },
            "line",
          ] as const)),
      { text: "Fit to the longest text", onSelect: () => fitWidth(column) },
      { text: "Wider", onSelect: () => setWidth(column.id, widthOf(column.id) + step) },
      { text: "Narrower", onSelect: () => setWidth(column.id, widthOf(column.id) - step) },
      "line",
      {
        text: "Move left",
        why: index > 0 ? undefined : "It is the first column.",
        onSelect: () => place(visible[index - 1]?.id ?? null),
      },
      {
        text: "Move right",
        why: index < visible.length - 1 ? undefined : "It is the last column.",
        onSelect: () => place(visible[index + 2]?.id ?? null),
      },
      {
        text: `Hide ${column.head}`,
        why: visible.length > 1 ? undefined : "It is the only column.",
        onSelect: () => hide(column.id, false),
      },
      ...hidden.map((one) => ({ text: `Show ${one.head}`, onSelect: () => hide(one.id, true) })),
      "line",
      {
        text: "Small rows",
        isChecked: isCompact,
        onSelect: () => onArrange({ ...arrangement, isCompact: !isCompact }),
      },
      { text: "All columns as they were", onSelect: () => onArrange(sorting ? { sorting } : {}) },
    ];
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a table can't draw only the rows in view
    <div role="rowgroup" ref={ref} className={styles.head}>
      {/* biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above; the buttons in it have the focus */}
      <div role="row" aria-rowindex={1} ref={line} className={styles.line} onKeyDown={onKeyDown}>
        {checks && (
          // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
          <div role="columnheader" aria-colindex={1} className={styles.check}>
            <input
              type="checkbox"
              aria-label="Select all"
              checked={checks.isAll}
              onChange={(event) => checks.onAll(event.target.checked)}
            />
          </div>
        )}
        {visible.map((column, index) => {
          const isSorted = sorting?.column === column.id;
          return (
            // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
            <div
              key={column.id}
              role="columnheader"
              aria-colindex={index + first}
              aria-sort={isSorted ? (sorting.isDown ? "descending" : "ascending") : undefined}
              data-head={column.id}
              className={[
                styles.title,
                styles[column.align ?? "left"],
                dropBefore === column.id && styles.dropBefore,
                index === 0 && column.isFixed && styles.fixed,
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <button
                type="button"
                tabIndex={index === at ? 0 : -1}
                aria-haspopup="menu"
                onFocus={() => setFocused(index)}
                onPointerDown={(event) => onPointerDown(event, column.id, "place")}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onClick={() => onClick(column.id)}
                onContextMenu={(event) => onContextMenu(event, column)}
              >
                <span>{column.head}</span>
                {isSorted && <Icon name={sorting.isDown ? "sortDown" : "sortUp"} />}
              </button>
              <span
                className={styles.edge}
                aria-hidden="true"
                onPointerDown={(event) => onPointerDown(event, column.id, "width")}
                onPointerMove={onPointerMove}
                onPointerUp={() => {
                  held.current = null;
                }}
                onDoubleClick={() => fitWidth(column)}
              />
            </div>
          );
        })}
        {dropBefore === null && <span className={styles.dropLast} />}
      </div>
    </div>
  );
}
