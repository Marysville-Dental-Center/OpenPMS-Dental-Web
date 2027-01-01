// SPDX-License-Identifier: AGPL-3.0-or-later
import { useVirtualizer } from "@tanstack/react-virtual";
import { type KeyboardEvent, type MouseEvent, useCallback, useEffect, useId, useRef } from "react";
import { shortDate } from "../../ui/dates";
import { remInPixels } from "../../ui/grid/useRowHeight";
import { Icon } from "../../ui/Icon";
import { Empty } from "../../ui/States";
import { type ImageRow, keyOf, kindOf } from "./answers";
import { dayOf } from "./categories";
import styles from "./PictureStrip.module.css";
import { type LoadPicture, usePicture } from "./picture";

export interface PictureStripProps {
  /** Whose images these are. For another patient the strip is made anew, and what was asked for before shows nowhere. */
  patNum: number;
  /** What the strip holds, for those who hear it: "Bitewings". */
  label: string;
  /** In the order they are to stand in. */
  rows: readonly ImageRow[];
  /** `keyOf` the chosen row. */
  chosen: string | null;
  onChoose: (row: ImageRow) => void;
  /** Double click or Enter. */
  onOpen: (row: ImageRow) => void;
  /** Right click, Shift+F10 or the menu key, and where the menu is to stand. */
  onMenu?: (row: ImageRow, at: { x: number; y: number }) => void;
  /** Asks for the small picture as the API keeps it: cropped, turned and with its brightness already. */
  loadPicture: (row: ImageRow, signal: AbortSignal) => Promise<Blob | null>;
}

/** An item and the gap behind it, in rem. */
const STEP = 8.5;

/** Images as small pictures in a row. Arrow keys choose, Enter opens. Only those near the view are made, however many there are. */
export function PictureStrip(props: PictureStripProps) {
  return <Strip key={props.patNum} {...props} />;
}

function Strip({ label, rows, chosen, onChoose, onOpen, onMenu, loadPicture }: PictureStripProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const at = rows.findIndex((row) => keyOf(row) === chosen);
  const virtual = useVirtualizer({
    horizontal: true,
    count: rows.length,
    getScrollElement: () => list.current,
    estimateSize: () => STEP * remInPixels(),
    getItemKey: useCallback(
      (index: number) => {
        const row = rows[index];
        return row ? keyOf(row) : index;
      },
      [rows],
    ),
    overscan: 3,
  });

  // What is chosen elsewhere, in the list or by a link, comes into view here.
  useEffect(() => {
    if (at >= 0) virtual.scrollToIndex(at);
  }, [at, virtual]);

  if (rows.length === 0) return <Empty title="No images" />;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const last = rows.length - 1;
    const now = rows[at];
    let to: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") to = Math.min(at + 1, last);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") to = Math.max(at - 1, 0);
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    else if (event.key === "Enter" && now) {
      event.preventDefault();
      onOpen(now);
      return;
    } else return;
    event.preventDefault();
    const row = rows[to];
    if (row && to !== at) onChoose(row);
  };

  const openMenu = (row: ImageRow, event: MouseEvent<HTMLElement>) => {
    if (!onMenu) return;
    event.preventDefault();
    if (keyOf(row) !== chosen) onChoose(row);
    // The menu key has no place of its own.
    const box = event.currentTarget.getBoundingClientRect();
    const byMouse = event.clientX !== 0 || event.clientY !== 0;
    onMenu(row, byMouse ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom });
  };

  const items = virtual.getVirtualItems();
  return (
    <div
      ref={list}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-activedescendant={items.some((item) => item.index === at) ? `${id}-${at}` : undefined}
      className={styles.strip}
      onKeyDown={onKeyDown}
    >
      <div
        role="presentation"
        className={styles.items}
        style={{ width: virtual.getTotalSize(), paddingLeft: items[0]?.start ?? 0 }}
      >
        {items.map(({ key, index }) => {
          const row = rows[index];
          if (!row) return null;
          const isChosen = index === at;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are heard by the list
            // biome-ignore lint/a11y/useFocusableInteractive: the list has the focus and says which one is chosen
            <div
              key={key}
              id={`${id}-${index}`}
              role="option"
              aria-selected={isChosen}
              aria-setsize={rows.length}
              aria-posinset={index + 1}
              className={styles.item}
              onClick={() => {
                if (!isChosen) onChoose(row);
              }}
              onDoubleClick={() => onOpen(row)}
              onContextMenu={(event) => openMenu(row, event)}
            >
              <RowPicture row={row} loadPicture={loadPicture} />
              <span className={styles.words}>{row.Description || "No description"}</span>
              <span className={styles.about}>
                {shortDate(dayOf(row))}
                <span className="only-read">, {kindOf(row)}</span>
                {row.IsSigned && (
                  <>
                    <Icon name="edit" />
                    <span className="only-read">, signed</span>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The small picture of a row, or words in its place. What stands beside it names the image for those who hear the page. */
export function RowPicture({ row, loadPicture }: Pick<PictureStripProps, "loadPicture"> & { row: ImageRow }) {
  const isMissing = row.HasSmallPicture === false;
  return (
    <SmallPicture
      // Another look of the same image is another picture.
      key={isMissing ? "none" : (row.SmallPictureVersion ?? "")}
      kind={kindOf(row)}
      load={isMissing ? null : (signal) => loadPicture(row, signal)}
    />
  );
}

function SmallPicture({ kind, load }: { kind: string; load: LoadPicture | null }) {
  const place = useRef<HTMLSpanElement>(null);
  const picture = usePicture(load, place);
  return (
    <span ref={place} className={styles.picture}>
      {picture.is === "here" && <img src={picture.address} alt="" draggable={false} />}
      {picture.is === "none" && <span aria-hidden="true">{kind}</span>}
      {picture.is === "failed" && "Picture can't be loaded"}
    </span>
  );
}
