// SPDX-License-Identifier: AGPL-3.0-or-later
// The mount while it is filled: each slot in its place with its image or its number, and which one is next.
import { type CSSProperties, type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { fromArgb } from "../../../ui/colors";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { placeBeyond, placeInSlot, type Size } from "../layout";
import { usePicture } from "../picture";
import { loadSmaller } from "../pictures";
import { type SlotNow, tagOf, teethOf, type View } from "./slots";
import styles from "./Taking.module.css";

interface MountNowProps {
  view: View;
  slots: readonly SlotNow[];
  /** Whose image shows large. */
  chosen: number | null;
  onPress: (slot: SlotNow) => void;
  retakes: ReadonlySet<number>;
  teethWords: (stored: string) => string;
  /** What lies beside it. */
  children?: ReactNode;
}

export function MountNow({ view: { Mount }, slots, chosen, onPress, retakes, teethWords, children }: MountNowProps) {
  const box = useRef<HTMLFieldSetElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const { Width = 1, Height = 1, ColorBack = 0 } = Mount;
  const at = Math.max(
    slots.findIndex((one) => one.number === (focused ?? chosen)),
    0,
  );
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const places = slots.map((one) => ({ slot: one.item, document: null, hidden: 0, guide: "" }));
    const now = places[at];
    const to =
      event.key === "ArrowRight"
        ? at + 1
        : event.key === "ArrowLeft"
          ? at - 1
          : now && (event.key === "ArrowDown" || event.key === "ArrowUp")
            ? places.findIndex((one) => one === placeBeyond(places, now, event.key === "ArrowDown" ? "down" : "up"))
            : null;
    if (to === null) return;
    event.preventDefault();
    const next = slots[to];
    if (next) box.current?.querySelector<HTMLElement>(`[data-slot="${next.number}"]`)?.focus();
  };
  const shape = { aspectRatio: `${Width} / ${Height}`, "--shape": Width / Height } as CSSProperties;
  return (
    <>
      <div className={`${styles.stage} ${onPicture}`}>
        <fieldset
          ref={box}
          className={styles.sheet}
          aria-label={Mount.Description || "Mount"}
          style={{ ...shape, background: fromArgb(ColorBack) ?? undefined }}
          onKeyDown={onKeyDown}
        >
          {slots.map((slot, index) => {
            const { Xpos = 0, Ypos = 0, Width: width = 0, Height: height = 0 } = slot.item;
            const tag = tagOf(slot, retakes.has(slot.number));
            const teeth = teethOf(slot);
            const name = [
              `Slot ${slot.order}`,
              slot.is === "filled" ? "taken" : slot.is === "empty" ? "empty" : "",
              tag ?? "",
              slot.after ? `${slot.after} after the next` : "",
              teeth && teethWords(teeth),
            ];
            return (
              <button
                key={slot.number}
                type="button"
                className={styles.slot}
                data-slot={slot.number}
                data-next={slot.isNext}
                data-chosen={slot.number === chosen}
                aria-pressed={slot.number === chosen}
                aria-label={name.filter(Boolean).join(", ")}
                tabIndex={index === at ? 0 : -1}
                style={{
                  left: `${(100 * Xpos) / Width}%`,
                  top: `${(100 * Ypos) / Height}%`,
                  width: `${(100 * width) / Width}%`,
                  height: `${(100 * height) / Height}%`,
                }}
                onFocus={() => setFocused(slot.number)}
                onClick={() => onPress(slot)}
              >
                {slot.image ? (
                  <InSlot
                    key={`${slot.image.Document.DocNum} ${slot.image.ETag}`}
                    size={{ width, height }}
                    image={slot.image}
                  />
                ) : null}
                <span className={slot.image ? styles.order : styles.number}>{slot.order}</span>
                {tag && <span className={styles.tag}>{tag}</span>}
              </button>
            );
          })}
        </fieldset>
      </div>
      {children}
    </>
  );
}

function InSlot({ size, image: { Document } }: { size: Size; image: NonNullable<SlotNow["image"]> }) {
  const place = useRef<HTMLSpanElement>(null);
  const [whole, setWhole] = useState<Size | null>(null);
  const picture = usePicture(async (signal) => {
    const { file, width, height } = await loadSmaller(Document.DocNum ?? 0, { signal, background: true });
    if (!signal.aborted) setWhole({ width, height });
    return file;
  }, place);
  return (
    <span ref={place} className={styles.picture}>
      {picture.is === "here" && whole && (
        <svg viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
          <image
            href={picture.address}
            width={whole.width}
            height={whole.height}
            preserveAspectRatio="none"
            transform={`matrix(${placeInSlot(size, whole, Document).join(" ")})`}
          />
        </svg>
      )}
      {picture.is === "failed" && <span className={styles.unread}>The picture couldn't be read</span>}
    </span>
  );
}
