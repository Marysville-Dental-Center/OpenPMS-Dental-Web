// SPDX-License-Identifier: AGPL-3.0-or-later
// Fields that several parts share: a moment, a provider, and a code found in a code system.
import { useMemo, useState } from "react";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { type Lists, useLists } from "../../app/lists";
import { useSettled } from "../../app/usePatientSearch";
import { DateTimeField } from "../../ui/DateTimeField";
import { shortDate, timeText } from "../../ui/dates";
import { FindField } from "../../ui/FindField";
import { PickField } from "../../ui/PickField";

/** "11/12/2026 11:30 AM" in the practice's time. */
export function useWhen(): (time: string | null | undefined) => string {
  const inPractice = useInPractice();
  return (time) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}

/** A moment as the API has it. A day without a time begins at midnight. */
export function WhenField({
  label,
  value,
  fault,
  readOnly,
  onChange,
}: {
  label: string;
  value: string | null;
  fault?: string | null | undefined;
  readOnly: boolean;
  onChange: (value: string | null, fault: string | null) => void;
}) {
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const now = useNow();
  return (
    <DateTimeField
      label={label}
      value={value ? inPractice(value) : { day: null, minutes: null }}
      now={now}
      fault={fault}
      readOnly={readOnly}
      onChange={({ day, minutes }, wrong) => onChange(wrong ? value : day && timeAt(day, minutes ?? 0), wrong)}
    />
  );
}

export function ProviderField({
  label = "Provider",
  value,
  providers,
  canBeNone = false,
  fault,
  readOnly,
  onChange,
}: {
  label?: string;
  value: number | null | undefined;
  providers: Lists<"Providers">["Providers"];
  canBeNone?: boolean;
  fault?: string | null | undefined;
  readOnly: boolean;
  onChange: (ProvNum: number | null) => void;
}) {
  return (
    <PickField
      label={label}
      value={value || null}
      canBeNone={canBeNone}
      fault={fault}
      choices={providers.map((one) => ({
        value: one.ProvNum,
        short: one.Abbr,
        text: [one.FName, one.LName].filter(Boolean).join(" ") || one.Abbr,
        isHidden: one.IsHidden,
      }))}
      readOnly={readOnly}
      onChange={onChange}
    />
  );
}

const old = { types: ["codesystem.updated"] };

/** Whether SNOMED CT is there to choose from; nothing until that is known. */
export function useHasSnomed(): boolean | undefined {
  const answer = useApi("listSnomeds", { Query: { Limit: 1 } }, { old });
  return answer.data && answer.data.data.Items.length > 0;
}

export interface Coded {
  system: string | undefined;
  code: string | undefined;
}

/** What the codes say, of the code systems that answer many at once. One that isn't in its table has no description. */
export function useCodeNames(codes: readonly Coded[]): (one: Coded) => string {
  const { SnomedCodes, LoincCodes, Icd10Codes } = useMemo(() => {
    const of = (system: string) =>
      [...new Set(codes.flatMap((one) => (one.system === system && one.code ? one.code : [])))].sort().slice(0, 1000);
    return { SnomedCodes: of("SNOMEDCT"), LoincCodes: of("LOINC"), Icd10Codes: of("ICD10CM") };
  }, [codes]);
  const Limit = 1000;
  const snomeds = useApi("listSnomeds", { Query: { SnomedCodes, Limit } }, { isOn: SnomedCodes.length > 0, old });
  const loincs = useApi("listLoincs", { Query: { LoincCodes, Limit } }, { isOn: LoincCodes.length > 0, old });
  const icd10s = useApi("listIcd10s", { Query: { Icd10Codes, Limit } }, { isOn: Icd10Codes.length > 0, old });
  return ({ system, code }) => {
    if (!code) return "";
    if (system === "SNOMEDCT")
      return snomeds.data?.data.Items.find((one) => one.SnomedCode === code)?.Description ?? "";
    if (system === "LOINC") return loincs.data?.data.Items.find((one) => one.LoincCode === code)?.NameLongCommon ?? "";
    if (system === "ICD10CM") return icd10s.data?.data.Items.find((one) => one.Icd10Code === code)?.Description ?? "";
    return "";
  };
}

/** The goal of a care plan, or its code. */
export function useSnomedNames(codes: readonly (string | undefined)[]): (code: string | undefined) => string {
  const nameOf = useCodeNames(codes.map((code) => ({ system: "SNOMEDCT", code })));
  return (code) => nameOf({ system: "SNOMEDCT", code }) || (code ?? "");
}

export const systems = { CDT: "CDT", CPT: "CPT", HCPCS: "HCPCS", SNOMEDCT: "SNOMED CT" } as const;
export type System = keyof typeof systems;
/** Those that an observation of an appointment can be coded in, by the names that are stored with it. */
export const observedSystems = { LOINC: "LOINC", SNOMEDCT: "SNOMED CT", ICD9: "ICD-9", ICD10: "ICD-10" } as const;
export type ObservedSystem = keyof typeof observedSystems;
const most = 30;

/** One code of the chosen system. Those of the practice's own list are here already; the others are looked for. */
export function FindCode({
  label,
  system,
  value,
  text,
  fault,
  readOnly,
  onFind,
}: {
  label: string;
  system: System | ObservedSystem;
  value: string;
  text: string;
  fault?: string | null | undefined;
  readOnly: boolean;
  onFind: (code: string, text: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const Search = useSettled(typed.trim(), 300);
  const isLong = Search.length >= 2;
  const inputs = { Query: { Search, Limit: most } };
  const how = (own: System | ObservedSystem) => ({ isOn: isLong && system === own, old });
  const { lists } = useLists("ProcedureCodes");
  const cpts = useApi("listCpts", inputs, how("CPT"));
  const hcpcses = useApi("listHcpcses", inputs, how("HCPCS"));
  const snomeds = useApi("listSnomeds", inputs, how("SNOMEDCT"));
  const loincs = useApi("listLoincs", inputs, how("LOINC"));
  const icd9s = useApi("listICD9s", inputs, how("ICD9"));
  const icd10s = useApi("listIcd10s", inputs, how("ICD10"));
  const answer = {
    CDT: undefined,
    CPT: cpts,
    HCPCS: hcpcses,
    SNOMEDCT: snomeds,
    LOINC: loincs,
    ICD9: icd9s,
    ICD10: icd10s,
  }[system];
  const row = (code: string | undefined, text: string | undefined) => ({ code: code ?? "", text: text ?? "" });
  const all: Record<System | ObservedSystem, () => readonly { code: string; text: string }[]> = {
    CDT: () =>
      (lists?.ProcedureCodes ?? [])
        .filter((one) => `${one.ProcCode} ${one.Descript}`.toLowerCase().includes(Search.toLowerCase()))
        .slice(0, most)
        .map((one) => row(one.ProcCode, one.Descript)),
    CPT: () => (cpts.data?.data.Items ?? []).map((one) => row(one.CptCode, one.Description)),
    HCPCS: () => (hcpcses.data?.data.Items ?? []).map((one) => row(one.HcpcsCode, one.DescriptionShort)),
    SNOMEDCT: () => (snomeds.data?.data.Items ?? []).map((one) => row(one.SnomedCode, one.Description)),
    LOINC: () => (loincs.data?.data.Items ?? []).map((one) => row(one.LoincCode, one.NameShort || one.NameLongCommon)),
    ICD9: () => (icd9s.data?.data.Items ?? []).map((one) => row(one.ICD9Code, one.Description)),
    ICD10: () => (icd10s.data?.data.Items ?? []).map((one) => row(one.Icd10Code, one.Description)),
  };
  const found = isLong ? all[system]() : [];
  const isCurrent = Search === typed.trim() && !answer?.isFetching;
  const says = !isLong
    ? "Type two letters or more."
    : answer?.error
      ? "The codes couldn't be read."
      : !isCurrent
        ? "Searching"
        : found.length === 0
          ? "Nothing found. The code system may not be imported."
          : `${found.length}${found.length === most ? " or more" : ""} found`;
  return (
    <FindField
      label={label}
      isWide
      value={value || null}
      fault={fault}
      text={[value, text !== value && text].filter(Boolean).join(" · ")}
      readOnly={readOnly}
      found={found.map((one) => ({ value: one.code, text: one.text, about: one.code }))}
      search={{ onType: setTyped, isCurrent, says }}
      onChange={(code) => {
        const one = found.find((each) => each.code === code);
        if (one) onFind(one.code, one.text);
      }}
    />
  );
}
