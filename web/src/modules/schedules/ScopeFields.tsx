// SPDX-License-Identifier: AGPL-3.0-or-later
// Who and what goes along when hours are copied or cleared. It begins with what the calendar shows.
import { CheckField, ChoiceField } from "../../ui/Field";
import { PickManyField } from "../../ui/PickField";
import type { Scope } from "./effect";
import type { People, Person } from "./people";

export const choicesOf = (people: readonly Person[]) =>
  people.map(({ num, name, color }) => ({ value: num, text: name, color }));

export function ScopeFields({
  scope,
  people,
  onChange,
}: {
  scope: Scope;
  people: People;
  onChange: (change: Partial<Scope>) => void;
}) {
  return (
    <>
      <PickManyField
        label="Providers"
        things="providers"
        none="None"
        values={new Set(scope.ProvNums)}
        choices={choicesOf(people.providersIn(scope.ClinicNum))}
        onChange={(next) => onChange({ ProvNums: [...next] })}
      />
      <PickManyField
        label="Employees"
        things="employees"
        none="None"
        values={new Set(scope.EmployeeNums)}
        choices={choicesOf(people.employeesIn(scope.ClinicNum))}
        onChange={(next) => onChange({ EmployeeNums: [...next] })}
      />
      <CheckField
        label="Practice Notes"
        checked={scope.withPractice}
        onChange={(withPractice) => onChange({ withPractice })}
      />
      {people.hasClinics && (
        <CheckField
          label={scope.ClinicNum ? `Notes of ${people.names.clinic(scope.ClinicNum)}` : "Notes of all clinics"}
          checked={scope.withClinic}
          onChange={(withClinic) => onChange({ withClinic })}
        />
      )}
    </>
  );
}

/** As the two operations take it. */
export const scopeBody = ({ ProvNums, EmployeeNums, withPractice, withClinic, ClinicNum }: Scope) => ({
  ProvNums: [...ProvNums],
  EmployeeNums: [...EmployeeNums],
  IncludePracticeNotes: withPractice,
  IncludeClinicNotes: withClinic,
  ClinicNum,
});

export const counted = (count: number, one: string, many = `${one}s`): string =>
  count === 1 ? `1 ${one}` : `${new Intl.NumberFormat("en-US").format(count)} ${many}`;

/** The operatories of the clinic; a block's own stay in the list, also hidden ones and another clinic's. */
export function opChoices(people: People, ClinicNum: number, own: readonly number[]) {
  return people.lists.Operatories.filter(
    (one) =>
      own.includes(one.OperatoryNum) ||
      (!one.IsHidden && (!people.hasClinics || !ClinicNum || one.ClinicNum === ClinicNum)),
  ).map(({ OperatoryNum, OpName, IsHidden }) => ({
    value: OperatoryNum,
    text: `${OpName}${IsHidden ? " (hidden)" : ""}`,
  }));
}

export function ClinicField({
  people,
  value,
  readOnly = false,
  onChange,
}: {
  people: People;
  value: number | null;
  readOnly?: boolean;
  onChange: (ClinicNum: number | null) => void;
}) {
  // What stands there stays, also when it can't be chosen.
  const now = value ?? 0;
  const isOther = now !== 0 && !people.clinics.some((one) => one.value === now);
  return (
    <ChoiceField
      label="Clinic"
      value={now}
      readOnly={readOnly}
      choices={[
        ...(people.hasAllClinics || now === 0 ? [{ value: 0, text: "The whole practice" }] : []),
        ...people.clinics,
        ...(isOther ? [{ value: now, text: people.names.clinic(now) }] : []),
      ]}
      onChange={(next) => onChange(next || null)}
    />
  );
}
