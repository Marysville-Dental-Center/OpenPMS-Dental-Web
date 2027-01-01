// SPDX-License-Identifier: AGPL-3.0-or-later
// When what is chosen shows: one field, several, or a whole page (the box Conditional Logic, Multiple Fields and Entire Page of the Windows app).
import { useState } from "react";
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../../ui/Field";
import { minor } from "../rules";
import {
  ageIn,
  type Condition,
  choicesOf,
  conditionOf,
  isSettable,
  parentsFor,
  parentsOf,
  usualValue,
  withCondition,
} from "./conditions";
import type { Item } from "./draft";
import styles from "./Editor.module.css";
import { kindOf } from "./layout";
import { labelOf } from "./order";
import type { LayoutWork } from "./useLayout";

/** As values of the choice; no label can be one of them, as a field's own stands behind a sign. */
const always = "always";
const differs = "differs";
const named = (label: string) => `=${label}`;

export function ConditionCard({ work, chosen }: { work: LayoutWork; chosen: readonly Item[] }) {
  const { draft, change } = work;
  const { items } = draft;
  const all = chosen.filter(isSettable);
  const [first] = all;
  if (!first) return null;
  const now = conditionOf(first);
  const isAlike = all.every((one) => {
    const { parent, value } = conditionOf(one);
    return parent === now.parent && value === now.value;
  });
  const isSameParent = all.every((one) => conditionOf(one).parent === now.parent);
  const { offered, twice } = parentsFor(all, items);
  const keys = new Set(all.map(({ key }) => key));
  const set = (to: Condition, typing?: string) =>
    change((was) => ({ ...was, items: withCondition(was.items, keys, to) }), typing ? { typing } : {});
  const isOffered = offered.some((one) => labelOf(one) === now.parent);
  const [parent] = parentsOf(first, items);
  const value = !isSameParent ? differs : !now.parent ? always : now.parent === minor ? minor : named(now.parent);
  return (
    <Card title="Conditional Logic" icon="filter">
      {all.length > 1 && <p className={styles.quiet}>{`For ${all.length} fields at once.`}</p>}
      <ChoiceField
        label={all.length > 1 ? "They show" : "This field shows"}
        value={value}
        choices={[
          ...(isSameParent ? [] : [{ value: differs, text: "Each by its own condition" }]),
          { value: always, text: "Always" },
          { value: minor, text: "If the patient is a minor" },
          ...offered.map((one) => ({
            value: named(labelOf(one)),
            text: `By the answer to “${labelOf(one)}” (${kindOf(one.field)})`,
          })),
          ...(isSameParent && now.parent && now.parent !== minor && !isOffered
            ? [
                {
                  value: named(now.parent),
                  text: `By the answer to “${now.parent}” (${parent ? "can't be meant so" : "missing"})`,
                },
              ]
            : []),
        ]}
        onChange={(next) => {
          if (next === always) return set({ parent: "", value: "" });
          if (next === minor) return set({ parent: minor, value: "" });
          const one = offered.find((other) => named(labelOf(other)) === next);
          if (one) set({ parent: labelOf(one), value: usualValue(one) });
        }}
      />
      {isSameParent && parent && now.parent !== minor && (
        <Value
          key={`${[...keys].join()} ${now.parent}`}
          parent={parent}
          value={isAlike ? now.value : null}
          onChange={(next, typing) => set({ parent: now.parent, value: next }, typing)}
        />
      )}
      {twice.length > 0 && (
        <p className={styles.quiet}>
          {`Not offered, as several fields have that label: ${twice.map((one) => `“${one}”`).join(", ")}.`}
        </p>
      )}
      {offered.length === 0 && twice.length === 0 && (
        <p className={styles.quiet}>
          A check box, choices, a date or insurance can decide it, once the form has one with a label.
        </p>
      )}
    </Card>
  );
}

/** `value`: `null` where the chosen ones have different ones. */
function Value({
  parent,
  value,
  onChange,
}: {
  parent: Item;
  value: string | null;
  onChange: (value: string, typing?: string) => void;
}) {
  const label = "when the answer is";
  const mixed = value === null && (
    <p className={styles.quiet}>They show by different answers. A choice here holds for all of them.</p>
  );
  if (parent.field.FieldType === "CheckBox")
    return (
      <>
        <ChoiceField
          label={label}
          value={value}
          none={value === null ? "Different ones" : `“${value}”, which can't be`}
          choices={[
            { value: "X", text: "Checked" },
            { value: "", text: "Not checked" },
          ]}
          onChange={(next) => onChange(next)}
        />
        {mixed}
      </>
    );
  if (parent.field.FieldType === "DateField") return <Age value={value} mixed={mixed} onChange={onChange} />;
  const choices = [...new Set(choicesOf(parent))].filter(Boolean);
  const ticked = (value ?? "").split("|").filter(Boolean);
  // In the order of the form, and behind them what isn't there any more, until somebody takes it away.
  const all = [...choices, ...ticked.filter((one) => !choices.includes(one))];
  return (
    <fieldset className={styles.choices}>
      <legend>when the answer is one of these</legend>
      {all.map((one) => (
        <CheckField
          key={one}
          label={choices.includes(one) ? one : `${one} (no longer a choice)`}
          checked={ticked.includes(one)}
          onChange={(isOn) =>
            onChange(all.filter((other) => (other === one ? isOn : ticked.includes(other))).join("|"))
          }
        />
      ))}
      {mixed}
    </fieldset>
  );
}

function Age({
  value,
  mixed,
  onChange,
}: {
  value: string | null;
  mixed: React.ReactNode;
  onChange: (value: string, typing?: string) => void;
}) {
  const read = ageIn(value ?? "");
  const [years, setYears] = useState(read?.years ?? "");
  // It was undone, or somebody else's was taken.
  if (read && read.years !== years && /^\d+$/.test(years.trim())) setYears(read.years);
  const isUnder = read?.isUnder ?? true;
  const isRight = /^\d{1,3}$/.test(years.trim());
  const textOf = (under: boolean, number: string) => `${under ? "<" : ">"}${Number(number)}`;
  return (
    <>
      <div className={styles.fields}>
        <ChoiceField
          label="when the age is"
          value={isUnder ? "under" : "over"}
          choices={[
            { value: "under", text: "Under" },
            { value: "over", text: "Over" },
          ]}
          onChange={(next) => isRight && onChange(textOf(next === "under", years))}
        />
        <TextField
          label="Years"
          inputMode="numeric"
          value={years}
          fault={isRight ? null : value === null ? null : "A whole number of years."}
          onChange={(next) => {
            setYears(next);
            if (/^\d{1,3}$/.test(next.trim())) onChange(textOf(isUnder, next), "age");
          }}
        />
      </div>
      {mixed}
    </>
  );
}
