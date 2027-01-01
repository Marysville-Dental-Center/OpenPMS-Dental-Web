// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of an image, to click or to type. After the Windows app's FormToothPicker.cs.
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { rangeShown, toothShown } from "../../app/teeth";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { ARROWS } from "../../ui/image-viewer/onScreen";
import type { Numbering, ToothId } from "../../ui/tooth-chart/teeth";
import styles from "./ToothPicker.module.css";
import { joinTeeth, readTeeth, splitTeeth, toothGroups, toothRows, withDrag, withGroup } from "./teeth";

export interface ToothPickerProps {
  /** As they are stored: "3,4,A". */
  value: string;
  /** With a fault `value` is the one before it. */
  onChange: (value: string, fault: string | null) => void;
  numbering: Numbering;
  /** The teeth of the slot that the image is in. They are underlined. */
  ofSlot?: string | undefined;
  hint?: string | undefined;
  readOnly?: boolean;
  /** Why nothing can be chosen just now, where it isn't that the details can't be changed. */
  why?: string;
}

export function ToothPicker({ value, onChange, numbering, ofSlot, hint, readOnly = false, why }: ToothPickerProps) {
  const [text, setText] = useState(() => rangeShown(value, numbering));
  const [given, setGiven] = useState(value);
  const typed = readTeeth(text, numbering);
  const [isLeft, setLeft] = useState(true);
  if (value !== given) {
    setGiven(value);
    if (typed.fault !== null || value !== typed.value) setText(rangeShown(value, numbering));
  }
  const teeth = splitTeeth(value);
  const slot = splitTeeth(ofSlot ?? "");
  const choose = (next: ReadonlySet<ToothId>) => {
    const stored = joinTeeth(next);
    setText(rangeShown(stored, numbering));
    setGiven(stored);
    onChange(stored, null);
  };
  const type = (next: string) => {
    setText(next);
    setLeft(false);
    const read = readTeeth(next, numbering);
    if (read.fault === null) setGiven(read.value);
    onChange(read.fault === null ? read.value : value, read.fault);
  };
  // What is typed wrong is put right first, and isn't lost by a click.
  const isOff = readOnly || typed.fault !== null;
  const whyOff = !isOff
    ? undefined
    : readOnly
      ? (why ?? "These details can't be changed.")
      : "What is typed below is not a tooth yet.";

  // ---- The rows ------------------------------------------------------------------------------------------------------------------------

  const chart = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<ToothId>(() => [...teeth][0] ?? [...slot][0] ?? "1");
  const drag = useRef<{ row: number; from: ToothId; before: ReadonlySet<ToothId>; pointer: number } | null>(null);
  const begin = (row: number, tooth: ToothId, event: PointerEvent<HTMLElement>) => {
    if (isOff || event.button !== 0 || !event.isPrimary) return;
    // So that the moves come here and not to the tooth, which keeps a finger's.
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    drag.current = { row, from: tooth, before: teeth, pointer: event.pointerId };
    setAt(tooth);
    choose(withDrag(teeth, toothRows[row]?.teeth ?? [], tooth, tooth));
  };
  const go = (row: number, tooth: ToothId, event: PointerEvent<HTMLElement>) => {
    const one = drag.current;
    if (!one || one.pointer !== event.pointerId || one.row !== row || isOff) return;
    choose(withDrag(one.before, toothRows[row]?.teeth ?? [], one.from, tooth));
  };
  const end = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const row = toothRows.findIndex((one) => one.teeth.includes(at));
    const column = (toothRows[row]?.from ?? 0) + (toothRows[row]?.teeth.indexOf(at) ?? 0) + arrow.x;
    const to = toothRows[row + arrow.y];
    const next = to?.teeth[Math.min(Math.max(column - to.from, 0), to.teeth.length - 1)];
    if (!next) return;
    setAt(next);
    chart.current?.querySelector<HTMLElement>(`[data-tooth="${next}"]`)?.focus();
  };

  return (
    <div className={styles.picker}>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't be laid out in columns in every browser */}
      <div role="group" aria-label="Groups of teeth" className={styles.groups}>
        {toothGroups.map((group) => (
          <Button
            key={group.text}
            aria={{ "aria-label": `${group.text}, ${group.name}` }}
            why={whyOff}
            onPress={() => choose(withGroup(teeth, group.teeth))}
          >
            {group.text}
          </Button>
        ))}
        <Button why={whyOff} onPress={() => choose(new Set())}>
          Clear
        </Button>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: as above */}
      <div
        ref={chart}
        role="group"
        aria-label="Teeth"
        className={styles.chart}
        onKeyDown={onKeyDown}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
      >
        {toothRows.map((row, index) =>
          row.teeth.map((tooth, column) => (
            <button
              key={tooth}
              type="button"
              data-tooth={tooth}
              data-slot={slot.has(tooth)}
              aria-pressed={teeth.has(tooth)}
              aria-disabled={isOff || undefined}
              aria-label={`Tooth ${toothShown(tooth, numbering)}${slot.has(tooth) ? ", of the slot" : ""}`}
              tabIndex={tooth === at ? 0 : -1}
              className={styles.tooth}
              style={{ gridRow: index + 1, gridColumn: row.from + column + 1 }}
              onPointerDown={(event) => begin(index, tooth, event)}
              onPointerEnter={(event) => go(index, tooth, event)}
              onFocus={() => setAt(tooth)}
              // By the keyboard, or by a program that reads the page. The mouse has done it already.
              onClick={(event) => {
                if (event.detail === 0 && !isOff) choose(withDrag(teeth, row.teeth, tooth, tooth));
              }}
            >
              {toothShown(tooth, numbering)}
            </button>
          )),
        )}
      </div>
      <TextField
        label="Tooth Numbers"
        value={text}
        onChange={type}
        onBlur={() => setLeft(true)}
        fault={isLeft ? typed.fault : null}
        hint={hint}
        maxLength={255}
        readOnly={readOnly}
      />
    </div>
  );
}
