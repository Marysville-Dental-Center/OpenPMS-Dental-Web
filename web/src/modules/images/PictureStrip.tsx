// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type MouseEvent, useEffect, useRef } from "react";
import { shortDate } from "../../ui/dates";
import { Icon } from "../../ui/Icon";
import { Empty } from "../../ui/States";
import type { ImageRow } from "./answers";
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

/** One name for a document or a mount; their numbers are counted apart. */
export function keyOf(row: ImageRow): string {
  return row.MountNum === undefined ? `document ${row.DocNum}` : `mount ${row.MountNum}`;
}

/** Images as small pictures in a row. Arrow keys choose, Enter opens. */
export function PictureStrip(props: PictureStripProps) {
  return <Strip key={props.patNum} {...props} />;
}

function Strip({ label, rows, chosen, onChoose, onOpen, onMenu, loadPicture }: PictureStripProps) {
  const list = useRef<HTMLDivElement>(null);
  const at = rows.findIndex((row) => keyOf(row) === chosen);
  const itemAt = (index: number) => list.current?.children[index] as HTMLElement | undefined;

  // What is chosen elsewhere, in the tree or by a link, comes into view here.
  useEffect(() => {
    if (at >= 0) list.current?.children[at]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [at]);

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
    itemAt(to)?.focus();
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

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-orientation="horizontal"
      className={styles.strip}
      onKeyDown={onKeyDown}
    >
      {rows.map((row, index) => {
        const key = keyOf(row);
        const isChosen = index === at;
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are heard by the list
          <div
            key={key}
            role="option"
            aria-selected={isChosen}
            tabIndex={isChosen || (at < 0 && index === 0) ? 0 : -1}
            className={styles.item}
            onClick={() => {
              if (!isChosen) onChoose(row);
            }}
            onDoubleClick={() => onOpen(row)}
            onContextMenu={(event) => openMenu(row, event)}
          >
            <SmallPicture
              // Another look of the same image is another picture.
              key={row.HasSmallPicture === false ? "none" : (row.SmallPictureVersion ?? "")}
              kind={kindOf(row)}
              load={row.HasSmallPicture === false ? null : (signal) => loadPicture(row, signal)}
            />
            <span className={styles.words}>{row.Description || "No description"}</span>
            <span className={styles.about}>
              {shortDate(row.DateCreated?.slice(0, 10))}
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
  );
}

function kindOf(row: ImageRow): string {
  if (row.MountNum !== undefined) return "Mount";
  const ending = /\.([a-z0-9]{1,5})$/i.exec(row.FileName ?? "")?.[1]?.toUpperCase();
  if (ending === "PDF") return "PDF";
  if (row.ImgType === "Radiograph") return "X-ray";
  if (row.ImgType === "Photo") return "Photo";
  return ending && row.ImgType !== "Document" ? `${ending} file` : "Document";
}

/** The words below name the image, so those who hear the page need nothing of the picture itself. */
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
