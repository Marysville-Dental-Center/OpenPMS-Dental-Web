// SPDX-License-Identifier: AGPL-3.0-or-later
// The questions of the old window before a report, in a panel beside it. What the last run took stands in the fields.
import { useState } from "react";
import { isPrefOn } from "../../app/lists";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import styles from "./ChoicesPanel.module.css";
import { type Choices, type Definition, has, type Option } from "./choices";
import type { Named, Names } from "./names";
import { PeriodRow } from "./PeriodRow";
import { optionName, valueName } from "./words";

const textLabels: Readonly<Record<string, string>> = {
  Capitation: "Carrier",
  DiscountPlan: "Discount plan",
  InsurancePlans: "Carrier",
  OutstandingInsClaims: "Carrier",
  PPOWriteoffs: "Carrier",
  PatientNotes: "Words in the notes",
  Prescriptions: "First letters of the patient's last name, or of the drug",
  Procedures: "Only for procedure codes similar to",
  ProductionByProcedure: "Only for procedure codes similar to",
  UnfinalizedInsPay: "Carrier",
};

/** Without clinics in the practice these say nothing. */
const ofClinics = new Set(["ByClinic", "ClinicInfo", "FeeClinicNum"]);

export function ChoicesPanel({
  definition,
  choices: first,
  used,
  names,
  hasClinics,
  onDone,
  onClose,
}: {
  definition: Definition;
  choices: Choices;
  /** The options that the last run took, the defaults among them. */
  used: Readonly<Record<string, unknown>> | undefined;
  names: Names;
  hasClinics: boolean;
  onDone: (choices: Choices) => void;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState(first);
  const change = (next: Partial<Choices>) => setChoices({ ...choices, ...next });
  const today = useToday();
  const done = () => {
    onDone(choices);
    onClose();
  };
  const hasMedical = isPrefOn(names.lists.Prefs, "ShowFeatureMedicalInsurance");
  const options = definition.Options.filter(
    ({ Name, Kind }) =>
      Kind !== "Conditions" &&
      Kind !== "Numbers" &&
      (hasClinics || !ofClinics.has(Name)) &&
      (hasMedical || Name !== "IncludeMedical"),
  );
  const isRange = has(definition, "DateFrom");
  return (
    <Panel
      title="Choices"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={done}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.choices}>
        {isRange && (
          <Section title="Date Range">
            <PeriodRow range={choices.range ?? null} onChange={(range) => change({ range, old: undefined })} />
          </Section>
        )}
        {has(definition, "Text") && (
          <TextField
            label={textLabels[definition.Report] ?? "Contains"}
            value={choices.text ?? ""}
            maxLength={255}
            onChange={(text) => change({ text })}
            onKeyDown={({ key }) => key === "Enter" && done()}
          />
        )}
        {options.map((option) => (
          <OptionField
            key={option.Name}
            option={option}
            value={choices.options[option.Name] ?? used?.[option.Name] ?? option.Default}
            names={names}
            year={today.slice(0, 4)}
            onChange={(value) => change({ options: { ...choices.options, [option.Name]: value } })}
          />
        ))}
        {has(definition, "ProvNums") && (
          <Several
            title="Providers"
            all="All (includes hidden)"
            from={[...names.providers, { number: 0, name: "No provider" }]}
            chosen={choices.provs}
            onChange={(provs) => change({ provs })}
          />
        )}
        {hasClinics && has(definition, "ClinicNums") && (
          <Several
            title="Clinics"
            all="All (includes hidden)"
            from={[...names.clinics, { number: 0, name: "Unassigned" }]}
            chosen={choices.clinics}
            onChange={(clinics) => change({ clinics })}
          />
        )}
      </div>
    </Panel>
  );
}

/** All, or some of them. None can't be asked for, so the last one that is taken away is all again. */
function Several({
  title,
  all,
  from,
  chosen,
  onChange,
}: {
  title: string;
  all: string;
  from: readonly Named[];
  chosen: readonly number[] | undefined;
  onChange: (chosen: readonly number[] | undefined) => void;
}) {
  const isAll = !chosen?.length;
  const toggle = (number: number, is: boolean) => {
    const next = is ? [...(chosen ?? []), number] : (chosen ?? []).filter((one) => one !== number);
    onChange(next.length > 0 ? next : undefined);
  };
  return (
    <fieldset className={styles.several}>
      <legend>{title}</legend>
      <CheckField label={all} checked={isAll} onChange={() => onChange(undefined)} />
      <div className={styles.list}>
        {from.map(({ number, name }) => (
          <CheckField
            key={number}
            label={name}
            checked={!isAll && chosen.includes(number)}
            onChange={(is) => toggle(number, is)}
          />
        ))}
      </div>
    </fieldset>
  );
}

const numbersOf: Readonly<Record<string, (names: Names) => readonly Named[]>> = {
  FeeSchedNum: (names) => names.feeSchedules,
  FeeClinicNum: (names) => [{ number: 0, name: "Default" }, ...names.clinics],
  FeeProvNum: (names) => [{ number: 0, name: "Default" }, ...names.providers],
  BenefitMonth: () => [
    { number: 0, name: "Calendar year" },
    ...Array.from({ length: 12 }, (_, at) => ({
      number: at + 1,
      name: new Date(Date.UTC(2027, at, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
    })),
  ],
};

function OptionField({
  option: { Name, Kind, Values, Category },
  value,
  names,
  year,
  onChange,
}: {
  option: Option;
  value: unknown;
  names: Names;
  year: string;
  onChange: (value: unknown) => void;
}) {
  const label = optionName(Name);
  if (Kind === "YesNo") return <CheckField label={label} checked={value === true} onChange={onChange} />;
  if (Kind === "Choice")
    return (
      <ChoiceField
        label={label}
        value={typeof value === "string" ? value : null}
        choices={(Values ?? []).map((one) => ({ value: one, text: valueName(Name, one) }))}
        onChange={onChange}
      />
    );
  if (Kind === "Choices") {
    const all = Values ?? [];
    const chosen = Array.isArray(value) ? (value as readonly string[]) : all;
    return (
      <fieldset className={styles.several}>
        <legend>{label}</legend>
        {all.map((one) => (
          <CheckField
            key={one}
            label={valueName(Name, one)}
            checked={chosen.includes(one)}
            onChange={(is) => {
              const next = all.filter((other) => (other === one ? is : chosen.includes(other)));
              onChange(next.length > 0 ? next : undefined);
            }}
          />
        ))}
      </fieldset>
    );
  }
  if (Kind === "Definitions" || Kind === "Users")
    return (
      <Several
        title={label}
        all="All"
        from={
          Kind === "Users" ? [{ number: 0, name: "Unassigned" }, ...names.users] : names.definitions(Category ?? "")
        }
        chosen={Array.isArray(value) ? (value as readonly number[]) : undefined}
        onChange={onChange}
      />
    );
  const from = Kind === "Definition" ? names.definitions(Category ?? "") : numbersOf[Name]?.(names);
  if (from) {
    const any = Kind === "Definition" ? [{ value: -1, text: "All" }] : [];
    return (
      <ChoiceField
        label={label}
        value={typeof value === "number" ? value : Kind === "Definition" ? -1 : null}
        choices={[...any, ...from.map(({ number, name }) => ({ value: number, text: name }))]}
        onChange={(next) => onChange(next === -1 ? undefined : next)}
      />
    );
  }
  if (Kind === "Number")
    return <NumberField label={label} value={value ?? (Name === "Year" ? year : "")} onChange={onChange} />;
  return <TextField label={label} value={typeof value === "string" ? value : ""} maxLength={255} onChange={onChange} />;
}

/** What is typed stays as it is typed; only a number is passed on. */
function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: number | undefined) => void;
}) {
  const [text, setText] = useState(String(value));
  const isNumber = /^\d+(\.\d{1,2})?$/.test(text.trim());
  return (
    <TextField
      label={label}
      inputMode="decimal"
      letters={8}
      value={text}
      fault={text.trim() && !isNumber ? "Must be a number." : undefined}
      onChange={(next) => {
        setText(next);
        onChange(/^\d+(\.\d{1,2})?$/.test(next.trim()) ? Number(next) : undefined);
      }}
    />
  );
}
