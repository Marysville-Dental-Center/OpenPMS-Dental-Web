// SPDX-License-Identifier: AGPL-3.0-or-later
// Required Fields (FormRequiredFields.cs, FormReqFieldCondEdit.cs): what has to be filled in, always or under conditions.

import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, SwitchField, TextField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { changedSince, useNewest } from "../draft";
import { EditList } from "../EditList";
import { languageName, languagesIn } from "../preferences/languages";
import { RecordPanel } from "../RecordPanel";
import setup from "../Setup.module.css";
import styles from "./Patients.module.css";
import {
  availableFields,
  type ConditionDraft,
  type ConditionGroup,
  conditionDraft,
  conditionFault,
  conditionsFor,
  conditionsTo,
  conditionWords,
  groupsOf,
  isCompared,
  type Kind,
  meaningOf,
  type Name,
  operators,
  type Required,
  type Uses,
  wordsOf,
} from "./rules";

type Practice = Lists<
  "RequiredFields" | "RequiredFieldConditions" | "Prefs" | "Programs" | "Clinics" | "Providers" | "Defs"
>;
const lengthName = "EnforceMedicaidIDLength";

const usesOf = ({ Prefs, Programs }: Practice): Uses => ({
  hospitals: !isPrefOn(Prefs, "EasyHideHospitals"),
  trophy: Programs.some(({ ProgName, Enabled }) => ProgName === "TrophyEnhanced" && Enabled),
  clinics: prefOf(Prefs, "EasyNoClinics") === "0",
  ehr: isPrefOn(Prefs, "ShowFeatureEhr"),
  medicaid: !isPrefOn(Prefs, "EasyHideMedicaid"),
  publicHealth: !isPrefOn(Prefs, "EasyHidePublicHealth"),
  isCanada: prefOf(Prefs, "LanguageAndRegion").endsWith("CA"),
  languages: languagesIn(prefOf(Prefs, "LanguagesUsedByPatients")),
});

/** What can be chosen for a condition: the stored value, and its words. */
function valuesFor(
  name: Name,
  { Clinics, Defs, Providers }: Practice,
  uses: Uses,
  stored: readonly string[],
): readonly { value: string; text: string }[] {
  const plain = (...words: readonly string[]) => words.map((value) => ({ value, text: value }));
  const isKept = (key: number) => stored.includes(String(key));
  switch (name) {
    case "Gender":
      return plain("Male", "Female", "Unknown", "Other");
    case "Position":
      return plain("Single", "Married", "Child", "Widowed", "Divorced");
    case "PatientStatus":
      return plain("Patient", "NonPatient", "Inactive", "Archived", "Deleted", "Deceased", "Prospective");
    case "StudentStatus":
      return plain("Nonstudent", "Parttime", "Fulltime");
    case "Language":
      return plain("none", ...uses.languages.map(languageName));
    case "MedicaidID":
    case "MedicaidState":
      return plain("Blank");
    case "Clinic":
      return [
        { value: "0", text: "Unassigned" },
        // every clinic: a condition is about the patient's, whoever sets it up.
        ...Clinics.map(({ ClinicNum, Abbr }) => ({ value: String(ClinicNum), text: Abbr })),
      ];
    case "BillingType":
      return defsOf(Defs, "BillingTypes", { withHidden: true })
        .filter(({ IsHidden, DefNum }) => !IsHidden || isKept(DefNum))
        .map(({ DefNum, ItemName, IsHidden }) => ({
          value: String(DefNum),
          text: IsHidden ? `${ItemName} (hidden)` : ItemName,
        }));
    case "PrimaryProvider":
      return Providers.filter(({ IsHidden, ProvNum }) => !IsHidden || isKept(ProvNum)).map((one) => ({
        value: String(one.ProvNum),
        text: `${one.Abbr} - ${one.LName}, ${one.FName}`,
      }));
    default:
      return [];
  }
}

export function RequiredFieldsPage() {
  const { lists, error } = useLists(
    "RequiredFields",
    "RequiredFieldConditions",
    "Prefs",
    "Programs",
    "Clinics",
    "Providers",
    "Defs",
  );
  if (!lists) return error ? <p role="alert">{faultText(error)}</p> : <Loading />;
  return <Page lists={lists} />;
}

function Page({ lists }: { lists: Practice }) {
  const [kind, setKind] = useState<Kind>("PatientInfo");
  const [chosen, setChosen] = useState<number | null>(null);
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const add = useSave("addRequiredFields");
  const take = useSave("removeRequiredFields");
  const clear = useSave("setRequiredFieldConditions");
  const preference = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const allowed = missing("Setup");
  const uses = usesOf(lists);
  const required = lists.RequiredFields.filter(({ FieldType }) => FieldType === kind).toSorted((one, other) =>
    one.FieldName.localeCompare(other.FieldName),
  );
  const now = required.find(({ RequiredFieldNum }) => RequiredFieldNum === chosen);
  const conditionsOf = (field: Required) =>
    lists.RequiredFieldConditions.filter(({ RequiredFieldNum }) => RequiredFieldNum === field.RequiredFieldNum);
  const conditionsNow = useNewest(conditionsOf);
  const wordOf = (name: Name, value: string) =>
    valuesFor(name, lists, uses, [value]).find((one) => one.value === value)?.text ?? value;
  const groups = now ? groupsOf(conditionsOf(now), wordOf) : [];

  const setLength = async (isOn: boolean) => {
    const ValueOld = prefOf(lists.Prefs, lengthName) || null;
    const Items = [{ PrefName: lengthName, ValueString: isOn ? "1" : "0", ValueOld }];
    said(await preference.save({ Body: { Items } }));
    again("Prefs");
  };
  const require = async (name: Name) => {
    said(await add.save({ Body: { FieldType: kind, FieldNames: [name] } }));
    again("RequiredFields");
  };
  const release = async (field: Required) => {
    const text = "Do you want to delete the selected required field and any conditions from the list?";
    if (conditionsOf(field).length > 0 && !(await ask({ title: "Delete?", text, yes: "Delete", isDanger: true })))
      return;
    // The question was about these.
    if (conditionsText(conditionsNow()(field)) !== conditionsText(conditionsOf(field))) return void said(changedSince);
    const isGone = said(await take.save({ Body: { RequiredFieldNums: [field.RequiredFieldNum] } }));
    if (isGone && field.FieldName === "MedicaidState" && isPrefOn(lists.Prefs, lengthName)) await setLength(false);
    again("RequiredFields", "RequiredFieldConditions");
  };
  const pathOf = (field: Required, name: Name) => ({ RequiredFieldNum: field.RequiredFieldNum, ConditionType: name });
  const edit = (field: Required, group: ConditionGroup | null) =>
    void open(
      <ConditionPanel
        key={`${field.RequiredFieldNum} ${group?.name ?? "new"}`}
        field={field}
        group={group}
        names={
          group
            ? [group.name]
            : conditionsFor(
                uses,
                groups.map(({ name }) => name),
              )
        }
        valuesOf={(name, stored) => valuesFor(name, lists, uses, stored)}
        readOnly={!may("Setup")}
        onSaved={() => again("RequiredFieldConditions")}
        onClose={close}
      />,
    );
  const remove = async (field: Required, { name, rows }: ConditionGroup) => {
    const Path = pathOf(field, name);
    try {
      const { data, etag } = await askApi("getRequiredFieldConditions", { Path });
      if (conditionsText(data.Items) !== conditionsText(rows)) said(changedSince);
      else said(await clear.save({ Path, Body: { Items: [] } }, { etag }));
    } catch (error) {
      said({ ok: false, error });
    }
    again("RequiredFieldConditions");
  };
  return (
    <>
      <div>
        <h2>Required Fields</h2>
        <p className={setup.quiet}>Setup &gt; Family / Insurance &gt; Required Fields</p>
        {!may("Setup") && <p className={setup.quiet}>You may look at it only.</p>}
      </div>
      <ChoiceField
        label="Field Type"
        value={kind}
        choices={[
          { value: "PatientInfo", text: "Patient Info" },
          { value: "InsPayEdit", text: "Insurance Payment" },
        ]}
        onChange={(next) => {
          setKind(next);
          setChosen(null);
        }}
      />
      <div className={styles.columns}>
        <Card title="Available Fields" level={3}>
          <ul className={styles.names}>
            {availableFields(kind, uses, required).map((name) => (
              <li key={name}>
                <Button kind="subtle" icon="add" {...allowed} onPress={() => void require(name)}>
                  {wordsOf(name)}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
        <div className={styles.stack}>
          <Card title="Required Fields" level={3}>
            {required.length === 0 && <p>None.</p>}
            <ul className={styles.names}>
              {required.map((field) => (
                <li key={field.RequiredFieldNum}>
                  <button
                    type="button"
                    className={styles.name}
                    aria-pressed={field === now}
                    onClick={() => setChosen(field.RequiredFieldNum)}
                  >
                    {wordsOf(field.FieldName)}
                    {conditionsOf(field).length > 0 && <span className={setup.quiet}> with conditions</span>}
                  </button>
                  <Button kind="subtle" icon="close" iconOnly {...allowed} onPress={() => void release(field)}>
                    {`${wordsOf(field.FieldName)} isn't required any more`}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
          {now && (
            <Card title={wordsOf(now.FieldName)} level={3}>
              <p>{`${wordsOf(now.FieldName)} ${meaningOf(now.FieldName)}`}</p>
              <h4>Limit Requirement to only apply if:</h4>
              {groups.length === 0 ? (
                <p className={setup.quiet}>No condition: it is always required.</p>
              ) : (
                <EditList
                  label="Conditions"
                  rows={groups}
                  rowKey={({ rows }) => rows[0]?.RequiredFieldConditionNum ?? 0}
                  nameOf={({ name }) => conditionWords(name)}
                  onOpen={(group) => edit(now, group)}
                  columns={[
                    { id: "type", head: "Type", kind: "show", show: ({ name }) => conditionWords(name) },
                    { id: "is", head: "Operator", kind: "show", show: ({ relation }) => relation },
                    { id: "value", head: "Value", kind: "show", show: ({ value }) => value },
                  ]}
                  menu={(group) => [
                    { text: "Delete", isDanger: true, ...allowed, onSelect: () => void remove(now, group) },
                  ]}
                />
              )}
              <div>
                <Button icon="add" {...allowed} onPress={() => edit(now, null)}>
                  Add a condition
                </Button>
              </div>
              {now.FieldName === "MedicaidState" && (
                <SwitchField
                  label="Validate the number of digits in MedicaidID to be correct for that state"
                  checked={isPrefOn(lists.Prefs, lengthName)}
                  why={may("Setup") ? undefined : "You may look at it only."}
                  onChange={(isOn) => void setLength(isOn)}
                />
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** In whatever order they come. */
const conditionsText = (
  rows: readonly Partial<Lists<"RequiredFieldConditions">["RequiredFieldConditions"][number]>[],
) =>
  rows
    .map(({ Operator, ConditionValue, ConditionRelationship }) =>
      [Operator, ConditionValue, ConditionRelationship].join(" "),
    )
    .toSorted()
    .join("; ");

function ConditionPanel({
  field,
  group,
  names,
  valuesOf,
  readOnly,
  onSaved,
  onClose,
}: {
  field: Required;
  group: ConditionGroup | null;
  names: readonly Name[];
  valuesOf: (name: Name, stored: readonly string[]) => readonly { value: string; text: string }[];
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("setRequiredFieldConditions");
  const [first] = useState(() => conditionDraft(group));
  const store = async (draft: ConditionDraft): Promise<string | null> => {
    if (draft.name === null) return null;
    const Path = { RequiredFieldNum: field.RequiredFieldNum, ConditionType: draft.name };
    try {
      const { data, etag } = await askApi("getRequiredFieldConditions", { Path });
      // Those that were shown, or none for a new one.
      if (conditionsText(data.Items) !== conditionsText(group?.rows ?? [])) {
        onSaved();
        return changedSince;
      }
      const saved = await save({ Path, Body: { Items: conditionsTo(draft) } }, { etag });
      onSaved();
      return saved.ok ? null : faultText(saved.error);
    } catch (error) {
      return faultText(error);
    }
  };
  return (
    <RecordPanel<ConditionDraft>
      title={group ? "Edit Required Field Condition" : "Add Required Field Condition"}
      about={`${wordsOf(field.FieldName)} is required if:`}
      first={first}
      readOnly={readOnly}
      faultOf={conditionFault}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => {
        const { name } = draft;
        const isRange = name !== null && isCompared(name);
        const word = name === "Birthdate" ? "Age in years" : "Date, as 01/31/2027";
        return [
          {
            kind: "own",
            label: "type",
            show: (_, set) => (
              <ChoiceField
                label="Condition Type"
                value={name}
                none="Choose one"
                readOnly={readOnly || group !== null}
                choices={names.map((value) => ({ value, text: conditionWords(value) }))}
                onChange={(next) => set({ ...conditionDraft(null), name: next })}
              />
            ),
          },
          {
            kind: "own",
            label: "values",
            isOff: name === null || isRange,
            show: (_, set) =>
              name && (
                <Fields>
                  <ChoiceField
                    label="It"
                    value={draft.relation}
                    none="Choose one"
                    readOnly={readOnly}
                    choices={[
                      { value: "Equals", text: "Is" },
                      { value: "NotEquals", text: "Is not" },
                    ]}
                    onChange={(relation) => set({ relation })}
                  />
                  <PickManyField
                    label="One of these"
                    things="values"
                    none="None"
                    readOnly={readOnly}
                    values={new Set(draft.values)}
                    choices={valuesOf(name, draft.values)}
                    onChange={(values) => set({ values: [...values] })}
                  />
                </Fields>
              ),
          },
          {
            kind: "own",
            label: "range",
            isOff: !isRange,
            show: (_, set) => (
              <Fields>
                <ChoiceField
                  label="It is"
                  value={draft.operator1}
                  none="Choose one"
                  readOnly={readOnly}
                  choices={operators}
                  onChange={(operator1) => set({ operator1 })}
                />
                <TextField
                  label={word}
                  value={draft.value1}
                  readOnly={readOnly}
                  onChange={(value1) => set({ value1 })}
                />
                <ChoiceField
                  label="And, or"
                  value={draft.join}
                  none="Nothing more"
                  readOnly={readOnly}
                  choices={[
                    { value: "And", text: "And" },
                    { value: "Or", text: "Or" },
                  ]}
                  onChange={(join) => set({ join })}
                />
                <div />
                <ChoiceField
                  label="It is also"
                  value={draft.operator2}
                  none="Choose one"
                  readOnly={readOnly}
                  choices={operators}
                  onChange={(operator2) => set({ operator2 })}
                />
                <TextField
                  label={`Second: ${word.toLowerCase()}`}
                  value={draft.value2}
                  readOnly={readOnly}
                  onChange={(value2) => set({ value2 })}
                />
              </Fields>
            ),
          },
        ];
      }}
    />
  );
}
