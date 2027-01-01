// SPDX-License-Identifier: AGPL-3.0-or-later
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { shortDate } from "../../ui/dates";
import { remInPixels, useRowHeight } from "../../ui/grid/useRowHeight";
import { Icon, type IconName } from "../../ui/Icon";
import type { Point } from "../../ui/image-viewer/geometry";
import { type ImageRow, keyOf, kindOf } from "./answers";
import { type Category, dayOf } from "./categories";
import { isByKey, menuPlace } from "./menuPlace";
import { RowPicture } from "./PictureStrip";
import styles from "./Selector.module.css";
import { SharedMark } from "./sharing/marks";
import { categoryAt, type DragEvents } from "./useListDrag";

/** A category, or an item by its `keyOf`. */
export type Chosen = { category: number } | { item: string };

export interface SelectorProps {
  categories: readonly Category[];
  opened: ReadonlySet<number>;
  onOpened: (category: number, isOpen: boolean) => void;
  chosen: Chosen | null;
  onChoose: (chosen: Chosen) => void;
  /** The other items that are chosen with it, by their `keyOf`. */
  others?: ReadonlySet<string>;
  /** Ctrl or Shift and a click, or the keys for it. `inList`: the items of the open categories. Without it one item is chosen at most. */
  onSeveral?: (key: string, how: "add" | "range", inList: readonly string[]) => void;
  /** Each click or tap adds an item or takes it away, as with Ctrl. */
  isAdding?: boolean;
  /** Something is dragged, and would go to this category. */
  over?: number | undefined;
  /** Double click or Enter on an item. */
  onOpen: (row: ImageRow) => void;
  /** Right click or the menu key on an item, which is chosen then, and where the menu is to stand. */
  onMenu?: (row: ImageRow, at: Point) => void;
  /** The same on a category. */
  onCategoryMenu?: (category: Category, at: Point) => void;
  /** An item can be dragged from here. */
  dragOf?: (row: ImageRow) => DragEvents;
  loadPicture: (row: ImageRow, signal: AbortSignal) => Promise<Blob | null>;
}

interface Line {
  key: string;
  category: Category;
  /** Of an item; a category has none. */
  row?: ImageRow;
  position: number;
  size: number;
}

/** The height of a line with a small picture, in rem. */
const WITH_PICTURE = 4.5;

const linesOf = (categories: readonly Category[], opened: ReadonlySet<number>): Line[] =>
  categories.flatMap((category, at) => [
    { key: `category ${category.number}`, category, position: at + 1, size: categories.length },
    ...(opened.has(category.number)
      ? category.rows.map((row, index) => ({
          key: keyOf(row),
          category,
          row,
          position: index + 1,
          size: category.rows.length,
        }))
      : []),
  ]);

const chosenKey = (chosen: Chosen | null) =>
  chosen === null ? null : "item" in chosen ? chosen.item : `category ${chosen.category}`;

const NONE: ReadonlySet<string> = new Set();

/** Categories and what is in them, as in the Windows app. Up and Down choose, Left and Right close and open a category.
 * With Shift the arrow keys choose several, with Ctrl they go along without choosing, and Ctrl and Space adds one. */
export function Selector({
  categories,
  opened,
  onOpened,
  chosen,
  onChoose,
  others = NONE,
  onSeveral,
  isAdding = false,
  over,
  onOpen,
  onMenu,
  onCategoryMenu,
  dragOf,
  loadPicture,
}: SelectorProps) {
  const id = useId();
  const rowHeight = useRowHeight(true);
  const scroller = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => linesOf(categories, opened), [categories, opened]);
  const at = lines.findIndex((line) => line.key === chosenKey(chosen));
  const hasPicture = (line: Line | undefined) => line?.row !== undefined && line.category.hasPictures;
  const heightOf = (line: Line | undefined) => (hasPicture(line) ? WITH_PICTURE * remInPixels() : rowHeight);
  const virtual = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) => heightOf(lines[index]),
    getItemKey: useCallback((index: number) => lines[index]?.key ?? index, [lines]),
    overscan: 8,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the heights are estimated anew when the lines or their size change
  useLayoutEffect(() => virtual.measure(), [rowHeight, lines]);
  const key = lines[at]?.key;
  /** Where the keyboard is, when it has gone along without choosing. */
  const [cursor, setCursor] = useState<{ key: string; from: string | undefined } | null>(null);
  const active = cursor?.from === key ? lines.findIndex((line) => line.key === cursor?.key) : -1;
  const here = active >= 0 ? active : at;
  const isSeveral = onSeveral !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another choice moves the list, not a category that opens above it
  useEffect(() => {
    if (at >= 0) virtual.scrollToIndex(at);
  }, [key]);

  const choose = (line: Line | undefined) => {
    setCursor(null);
    if (line && (line.key !== key || others.size > 0))
      onChoose(line.row ? { item: line.key } : { category: line.category.number });
  };
  const several = (line: Line | undefined, how: "add" | "range") => {
    if (!line?.row) return;
    setCursor(null);
    onSeveral?.(
      line.key,
      how,
      lines.flatMap((one) => (one.row ? one.key : [])),
    );
  };
  const goAlong = (to: number) => {
    const line = lines[to];
    if (!line) return;
    setCursor({ key: line.key, from: key });
    virtual.scrollToIndex(to);
  };
  const itemBeyond = (step: 1 | -1) => {
    let to = here + step;
    while (lines[to] && !lines[to]?.row) to += step;
    return lines[to];
  };
  const toggle = ({ category }: Line, isOpen = !opened.has(category.number)) => {
    if (category.rows.length > 0 && isOpen !== opened.has(category.number)) onOpened(category.number, isOpen);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.metaKey) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
    if (event.ctrlKey || event.shiftKey) {
      if (!isSeveral || (event.ctrlKey && event.shiftKey)) return;
      if (event.ctrlKey && event.key === " ") several(lines[here], "add");
      else if (!step) return;
      else if (event.ctrlKey) goAlong(here + step);
      else several(itemBeyond(step), "range");
      event.preventDefault();
      return;
    }
    const at = here;
    const now = lines[at];
    const isOpen = now !== undefined && opened.has(now.category.number);
    if (event.key === "ArrowDown") choose(lines[Math.min(at + 1, lines.length - 1)]);
    else if (event.key === "ArrowUp") choose(lines[Math.max(at - 1, 0)]);
    else if (event.key === "Home") choose(lines[0]);
    else if (event.key === "End") choose(lines.at(-1));
    else if (event.key === "ArrowRight" && now) {
      if (now.row || isOpen) choose(now.row ? undefined : lines[at + 1]);
      else toggle(now, true);
    } else if (event.key === "ArrowLeft" && now) {
      if (now.row) choose(lines.find((line) => !line.row && line.category === now.category));
      else toggle(now, false);
    } else if (event.key === "Enter" && now) {
      if (now.row) onOpen(now.row);
      else toggle(now);
    } else return;
    event.preventDefault();
  };
  const click = (line: Line, event: MouseEvent) => {
    if ((event.target as Element).closest("[data-toggle]")) return toggle(line);
    const how = event.shiftKey ? "range" : event.ctrlKey || event.metaKey || isAdding ? "add" : null;
    if (how && isSeveral && line.row) several(line, how);
    // While several are chosen by tapping, a category opens and closes, and the choice stays.
    else if (isAdding && !line.row) toggle(line);
    else choose(line);
  };
  const doubleClick = (line: Line, event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || isAdding) return;
    if (line.row) onOpen(line.row);
    else if (!(event.target as Element).closest("[data-toggle]")) toggle(line);
  };

  const openMenu = (line: Line | undefined, event: MouseEvent, element: Element | null) => {
    if (!line || !element || !(line.row ? onMenu : onCategoryMenu)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!line.row) {
      // While several are chosen by tapping, the choice stays.
      if (line.key !== key && !isAdding) choose(line);
      return onCategoryMenu?.(line.category, menuPlace(event, element));
    }
    // On one of several it is the menu of all of them.
    if (line.key !== key && !others.has(line.key)) choose(line);
    onMenu?.(line.row, menuPlace(event, element));
  };

  const items = virtual.getVirtualItems();
  return (
    <div
      ref={scroller}
      role="tree"
      tabIndex={0}
      aria-label="Categories and images"
      aria-activedescendant={items.some((item) => item.index === here) ? `${id}-${here}` : undefined}
      aria-multiselectable={isSeveral || undefined}
      className={styles.tree}
      onKeyDown={onKeyDown}
      // The menu key is heard by the list, which has the focus.
      onContextMenu={(event) => {
        if (isByKey(event)) openMenu(lines[here], event, document.getElementById(`${id}-${here}`));
      }}
    >
      <div role="presentation" className={styles.lines} style={{ height: virtual.getTotalSize() }}>
        {items.map((item) => {
          const line = lines[item.index];
          if (!line) return null;
          const isOpen = opened.has(line.category.number);
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are heard by the list
            // biome-ignore lint/a11y/useFocusableInteractive: the list has the focus and says which one is chosen
            <div
              key={item.key}
              id={`${id}-${item.index}`}
              role="treeitem"
              aria-level={line.row ? 2 : 1}
              aria-setsize={line.size}
              aria-posinset={line.position}
              aria-selected={item.index === at || (line.row !== undefined && others.has(line.key))}
              data-cursor={item.index === active || undefined}
              data-over={!line.row && over === line.category.number}
              {...categoryAt(line.category.number)}
              aria-expanded={line.row || line.category.rows.length === 0 ? undefined : isOpen}
              className={`${styles.line} ${line.row ? styles.item : styles.category}`}
              style={{ height: item.size, transform: `translateY(${item.start}px)` }}
              onClick={(event) => click(line, event)}
              onDoubleClick={(event) => doubleClick(line, event)}
              onContextMenu={(event) => openMenu(line, event, event.currentTarget)}
              {...(line.row && dragOf?.(line.row))}
            >
              {line.row ? (
                <Item row={line.row} {...(hasPicture(line) && { loadPicture })} />
              ) : (
                <>
                  <span className={styles.toggle} data-toggle="">
                    {line.category.rows.length > 0 && <Icon name={isOpen ? "down" : "right"} />}
                  </span>
                  <span className={styles.words}>{line.category.name}</span>
                  <span className={styles.count}>{line.category.rows.length || ""}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const icons: Readonly<Record<string, IconName>> = { Mount: "columns", "X-ray": "imaging", Photo: "imaging" };

function Item({ row, loadPicture }: { row: ImageRow; loadPicture?: SelectorProps["loadPicture"] }) {
  const kind = kindOf(row);
  const words = [shortDate(dayOf(row)), row.Description].filter(Boolean).join(": ") || "No description";
  return (
    <>
      {loadPicture ? (
        <span className={styles.picture}>
          <RowPicture row={row} loadPicture={loadPicture} />
        </span>
      ) : (
        <Icon name={icons[kind] ?? "forms"} />
      )}
      {/* What doesn't fit shows when the mouse rests on it */}
      <span className={styles.words} title={words}>
        {words}
        <span className="only-read">, {kind}</span>
      </span>
      <SharedMark row={row} />
      {row.IsSigned && (
        <>
          <Icon name="edit" />
          <span className="only-read">, signed</span>
        </>
      )}
    </>
  );
}
