// SPDX-License-Identifier: AGPL-3.0-or-later
// The mount with the outlines of its slots and with its texts. One drags a slot, or its lower right corner; the arrow keys move the chosen one.
// After the Windows app's FrmMountLayoutEdit.xaml.cs.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef } from "react";
import { fromArgb } from "../../../ui/colors";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { ARROWS } from "../../../ui/image-viewer/onScreen";
import { isClear } from "../changes/info";
import styles from "./EditLayout.module.css";
import { isText, type Layout, movedTo, numberOf, type Slot, sizedTo } from "./slots";

export interface Colors {
  ColorBack: number;
  ColorFore: number;
  ColorTextBack: number;
}

interface Drag {
  isCorner: boolean;
  /** Where the pointer was, and the slot as it was then. */
  x: number;
  y: number;
  slot: Slot;
  /** So many pixels of the mount are one of the screen. */
  scale: number;
}
/** With Shift an arrow key goes so many pixels of the mount, as one of them is hardly seen. */
const FAR = 50;

export function LayoutSheet({
  layout,
  colors,
  chosen,
  clicked,
  hasImage,
  shown,
  teethWords,
  onChoose,
  onChange,
}: {
  layout: Layout;
  colors: Colors;
  chosen: number | null;
  /** While all get a new order: those that have one already. */
  clicked: readonly number[] | null;
  hasImage: (slot: Slot) => boolean;
  /** A text as the person may read it. */
  shown: (text: string) => string;
  teethWords: (stored: string) => string;
  onChoose: (key: number) => void;
  onChange: (slot: Slot) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const { Width, Height, slots } = layout;
  const toKeys = (key: number) => sheet.current?.querySelector<HTMLElement>(`[data-slot="${key}"]`)?.focus();

  // Who came by a double click on a text, or has added a slot, goes on there with the keys.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when another one is chosen
  useEffect(() => {
    if (chosen !== null) toKeys(chosen);
  }, [chosen]);

  const begin = (event: PointerEvent<HTMLElement>, slot: Slot, isCorner: boolean) => {
    if (event.button !== 0 || clicked) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const scale = Width / (sheet.current?.getBoundingClientRect().width || Width);
    drag.current = { isCorner, x: event.clientX, y: event.clientY, slot, scale };
    onChoose(slot.key);
  };
  const go = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (!now) return;
    const [x, y] = [(event.clientX - now.x) * now.scale, (event.clientY - now.y) * now.scale];
    // A click that trembles isn't a move.
    if (Math.hypot(x, y) < 3 * now.scale && !now.isCorner) return onChange(now.slot);
    onChange(
      now.isCorner
        ? sizedTo(now.slot, now.slot.Width + x, now.slot.Height + y, layout)
        : movedTo(now.slot, now.slot.Xpos + x, now.slot.Ypos + y, layout),
    );
  };
  const end = () => {
    // The corner itself takes no keys: a press on it has taken them from the slot.
    if (drag.current?.isCorner) toKeys(drag.current.slot.key);
    drag.current = null;
  };
  const dragging = { onPointerMove: go, onPointerUp: end, onPointerCancel: end };
  const onKeyDown = (event: KeyboardEvent, slot: Slot) => {
    const arrow = ARROWS[event.key];
    if (!arrow || clicked || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const by = event.shiftKey ? FAR : 1;
    onChoose(slot.key);
    onChange(movedTo(slot, slot.Xpos + arrow.x * by, slot.Ypos + arrow.y * by, layout));
  };
  const boxOf = ({ Xpos, Ypos, Width: wide, Height: high }: Slot): CSSProperties => ({
    left: `${(100 * Xpos) / Width}%`,
    top: `${(100 * Ypos) / Height}%`,
    width: `${(100 * wide) / Width}%`,
    height: `${(100 * high) / Height}%`,
  });
  const inSheet = (length: number) => `${((100 * length) / Width).toFixed(4)}cqw`;
  return (
    <div className={`${styles.stage} ${onPicture}`}>
      <div
        ref={sheet}
        className={styles.sheet}
        style={
          {
            aspectRatio: `${Width} / ${Height}`,
            "--shape": Width / Height,
            background: fromArgb(colors.ColorBack) ?? "#000000",
            color: fromArgb(colors.ColorFore) ?? "#ffffff",
          } as CSSProperties
        }
      >
        {slots.map((slot) => {
          const isOne = isText(slot);
          const number = clicked ? clicked.indexOf(slot.key) + 1 : numberOf(slots, slot);
          const isChosen = slot.key === chosen;
          const about = [
            hasImage(slot) && "with an image",
            teethWords(slot.ToothNumbers),
            slot.RotateOnAcquire !== 0 && `rotated by ${slot.RotateOnAcquire}`,
          ].filter(Boolean);
          const name = isOne
            ? `Text: ${shown(slot.TextShowing)}`
            : [`Slot ${number || "without a number"}`, ...about].join(", ");
          return (
            <div key={slot.key} className={styles.slot} data-chosen={isChosen} style={boxOf(slot)}>
              <button
                type="button"
                data-slot={slot.key}
                data-text={isOne}
                aria-pressed={isChosen}
                aria-label={name}
                title={`${name}. X ${slot.Xpos}, Y ${slot.Ypos}, ${slot.Width} × ${slot.Height}`}
                disabled={clicked !== null && (isOne || number > 0)}
                style={
                  isOne
                    ? {
                        fontSize: inSheet((slot.FontSize * 96) / 72),
                        background: isClear(colors.ColorTextBack) ? undefined : fromArgb(colors.ColorTextBack),
                      }
                    : // As large as the slot has room for.
                      { fontSize: inSheet(Math.min(slot.Width, slot.Height) / 3) }
                }
                onClick={() => onChoose(slot.key)}
                onKeyDown={(event) => onKeyDown(event, slot)}
                onPointerDown={(event) => begin(event, slot, false)}
                {...dragging}
              >
                {isOne ? (
                  shown(slot.TextShowing)
                ) : (
                  <>
                    {number || "?"}
                    {about.length > 0 && <small>{about.join(", ")}</small>}
                  </>
                )}
              </button>
              {isChosen && !clicked && (
                <span
                  className={styles.corner}
                  data-corner=""
                  onPointerDown={(event) => begin(event, slot, true)}
                  {...dragging}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
