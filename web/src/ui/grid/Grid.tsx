// SPDX-License-Identifier: AGPL-3.0-or-later
import { measureElement, useVirtualizer } from "@tanstack/react-virtual";
import {
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  memo,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { mix, selectedColor, textOn, token } from "../colors";
import { Hint } from "../Hint";
import { Icon } from "../Icon";
import { MarkedBar } from "../MarkedBar";
import { Menu, type MenuEntries } from "../Menu";
import type { Point } from "../popover";
import {
  type Arrangement,
  asTable,
  type Column,
  inOrder,
  isShown,
  type Look,
  layOut,
  type Shown,
  sorted,
  usualLetters,
} from "./arrange";
import styles from "./Grid.module.css";
import { Head, type HeadMenu } from "./Head";
import {
  type Chosen,
  choose,
  drag,
  type How,
  type Key,
  type Keys,
  recordNear,
  recordsOf,
  type SelectionMode,
} from "./select";
import { usePlace } from "./usePlace";
import { useRowHeight, useTouch } from "./useRowHeight";
import { fitted } from "./widths";

export interface RowLook extends Look {
  /** A darker line below, where a group of rows ends. */
  isLast?: boolean | undefined;
  /** #rrggbb: a color of the practice as a strip at the row's left edge, where it says whose or what kind and isn't to fill the row. */
  strip?: string | undefined;
}

/** What a page may ask of a grid that stands: `const list = useRef<GridHandle>(null)`, `handle={list}`. */
export interface GridHandle {
  /** Brings a row into view. Nothing happens when it isn't in the list. */
  scrollTo: (key: Key) => void;
  toEnd: () => void;
  focus: () => void;
  /** What stands in the list now, for paper. */
  shown: () => Shown;
}

export interface GridProps<Row> {
  /** What the list is, for those who hear the page. */
  label: string;
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  /** The number of the record. */
  rowKey: (row: Row) => Key;
  selection?: SelectionMode;
  /** When the page needs to know the selected rows. Otherwise the grid keeps them itself. */
  selected?: ReadonlySet<Key>;
  /** `withControl`: Ctrl was held, or a box was ticked. Where two lists share one selection, the other one is then left as it is. */
  onSelect?: (selected: ReadonlySet<Key>, by: { withControl: boolean }) => void;
  /** A double click, or Enter. */
  onOpen?: (row: Row) => void;
  /** For a right click or the menu key: what can be done with these rows. Copying is always there. */
  menu?: (rows: readonly Row[]) => MenuEntries;
  rowLook?: (row: Row) => RowLook | undefined;
  /**
   * Rows that are no records: a subtotal below its group, a total at the end. They can't be selected, opened or ticked, and sorting leaves
   * them where they are: it sorts within a group. `rowKey` must give them a key too.
   */
  isSum?: (row: Row) => boolean;
  /** Rows that are the heading of a group: this text over the whole width. They are no records either, and need a key too. */
  heading?: (row: Row) => string | undefined;
  /** Text below the row, over its whole width. */
  note?: (row: Row) => string | undefined;
  /** The note begins below this column, and not at the left. */
  noteFrom?: string;
  /** The note has the color of all text, also in a row that has one of its own. */
  isNotePlain?: boolean;
  /**
   * For rows that open: what stands below the row once it is open, or nothing where a row has no more to show. An arrow in the first
   * column opens it, and the right and left arrow keys. Which ones are open lasts as long as the page.
   */
  details?: (row: Row) => (() => ReactNode) | undefined;
  /** The order says something, as in a ledger with its balance: the heads don't sort. */
  keepsOrder?: boolean;
  /** Opens scrolled to its end, and stays there when rows come below while somebody is there. */
  startsAtEnd?: boolean;
  handle?: Ref<GridHandle>;
  /** What a person changed, when the app keeps it. Otherwise it lasts as long as the page. */
  arrangement?: Arrangement;
  /** The rows come sorted as the arrangement says: the API sorts when it gives only a part of them. */
  isSortedOutside?: boolean;
  onArrange?: (arrangement: Arrangement) => void;
  /** Boxes to tick before each row. By themselves where one has no Ctrl key: on a tablet. */
  hasChecks?: boolean;
  /** Buttons for the marked rows, in a bar at the foot as soon as there is more than one. */
  actions?: (rows: readonly Row[]) => ReactNode;
  /** Begins with small rows: for long lists. Each person can change it at the head of any column. */
  startsCompact?: boolean;
  /** Shown when there are no rows. */
  empty?: ReactNode;
}

const nobody: ReadonlySet<Key> = new Set();
const checkWidth = 36;
const beforeWidth = `${checkWidth / usualLetters}em`;

/**
 * Each row is drawn and measured by its key. Two with one key would share a height, and rows of an earlier list would stay on the page beside the
 * new ones. So a second one gets a key of its own here, and whoever writes the page is told.
 */
function unlike(keys: readonly Key[], label: string): readonly Key[] {
  const seen = new Map<Key, number>();
  const result = keys.map((key) => {
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count === 0 ? key : `${key} again ${count}`;
  });
  if (import.meta.env.DEV && seen.size < keys.length) console.error(`The list "${label}" has rows with the same key.`);
  return result;
}

/** At the left where nothing else is said. */
const sideOf = <Row,>({ align }: Column<Row>) => (align && align !== "left" ? styles[align] : "");

/**
 * The one grid for all lists. Only the rows in view are drawn, so thousands are no matter. It selects, sorts, copies and colors as the
 * grids of the Windows app do.
 */
export function Grid<Row>(props: GridProps<Row>) {
  const {
    label,
    rows,
    columns,
    rowKey,
    selection = "one",
    onSelect,
    onOpen,
    menu,
    rowLook,
    note,
    details,
    heading,
    actions,
    empty,
  } = props;
  const { isSum: isGivenSum } = props;
  const isSum = useMemo(
    () => (heading ? (row: Row) => heading(row) !== undefined || (isGivenSum?.(row) ?? false) : isGivenSum),
    [heading, isGivenSum],
  );
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const isTouch = useTouch();
  const hasChecks = selection === "many" && (props.hasChecks ?? isTouch);

  const [ownArrangement, setOwnArrangement] = useState<Arrangement>({});
  const arrangement = props.arrangement ?? ownArrangement;
  const isCompact = arrangement.isCompact ?? props.startsCompact ?? false;
  const rowHeight = useRowHeight(isCompact);
  const arrange = (next: Arrangement) => {
    setOwnArrangement(next);
    props.onArrange?.(next);
  };

  const ordered = useMemo(() => inOrder(columns, arrangement), [columns, arrangement]);
  const visible = useMemo(() => ordered.filter((column) => isShown(column, arrangement)), [ordered, arrangement]);
  const sorting = props.isSortedOutside || props.keepsOrder ? null : arrangement.sorting;
  const inTurn = useMemo(() => sorted(rows, columns, sorting, isSum), [rows, columns, sorting, isSum]);
  const keys = useMemo<Keys>(() => inTurn.map((row) => (isSum?.(row) ? null : rowKey(row))), [inTurn, rowKey, isSum]);
  const drawnKeys = useMemo(() => unlike(inTurn.map(rowKey), label), [inTurn, rowKey, label]);

  const [chosen, setChosen] = useState<Chosen>({ selected: props.selected ?? nobody, active: null, anchor: null });
  const now: Chosen = { ...chosen, selected: props.selected ?? chosen.selected };
  // Where the active row was last: when a colleague deletes it, the next one takes its place.
  const lastActive = useRef(0);
  let active = now.active === null ? -1 : keys.indexOf(now.active);
  if (active < 0 && now.active !== null) active = recordNear(keys, Math.min(lastActive.current, keys.length - 1), 1);
  if (active >= 0) lastActive.current = active;

  const [menuAt, setMenuAt] = useState<(Point & { index: number; column: Column<Row> | undefined }) | null>(null);
  const [hint, setHint] = useState<{ cell: HTMLElement; text: string; isAsked: boolean } | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(resting.current), []);
  useEffect(() => () => clearTimeout(resting.current), []);

  const [headMenu, setHeadMenu] = useState<HeadMenu | null>(null);

  // Rows have one height, unless text goes on in a next line. Then each is measured when it comes into view.
  const isVaried = Boolean(note) || Boolean(details) || visible.some((column) => column.isWrapped);
  const [edges, setEdges] = useState({ head: rowHeight, foot: 0 });
  useLayoutEffect(() => {
    const next = { head: head.current?.offsetHeight ?? 0, foot: foot.current?.offsetHeight ?? 0 };
    setEdges((before) => (before.head === next.head && before.foot === next.foot ? before : next));
  });
  const virtual = useVirtualizer({
    count: inTurn.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    getItemKey: useCallback((index: number) => drawnKeys[index] ?? index, [drawnKeys]),
    // Rounded up: half a pixel less, and the next row lies on this one's line.
    measureElement: (element, entry, all) => {
      const box = entry?.borderBoxSize?.[0];
      return box ? Math.ceil(box.blockSize - 0.01) : measureElement(element, entry, all);
    },
    overscan: 8,
    scrollMargin: edges.head,
    scrollPaddingStart: edges.head,
    scrollPaddingEnd: edges.foot,
  });
  // Rows that are no longer measured would keep the heights that they had when they were.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the heights are estimated anew when the density changes
  useLayoutEffect(() => virtual.measure(), [rowHeight, isVaried]);

  const [opened, setOpened] = useState<ReadonlySet<Key>>(nobody);
  const canOpen = (index: number) => {
    const row = inTurn[index];
    return row !== undefined && keys[index] !== null && details?.(row) !== undefined;
  };
  const setOpen = (index: number, isOpen: boolean) => {
    const key = keys[index];
    if (key === undefined || key === null || !canOpen(index)) return;
    setOpened((before) => {
      const next = new Set(before);
      if (isOpen) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  const { onScroll } = usePlace(scroller, virtual, inTurn, rowKey, sorting, edges.head, props.startsAtEnd ?? false);
  useImperativeHandle(
    props.handle,
    () => ({
      scrollTo: (key) => {
        const index = inTurn.findIndex((row) => rowKey(row) === key);
        if (index >= 0) virtual.scrollToIndex(index);
      },
      toEnd: () => inTurn.length > 0 && virtual.scrollToIndex(inTurn.length - 1, { align: "end" }),
      focus: () => scroller.current?.focus(),
      shown: () => {
        // A column without words is a place for buttons.
        const told = visible.filter((column) => inTurn.some((row) => column.text(row)));
        return {
          heads: told.map(({ id, head, align }) => ({ id, head, isRight: align === "right" })),
          rows: inTurn.map((row) => ({
            key: rowKey(row),
            cells: told.map((column) => column.text(row)),
            heading: heading?.(row),
            note: note?.(row),
            isSum: isSum?.(row) ?? false,
          })),
        };
      },
    }),
    [inTurn, rowKey, virtual, visible, heading, note, isSum],
  );

  const take = (next: Chosen, withControl = false) => {
    setChosen(next);
    if (next.selected !== now.selected) onSelect?.(next.selected, { withControl });
  };
  const go = (to: number, how: How) => {
    if (keys.length === 0) return;
    const at = recordNear(keys, Math.max(0, Math.min(to, keys.length - 1)), to < active ? -1 : 1);
    if (at < 0) return;
    take(choose(now, keys, at, how, selection), how === "toggle");
    virtual.scrollToIndex(at);
  };
  const rowsSelected = () => inTurn.filter((_, at) => now.selected.has(keys[at] ?? ""));

  // ---- Mouse and touch -------------------------------------------------------------------------------------------------------------

  const rowAt = (target: EventTarget): number =>
    Number((target as Element).closest<HTMLElement>("[data-row]")?.dataset.row ?? -1);
  const isCheck = (target: EventTarget) => (target as Element).closest("[data-check]") !== null;
  const isControl = (event: MouseEvent | PointerEvent | KeyboardEvent) => event.ctrlKey || event.metaKey;
  // The mouse is down. What a move does then changes with each drawing, so the listener asks here.
  const onDrag = useRef((_: globalThis.PointerEvent) => {});
  const press = useRef<{
    from: number;
    before: ReadonlySet<Key>;
    isControl: boolean;
    isDrag?: boolean;
    x: number;
    y: number;
  } | null>(null);

  /** The buttons of a row, and what stands below an open one, aren't the row: a click there is their own. */
  const isMore = (target: EventTarget) =>
    (target as Element).closest("[data-more], [data-opens], [data-details]") !== null;

  const onPointerDown = (event: PointerEvent) => {
    // A finger may be about to scroll. It selects when it is lifted, by the click.
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const at = rowAt(event.target);
    if (at < 0 || keys[at] === null || isMore(event.target)) return;
    const withControl = isControl(event) || isCheck(event.target);
    if (selection === "many") {
      press.current = {
        from: at,
        before: now.selected,
        isControl: withControl,
        x: event.clientX,
        y: event.clientY,
      };
      // On the window, because a drag may leave the list, and ends wherever the button is released.
      const ending = new AbortController();
      const { signal } = ending;
      window.addEventListener("pointermove", (move) => onDrag.current(move), { signal });
      for (const end of ["pointerup", "pointercancel", "blur"])
        window.addEventListener(end, () => ending.abort(), { signal });
    }
    take(choose(now, keys, at, withControl ? "toggle" : event.shiftKey ? "range" : "only", selection), withControl);
  };
  onDrag.current = (event) => {
    const pressed = press.current;
    const box = scroller.current?.getBoundingClientRect();
    if (!pressed || !box) return;
    // A hand isn't quite still, and the rows may move while the button is down: that is no drag yet.
    const isStill = Math.abs(event.clientX - pressed.x) < 5 && Math.abs(event.clientY - pressed.y) < 5;
    if (isStill && !pressed.isDrag) return;
    pressed.isDrag = true;
    const top = box.top + edges.head;
    const bottom = box.bottom - edges.foot;
    const y = Math.max(top + 1, Math.min(event.clientY, bottom - 1));
    let at = virtual.getVirtualItemForOffset(y - box.top + (scroller.current?.scrollTop ?? 0))?.index;
    if (at === undefined) return;
    // Beyond the end of the list: it goes on with each move of the mouse, faster the further away.
    if (event.clientY !== y) at += Math.trunc((event.clientY - y) / 8) + Math.sign(event.clientY - y);
    at = Math.max(0, Math.min(at, keys.length - 1));
    // Over a subtotal it stays at the last record before it.
    at = recordNear(keys, at, at < pressed.from ? 1 : -1);
    if (keys[at] === now.active) return;
    take(drag(pressed.before, keys, pressed.from, at, pressed.isControl), pressed.isControl);
    virtual.scrollToIndex(at);
  };
  const onClick = (event: MouseEvent) => {
    const more = (event.target as Element).closest("[data-more]")?.getBoundingClientRect();
    if (more) {
      openMenu(rowAt(event.target), { x: more.left, y: more.bottom + 2 }, visible[0]);
      return;
    }
    if ((event.target as Element).closest("[data-opens]")) {
      const at = rowAt(event.target);
      setOpen(at, !opened.has(keys[at] ?? ""));
      return;
    }
    if ((event.target as Element).closest("[data-details]")) return;
    if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "mouse") return;
    const cell = (event.target as Element).closest<HTMLElement>("[data-hint]");
    if (cell && cell !== hint?.cell) show(cell, true);
    else setHint(null);
    const at = rowAt(event.target);
    const isTick = isCheck(event.target);
    if (at >= 0 && event.detail > 0) take(choose(now, keys, at, isTick ? "toggle" : "only", selection), isTick);
  };
  const onDoubleClick = (event: MouseEvent) => {
    const row = inTurn[rowAt(event.target)];
    if (row && !isSum?.(row) && !isCheck(event.target) && !isMore(event.target)) onOpen?.(row);
  };

  const show = (cell: HTMLElement, isAsked: boolean) => {
    clearTimeout(resting.current);
    const row = inTurn[rowAt(cell)];
    const text = row && visible.find((column) => column.id === cell.dataset.column)?.hint?.(row);
    setHint(text ? { cell, text, isAsked } : null);
  };
  /** After a moment, so that nothing flickers on the mouse's way, and so that it reaches the hint to read on. */
  const later = (run: () => void) => {
    clearTimeout(resting.current);
    resting.current = setTimeout(run, 400);
  };
  const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || event.buttons !== 0) return;
    const cell = (event.target as Element).closest<HTMLElement>("[data-hint]");
    if (cell && cell === hint?.cell) clearTimeout(resting.current);
    else if (cell) later(() => cell.isConnected && show(cell, false));
    else if (hint && !hint.isAsked) later(() => setHint(null));
    else clearTimeout(resting.current);
  };
  const onPointerLeave = () => {
    if (hint && !hint.isAsked) later(() => setHint(null));
    else clearTimeout(resting.current);
  };
  const openMenu = (index: number, at: Point, column: Column<Row> | undefined) => {
    const key = keys[index];
    // A right click on a selected row keeps all that is selected. On another one it selects that.
    if (key !== undefined && key !== null && !now.selected.has(key)) take(choose(now, keys, index, "only", selection));
    setMenuAt({ ...at, index, column });
  };
  const onContextMenu = (event: MouseEvent) => {
    if ((event.target as Element).closest("[data-details]")) return;
    const at = rowAt(event.target);
    if (at >= 0) {
      const cell = (event.target as Element).closest<HTMLElement>("[data-column]")?.dataset.column;
      openMenu(
        at,
        { x: event.clientX, y: event.clientY },
        visible.find((column) => column.id === cell),
      );
    } else if (event.target === scroller.current && active >= 0) {
      // The menu key
      const box = document.getElementById(`${id}-${active}`)?.getBoundingClientRect();
      if (!box) return;
      setMenuAt({ x: box.left + 24, y: box.bottom, index: active, column: visible[0] });
    } else return;
    event.preventDefault();
  };

  /** What the mouse shows by resting, for those who use the keys. */
  const hinting = (index: number): MenuEntries => {
    const row = inTurn[index];
    const withHint = row ? visible.filter((column) => column.hint?.(row)) : [];
    return withHint.map((column) => ({
      text: `More about ${column.head}`,
      onSelect: () => {
        const cells = document.getElementById(`${id}-${index}`)?.querySelectorAll<HTMLElement>("[data-hint]") ?? [];
        const cell = [...cells].find((one) => one.dataset.column === column.id);
        if (cell) show(cell, true);
      },
    }));
  };

  // ---- Keys -----------------------------------------------------------------------------------------------------------------------

  const typed = useRef({ text: "", at: 0 });
  const find = (letter: string, time: number): number => {
    const before = time - typed.current.at > 1000 ? "" : typed.current.text;
    const text = before + letter.toLowerCase();
    typed.current = { text, at: time };
    const by = visible.find((column) => column.id === arrangement.sorting?.column) ?? visible[0];
    if (!by) return -1;
    // The first letter goes on to the next row with it; further letters stay if the row still fits.
    const start = before ? Math.max(active, 0) : active + 1;
    for (let step = 0; step < inTurn.length; step++) {
      const at = (start + step) % inTurn.length;
      const row = inTurn[at];
      if (row && keys[at] !== null && by.text(row).toLowerCase().startsWith(text)) return at;
    }
    return -1;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== scroller.current || event.altKey) return;
    const page = Math.max(1, Math.floor((scroller.current.clientHeight - edges.head - edges.foot) / rowHeight) - 1);
    const to: Record<string, number> = {
      ArrowUp: active < 0 ? 0 : active - 1,
      ArrowDown: active + 1,
      PageUp: active - page,
      PageDown: active + page,
      Home: 0,
      End: keys.length - 1,
    };
    const next = to[event.key];
    if (next !== undefined) go(next, isControl(event) ? "move" : event.shiftKey ? "range" : "only");
    else if (event.key === "Enter" && onOpen && !isControl(event)) {
      const row = inTurn[active];
      if (row) onOpen(row);
    } else if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && canOpen(active)) {
      setOpen(active, event.key === "ArrowRight");
    } else if (event.key === " " && !(typed.current.text && event.timeStamp - typed.current.at < 1000)) {
      if (active >= 0) go(active, selection === "many" ? "toggle" : "only");
    } else if (isControl(event)) {
      if (event.key.toLowerCase() !== "a" || selection !== "many") return;
      take({ ...now, selected: new Set(recordsOf(keys)) });
    } else if (event.key.length === 1) {
      const at = find(event.key, event.timeStamp);
      if (at >= 0) go(at, "only");
    } else return;
    event.preventDefault();
  };
  const onCopy = (event: ClipboardEvent) => {
    const chosenRows = rowsSelected();
    if (event.target !== scroller.current || chosenRows.length === 0) return;
    event.clipboardData.setData("text/plain", asTable(chosenRows, visible));
    event.preventDefault();
  };

  // ---- Drawing --------------------------------------------------------------------------------------------------------------------

  // No amount is cut off.
  const roomy = useMemo(
    () => fitted(visible, heading ? inTurn.filter((row) => heading(row) === undefined) : inTurn),
    [visible, inTurn, heading],
  );
  const { columns: widths, least } = layOut(roomy, arrangement, hasChecks ? checkWidth : 0);
  const hasFoot = visible.some((column) => column.total !== undefined);
  const items = virtual.getVirtualItems();
  const records = recordsOf(keys).length;
  const menuRow = menuAt ? inTurn[menuAt.index] : undefined;
  const list = (
    <div className={`${styles.frame} ${isCompact ? styles.compact : ""}`}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: it has a role, one of two */}
      <div
        ref={scroller}
        role={details ? "treegrid" : "grid"}
        tabIndex={0}
        aria-label={label}
        aria-rowcount={inTurn.length + 1 + (hasFoot ? 1 : 0)}
        aria-colcount={visible.length + (hasChecks ? 1 : 0)}
        aria-multiselectable={selection === "many" || undefined}
        aria-activedescendant={items.some((item) => item.index === active) ? `${id}-${active}` : undefined}
        className={`${styles.grid} ${menu ? styles.withMore : ""}`}
        style={{ "--columns": widths, "--least": least, "--before": hasChecks ? beforeWidth : "0px" } as CSSProperties}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        onPointerOver={onPointerOver}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
        onCopy={onCopy}
        onScroll={onScroll}
      >
        <Head
          ref={head}
          ordered={ordered}
          visible={visible}
          rows={inTurn}
          arrangement={arrangement}
          onArrange={arrange}
          onMenu={setHeadMenu}
          isCompact={isCompact}
          keepsOrder={props.keepsOrder ?? false}
          checks={
            hasChecks
              ? {
                  isAll: records > 0 && now.selected.size >= records,
                  onAll: (isAll) => take({ ...now, selected: isAll ? new Set(recordsOf(keys)) : nobody }),
                }
              : undefined
          }
        />
        {/* biome-ignore lint/a11y/useSemanticElements: as above */}
        <div role="rowgroup" className={styles.body} style={{ height: virtual.getTotalSize() }}>
          {items.map((item) => {
            const row = inTurn[item.index];
            return (
              row && (
                <GridRow
                  key={item.key}
                  id={`${id}-${item.index}`}
                  row={row}
                  index={item.index}
                  top={item.start - edges.head}
                  height={isVaried ? undefined : rowHeight}
                  measure={isVaried ? virtual.measureElement : undefined}
                  columns={visible}
                  look={rowLook}
                  note={note}
                  noteAt={Math.max(
                    0,
                    visible.findIndex((column) => column.id === props.noteFrom),
                  )}
                  isNotePlain={props.isNotePlain ?? false}
                  details={details}
                  heading={heading}
                  isOpen={opened.has(keys[item.index] ?? "")}
                  hasCheck={hasChecks}
                  isSelected={now.selected.has(keys[item.index] ?? "")}
                  isSum={keys[item.index] === null}
                  canSelect={selection !== "none"}
                  isActive={item.index === active}
                  hasMore={menu !== undefined && keys[item.index] !== null}
                />
              )
            );
          })}
        </div>
        {hasFoot && (
          // biome-ignore lint/a11y/useSemanticElements: as above
          <div role="rowgroup" ref={foot} className={styles.foot}>
            {/* biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above; the grid has the focus for its rows */}
            <div role="row" aria-rowindex={inTurn.length + 2} className={styles.line}>
              {hasChecks && <span />}
              {visible.map((column, index) => (
                // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
                <div
                  key={column.id}
                  role="gridcell"
                  aria-colindex={index + (hasChecks ? 2 : 1)}
                  className={`${styles.cell} ${sideOf(column)}`}
                >
                  {column.total}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {inTurn.length === 0 && <div className={styles.empty}>{empty ?? "Nothing here."}</div>}
      {headMenu && <Menu {...headMenu} onClose={() => setHeadMenu(null)} />}
      {menuAt && (
        <Menu
          label={label}
          at={menuAt}
          onClose={() => setMenuAt(null)}
          entries={[
            // On a subtotal there is nothing to do but to copy.
            ...withLine((keys[menuAt.index] !== null && menu?.(rowsSelected())) || []),
            ...withLine(hinting(menuAt.index)),
            ...copying(menuAt.column, menuRow, rowsSelected(), visible),
          ]}
        />
      )}
      {hint && (
        <Hint
          key={`${hint.cell.dataset.column} ${hint.text}`}
          at={{ current: hint.cell }}
          isAsked={hint.isAsked}
          onEnter={() => clearTimeout(resting.current)}
          onLeave={onPointerLeave}
          onClose={() => setHint(null)}
        >
          {hint.text}
        </Hint>
      )}
    </div>
  );
  const marked = actions && now.selected.size > 1 ? rowsSelected() : [];
  return marked.length > 1 ? (
    <>
      {list}
      <MarkedBar count={marked.length} onClear={() => take({ ...now, selected: nobody })}>
        {actions?.(marked)}
      </MarkedBar>
    </>
  ) : (
    list
  );
}

const withLine = (entries: MenuEntries): MenuEntries => (entries.length > 0 ? [...entries, "line"] : entries);

/** The last two entries of each row's menu, as in the Windows app. */
function copying<Row>(
  column: Column<Row> | undefined,
  row: Row | undefined,
  rows: readonly Row[],
  visible: readonly Column<Row>[],
): MenuEntries {
  const text = row && column?.text(row);
  const write = (what: string) => void navigator.clipboard?.writeText(what);
  return [
    { text: "Copy Cell Text", why: text ? undefined : "The cell is empty.", onSelect: () => write(text ?? "") },
    {
      text: "Copy Rows",
      keys: "Ctrl+C",
      why: rows.length > 0 ? undefined : "No row is selected.",
      onSelect: () => write(asTable(rows, visible)),
    },
  ];
}

interface RowProps<Row> {
  id: string;
  row: Row;
  index: number;
  top: number;
  height: number | undefined;
  measure: ((element: Element | null) => void) | undefined;
  columns: readonly Column<Row>[];
  look: ((row: Row) => RowLook | undefined) | undefined;
  note: ((row: Row) => string | undefined) | undefined;
  noteAt: number;
  isNotePlain: boolean;
  details: ((row: Row) => (() => ReactNode) | undefined) | undefined;
  isOpen: boolean;
  heading: ((row: Row) => string | undefined) | undefined;
  hasCheck: boolean;
  isSum: boolean;
  isSelected: boolean;
  canSelect: boolean;
  isActive: boolean;
  /** Has a button for its menu, for those who don't think of a right click. */
  hasMore: boolean;
}

function colorsOf(look: Look | undefined, isSelected: boolean, under?: string): CSSProperties {
  if (!look) return {};
  let ground = look.ground;
  // A cell's color is mixed with its row's, and both with the selection, as in the Windows app.
  if (ground && under) ground = mix(ground, under);
  if (ground && isSelected)
    ground = under ? mix(ground, token("--accent-subtle")) : selectedColor(ground, token("--accent-subtle"));
  const ink = look.ink ?? (ground && textOn(ground));
  return {
    ...(ground && { backgroundColor: ground }),
    ...(ink && { color: ink }),
    ...(look.isBold !== undefined && { fontWeight: look.isBold ? "var(--bold)" : "normal" }),
  };
}

function PlainRow<Row>(props: RowProps<Row>) {
  const { id, row, index, top, height, measure, columns, hasCheck, isSum, isSelected, canSelect, isActive, hasMore } =
    props;
  const look = props.look?.(row);
  const note = props.note?.(row);
  const details = isSum ? undefined : props.details?.(row);
  const first = hasCheck ? 2 : 1;
  const heading = props.heading?.(row);
  if (heading !== undefined)
    return (
      // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as the grid itself, which has the focus for its rows
      <div
        id={id}
        ref={measure}
        role="row"
        data-row={index}
        data-index={index}
        aria-rowindex={index + 2}
        className={`${styles.row} ${styles.group} ${height === undefined ? styles.varied : ""}`}
        style={{ transform: `translateY(${top}px)`, height }}
      >
        {/* biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above */}
        <div role="gridcell" aria-colindex={1} aria-colspan={columns.length + first - 1}>
          {heading}
        </div>
      </div>
    );
  return (
    // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as the grid itself, which has the focus for its rows
    <div
      id={id}
      ref={measure}
      role="row"
      data-row={index}
      data-index={index}
      aria-rowindex={index + 2}
      aria-selected={canSelect && !isSum ? isSelected : undefined}
      aria-expanded={details ? props.isOpen : undefined}
      className={[
        styles.row,
        styles.line,
        isSum && styles.sum,
        isSelected && styles.selected,
        isActive && styles.active,
        look?.isLast && styles.last,
        look?.strip && styles.stripped,
        height === undefined && styles.varied,
      ]
        .filter(Boolean)
        .join(" ")}
      style={{ transform: `translateY(${top}px)`, height, ...colorsOf(look, isSelected) }}
    >
      {look?.strip && <span className={styles.strip} style={{ backgroundColor: look.strip }} aria-hidden="true" />}
      {hasCheck && (
        // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
        <div role="gridcell" aria-colindex={1} data-check="" className={styles.check}>
          {!isSum && <span className={styles.box}>{isSelected && <Icon name="check" />}</span>}
        </div>
      )}
      {columns.map((column, at) => {
        const own = column.look?.(row);
        const hint = column.hint?.(row);
        return (
          // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
          <div
            key={column.id}
            role="gridcell"
            aria-colindex={at + first}
            data-column={column.id}
            data-hint={hint ? "" : undefined}
            aria-description={hint}
            className={`${styles.cell} ${sideOf(column)} ${column.isWrapped ? styles.wrapped : ""} ${at === 0 && column.isFixed ? styles.fixed : ""}`}
            style={own && colorsOf(own, isSelected, own.ground && look?.ground)}
          >
            {at === 0 && props.details && (
              // The keyboard has the arrow keys for it, so nobody hears it.
              <span data-opens={details ? "" : undefined} className={styles.opens} aria-hidden="true">
                {details && <Icon name={props.isOpen ? "down" : "right"} />}
              </span>
            )}
            {column.show ? column.show(row) : column.text(row)}
            {hasMore && at === columns.length - 1 && (
              // At the right edge of the row, wherever this cell is. The keyboard has the menu key for it, so nobody hears it.
              <span className={styles.more} aria-hidden="true">
                <span data-more="" className={styles.dots}>
                  <Icon name="more" />
                </span>
              </span>
            )}
          </div>
        );
      })}
      {note && (
        // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
        <div
          role="gridcell"
          aria-colindex={first + props.noteAt}
          aria-colspan={columns.length - props.noteAt}
          className={`${styles.note} ${props.isNotePlain ? styles.plain : ""}`}
          style={{ gridColumnStart: first + props.noteAt }}
        >
          {note}
        </div>
      )}
      {details && props.isOpen && (
        // biome-ignore lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: as above
        <div
          role="gridcell"
          aria-colindex={first}
          aria-colspan={columns.length}
          data-details=""
          className={styles.details}
        >
          {details()}
        </div>
      )}
    </div>
  );
}

const GridRow = memo(PlainRow) as typeof PlainRow;
