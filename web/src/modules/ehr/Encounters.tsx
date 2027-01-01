// SPDX-License-Identifier: AGPL-3.0-or-later
// Encounters: when a provider saw the patient, with a code of one of four code systems.
import { useState } from "react";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useSave } from "../../app/saving";
import { DateField } from "../../ui/DateField";
import { shortDate, useToday } from "../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../ui/Field";
import type { Encounter } from "./ehr";
import { FindCode, ProviderField, type System, systems } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";

const title = "Encounter Info";
const none: readonly never[] = [];

export function Encounters({ PatNum, PriProv }: { PatNum: number; PriProv: number | null }) {
  const { open, close } = useSidePanel();
  const { lists } = useLists("Providers");
  const answer = useApi(
    "listEncounters",
    { Query: { PatNum, Limit: 1000 } },
    { old: { types: ["encounter.*"], PatNum } },
  );
  const rows = (answer.data?.data.Items ?? none).toSorted((one: Encounter, other: Encounter) =>
    (other.DateEncounter ?? "").localeCompare(one.DateEncounter ?? ""),
  );
  const openOne = (EncounterNum: number | null) =>
    void open(
      <EncounterPanel
        PatNum={PatNum}
        PriProv={PriProv}
        EncounterNum={EncounterNum}
        onChanged={() => void answer.refetch({ cancelRefetch: false })}
        onClose={close}
      />,
      { name: `encounter ${EncounterNum ?? "new"}` },
    );
  return (
    <PartCard<Encounter>
      title="Encounters"
      answer={answer}
      rows={rows}
      keyOf={(one) => one.EncounterNum ?? 0}
      nameOf={(one) => one.CodeDescription || one.CodeValue || "encounter"}
      onOpen={(one) => openOne(one.EncounterNum ?? 0)}
      add={{ onPress: () => openOne(null) }}
      empty="No encounters are entered yet."
      columns={[
        { head: "Date", show: (one) => shortDate(one.DateEncounter) || "No date" },
        { head: "Prov", show: (one) => lists?.Providers.find((him) => him.ProvNum === one.ProvNum)?.Abbr },
        {
          head: "Code",
          show: (one) => [one.CodeValue, one.CodeSystem && `(${one.CodeSystem})`].filter(Boolean).join(" "),
        },
        { head: "Description", show: (one) => one.CodeDescription },
        { head: "Note", show: (one) => one.Note },
      ]}
    />
  );
}

function EncounterPanel({
  PatNum,
  PriProv,
  EncounterNum,
  onChanged,
  onClose,
}: {
  PatNum: number;
  PriProv: number | null;
  EncounterNum: number | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { lists } = useLists("Providers", "ProcedureCodes");
  const Path = { EncounterNum: EncounterNum ?? 0 };
  const isNew = EncounterNum === null;
  const answer = useApi("getEncounter", { Path }, { isOn: !isNew, old: { types: ["encounter.*"], PatNum } });
  const create = useSave("createEncounter");
  const update = useSave("updateEncounter");
  const remove = useSave("deleteEncounter");
  const one = answer.data?.data;
  const [found, setFound] = useState<{ code: string; text: string } | null>(null);
  if ((!isNew && !one) || !lists)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  return (
    <RecordPanel
      title={title}
      isNew={isNew}
      answer={answer}
      fieldsOf={(one) => ({
        DateEncounter: one ? (one.DateEncounter ?? null) : today,
        ProvNum: one ? (one.ProvNum ?? null) : PriProv,
        CodeSystem: one?.CodeSystem ?? "CDT",
        CodeValue: one?.CodeValue ?? "",
        Note: one?.Note ?? "",
      })}
      check={(mine) => ({
        DateEncounter: !mine.DateEncounter && (isNew || one?.DateEncounter) ? "You must enter a valid date" : null,
        CodeValue: mine.CodeValue ? null : "You must select a code",
        ProvNum: mine.ProvNum ? null : "You must select a provider",
      })}
      send={(mine, changes, etag) =>
        isNew ? create.save({ Body: { PatNum, ...mine } }) : update.save({ Path, Body: changes }, { etag })
      }
      remove={{ text: "The encounter is deleted.", send: (etag) => remove.save({ Path }, { etag }) }}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => {
        const own = lists.ProcedureCodes.find((code) => mine.CodeSystem === "CDT" && code.ProcCode === mine.CodeValue);
        const text =
          (found?.code === mine.CodeValue && found.text) ||
          own?.Descript ||
          (one?.CodeValue === mine.CodeValue && one.CodeDescription) ||
          mine.CodeValue;
        return (
          <Fields>
            <DateField
              label="Date"
              value={mine.DateEncounter}
              readOnly={readOnly}
              fault={faults.DateEncounter}
              onChange={take("DateEncounter")}
            />
            <ProviderField
              value={mine.ProvNum}
              fault={faults.ProvNum}
              providers={lists.Providers}
              readOnly={readOnly}
              onChange={(ProvNum) => set({ ProvNum })}
            />
            <ChoiceField
              label="Code System"
              value={mine.CodeSystem}
              choices={Object.entries(systems).map(([value, name]) => ({ value, text: name }))}
              readOnly={readOnly}
              onChange={(CodeSystem) => set({ CodeSystem, CodeValue: "" })}
            />
            <FindCode
              key={mine.CodeSystem}
              label="Code"
              system={mine.CodeSystem in systems ? (mine.CodeSystem as System) : "CDT"}
              value={mine.CodeValue}
              fault={faults.CodeValue}
              text={text}
              readOnly={readOnly}
              onFind={(code, name) => {
                setFound({ code, text: name });
                set({ CodeValue: code });
              }}
            />
            <NoteField label="Note" value={mine.Note} readOnly={readOnly} onChange={(Note) => set({ Note })} />
          </Fields>
        );
      }}
    </RecordPanel>
  );
}
