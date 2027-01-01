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
import { ChoiceField, Fields, TextField } from "../../../ui/Field";
import { ifRead } from "../../../ui/wrong";
import { faultText } from "../asking";
import { SettingsPage } from "../preferences/SettingsPage";
import { ehrPage, encounterSystems } from "./pages";

export const Settings = () => (
  <SettingsPage page={ehrPage} where="Setup > Chart > EHR">
    {() => <Encounters />}
  </SettingsPage>
);

function Encounters() {
  const { missing } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const { save, isSaving } = useSave("createEncountersFromProcedures", { record: "the encounters" });
  const [from, setFrom] = useState<Day | null>(null);
  const [to, setTo] = useState<Day | null>(null);
  const [CodeSystem, setSystem] = useState("SNOMEDCT");
  const [CodeValue, setCode] = useState("");
  const why =
    !from || !to || from > to
      ? "Please enter a valid date range."
      : CodeValue.trim()
        ? undefined
        : "Please select a code.";
  const insert = async () => {
    if (!from || !to) return;
    const isSure = await ask({
      title: `Insert encounters from ${shortDate(from)} to ${shortDate(to)}?`,
      text: `One with the code ${CodeValue.trim()} for each patient, provider and day with a completed procedure, unless there is one already.`,
      yes: "Insert",
    });
    if (!isSure) return;
    const saved = await save({ Body: { DateFrom: from, DateTo: to, CodeValue: CodeValue.trim(), CodeSystem } });
    tell(
      saved.ok
        ? { kind: "done", text: `Number of encounters inserted: ${saved.data.Count}` }
        : { kind: "danger", text: faultText(saved.error) },
    );
  };
  return (
    <Card title="Encounters for days that are over">
      <Fields>
        <DateField label="From" value={from} onChange={ifRead(setFrom)} />
        <DateField label="To" value={to} onChange={ifRead(setTo)} />
        <ChoiceField
          label="Code system"
          value={CodeSystem}
          choices={encounterSystems.slice(1).map(([value, text]) => ({ value, text }))}
          onChange={setSystem}
        />
        <TextField label="Code" maxLength={30} value={CodeValue} onChange={setCode} />
      </Fields>
      <div>
        <Button busy={isSaving} {...missing("SecurityAdmin")} {...(why && { why })} onPress={() => void insert()}>
          Insert Encs
        </Button>
      </div>
    </Card>
  );
}
