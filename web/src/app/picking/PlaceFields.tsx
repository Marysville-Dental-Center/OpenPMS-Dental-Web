// SPDX-License-Identifier: AGPL-3.0-or-later
// Where something is done, as one says it: a tooth, its surfaces, the teeth of a range. For what is asked before entering, and for Edit Procedure.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { isToothId, type Numbering, type ToothId } from "../../ui/tooth-chart/teeth";
import { rangeShown, toothShown } from "../teeth";
import styles from "./Picking.module.css";
import { buttonsOf, pressed, type Surfaces, storedOf, surfaceButtons, surfaceLabel } from "./surfaces";
import { readTyped } from "./typed";

const noneChosen: Surfaces = { letters: "", isLingualClassV: false };

export function SurfacesField({
  title,
  value,
  tooth: number,
  isCanada,
  choices,
  isField = false,
  onChange,
}: {
  title: string;
  value: Surfaces;
  tooth: string;
  isCanada: boolean;
  /** As stored; all when left out. */
  choices?: readonly string[] | null;
  /** It stands among fields, and its title looks like their labels. */
  isField?: boolean;
  onChange: (value: Surfaces) => void;
}) {
  const tooth = isToothId(number) ? number : undefined;
  const now = buttonsOf(value);
  const isThere = (letter: string) => !choices || choices.includes(letter);
  return (
    <fieldset className={`${styles.question} ${isField ? styles.asField : ""}`}>
      <legend>{title}</legend>
      <div className={`${styles.row} ${styles.surfaces}`}>
        {surfaceButtons
          .filter((button) => isThere(storedOf(new Set([button]), tooth)?.letters ?? ""))
          .map((button) => (
            <Button
              key={button}
              pressed={now.has(button)}
              onPress={() => onChange(storedOf(pressed(now, button), tooth) ?? noneChosen)}
            >
              {surfaceLabel(button, tooth, isCanada)}
            </Button>
          ))}
      </div>
      {!value.letters && <p className={styles.missing}>This code needs at least one surface.</p>}
    </fieldset>
  );
}

/** With another tooth an O becomes an I, and a B an F. */
export const surfacesFor = (value: Surfaces, tooth: string): Surfaces =>
  storedOf(buttonsOf(value), isToothId(tooth) ? tooth : undefined) ?? noneChosen;

function teethTyped(text: string, numbering: Numbering): readonly ToothId[] {
  const { places, name, fault } = readTyped(text, numbering);
  const isWhole = !fault && !name && places.every(({ area, surfaces }) => !area && !surfaces);
  return isWhole ? [...new Set(places.flatMap(({ teeth }) => teeth))] : [];
}

/** Teeth, typed as in the line: "3-5, 7". */
export function RangeField({
  title,
  value,
  numbering,
  readOnly = false,
  onChange,
}: {
  title: string;
  value: string;
  numbering: Numbering;
  readOnly?: boolean;
  /** Empty for what are no teeth. */
  onChange: (teeth: string) => void;
}) {
  const [text, setText] = useState(value ? rangeShown(value, numbering) : "");
  return (
    <TextField
      label={title}
      {...(!readOnly && { hint: "For example 3-5, 7" })}
      value={text}
      readOnly={readOnly}
      fault={text && !readOnly && teethTyped(text, numbering).length === 0 ? "These aren't teeth." : null}
      onChange={(next) => {
        setText(next);
        onChange(teethTyped(next, numbering).join(","));
      }}
    />
  );
}

/** A tooth more than usual: 51 to 82, AS to TS. It has no place in the drawing, and is written as it is stored. */
const extraTooth = /^(5[1-9]|[67]\d|8[0-2]|[A-T]S)$/;

/** One tooth. */
export function ToothField({
  value,
  numbering,
  readOnly = false,
  onChange,
}: {
  value: string;
  numbering: Numbering;
  readOnly?: boolean;
  onChange: (tooth: string) => void;
}) {
  const show = (tooth: string) => (isToothId(tooth) ? toothShown(tooth, numbering) : tooth);
  const [text, setText] = useState(show(value));
  const read = (next: string): string => {
    const teeth = teethTyped(next, numbering);
    const plain = next.trim().toUpperCase();
    return teeth.length === 1 ? (teeth[0] ?? "") : numbering === "universal" && extraTooth.test(plain) ? plain : "";
  };
  return (
    <TextField
      label="Tooth"
      letters={5}
      value={text}
      readOnly={readOnly}
      fault={readOnly || read(text) ? null : text ? "Invalid tooth number." : "This code needs a tooth."}
      onChange={(next) => {
        setText(next);
        onChange(read(next));
      }}
    />
  );
}
