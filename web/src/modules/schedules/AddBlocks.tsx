// SPDX-License-Identifier: AGPL-3.0-or-later
// What is added to a day: a time or a note for everybody who is ticked, a note of the practice, or a holiday.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { PickManyField } from "../../ui/PickField";
import { TimeField } from "../../ui/TimeField";
import { ifRead } from "../../ui/wrong";
import { type Block, faultOf, newTimes, noBlock } from "./blocks";
import type { People } from "./people";
import styles from "./Schedules.module.css";
import { ClinicField, choicesOf, opChoices } from "./ScopeFields";

type Kind = "time" | "note" | "practice" | "holiday";
const titles: Readonly<Record<Kind, string>> = {
  time: "Add Time",
  note: "Add a note for people",
  practice: "Add a note of the practice",
  holiday: "Add a holiday",
};

export function AddBlocks({
  people,
  ClinicNum,
  hasHoliday,
  onAdd,
}: {
  people: People;
  ClinicNum: number;
  /** Why there can't be another one. */
  hasHoliday: (ClinicNum: number | null) => string | null;
  onAdd: (block: Block, ProvNums: ReadonlySet<number>, EmployeeNums: ReadonlySet<number>) => void;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [draft, setDraft] = useState<Block>(noBlock);
  const [providers, setProviders] = useState<ReadonlySet<number>>(new Set());
  const [employees, setEmployees] = useState<ReadonlySet<number>>(new Set());
  const [fault, setFault] = useState<string | null>(null);
  const isForPeople = kind === "time" || kind === "note";
  const set = (change: Partial<Block>) => {
    setFault(null);
    setDraft((now) => ({ ...now, ...change }));
  };
  const begin = (next: Kind) => {
    setKind(next);
    setFault(null);
    setDraft({
      ...noBlock,
      times: next === "time" ? newTimes : null,
      isHoliday: next === "holiday",
      // One for people says itself whose it is, when it is added.
      SchedType: next === "time" || next === "note" ? "Provider" : "Practice",
      ClinicNum: next === "time" || next === "note" ? null : ClinicNum || null,
    });
  };
  const add = () => {
    const wrong =
      faultOf(draft) ??
      (isForPeople && providers.size + employees.size === 0
        ? "Please select at least one provider or one employee first."
        : null) ??
      (kind === "holiday" ? hasHoliday(draft.ClinicNum) : null);
    setFault(wrong);
    if (wrong) return;
    onAdd(draft, providers, employees);
    setKind(null);
  };
  if (!kind)
    return (
      <div className={styles.row}>
        <Button icon="add" onPress={() => begin("time")}>
          Time
        </Button>
        <Button icon="add" onPress={() => begin("note")}>
          Note for people
        </Button>
        <Button icon="add" onPress={() => begin("practice")}>
          Note
        </Button>
        <Button icon="add" onPress={() => begin("holiday")}>
          Holiday
        </Button>
      </div>
    );
  return (
    <Section title={titles[kind]}>
      <div className={styles.stack}>
        {isForPeople && (
          <div className={styles.filters}>
            <PickManyField
              label="Providers"
              things="providers"
              none="None"
              values={providers}
              choices={choicesOf(people.providersIn(ClinicNum))}
              onChange={setProviders}
            />
            <PickManyField
              label="Employees"
              things="employees"
              none="None"
              values={employees}
              choices={choicesOf(people.employeesIn(ClinicNum))}
              onChange={setEmployees}
            />
          </div>
        )}
        {draft.times && (
          <div className={styles.filters}>
            <TimeField
              label="Start Time"
              step={30}
              value={draft.times.start}
              onChange={ifRead((start) => set({ times: { start, stop: draft.times?.stop ?? null } }))}
            />
            <TimeField
              label="Stop Time"
              step={30}
              value={draft.times.stop}
              onChange={ifRead((stop) => set({ times: { start: draft.times?.start ?? null, stop } }))}
            />
            <PickManyField
              label="Operatories"
              things="operatories"
              none="Not specified"
              values={new Set(draft.ops)}
              choices={opChoices(people, ClinicNum, draft.ops)}
              onChange={(next) => set({ ops: [...next] })}
            />
          </div>
        )}
        {!isForPeople && people.hasClinics && (
          <ClinicField people={people} value={draft.ClinicNum} onChange={(next) => set({ ClinicNum: next })} />
        )}
        <TextField
          label={kind === "holiday" ? "What holiday" : "Note"}
          value={draft.Note}
          onChange={(Note) => set({ Note })}
          onKeyDown={(event) => event.key === "Enter" && add()}
        />
        {fault && (
          <p role="alert" className={styles.fault}>
            {fault}
          </p>
        )}
        <div className={styles.row}>
          <Button kind="primary" onPress={add}>
            Add
          </Button>
          <Button onPress={() => setKind(null)}>Don't add</Button>
        </div>
      </div>
    </Section>
  );
}
