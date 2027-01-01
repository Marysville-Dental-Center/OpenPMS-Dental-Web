// SPDX-License-Identifier: AGPL-3.0-or-later
// Who or what is in a list of one's own: one condition below the other, and all must hold.
import { useRef } from "react";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { CheckField, ChoiceField, TextField } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { ifRead } from "../../ui/wrong";
import styles from "./ChoicesPanel.module.css";
import {
  type Compare,
  type ConditionField,
  choicesFor,
  comparesFor,
  compareText,
  type Draft,
  exampleOf,
  fieldName,
  hasValue,
  isKnown,
  isOffered,
  most,
  newDraft,
  valueKinds,
} from "./conditions";
import type { Names } from "./names";

export function ConditionsEditor({
  report,
  fields,
  drafts,
  faults,
  names,
  onChange,
}: {
  report: string;
  fields: readonly ConditionField[];
  drafts: readonly Draft[];
  /** In the order of the conditions. */
  faults: readonly (string | undefined)[];
  names: Names;
  onChange: (drafts: readonly Draft[]) => void;
}) {
  const { may } = useRights();
  const offered = fields.filter((one) => isKnown(one) && isOffered(report, one.Field, may));
  const last = useRef(Math.max(0, ...drafts.map(({ key }) => key)));
  const [first] = offered;
  const add = () => {
    last.current += 1;
    if (first) onChange([...drafts, newDraft(report, first, last.current)]);
  };
  return (
    <Section title="Conditions">
      <div className={styles.conditions}>
        {drafts.map((draft, at) => {
          const field = fields.find(({ Field }) => Field === draft.field);
          return (
            field && (
              <One
                key={draft.key}
                number={at + 1}
                report={report}
                draft={draft}
                field={field}
                offered={offered}
                fault={faults[at]}
                names={names}
                onChange={(next) => onChange(drafts.with(at, next))}
                onDelete={() => onChange(drafts.toSpliced(at, 1))}
              />
            )
          );
        })}
        <div>
          <Button icon="add" why={drafts.length >= most ? `At most ${most} conditions.` : undefined} onPress={add}>
            Add a condition
          </Button>
        </div>
      </div>
    </Section>
  );
}

function One({
  number,
  report,
  draft,
  field,
  offered,
  fault,
  names,
  onChange,
  onDelete,
}: {
  number: number;
  report: string;
  draft: Draft;
  field: ConditionField;
  offered: readonly ConditionField[];
  fault: string | undefined;
  names: Names;
  onChange: (draft: Draft) => void;
  onDelete: () => void;
}) {
  const compares = comparesFor(field, draft.valueKind);
  const choices = choicesFor(field, names);
  const isOfLab = Boolean(field.ValueKinds);
  const compare = (
    <ChoiceField
      label={isOfLab ? "The value" : "Comparison"}
      value={draft.compare}
      choices={compares.map((value) => ({ value, text: compareText(field, value, draft.valueKind) }))}
      onChange={(next: Compare) => onChange({ ...draft, compare: next })}
    />
  );
  return (
    <fieldset className={styles.condition}>
      <legend>{`Condition ${number}`}</legend>
      <div className={styles.beside}>
        <ChoiceField
          label="Field"
          value={draft.field}
          choices={offered.map(({ Field }) => ({ value: Field, text: fieldName(Field) }))}
          onChange={(name) => {
            const next = offered.find(({ Field }) => Field === name);
            if (next) onChange(newDraft(report, next, draft.key));
          }}
        />
        {!isOfLab && compares.length > 1 && compare}
        <Button kind="subtle" icon="delete" iconOnly onPress={onDelete}>
          {`Delete condition ${number}`}
        </Button>
      </div>
      {choices ? (
        <div className={choices.length > 8 ? styles.list : undefined}>
          {choices.map(({ value, text }) => (
            <CheckField
              key={String(value)}
              label={text}
              checked={draft.chosen.includes(value)}
              onChange={(is) =>
                onChange({
                  ...draft,
                  chosen: is ? [...draft.chosen, value] : draft.chosen.filter((other) => other !== value),
                })
              }
            />
          ))}
        </div>
      ) : (
        <TextField
          label={fieldName(field.Field)}
          hint={exampleOf(field.Field)}
          maxLength={255}
          value={draft.text}
          onChange={(text) => onChange({ ...draft, text })}
        />
      )}
      {isOfLab && (
        <div className={styles.beside}>
          <ChoiceField
            label="Kind of value"
            value={draft.valueKind}
            choices={(field.ValueKinds ?? []).map((value) => ({ value, text: valueKinds[value] ?? value }))}
            onChange={(valueKind) =>
              onChange({ ...draft, valueKind, compare: comparesFor(field, valueKind)[0] ?? "Equals" })
            }
          />
          {hasValue(draft.valueKind) && (
            <>
              {compares.length > 1 && compare}
              <TextField
                label="Lab value"
                letters={12}
                maxLength={255}
                value={draft.value}
                onChange={(value) => onChange({ ...draft, value })}
              />
            </>
          )}
        </div>
      )}
      {field.TakesDates && (
        <div className={styles.beside}>
          <DateField label="From" value={draft.from} onChange={ifRead((from) => onChange({ ...draft, from }))} />
          <DateField label="To" value={draft.to} onChange={ifRead((to) => onChange({ ...draft, to }))} />
        </div>
      )}
      {fault && (
        <p className={styles.fault} role="alert">
          {fault}
        </p>
      )}
    </fieldset>
  );
}
