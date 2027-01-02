// SPDX-License-Identifier: AGPL-3.0-or-later
// A code with the code system that it is of, picked from the tables that the practice has imported, or from its procedure codes.
import { useLists } from "../../../app/lists";
import { Card } from "../../../ui/Card";
import { ChoiceField, Fields } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { CodeField, type System } from "../clinical/CodeField";
import { rowOf } from "../preferences/edit";
import styles from "../preferences/Preferences.module.css";
import type { Preferences } from "../preferences/usePreferences";

const systems: Readonly<Record<string, System>> = {
  SNOMEDCT: "snomed",
  HCPCS: "hcpcs",
  CPT: "cpt",
  ICD9CM: "icd9",
  ICD10CM: "icd10",
};
export type Choices = readonly (readonly [value: string, text: string])[];

export function EhrCode({
  label,
  choices,
  system,
  code,
  why,
  onChange,
}: {
  label: string;
  choices: Choices;
  system: string;
  /** An empty text is none. */
  code: string;
  /** Why it can't be changed. */
  why?: string | undefined;
  onChange: (system: string, code: string) => void;
}) {
  const { lists } = useLists("ProcedureCodes");
  const own = lists?.ProcedureCodes ?? [];
  // One that the practice doesn't have any more stays as it is.
  const isGone = system === "CDT" && code !== "" && lists && !own.some(({ ProcCode }) => ProcCode === code);
  const codes = [...own, ...(isGone ? [{ CodeNum: -1, ProcCode: code, Descript: "Not in the list of codes" }] : [])];
  const common = { label, hint: why, readOnly: why !== undefined };
  const table = systems[system];
  return (
    <Fields>
      <ChoiceField
        label={`${label}: code system`}
        value={system}
        readOnly={common.readOnly}
        choices={choices.map(([value, text]) => ({ value, text }))}
        onChange={(next) => onChange(next, "")}
      />
      {table ? (
        // newest: what was typed for another system goes with it
        <CodeField key={system} {...common} system={table} value={code} onChange={(next) => onChange(system, next)} />
      ) : (
        system === "CDT" && (
          <PickField
            {...common}
            canBeNone
            none="None"
            value={codes.find(({ ProcCode }) => ProcCode === code)?.CodeNum ?? null}
            choices={codes.map(({ CodeNum, ProcCode, Descript }) => ({
              value: CodeNum,
              text: Descript,
              short: ProcCode,
            }))}
            onChange={(key) => onChange(system, codes.find(({ CodeNum }) => CodeNum === key)?.ProcCode ?? "")}
          />
        )
      )}
    </Fields>
  );
}

/** Two settings that belong together: none is stored as "none". */
export function DefaultCode({
  title,
  hint,
  choices,
  names: [systemName, codeName],
  settings: { see, change, lockOf, draft },
}: {
  title: string;
  hint: string;
  choices: Choices;
  names: readonly [system: string, code: string];
  settings: Preferences;
}) {
  const system = rowOf(systemName);
  const code = rowOf(codeName);
  const now = see.now(codeName);
  if (!system || !code) return null;
  return (
    <Card title={title} level={3}>
      <p className={styles.hint}>{hint}</p>
      <EhrCode
        label={title}
        choices={choices}
        system={see.now(systemName)}
        code={now === "none" ? "" : now}
        why={lockOf(code)}
        onChange={(nextSystem, next) => {
          void change(system, nextSystem);
          void change(code, next || "none");
        }}
      />
      {(draft[systemName] || draft[codeName]) && <p className={styles.hint}>Changed, not saved yet</p>}
    </Card>
  );
}
