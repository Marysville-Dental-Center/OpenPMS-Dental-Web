// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands at the right of the procedures: the boxes of Show, the order, and the benefits; and the day above them.
import { useState } from "react";
import { Link } from "../../app/Link";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import type { Day } from "../../ui/dates";
import { CheckField, ChoiceField, Fields } from "../../ui/Field";
import { showMoney } from "../../ui/money";
import type { Screen } from "./answers";
import { type Box, type Boxes, boxesThere, type Coverages } from "./boxes";
import type { Lists } from "./lists";
import { benefitsOf } from "./plans";
import styles from "./TreatmentPlan.module.css";

export const orders = [
  { value: 1, text: "Tooth" },
  { value: 0, text: "Order Entered" },
] as const;

export interface Choices {
  boxes: Boxes;
  onSwitch: (box: Box, isOn: boolean) => void;
  coverages: Coverages;
  isMedical: boolean;
  /** Without a plan there is nothing to choose for. */
  isOff: boolean;
}

export const ShowBoxes = ({ boxes, onSwitch, coverages, isMedical, isOff }: Choices) => (
  <div className={styles.boxes}>
    {boxesThere(coverages, isMedical).map(([box, label]) => (
      <div key={box} className={box === "limits" || box === "completed" ? styles.long : undefined}>
        <CheckField label={label} checked={boxes[box]} onChange={(isOn) => onSwitch(box, isOn)} readOnly={isOff} />
      </div>
    ))}
  </div>
);

export const SortField = ({
  byTooth,
  onChange,
  isOff,
}: {
  byTooth: boolean;
  onChange: (byTooth: boolean) => void;
  isOff: boolean;
}) => (
  <ChoiceField
    label="Sort by priority, then"
    value={byTooth ? 1 : 0}
    choices={orders}
    onChange={(value) => onChange(value === 1)}
    readOnly={isOff}
  />
);

export function Benefits({ screen }: { screen: Screen }) {
  return (
    <div className={styles.benefits}>
      {benefitsOf(screen).map(({ title, heads, lines }) => (
        <table key={title}>
          <caption>{title}</caption>
          {heads.length > 0 && (
            <thead>
              <tr>
                <td />
                {heads.map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {lines.map(({ name, amounts }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {amounts.map((amount, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the first and the second insurance
                  <td key={at}>{showMoney(amount)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <Link to={`/patients/${screen.PatNum}/insurance`}>Insurance remaining</Link>
    </div>
  );
}

/** The day as of which everything is shown. Another one than today is only looked at. */
export function AsOf({
  day,
  today,
  isReading,
  lists,
  onDay,
}: {
  day: Day;
  today: Day;
  isReading: boolean;
  lists: Lists;
  onDay: (day: Day | null) => void;
}) {
  const [typed, setTyped] = useState<Day | null>(day);
  const [given, setGiven] = useState(day);
  if (day !== given) {
    setGiven(day);
    setTyped(day);
  }
  if (!lists.checksFrequency) return null;
  const take = (next: Day | null) => {
    // Nothing typed is today, as is today itself.
    if (next === null) setTyped(today);
    if ((next ?? today) !== day) onDay(next === today ? null : next);
  };
  return (
    <div className={styles.line}>
      <div className={styles.asOf}>
        <Fields>
          <DateField label="Estimates as of" value={typed} onChange={setTyped} onDone={take} />
        </Fields>
      </div>
      {day !== today && <Button onPress={() => onDay(null)}>Today</Button>}
      <span role="status" className={styles.quiet}>
        {isReading && "Reading the amounts"}
      </span>
    </div>
  );
}
