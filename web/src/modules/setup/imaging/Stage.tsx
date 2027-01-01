// SPDX-License-Identifier: AGPL-3.0-or-later
// The mount with its places, as it will look: one drags a place, or its lower right corner. With the keyboard the arrows move the chosen one.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef } from "react";
import { fromArgb } from "../../../ui/colors";
import { isClear, isText, type Layout, movedTo, numberOf, type Slot, sizedTo } from "./layouts";
import styles from "./Mounts.module.css";

const arrows: Readonly<Record<string, readonly [x: number, y: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface Drag {
  key: number;
  isCorner: boolean;
  /** Where the pointer was, and the place as it was then. */
  x: number;
  y: number;
  slot: Slot;
  scale: number;
}

export function Stage({
  layout,
  chosen,
  clicked,
  readOnly,
  onChoose,
  onChange,
}: {
  layout: Layout;
  chosen: number | null;
  /** While all get a new order: those that have one already. */
  clicked: readonly number[] | null;
  readOnly: boolean;
  onChoose: (key: number | null) => void;
  onChange: (slot: Slot) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const { Width, Height, slots } = layout;
  const line = fromArgb(layout.ColorFore) ?? "#ffffff";
  const box = ({ Xpos, Ypos, Width: wide, Height: high }: Slot): CSSProperties => ({
    left: `${(100 * Xpos) / Width}%`,
    top: `${(100 * Ypos) / Height}%`,
    width: `${(100 * wide) / Width}%`,
    height: `${(100 * high) / Height}%`,
  });
  const begin = (event: PointerEvent<HTMLElement>, slot: Slot, isCorner: boolean) => {
    if (event.button !== 0 || readOnly || clicked) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const scale = Width / (sheet.current?.getBoundingClientRect().width || Width);
    drag.current = { key: slot.key, isCorner, x: event.clientX, y: event.clientY, slot, scale };
    onChoose(slot.key);
  };
  const go = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (!now) return;
    const [x, y] = [(event.clientX - now.x) * now.scale, (event.clientY - now.y) * now.scale];
    onChange(
      now.isCorner
        ? sizedTo(now.slot, now.slot.Width + x, now.slot.Height + y, layout)
        : movedTo(now.slot, now.slot.Xpos + x, now.slot.Ypos + y, layout),
    );
  };
  const end = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent, slot: Slot) => {
    const arrow = arrows[event.key];
    if (!arrow || readOnly || clicked || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    // One pixel of the mount, which is hardly seen; with Shift a good step.
    const by = event.shiftKey ? 50 : 1;
    onChoose(slot.key);
    onChange(movedTo(slot, slot.Xpos + arrow[0] * by, slot.Ypos + arrow[1] * by, layout));
  };
  const size = (points: number): string => `${((100 * points * 96) / 72 / Width).toFixed(4)}cqw`;
  return (
    <div className={styles.stage}>
      <div
        ref={sheet}
        className={styles.sheet}
        style={
          {
            aspectRatio: `${Width} / ${Height}`,
            "--shape": Width / Height,
            background: fromArgb(layout.ColorBack) ?? "#000000",
            color: line,
          } as CSSProperties
        }
      >
        {slots.map((slot) => {
          const number = clicked ? clicked.indexOf(slot.key) + 1 : numberOf(slots, slot);
          const isOne = isText(slot);
          return (
            <div key={slot.key} className={styles.place} data-chosen={slot.key === chosen} style={box(slot)}>
              <button
                type="button"
                aria-pressed={slot.key === chosen}
                aria-label={isOne ? `Text: ${slot.TextShowing}` : `Place ${number || "without a number"}`}
                disabled={clicked !== null && (isOne || number > 0)}
                style={
                  isOne
                    ? {
                        fontSize: size(slot.FontSize),
                        background: isClear(layout.ColorTextBack) ? undefined : fromArgb(layout.ColorTextBack),
                      }
                    : undefined
                }
                onClick={() => onChoose(slot.key)}
                onKeyDown={(event) => onKeyDown(event, slot)}
                onPointerDown={(event) => begin(event, slot, false)}
                onPointerMove={go}
                onPointerUp={end}
                onPointerCancel={end}
              >
                {isOne ? slot.TextShowing : number || "?"}
              </button>
              {slot.key === chosen && !readOnly && !clicked && (
                <span
                  className={styles.corner}
                  onPointerDown={(event) => begin(event, slot, true)}
                  onPointerMove={go}
                  onPointerUp={end}
                  onPointerCancel={end}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
