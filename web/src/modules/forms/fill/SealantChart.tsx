// SPDX-License-Identifier: AGPL-3.0-or-later
// A chart for sealants on the sheet of a screening: two rows of teeth, and at each place of a tooth a list of marks (ScreenToothChart).
import styles from "./Fill.module.css";
import type { Field } from "./paper";
import { chartOf, marks, type Tooth, withMark, wordsIn } from "./sealants";

const names: Readonly<Record<string, string>> = {
  ChartSealantTreatment: "Sealants needed",
  ChartSealantComplete: "Sealants placed",
};

export function SealantChart({
  field,
  id,
  isLocked,
  onChange,
}: {
  field: Field;
  id: string;
  isLocked: boolean;
  onChange: (value: string) => void;
}) {
  const { FieldName, FieldValue } = field;
  const { teeth, marked } = chartOf(FieldValue);
  const half = teeth.length / 2;
  const draw = (tooth: Tooth, index: number) => (
    <div className={styles.tooth} data-whole={tooth.places.length === 1 || undefined}>
      {tooth.places.map(({ name, faint }, place) => {
        const mark = marked[index]?.[place] ?? "";
        const isKnown = mark === "" || marks.some(([one]) => one === mark);
        return (
          <select
            // The places of a tooth never change.
            key={name}
            {...(index + place === 0 && { id })}
            aria-label={["Tooth", tooth.name + (name && ","), name].filter(Boolean).join(" ")}
            className={styles.mark}
            data-marked={mark ? "" : undefined}
            value={mark}
            disabled={isLocked}
            onChange={(event) => onChange(withMark(FieldValue, index, place, event.target.value))}
          >
            <option value="">{faint || "None"}</option>
            {!isKnown && <option value={mark}>{mark}</option>}
            {marks.map(([one]) => (
              <option key={one} value={one} title={wordsIn(FieldName, one)}>
                {one}
              </option>
            ))}
          </select>
        );
      })}
    </div>
  );
  // The lower jaw goes back: its last tooth stands below the first one of the upper jaw.
  const columns = teeth.slice(0, half).map((tooth, index) => ({ tooth, index, below: teeth.length - 1 - index }));
  return (
    <fieldset className={styles.sealants} aria-label={names[FieldName] ?? "Tooth chart"}>
      {columns.map(({ tooth, index, below }) => (
        <div key={tooth.name} className={styles.pair}>
          <span aria-hidden="true">{tooth.name}</span>
          {draw(tooth, index)}
          {draw(teeth[below] as Tooth, below)}
          <span aria-hidden="true">{teeth[below]?.name}</span>
        </div>
      ))}
    </fieldset>
  );
}
