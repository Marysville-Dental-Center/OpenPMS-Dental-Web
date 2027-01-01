// SPDX-License-Identifier: AGPL-3.0-or-later
// The form with its fields, as large as there is room: one drags what is marked, or moves it with the arrow keys.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { useFile } from "../../../app/files";
import { dayIn } from "../preferences/day";
import styles from "./ClaimForm.module.css";
import { type Form, type Item, inventedAt, isPrinted, isRight, movedBy, shownAs } from "./form";

const arrows: Readonly<Record<string, readonly [x: number, y: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Lengths of the form as parts of its width, whatever that is on the screen or the paper. */
const lengthIn = (form: Form) => (length: number) => `${((100 * length) / form.Width).toFixed(4)}cqw`;
const placeOf = (form: Form, item: Item): CSSProperties => {
  const inSheet = lengthIn(form);
  return {
    top: inSheet(item.y),
    width: item.width ? inSheet(item.width) : undefined,
    height: item.height ? inSheet(item.height) : undefined,
    whiteSpace: item.width ? "pre-wrap" : "pre",
    ...(isRight(item.field) ? { right: inSheet(form.Width - item.x), textAlign: "right" } : { left: inSheet(item.x) }),
  };
};
const lookOf = (form: Form): CSSProperties => ({
  aspectRatio: `${form.Width} / ${form.Height}`,
  // Points, 72 to the inch, of which the form has 100 parts.
  fontSize: lengthIn(form)((form.FontSize * 100) / 72),
  fontFamily: `"${form.FontName.replaceAll('"', "")}", Arial, sans-serif`,
});
const textOf = (item: Item, isFilled: boolean): string => {
  const [year = 2027, month = 1, day = 1] = dayIn().split("-").map(Number);
  return isFilled ? inventedAt(item) : shownAs(item, [year, month, day]);
};

export function Sheet({
  form,
  marked,
  isFilled,
  readOnly,
  onMark,
  onChange,
}: {
  form: Form;
  marked: readonly number[];
  /** With an invented claim, as it will be printed. */
  isFilled: boolean;
  readOnly: boolean;
  onMark: (keys: readonly number[]) => void;
  onChange: (form: Form) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; form: Form; keys: readonly number[] } | null>(null);
  const inSheet = lengthIn(form);
  const press = (event: PointerEvent<HTMLElement>) => {
    const key = Number((event.target as HTMLElement).closest<HTMLElement>("[data-item]")?.dataset.item);
    if (event.button !== 0 || !key) return;
    const isMarked = marked.includes(key);
    const isMore = event.ctrlKey || event.metaKey || event.shiftKey;
    const others = isMarked ? marked.filter((one) => one !== key) : [...marked, key];
    const keys = isMore ? others : isMarked ? marked : [key];
    onMark(keys);
    if (readOnly || !keys.includes(key)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, form, keys };
  };
  const go = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (!now) return;
    const scale = form.Width / (sheet.current?.getBoundingClientRect().width || form.Width);
    const [x, y] = [(event.clientX - now.x) * scale, (event.clientY - now.y) * scale].map(Math.round);
    if (x || y) onChange(movedBy(now.form, now.keys, x ?? 0, y ?? 0));
  };
  const end = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = arrows[event.key];
    if (!arrow || readOnly || marked.length === 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const by = event.shiftKey ? 10 : 1;
    onChange(movedBy(form, marked, arrow[0] * by, arrow[1] * by));
  };
  return (
    <div className={styles.stage}>
      {/* One stop for the keyboard: a form has hundreds of fields, and the list beside it marks them. */}
      <div
        ref={sheet}
        className={styles.sheet}
        style={lookOf(form)}
        {...(!isFilled && {
          role: "application",
          tabIndex: 0,
          "aria-label": "Fields on the form",
          onPointerDown: press,
          onPointerMove: go,
          onPointerUp: end,
          onPointerCancel: end,
          onKeyDown,
        })}
      >
        {form.items
          .filter(({ picture }) => picture && (!isFilled || form.PrintImages))
          .map((item) => (
            <Background key={item.key} item={item} inSheet={inSheet} />
          ))}
        {form.items
          .filter(({ picture }) => !picture)
          .map((item) => {
            const text = textOf(item, isFilled);
            if (isFilled && !text) return null;
            return (
              <span
                key={item.key}
                className={isFilled ? styles.text : styles.item}
                style={placeOf(form, item)}
                {...(!isFilled && { "data-item": item.key, title: item.field })}
                data-marked={(!isFilled && marked.includes(item.key)) || undefined}
              >
                {text || item.field || "No field"}
              </span>
            );
          })}
      </div>
    </div>
  );
}

/** The same on paper: in the size that it has, with its offsets. */
export function Printed({
  form,
  isFilled,
  pictures,
}: {
  form: Form;
  isFilled: boolean;
  /** The address of each picture that is printed. */
  pictures: ReadonlyMap<string, string>;
}) {
  const inSheet = lengthIn(form);
  return (
    <div style={{ width: `${form.Width / 100}in`, translate: `${form.OffsetX / 100}in ${form.OffsetY / 100}in` }}>
      <div className={styles.stage}>
        <div className={`${styles.sheet} ${styles.bare}`} style={lookOf(form)}>
          {form.items.map((item) => {
            const address = pictures.get(item.picture);
            if (address)
              return (
                <img
                  key={item.key}
                  src={address}
                  alt=""
                  className={styles.background}
                  style={{
                    left: inSheet(item.x),
                    top: inSheet(item.y),
                    width: item.width ? inSheet(item.width) : undefined,
                    height: item.height ? inSheet(item.height) : undefined,
                  }}
                />
              );
            return (
              !item.picture && (
                <span key={item.key} className={isFilled ? styles.text : styles.boxed} style={placeOf(form, item)}>
                  {textOf(item, isFilled)}
                </span>
              )
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Background({ item, inSheet }: { item: Item; inSheet: (length: number) => string }) {
  const isOwn = !isPrinted(item.picture);
  const { file, error } = useFile(
    "getPracticeFile",
    isOwn ? { Query: { Folder: "ClaimForms", Name: item.picture } } : null,
  );
  const [address, setAddress] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!file) return setAddress(null);
    const next = URL.createObjectURL(file);
    setAddress(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!isOwn) return null;
  if (error) return <p className={styles.missing}>{`The picture ${item.picture} isn't among the practice's files.`}</p>;
  return address ? (
    <img
      src={address}
      alt=""
      className={styles.background}
      style={{
        left: inSheet(item.x),
        top: inSheet(item.y),
        // Without a size of its own it has that of the picture.
        width: inSheet(item.width || width),
        height: item.height ? inSheet(item.height) : "auto",
      }}
      onLoad={(event) => setWidth(event.currentTarget.naturalWidth)}
    />
  ) : null;
}
