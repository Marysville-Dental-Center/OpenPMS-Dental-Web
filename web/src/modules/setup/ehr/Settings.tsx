// SPDX-License-Identifier: AGPL-3.0-or-later
// EHR Settings, the time check, and encounters for days that are over (FormEhrSettings.cs, FormEhrTimeSynch.cs, FormEncounterTool.cs).

import { useState } from "react";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import { ifRead } from "../../../ui/wrong";
import { faultText } from "../asking";
import { rowOf } from "../preferences/edit";
import { SettingsPage } from "../preferences/SettingsPage";
import type { Preferences } from "../preferences/usePreferences";
import { DefaultCode, EhrCode } from "./EhrCode";
import { ehrPage, encounterSystems, problemSystems } from "./pages";

const hintOf = (title: string) => ehrPage.groups.find((one) => one.title === title)?.hint ?? "";
const encounter = ["CQMDefaultEncounterCodeSystem", "CQMDefaultEncounterCodeValue"] as const;
const codes = [
  { title: "Default Encounter Code", choices: encounterSystems, names: encounter },
  {
    title: "Default Pregnancy Diagnosis Code",
    choices: problemSystems,
    names: ["PregnancyDefaultCodeSystem", "PregnancyDefaultCodeValue"] as const,
  },
].map((one) => ({ ...one, hint: hintOf(one.title) }));

export const Settings = () => (
  <SettingsPage page={ehrPage} where="Setup > Chart > EHR">
    {(settings) => (
      <>
        {codes.map((one) => (
          <DefaultCode key={one.title} {...one} settings={settings} />
        ))}
        <Encounters settings={settings} />
      </>
    )}
  </SettingsPage>
);

function Encounters({ settings: { see, change } }: { settings: Preferences }) {
  const { missing } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const { save, isSaving } = useSave("createEncountersFromProcedures", { record: "the encounters" });
  const [from, setFrom] = useState<Day | null>(null);
  const [to, setTo] = useState<Day | null>(null);
  const [CodeSystem, setSystem] = useState("SNOMEDCT");
  const [CodeValue, setCode] = useState("");
  const why =
    !from || !to || from > to ? "Please enter a valid date range." : CodeValue ? undefined : "Please select a code.";
  const insert = async () => {
    if (!from || !to) return;
    const isSure = await ask({
      title: `Insert encounters from ${shortDate(from)} to ${shortDate(to)}?`,
      text: `One with the code ${CodeValue} for each patient, provider and day with a completed procedure, unless there is one already.`,
      yes: "Insert",
    });
    if (!isSure) return;
    const saved = await save({ Body: { DateFrom: from, DateTo: to, CodeValue, CodeSystem } });
    tell(
      saved.ok
        ? { kind: "done", text: `Number of encounters inserted: ${saved.data.Count}` }
        : { kind: "danger", text: faultText(saved.error) },
    );
    if (!saved.ok || see.now(encounter[1]) !== "none") return;
    const text = `New encounters then get the code ${CodeValue} by themselves. It counts once the settings are saved.`;
    if (!(await ask({ title: "Set this code as the default encounter code?", text, yes: "Set it" }))) return;
    for (const [name, value] of [
      [encounter[0], CodeSystem],
      [encounter[1], CodeValue],
    ] as const) {
      const row = rowOf(name);
      if (row) void change(row, value);
    }
  };
  return (
    <Card title="Encounters for days that are over">
      <Fields>
        <DateField label="From" value={from} onChange={ifRead(setFrom)} />
        <DateField label="To" value={to} onChange={ifRead(setTo)} />
      </Fields>
      <EhrCode
        label="Code"
        choices={encounterSystems.slice(1)}
        system={CodeSystem}
        code={CodeValue}
        onChange={(system, code) => {
          setSystem(system);
          setCode(code);
        }}
      />
      <div>
        <Button busy={isSaving} {...missing("SecurityAdmin")} {...(why && { why })} onPress={() => void insert()}>
          Insert Encs
        </Button>
      </div>
    </Card>
  );
}
