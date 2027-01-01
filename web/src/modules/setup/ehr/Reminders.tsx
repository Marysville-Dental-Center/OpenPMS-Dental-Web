// SPDX-License-Identifier: AGPL-3.0-or-later
// Reminder Rules: what an EHR patient is to be reminded of (FormReminderRules.cs, FormReminderRuleEdit.cs).
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed } from "../table";
import { Erase } from "./Erase";
import { reminders, useAllergies, useOwnTable, useReminders } from "./tables";

type Rule = Schemas["ReminderRule"];
type Criterion = Schemas["EhrCriterion"];
const criteria: readonly { value: Criterion; text: string }[] = [
  { value: "Problem", text: "Problem" },
  { value: "Medication", text: "Medication" },
  { value: "Allergy", text: "Allergy" },
  { value: "Age", text: "Age" },
  { value: "Gender", text: "Gender" },
  { value: "LabResult", text: "Lab result" },
];
const byNumber: ReadonlySet<Criterion> = new Set(["Problem", "Medication", "Allergy"]);
interface Draft {
  ReminderCriterion: Criterion;
  CriterionFK: number | null;
  CriterionValue: string;
  Message: string;
}

export function faultOfRule({ ReminderCriterion, CriterionFK, CriterionValue }: Draft): string | null {
  const text = CriterionValue.trim();
  if (byNumber.has(ReminderCriterion))
    return CriterionFK ? null : `Please select a valid ${ReminderCriterion.toLowerCase()}.`;
  if (ReminderCriterion === "Gender")
    return /^(male|female)$/i.test(text) ? null : "Please input male or female for gender value.";
  if (ReminderCriterion === "LabResult") return text ? null : "Please input a valid lab result.";
  const age = /^[<>](\d{1,3})$/.exec(text)?.[1];
  if (!age) return 'Criterion value must be "<" or ">" followed by an age, as <18.';
  return Number(age) <= 200 ? null : "Age must be between 0 and 200.";
}
/** Of the two only the one that the kind has. */
export const bodyOfRule = ({ ReminderCriterion, CriterionFK, CriterionValue, Message }: Draft) => {
  const text = CriterionValue.trim();
  return {
    ReminderCriterion,
    CriterionFK: byNumber.has(ReminderCriterion) ? (CriterionFK ?? 0) : 0,
    CriterionValue: byNumber.has(ReminderCriterion) ? "" : ReminderCriterion === "Gender" ? text.toLowerCase() : text,
    Message,
  };
};

export function Reminders() {
  const answer = useReminders();
  const { lists } = useLists("DiseaseDefs", "Medications");
  const allergies = useAllergies().data?.data.Items ?? [];
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const choicesOf = (kind: Criterion) =>
    kind === "Problem"
      ? (lists?.DiseaseDefs ?? []).map((one) => ({ value: one.DiseaseDefNum, text: one.DiseaseName }))
      : kind === "Medication"
        ? (lists?.Medications ?? []).map((one) => ({ value: one.MedicationNum, text: one.MedName }))
        : allergies.map((one) => ({ value: one.AllergyDefNum ?? 0, text: one.Description ?? "" }));
  const textOf = ({ ReminderCriterion = "Problem", CriterionFK, CriterionValue = "" }: Rule) => {
    const kind = criteria.find(({ value }) => value === ReminderCriterion)?.text ?? ReminderCriterion;
    if (!byNumber.has(ReminderCriterion)) return `${kind} ${CriterionValue}`;
    const name = choicesOf(ReminderCriterion).find(({ value }) => value === CriterionFK)?.text;
    return `${kind} = ${name ?? `(${kind.toLowerCase()} deleted)`}`;
  };
  const edit = (row?: Rule) =>
    void open(
      <RulePanel
        key={row?.ReminderRuleNum ?? 0}
        row={row}
        choicesOf={choicesOf}
        readOnly={!may("Setup")}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Reminder Rules"
      where="Setup > Chart > EHR"
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error}
      onRetry={() => void answer.refetch()}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Reminder Rules"
        rows={answer.data?.data.Items ?? []}
        rowKey={(row) => row.ReminderRuleNum ?? 0}
        nameOf={textOf}
        onOpen={edit}
        columns={[
          { id: "criterion", head: "Reminder Criterion", kind: "show", show: textOf },
          { id: "message", head: "Message", kind: "show", show: (row) => row.Message },
        ]}
      />
    </ListPage>
  );
}

function RulePanel({
  row,
  choicesOf,
  readOnly,
  onClose,
}: {
  row: Rule | undefined;
  choicesOf: (kind: Criterion) => readonly { value: number; text: string }[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useOwnTable<"ReminderRuleNum", Rule>(reminders, "listReminderRules");
  return (
    <RecordPanel<Draft>
      title={row ? "Edit Reminder Rule" : "Add Reminder Rule"}
      first={{
        ReminderCriterion: row?.ReminderCriterion ?? "Problem",
        CriterionFK: row?.CriterionFK || null,
        CriterionValue: row?.CriterionValue ?? "",
        Message: row?.Message ?? "",
      }}
      readOnly={readOnly}
      faultOf={faultOfRule}
      onSave={(draft) => save(row, row ? changed(bodyOfRule(draft), row) : bodyOfRule(draft))}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase title="Delete this reminder?" text={row.Message ?? ""} remove={() => remove(row)} onDone={onClose} />
        )
      }
      fields={({ ReminderCriterion }) => [
        {
          kind: "choice",
          name: "ReminderCriterion",
          label: "Reminder Criterion",
          choices: criteria,
        },
        {
          kind: "record",
          name: "CriterionFK",
          label: criteria.find(({ value }) => value === ReminderCriterion)?.text ?? "",
          isOff: !byNumber.has(ReminderCriterion),
          choices: choicesOf(ReminderCriterion),
        },
        {
          kind: "text",
          name: "CriterionValue",
          label: "Criterion Value",
          isOff: byNumber.has(ReminderCriterion),
          hint:
            ReminderCriterion === "Age"
              ? "<18 or >65"
              : ReminderCriterion === "Gender"
                ? "male or female"
                : "The simple name of the test, as INR",
        },
        {
          kind: "note",
          name: "Message",
          label: "Message",
          rows: 3,
          hint: "At most 255 letters. Without a message nobody knows what it is about.",
        },
      ]}
    />
  );
}
