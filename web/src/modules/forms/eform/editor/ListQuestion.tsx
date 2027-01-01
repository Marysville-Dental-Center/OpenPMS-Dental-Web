// SPDX-License-Identifier: AGPL-3.0-or-later
// What a medication list, a list of persons and the question about insurance have to set: FrmEFormMedicationListEdit, …PatientListEdit, …InsPickEdit.
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../../ui/Field";
import { insuranceItems, personLabel } from "../rules";
import type { FieldDef, Item } from "./draft";
import styles from "./Editor.module.css";
import {
  insurances,
  type Medications,
  medicationsOf,
  type StrengthWay,
  strengthWay,
  strengthWays,
  withInsurance,
  withInsuranceWord,
  withMedications,
  withPersonLabel,
  withStrengthWay,
} from "./lists";
import { LabelField, useFollowers } from "./QuestionCard";
import { followersOfChoice, withAutoImport } from "./question";
import type { LayoutWork } from "./useLayout";

const kinds: readonly (string | undefined)[] = ["MedicationList", "PatientList", "InsPick"];
export const isList = ({ FieldType }: FieldDef): boolean => kinds.includes(FieldType);

interface Props {
  work: LayoutWork;
  item: Item;
  readOnly: boolean;
}
type Put = (to: (field: FieldDef) => FieldDef, typing?: string) => void;

export function ListQuestion({ work, item, readOnly }: Props) {
  const { key, field } = item;
  const put: Put = (to, typing) =>
    work.change(
      (was) => ({ ...was, items: was.items.map((one) => (one.key === key ? { key, field: to(one.field) } : one)) }),
      typing ? { typing: `${typing} ${key}` } : {},
    );
  return (
    <Card title="Question" icon="edit">
      {field.FieldType === "MedicationList" && <MedicationFields item={item} put={put} readOnly={readOnly} />}
      {field.FieldType === "PatientList" && (
        <TextField
          label="Label"
          hint="The patient picks a person of the family, such as the subscriber"
          value={personLabel(field.ValueLabel ?? "")}
          readOnly={readOnly}
          onChange={(label) => put((was) => withPersonLabel(was, label), "label")}
        />
      )}
      {field.FieldType === "InsPick" && <Insurance work={work} item={item} put={put} readOnly={readOnly} />}
      {field.FieldType !== "InsPick" && (
        <CheckField
          label={field.FieldType === "MedicationList" ? "Required: a medication, or None" : "Required"}
          checked={field.IsRequired ?? false}
          readOnly={readOnly}
          onChange={(IsRequired) => put((was) => ({ ...was, IsRequired }))}
        />
      )}
    </Card>
  );
}

function MedicationFields({ item, put, readOnly }: { item: Item; put: Put; readOnly: boolean }) {
  const list = medicationsOf(item.field);
  const set = (change: Partial<Medications>, typing?: string) => put((was) => withMedications(was, change), typing);
  const text = (name: "Title" | "HeaderCol1" | "HeaderCol2", label: string) => (
    <TextField label={label} value={list[name]} readOnly={readOnly} onChange={(next) => set({ [name]: next }, name)} />
  );
  const width = (name: "WidthCol1" | "WidthCol2", label: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      value={list[name] ? String(list[name]) : ""}
      readOnly={readOnly}
      onChange={(next) => set({ [name]: Number(next.replace(/\D/g, "").slice(0, 4)) }, name)}
    />
  );
  const check = (name: "IsCol2Visible" | "PrefillCol1" | "PrefillCol2" | "ImportCol1", label: string) => (
    <CheckField label={label} checked={list[name]} readOnly={readOnly} onChange={(isOn) => set({ [name]: isOn })} />
  );
  const way = strengthWay(list);
  return (
    <>
      {text("Title", "Title")}
      {text("HeaderCol1", "Header Col 1")}
      {check("IsCol2Visible", "A second column, for strength and frequency")}
      {list.IsCol2Visible && text("HeaderCol2", "Header Col 2")}
      <div className={styles.fields}>
        {width("WidthCol1", "Width Col 1")}
        {width("WidthCol2", "Width Col 2")}
        <p className={`${styles.wide} ${styles.quiet}`}>
          One that is left blank takes the room that is left; both blank share it.
        </p>
      </div>
      <div className={styles.checks}>
        {check("PrefillCol1", "Begins with the medications of the chart")}
        {list.IsCol2Visible && check("PrefillCol2", "With their notes, which the patient then reads")}
        {check("ImportCol1", "Goes into the medications when the form is imported")}
      </div>
      <ChoiceField
        label="Strength and frequency go into the note"
        value={way}
        choices={(Object.entries(strengthWays) as [StrengthWay, string][]).map(([value, words]) => ({
          value,
          text: words,
        }))}
        readOnly={readOnly}
        onChange={(next) => put((was) => withStrengthWay(was, next))}
      />
      {way.startsWith("ImportCol2Append") && list.PrefillCol2 && (
        <p className={styles.quiet}>The notes are filled beforehand, so each would stand there twice.</p>
      )}
    </>
  );
}

function Insurance({ work, item, put, readOnly }: Props & { put: Put }) {
  const { draft, change } = work;
  const { key, field } = item;
  const typed = useFollowers();
  const link = field.DbLink ?? "";
  return (
    <>
      <LabelField key={key} work={work} item={item} readOnly={readOnly} />
      <ChoiceField
        label="Insurance"
        hint="Importing makes pending insurance in this place"
        value={link}
        choices={[
          ...insurances,
          ...(insurances.some(({ value }) => value === link) ? [] : [{ value: link, text: `${link} (not known)` }]),
        ]}
        readOnly={readOnly}
        onChange={(next) => put((was) => withInsurance(was, next))}
      />
      <CheckField
        label="Auto Import"
        checked={field.AutoImport ?? false}
        readOnly={readOnly || link === ""}
        onChange={(isOn) => put((was) => withAutoImport(was, isOn))}
      />
      <fieldset className={styles.choices} onBlur={typed.forget}>
        <legend>Choices</legend>
        {insuranceItems(field.PickListVis ?? "").map((shown, at) => {
          const name = ["None", "New", "Existing"][at] ?? "";
          return (
            <TextField
              key={name}
              label={`Choice: ${name}`}
              value={shown}
              readOnly={readOnly}
              onChange={(given) => {
                const next = given.replaceAll("|", "");
                const followers = typed.now(`${at} ${shown}`, () => followersOfChoice(draft.items, item, at));
                typed.keep(`${at} ${next}`, withInsuranceWord(draft.items, key, at, next, followers).followers);
                change((was) => ({ ...was, items: withInsuranceWord(was.items, key, at, next, followers).items }), {
                  typing: `choice ${key} ${at}`,
                });
              }}
            />
          );
        })}
        <p className={styles.quiet}>
          Questions that hang on this field with the answer New show when somebody has a new insurance.
        </p>
      </fieldset>
    </>
  );
}
