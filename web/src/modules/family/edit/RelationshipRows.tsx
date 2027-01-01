// SPDX-License-Identifier: AGPL-3.0-or-later
// Family relationships, changed in place. They are those of the whole family, and nothing is saved before the patient is.

import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { spaced } from "../words";
import { people } from "./choices";
import styles from "./Edit.module.css";
import type { Form } from "./form";
import {
  checkRelationship,
  defaultRelationships,
  type Guardian,
  newRelationship,
  ofPatient,
  relationships,
  replaceQuestion,
} from "./relationships";

const words = relationships.map((value) => ({ value, text: spaced(value) }));

export function RelationshipRows({
  form,
  onFault,
  saysFault,
  level,
}: {
  form: Form;
  onFault: (text: string) => void;
  /** After a click on Save: each row that isn't finished says so. */
  saysFault: boolean;
  level: 2 | 3;
}) {
  const ask = useAsk();
  const { now, answer, change } = form;
  const PatNum = answer.Patient.PatNum ?? 0;
  const own = ofPatient(now.Guardians, PatNum);
  const put = (old: Guardian, next?: Guardian) =>
    change({ Guardians: now.Guardians.flatMap((one) => (one !== old ? [one] : next ? [next] : [])) });
  const setDefaults = async () => {
    const question = { title: "Replace relationships?", text: replaceQuestion, yes: "OK", no: "Cancel" };
    if (now.Guardians.length > 0 && !(await ask(question))) return;
    const made = defaultRelationships(answer, now.Position);
    if ("fault" in made) onFault(made.fault);
    else change({ Guardians: made.guardians });
  };
  return (
    <Section
      title="Family relationships"
      level={level}
      actions={
        <span className={styles.actions}>
          <Button kind="subtle" onPress={() => void setDefaults()}>
            Defaults
          </Button>
          <Button
            kind="subtle"
            icon="add"
            onPress={() => change({ Guardians: [...now.Guardians, newRelationship(PatNum, now.Position)] })}
          >
            Add
          </Button>
        </span>
      }
    >
      {own.length === 0 ? (
        <p className={styles.quiet}>No relationships.</p>
      ) : (
        <ul className={styles.relationships}>
          {own.map((one, at) => {
            const fault = saysFault ? checkRelationship(one) : undefined;
            const isPerson = fault !== undefined && !one.PatNumGuardian;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: a new one has no number yet, and the order never changes
              <li key={at}>
                <PickField
                  label="Family member"
                  value={one.PatNumGuardian || null}
                  choices={people(answer, one.PatNumGuardian)}
                  onChange={(chosen) => put(one, { ...one, PatNumGuardian: chosen ?? 0 })}
                  fault={isPerson ? fault : undefined}
                />
                <ChoiceField
                  label="Relationship"
                  value={one.Relationship === "None" ? null : one.Relationship}
                  none=" "
                  choices={words}
                  onChange={(Relationship) => put(one, { ...one, Relationship })}
                  fault={isPerson ? undefined : fault}
                />
                <CheckField
                  label="Guardian"
                  checked={one.IsGuardian === true}
                  onChange={(IsGuardian) => put(one, { ...one, IsGuardian })}
                />
                <Button kind="subtle" icon="delete" iconOnly onPress={() => put(one)}>
                  {`Remove relationship ${at + 1}`}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {own.length > 0 && <p className={styles.quiet}>Guardian: shows the relationship on appointments.</p>}
    </Section>
  );
}
