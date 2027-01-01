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
import type { DragEvents } from "./useListDrag";

/** A category, or an item by its `keyOf`. */
export type Chosen = { category: number } | { item: string };

export interface SelectorProps {
  categories: readonly Category[];
  opened: ReadonlySet<number>;
  onOpened: (category: number, isOpen: boolean) => void;
  chosen: Chosen | null;
  onChoose: (chosen: Chosen) => void;
  /** Double click or Enter on an item. */
  onOpen: (row: ImageRow) => void;
  /** Right click or the menu key on an item, which is chosen then, and where the menu is to stand. */
  onMenu?: (row: ImageRow, at: Point) => void;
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

/** Categories and what is in them, as in the Windows app. Up and Down choose, Left and Right close and open a category. */
export function Selector({
  categories,
  opened,
  onOpened,
  chosen,
  onChoose,
  onOpen,
  onMenu,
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another choice moves the list, not a category that opens above it
  useEffect(() => {
    if (at >= 0) virtual.scrollToIndex(at);
  }, [key]);

  const choose = (line: Line | undefined) => {
    if (line && line.key !== key) onChoose(line.row ? { item: line.key } : { category: line.category.number });
  };
  const toggle = ({ category }: Line, isOpen = !opened.has(category.number)) => {
    if (category.rows.length > 0 && isOpen !== opened.has(category.number)) onOpened(category.number, isOpen);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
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
    if ((event.target as Element).closest("[data-toggle]")) toggle(line);
    else choose(line);
  };
  const doubleClick = (line: Line, event: MouseEvent) => {
    if (line.row) onOpen(line.row);
    else if (!(event.target as Element).closest("[data-toggle]")) toggle(line);
  };

  const openMenu = (line: Line | undefined, event: MouseEvent, element: Element | null) => {
    if (!onMenu || !line?.row || !element) return;
    event.preventDefault();
    event.stopPropagation();
    choose(line);
    onMenu(line.row, menuPlace(event, element));
  };

  const items = virtual.getVirtualItems();
  return (
    <div
      ref={scroller}
      role="tree"
      tabIndex={0}
      aria-label="Categories and images"
      aria-activedescendant={items.some((item) => item.index === at) ? `${id}-${at}` : undefined}
      className={styles.tree}
      onKeyDown={onKeyDown}
      // The menu key is heard by the list, which has the focus.
      onContextMenu={(event) => {
        if (isByKey(event)) openMenu(lines[at], event, document.getElementById(`${id}-${at}`));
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
              aria-selected={item.index === at}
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
  return (
    <>
      {loadPicture ? (
        <span className={styles.picture}>
          <RowPicture row={row} loadPicture={loadPicture} />
        </span>
      ) : (
        <Icon name={icons[kind] ?? "forms"} />
      )}
      <span className={styles.words}>
        {[shortDate(dayOf(row)), row.Description].filter(Boolean).join(": ") || "No description"}
        <span className="only-read">, {kind}</span>
      </span>
      {row.IsSigned && (
        <>
          <Icon name="edit" />
          <span className="only-read">, signed</span>
        </>
      )}
    </>
  );
}
