// SPDX-License-Identifier: AGPL-3.0-or-later
// One rule set (FrmSchedulingRuleEdit.xaml.cs): its parts at the left, one of them at the right, all saved together.
import { type ReactNode, useState } from "react";
import type { Clinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, type Lists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { faultText } from "../asking";
import { Booking, Cancellation, General, Hours, Releases, Requests, StaffTasks, Statuses, VisitTypes } from "./parts";
import { bodyOf, changesOf, type Draft, draftOf, type Rule, ruleFault, type Section, sections } from "./rule";
import styles from "./Scheduling.module.css";

export type Practice = Lists<
  "AppointmentTypes" | "Clinics" | "Defs" | "Operatories" | "Prefs" | "ProcedureCodes" | "Providers"
>;
export interface Choice {
  value: number;
  text: string;
  isHidden?: boolean;
}
/** What can be chosen in it. */
export interface Choices {
  types: readonly Choice[];
  operatories: readonly Choice[];
  providers: readonly Choice[];
  blockouts: readonly Choice[];
  statuses: readonly Choice[];
  priorities: readonly Choice[];
  taskLists: readonly Choice[];
  codes: Practice["ProcedureCodes"];
  clinics: Clinics;
}
export interface PartProps {
  draft: Draft;
  choices: Choices;
  readOnly: boolean;
  change: (more: Partial<Draft>) => void;
}

function choicesOf(lists: Practice, clinics: Clinics, taskLists: readonly Choice[]): Choices {
  const defs = (category: Parameters<typeof defsOf>[1]) =>
    defsOf(lists.Defs, category, { withHidden: true }).map(({ DefNum, ItemName, IsHidden }) => ({
      value: DefNum,
      text: ItemName,
      isHidden: IsHidden,
    }));
  return {
    types: lists.AppointmentTypes.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => ({
      value: one.AppointmentTypeNum,
      text: one.AppointmentTypeName,
      isHidden: one.IsHidden,
    })),
    operatories: lists.Operatories.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => ({
      value: one.OperatoryNum,
      text: one.Abbrev || one.OpName,
      isHidden: one.IsHidden,
    })),
    providers: lists.Providers.map((one) => ({ value: one.ProvNum, text: one.Abbr, isHidden: one.IsHidden })),
    blockouts: defs("BlockoutTypes"),
    statuses: defs("ApptConfirmed"),
    priorities: defs("TaskPriorities"),
    taskLists,
    codes: lists.ProcedureCodes,
    clinics,
  };
}

const parts: Readonly<Record<Section, (props: PartProps) => ReactNode>> = {
  General,
  "Visit types": VisitTypes,
  Hours,
  Booking,
  Statuses,
  Cancellation,
  "Requests and waitlist": Requests,
  "Staff tasks": StaffTasks,
  Releases,
};

export function Editor({
  rule,
  etag,
  lists,
  clinics,
  readOnly,
  onSaved,
  onClose,
}: {
  rule: Rule | null;
  etag: string | null;
  lists: Practice;
  clinics: Clinics;
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [first] = useState(() => draftOf(rule));
  const [draft, setDraft] = useState(first);
  const [section, setSection] = useState<Section>("General");
  const [fault, setFault] = useState<string | null>(null);
  const create = useSave("createSchedulingRule");
  const update = useSave("updateSchedulingRule");
  const tree = useApi("getTaskListTree", {});
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(isChanged);
  const taskLists = (tree.data?.data.Items ?? [])
    .filter((one) => one.DateTL === null && !one.IsRepeating)
    .map((one) => ({ value: one.TaskListNum, text: one.Descript, isHidden: one.IsArchived }));
  const choices = choicesOf(lists, clinics, taskLists);
  const store = async () => {
    const wrong = ruleFault(draft, {
      typeName: (type) => choices.types.find(({ value }) => value === type)?.text ?? "The type",
      isCode: (code) => lists.ProcedureCodes.some(({ ProcCode }) => ProcCode === code),
    });
    setFault(wrong?.text ?? null);
    if (wrong) return setSection(wrong.section);
    if (rule && !isChanged) return onSaved();
    const saved = rule
      ? await update.save({ Path: { RuleNum: rule.RuleNum }, Body: changesOf(draft, rule) }, { etag })
      : await create.save({ Body: bodyOf(draft, null) });
    if (!saved.ok) return setFault(faultText(saved.error));
    onSaved();
  };
  const Part = parts[section];
  return (
    <Card
      title={rule ? rule.Name : "Add Rule Set"}
      level={2}
      actions={
        <>
          <Button onPress={onClose}>{readOnly ? "Close" : "Cancel"}</Button>
          {!readOnly && (
            <Button kind="primary" busy={create.isSaving || update.isSaving} onPress={() => void store()}>
              Save
            </Button>
          )}
        </>
      }
    >
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.editor}>
        <nav aria-label="Parts of the rule set" className={styles.parts}>
          {sections.map((one) => (
            <button
              key={one}
              type="button"
              aria-current={one === section ? "true" : undefined}
              onClick={() => setSection(one)}
            >
              {one}
            </button>
          ))}
        </nav>
        <section aria-label={section} className={styles.part}>
          <Part
            key={section}
            {...{ draft, choices, readOnly }}
            change={(more) => {
              setDraft({ ...draft, ...more });
              setFault(null);
            }}
          />
        </section>
      </div>
    </Card>
  );
}
