// SPDX-License-Identifier: AGPL-3.0-or-later
// CDS Triggers: when one fits a patient, its text shows before something is saved (FormCdsTriggers.cs, FormCdsTriggerEdit.cs).
import { useEffect, useRef, useState } from "react";
import { useNow, useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import type { Blocked } from "../../../ui/Button";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { CodeField } from "../clinical/CodeField";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed } from "../table";
import {
  type Condition,
  cardinalities,
  categoriesOf,
  conditionsOf,
  kinds,
  listsOf,
  type Measure,
  measured,
  measures,
  ofProblem,
  type Trigger,
  textOf,
  withAlso,
} from "./conditions";
import styles from "./Ehr.module.css";
import { Erase } from "./Erase";
import { LoincField } from "./LoincField";
import { triggers, useAllergies, useCdsUsers, useOwnTable, useTriggers } from "./tables";

/** Who may change rules: with the permission, or by their own line among the users of decision support. */
export function useMayEdit(): { blocked: Blocked; mayWords: boolean } {
  const { UserNum } = useSession().session.User;
  const { missing } = useRights();
  const own = useCdsUsers().data?.data.Items.find((one) => one.UserNum === UserNum);
  return { blocked: own?.SetupCDS ? {} : missing("SecurityAdmin"), mayWords: own?.EditBibliography ?? false };
}

export function Triggers() {
  const answer = useTriggers();
  const rows = answer.data?.data.Items ?? [];
  const { open, close } = useSidePanel();
  const { blocked, mayWords } = useMayEdit();
  const isBlocked = Boolean(blocked.needs || blocked.why);
  useCounted(answer.data && !isBlocked ? rows.length : null);
  const edit = (row?: Trigger) =>
    void open(
      <TriggerPanel key={row?.EhrTriggerNum ?? 0} row={row} readOnly={isBlocked} mayWords={mayWords} onClose={close} />,
    );
  return (
    <ListPage
      title="CDS Triggers"
      where="Setup > Chart > EHR"
      about="When the conditions of a trigger fit a patient, its text appears before a problem, a medication, an allergy, a lab result or a vital sign is saved."
      isReady={answer.data !== undefined}
      error={answer.error}
      onRetry={() => void answer.refetch()}
      allowed={blocked}
      onAdd={() => edit()}
    >
      <EditList
        label="CDS Triggers"
        rows={rows}
        rowKey={(row) => row.EhrTriggerNum ?? 0}
        nameOf={(row) => row.Description ?? ""}
        onOpen={edit}
        columns={[
          { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
          {
            id: "cardinality",
            head: "Cardinality",
            kind: "show",
            show: (row) => cardinalities.find(({ value }) => value === row.Cardinality)?.text,
          },
          { id: "categories", head: "Trigger Categories", kind: "show", show: categoriesOf },
        ]}
      />
    </ListPage>
  );
}

/** For the measures of the EHR: how many rules there are, noted once each time that somebody who may change them looks at the list. */
function useCounted(count: number | null) {
  const { save } = useSave("createEhrMeasureEvent", { hasOwnRule: true });
  const { day, minutes } = useNow();
  const timeAt = useTimeAt();
  const isDone = useRef(false);
  useEffect(() => {
    if (count === null || isDone.current) return;
    isDone.current = true;
    const Body = {
      DateTEvent: timeAt(day, minutes),
      EventType: "ClinicalInterventionRules" as const,
      MoreInfo: `Triggers currently enabled: ${count}`,
    };
    void save({ Body });
  }, [count, save, day, minutes, timeAt]);
}

interface Draft {
  Description: string;
  Cardinality: NonNullable<Trigger["Cardinality"]>;
  Instructions: string;
  Bibliography: string;
  conditions: readonly Condition[];
}

function TriggerPanel({
  row,
  readOnly,
  mayWords,
  onClose,
}: {
  row: Trigger | undefined;
  readOnly: boolean;
  /** Who may not change the source of a rule may not change its words either. */
  mayWords: boolean;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useOwnTable<"EhrTriggerNum", Trigger>(triggers, "listEhrTriggers");
  const bodyOf = ({ conditions, ...words }: Draft) => ({ ...words, ...listsOf(conditions) });
  const first: Draft = {
    Description: row?.Description ?? "",
    Cardinality: row?.Cardinality ?? "One",
    Instructions: row?.Instructions ?? "",
    Bibliography: row?.Bibliography ?? "",
    conditions: conditionsOf(row ?? {}),
  };
  const why = mayWords ? undefined : "For those whose line in CDS Users has Source.";
  return (
    <RecordPanel<Draft>
      title={row ? "Edit CDS Trigger" : "Add CDS Trigger"}
      first={first}
      readOnly={readOnly}
      faultOf={({ Description }) => (Description.trim() ? null : "Description cannot be blank.")}
      onSave={(draft) =>
        save(row, row ? changed(bodyOf(draft), { ...row, ...listsOf(conditionsOf(row)) }) : bodyOf(draft))
      }
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase
            title="Delete this trigger?"
            text={row.Description ?? ""}
            remove={() => remove(row)}
            onDone={onClose}
          />
        )
      }
      fields={(draft) => [
        { kind: "text", name: "Description", label: "Description", required: true },
        {
          kind: "choice",
          name: "Cardinality",
          label: "Cardinality",
          hint: cardinalities.find(({ value }) => value === draft.Cardinality)?.about,
          choices: cardinalities,
        },
        {
          kind: "own",
          label: "Conditions",
          show: ({ conditions }, set) => (
            <Conditions all={conditions} readOnly={readOnly} onChange={(next) => set({ conditions: next })} />
          ),
        },
        { kind: "note", name: "Instructions", label: "Instructions", readOnly: !mayWords, hint: why },
        { kind: "note", name: "Bibliography", label: "Bibliography", readOnly: !mayWords, hint: why },
      ]}
    />
  );
}

const ways = [
  { value: "problem", text: "Problem" },
  { value: "icd9", text: "Problem by ICD-9 code" },
  { value: "icd10", text: "Problem by ICD-10 code" },
  { value: "snomed", text: "Problem by SNOMED CT code" },
  { value: "medication", text: "Medication" },
  { value: "rxnorm", text: "Medication by RxNorm code" },
  { value: "allergy", text: "Allergy" },
  { value: "gender", text: "Gender" },
  { value: "lab", text: "Lab result" },
  ...measures.map(({ value, text }) => ({ value, text })),
] as const;
type Way = (typeof ways)[number]["value"];
const codes = {
  icd9: "ProblemIcd9List",
  icd10: "ProblemIcd10List",
  snomed: "ProblemSnomedList",
  rxnorm: "RxCuiList",
} as const;
const genders = ["male", "female", "unknown"];

function Conditions({
  all,
  readOnly,
  onChange,
}: {
  all: readonly Condition[];
  readOnly: boolean;
  onChange: (all: readonly Condition[]) => void;
}) {
  const nameOf = useNames(all);
  return (
    <Section title={`Conditions: ${all.length}`}>
      <ul className={styles.conditions}>
        {all.map((one) => (
          <li key={`${one.kind} ${one.word}`}>
            <span>
              <strong>{nameOf(one)}</strong>
              <span className={styles.quiet}>{`${kinds[one.kind].category}, ${kinds[one.kind].system}`}</span>
            </span>
            {!readOnly && (
              <Button
                kind="subtle"
                icon="delete"
                iconOnly
                onPress={() => onChange(all.filter((other) => other !== one))}
              >
                {`Remove ${nameOf(one)}`}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && <AddCondition onAdd={(more) => onChange(withAlso(all, more))} />}
    </Section>
  );
}

/** What a word of a condition means. A code whose system isn't imported shows as it is. */
function useNames(all: readonly Condition[]): (one: Condition) => string {
  const { lists } = useLists("DiseaseDefs", "Medications");
  const allergies = useAllergies().data?.data.Items;
  const loincs = all.filter(({ kind }) => kind === "LabLoincList").map(({ word }) => word);
  const tests = useApi(
    "listLoincs",
    { Query: { LoincCodes: loincs, Limit: 1_000 } },
    { isOn: loincs.length > 0, keepsLast: true, old: { types: ["codesystem.updated"] } },
  ).data?.data.Items;
  return (one) => {
    const number = Number(one.word);
    const found =
      textOf(one) ??
      {
        ProblemDefNumList: lists?.DiseaseDefs.find((each) => each.DiseaseDefNum === number)?.DiseaseName,
        MedicationNumList: lists?.Medications.find((each) => each.MedicationNum === number)?.MedName,
        AllergyDefNumList: allergies?.find((each) => each.AllergyDefNum === number)?.Description,
        LabLoincList: tests?.find((each) => each.LoincCode === one.word)?.NameShort,
      }[one.kind as string];
    return found ? (one.kind === "LabLoincList" ? `${one.word} ${found}` : found) : one.word;
  };
}

function AddCondition({ onAdd }: { onAdd: (more: readonly Condition[]) => void }) {
  const [way, setWay] = useState<Way>("problem");
  const [limit, setLimit] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const { lists } = useLists("DiseaseDefs", "Medications");
  const allergies = useAllergies().data?.data.Items ?? [];
  const measure = measures.find(({ value }) => value === way);
  const addLimit = () => {
    const made = measured(way as Measure, limit);
    setFault(made ? null : "Invalid format.");
    if (!made) return;
    onAdd([made]);
    setLimit("");
  };
  return (
    <Fields>
      <ChoiceField
        label="Add a condition"
        value={way}
        choices={ways}
        onChange={(next) => {
          setWay(next);
          setLimit("");
          setFault(null);
        }}
      />
      {way === "problem" && (
        <PickField
          label="Problem"
          none="Choose one"
          value={null}
          choices={(lists?.DiseaseDefs ?? []).map((one) => ({
            value: one.DiseaseDefNum,
            text: one.DiseaseName,
            isHidden: one.IsHidden,
          }))}
          onChange={(number) => {
            const one = lists?.DiseaseDefs.find((each) => each.DiseaseDefNum === number);
            if (one) onAdd(ofProblem(one));
          }}
        />
      )}
      {way === "medication" && (
        <PickField
          label="Medication"
          none="Choose one"
          value={null}
          choices={(lists?.Medications ?? []).map((one) => ({ value: one.MedicationNum, text: one.MedName }))}
          onChange={(number) => {
            const one = lists?.Medications.find((each) => each.MedicationNum === number);
            if (one)
              onAdd([
                { kind: "MedicationNumList", word: String(one.MedicationNum) },
                ...(one.RxCui ? [{ kind: "RxCuiList" as const, word: String(one.RxCui) }] : []),
              ]);
          }}
        />
      )}
      {way === "allergy" && (
        <PickField
          label="Allergy"
          none="Choose one"
          value={null}
          choices={allergies.map((one) => ({
            value: one.AllergyDefNum ?? 0,
            text: one.Description ?? "",
            isHidden: one.IsHidden,
          }))}
          onChange={(number) => number && onAdd([{ kind: "AllergyDefNumList", word: String(number) }])}
        />
      )}
      {(way === "icd9" || way === "icd10" || way === "snomed" || way === "rxnorm") && (
        <CodeField
          key={way}
          label="Code"
          system={way}
          value=""
          onChange={(code) => code && onAdd([{ kind: codes[way], word: code }])}
        />
      )}
      {way === "lab" && <LoincField onPick={(word) => onAdd([{ kind: "LabLoincList", word }])} />}
      {way === "gender" && (
        <div className={styles.stack}>
          {genders.map((one) => (
            <CheckField
              key={one}
              label={one}
              checked={chosen.includes(one)}
              onChange={(isOn) => setChosen(genders.filter((each) => (each === one ? isOn : chosen.includes(each))))}
            />
          ))}
          <Button
            why={chosen.length === 0 ? "Choose one or more first." : undefined}
            onPress={() => onAdd([{ kind: "DemographicsList", word: `gender,${chosen.join(",")}` }])}
          >
            Add gender
          </Button>
        </div>
      )}
      {measure && (
        <div className={styles.stack}>
          <TextField
            label={measure.text}
            hint={measure.hint}
            letters={8}
            value={limit}
            fault={fault}
            onChange={setLimit}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addLimit();
            }}
          />
          <Button onPress={addLimit}>{`Add ${measure.text.toLowerCase()}`}</Button>
        </div>
      )}
    </Fields>
  );
}
