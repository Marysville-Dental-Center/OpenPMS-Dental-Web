// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of fields that only labs have: many like one another from a list, a time as HL7 writes it, and a code found in a code system.
import { useState } from "react";
import { useApi } from "../../app/data";
import { useSettled } from "../../app/usePatientSearch";
import { DateField } from "../../ui/DateField";
import { Fields, TextField } from "../../ui/Field";
import { FindField } from "../../ui/FindField";
import { Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { TimeField } from "../../ui/TimeField";
import type { FieldGroup } from "./fields.data";
import { timeIn, timeTo } from "./results";

const longest = 255;

export function Group<F extends object>({
  group,
  value,
  readOnly,
  onChange,
}: {
  group: FieldGroup<F>;
  value: Partial<F>;
  readOnly: boolean;
  onChange: (change: Partial<F>) => void;
}) {
  return (
    <Section title={group.title}>
      <Fields>
        {group.fields.map(([field, label, choices]) => {
          const now = value[field];
          const take = (next: unknown) => onChange({ [field]: next } as Partial<F>);
          return choices ? (
            <PickField
              key={field}
              label={label}
              value={typeof now === "string" ? now : null}
              canBeNone
              choices={Object.entries(choices).map(([code, text]) => ({ value: code, text }))}
              readOnly={readOnly}
              onChange={take}
            />
          ) : (
            <TextField
              key={field}
              label={label}
              value={typeof now === "string" ? now : ""}
              maxLength={longest}
              readOnly={readOnly}
              onChange={take}
            />
          );
        })}
      </Fields>
    </Section>
  );
}

/** Day and time. What another system has written in its own way stays a text, so that nothing of it is lost. */
export function Hl7TimeField({
  label,
  value,
  readOnly,
  onChange,
  onFault,
}: {
  label: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
  /** What is typed can't be read, or can again. */
  onFault: (fault: string | null) => void;
}) {
  const time = timeIn(value);
  if (value !== "" && !time)
    return <TextField label={label} value={value} maxLength={longest} readOnly={readOnly} onChange={onChange} />;
  return (
    <>
      <DateField
        label={label}
        value={time?.day ?? null}
        readOnly={readOnly}
        onChange={(day, fault) => {
          onFault(fault);
          if (!fault) onChange(day ? timeTo({ day, minutes: time?.minutes ?? null }) : "");
        }}
      />
      <TimeField
        label={`${label}, time`}
        value={time?.minutes ?? null}
        readOnly={readOnly || !time}
        onChange={(minutes, fault) => {
          onFault(fault);
          if (!fault && time) onChange(timeTo({ day: time.day, minutes }));
        }}
      />
    </>
  );
}

export interface Code {
  code: string;
  text: string;
  /** Its long name, where the code system has one. */
  original: string;
}
type System = "LOINC" | "SNOMED CT" | "UCUM";
const most = 30;

/** Finds a code in one of the code systems that the practice has imported. */
export function FindCode({
  label,
  system,
  text,
  readOnly,
  onFind,
}: {
  label: string;
  system: System;
  /** What is chosen now. */
  text: string;
  readOnly: boolean;
  onFind: (code: Code) => void;
}) {
  const [typed, setTyped] = useState("");
  const Search = useSettled(typed.trim(), 350);
  const isLong = Search.length >= 2;
  const inputs = { Query: { Search, Limit: most } };
  const how = (own: System) => ({ isOn: isLong && system === own, old: { types: ["codesystem.updated"] } });
  const loincs = useApi("listLoincs", inputs, how("LOINC"));
  const snomeds = useApi("listSnomeds", inputs, how("SNOMED CT"));
  const ucums = useApi("listUcums", inputs, how("UCUM"));
  const answer = { LOINC: loincs, "SNOMED CT": snomeds, UCUM: ucums }[system];
  const found: readonly Code[] = !isLong
    ? []
    : system === "LOINC"
      ? (loincs.data?.data.Items ?? []).map(({ LoincCode = "", NameShort = "", NameLongCommon = "" }) => ({
          code: LoincCode,
          text: NameShort || NameLongCommon,
          original: NameLongCommon,
        }))
      : system === "UCUM"
        ? (ucums.data?.data.Items ?? []).map(({ UcumCode = "", Description = "" }) => ({
            code: UcumCode,
            text: Description,
            original: Description,
          }))
        : (snomeds.data?.data.Items ?? []).map(({ SnomedCode = "", Description = "" }) => ({
            code: SnomedCode,
            text: Description,
            original: Description,
          }));
  const isCurrent = Search === typed.trim() && !answer.isFetching;
  return (
    <FindField
      label={label}
      hint={`Found in ${system}.`}
      value={text || null}
      text={text}
      readOnly={readOnly}
      found={found.map((one) => ({ value: one.code, text: one.text, about: one.code }))}
      search={{
        onType: setTyped,
        isCurrent,
        says: !isLong
          ? "Type two letters or more."
          : answer.error
            ? "The codes couldn't be read."
            : !isCurrent
              ? "Searching"
              : found.length === 0
                ? "Nothing found. The code system may not be imported."
                : `${found.length}${found.length === most ? " or more" : ""} found`,
      }}
      onChange={(code) => {
        const one = found.find((each) => each.code === code);
        if (one) onFind(one);
      }}
    />
  );
}
