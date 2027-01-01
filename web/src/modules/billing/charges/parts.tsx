// SPDX-License-Identifier: AGPL-3.0-or-later
// What the forms of charges share: whose provider, the billing types, the day of the last run, and its undo.
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { type Day, shortDate } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import styles from "../Billing.module.css";
import type { Words } from "../lists";

const primary = -1;
export const ProviderField = ({
  words,
  first,
  value,
  onChange,
}: {
  words: Words;
  /** "Patient's Primary Provider" */
  first: string;
  value: number | null;
  onChange: (provider: number | null) => void;
}) => (
  <ChoiceField
    label="Assign charges to"
    value={value ?? primary}
    choices={[{ value: primary, text: first }, ...words.providers.map(({ num, abbr }) => ({ value: num, text: abbr }))]}
    onChange={(num) => onChange(num === primary ? null : num)}
  />
);

export const TypesField = ({
  types,
  values,
  onChange,
}: {
  types: readonly { value: number; text: string }[];
  values: ReadonlySet<number>;
  onChange: (values: ReadonlySet<number>) => void;
}) => (
  <PickManyField
    label="Only apply to these Billing Types"
    things="types"
    none="None chosen"
    isWide
    choices={types}
    values={values}
    onChange={onChange}
  />
);

export function LastRun({
  day,
  name,
  why,
  isBusy,
  onUndo,
}: {
  day: Day | null;
  /** "finance charges" */
  name: string;
  /** Why it can't be undone. */
  why: object;
  isBusy: boolean;
  onUndo: () => void;
}) {
  return (
    <Card title="Date last run">
      <div className={styles.stack}>
        <strong className={styles.large}>{day ? shortDate(day) : "Never"}</strong>
        <p className={styles.quiet}>{`Undo deletes all ${name} of that day.`}</p>
        <div className={styles.row}>
          <Button busy={isBusy} onPress={onUndo} {...(day ? why : { why: `There are no previous ${name} to undo.` })}>
            {`Undo ${name}`}
          </Button>
        </div>
      </div>
    </Card>
  );
}
