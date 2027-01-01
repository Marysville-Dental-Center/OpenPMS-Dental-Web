// SPDX-License-Identifier: AGPL-3.0-or-later
// What was seen in a visit, for a public health agency: syndromic surveillance (FormEhrAptObses, FormEhrAptObsEdit). The message itself is
// written by the Windows app.
import { useState } from "react";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { ChoiceField, Fields, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import styles from "./Ehr.module.css";
import {
  type AptFields,
  type AptObservation,
  aptFaults,
  aptQuestions,
  aptQuestionText,
  aptValueTypes,
  choicesOf,
  spaced,
  withType,
} from "./ehr";
import { FindCode, type ObservedSystem, observedSystems, useCodeNames } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";

interface Visit {
  AptNum: number;
  PatNum: number;
  ClinicNum: number | null;
}
const none: readonly AptObservation[] = [];
const old = { types: ["ehraptobs.*"] };

/** The address of the clinic, or of the practice: it isn't stored with the observation. */
function useFacility(ClinicNum: number | null): string {
  const { lists } = useLists("Clinics", "Prefs");
  if (!lists) return "";
  const pref = (name: string) => prefOf(lists.Prefs, name);
  const clinic =
    pref("EasyNoClinics") === "0" ? lists.Clinics.find((one) => one.ClinicNum === (ClinicNum ?? 0)) : undefined;
  const parts = clinic
    ? [clinic.Address, clinic.Address2, clinic.City, clinic.State, clinic.Zip]
    : ["PracticeAddress", "PracticeAddress2", "PracticeCity", "PracticeST", "PracticeZip"].map(pref);
  return parts.filter(Boolean).join(" ");
}

/** What a code says; the code itself where its system isn't imported. */
function useCodeText(system = "", code = ""): string {
  const nameOf = useCodeNames([{ system: system === "ICD10" ? "ICD10CM" : system, code }]);
  const isIcd9 = system === "ICD9" && code !== "";
  const icd9 = useApi("listICD9s", { Query: { ICD9Code: code } }, { isOn: isIcd9, old: { types: ["codesystem.*"] } });
  if (isIcd9) return icd9.data?.data.Items[0]?.Description || code;
  return nameOf({ system: system === "ICD10" ? "ICD10CM" : system, code }) || code;
}

function Value({ one, facility }: { one: AptObservation; facility: string }) {
  const text = useCodeText(one.ValCodeSystem, one.ValType === "Coded" ? one.ValReported : "");
  if (one.ValType === "Address") return facility;
  if (one.ValType === "Coded") return text;
  return [one.ValReported, one.UcumCode].filter(Boolean).join(" ");
}

export function ObservationsOfVisit({ onClose, ...visit }: Visit & { onClose: () => void }) {
  const { AptNum, PatNum, ClinicNum } = visit;
  const { open } = useSidePanel();
  const answer = useApi("listEhrAptObses", { Query: { AptNum, Limit: 1000 } }, { old });
  const facility = useFacility(ClinicNum);
  const openOne = (EhrAptObsNum: number | null) =>
    void open(
      (close) => (
        <ObservationPanel
          AptNum={AptNum}
          EhrAptObsNum={EhrAptObsNum}
          facility={facility}
          onChanged={() => void answer.refetch({ cancelRefetch: false })}
          onClose={close}
        />
      ),
      { name: `observation ${EhrAptObsNum ?? "new"} of ${PatNum}`, comesBack: true, keepsPage: true },
    );
  return (
    <Panel title="Appointment Observations" isWide onClose={onClose}>
      <div className={styles.stack}>
        <Bar kind="info">The HL7 message of these observations is exported in the Windows app.</Bar>
        <PartCard
          title="Observations"
          answer={answer}
          rows={answer.data?.data.Items ?? none}
          keyOf={(one) => one.EhrAptObsNum ?? 0}
          nameOf={(one) => aptQuestionText(one.IdentifyingCode)}
          onOpen={(one) => openOne(one.EhrAptObsNum ?? 0)}
          add={{ onPress: () => openOne(null) }}
          empty="Nothing has been entered for this appointment."
          columns={[
            { head: "Observation", show: (one) => aptQuestionText(one.IdentifyingCode) },
            {
              head: "Value Type",
              show: (one) =>
                [spaced(one.ValType ?? ""), observedSystems[one.ValCodeSystem as ObservedSystem]]
                  .filter(Boolean)
                  .join(" - "),
            },
            { head: "Value", show: (one) => <Value one={one} facility={facility} /> },
          ]}
        />
      </div>
    </Panel>
  );
}

function ObservationPanel({
  AptNum,
  EhrAptObsNum,
  facility,
  onChanged,
  onClose,
}: {
  AptNum: number;
  EhrAptObsNum: number | null;
  facility: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const title = "Edit Appointment Observation";
  const isNew = EhrAptObsNum === null;
  const Path = { EhrAptObsNum: EhrAptObsNum ?? 0 };
  const answer = useApi("getEhrAptObs", { Path }, { isOn: !isNew, old });
  const create = useSave("createEhrAptObs");
  const update = useSave("updateEhrAptObs");
  const remove = useSave("deleteEhrAptObs");
  if (!isNew && !answer.data)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  return (
    <RecordPanel
      title={title}
      isNew={isNew}
      answer={answer}
      fieldsOf={(one): AptFields => ({
        IdentifyingCode: one?.IdentifyingCode ?? "BodyTemp",
        ValType: one?.ValType ?? "Numeric",
        ValReported: one?.ValReported ?? "",
        ValCodeSystem: one?.ValCodeSystem ?? "",
        UcumCode: one?.UcumCode ?? "",
      })}
      check={aptFaults}
      send={(mine, changes, etag) =>
        isNew ? create.save({ Body: { AptNum, ...mine } }) : update.save({ Path, Body: changes }, { etag })
      }
      remove={{ text: "The observation is deleted.", send: (etag) => remove.save({ Path }, { etag }) }}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set }, readOnly) => (
        <Fields>
          <ChoiceField
            label="Observation Question"
            value={mine.IdentifyingCode}
            choices={aptQuestions.map(([value, text]) => ({ value, text }))}
            readOnly={readOnly}
            onChange={(IdentifyingCode) => set({ IdentifyingCode })}
          />
          <ChoiceField
            label="Value Type"
            value={mine.ValType}
            choices={choicesOf(aptValueTypes)}
            fault={faults.ValType}
            readOnly={readOnly}
            onChange={(ValType) => set(withType(ValType))}
          />
          <ValueFields mine={mine} fault={faults.ValReported} facility={facility} readOnly={readOnly} set={set} />
        </Fields>
      )}
    </RecordPanel>
  );
}

function ValueFields({
  mine,
  fault,
  facility,
  readOnly,
  set,
}: {
  mine: AptFields;
  fault: string | null | undefined;
  facility: string;
  readOnly: boolean;
  set: (change: Partial<AptFields>) => void;
}) {
  const [found, setFound] = useState<{ code: string; text: string } | null>(null);
  const isNumeric = mine.ValType === "Numeric";
  const isCoded = mine.ValType === "Coded";
  const ucums = useApi("listUcums", { Query: { Limit: 1000 } }, { isOn: isNumeric, old: { types: ["codesystem.*"] } });
  const stored = useCodeText(mine.ValCodeSystem, isCoded ? mine.ValReported : "");
  if (mine.ValType === "Address")
    return <TextField label="Facility Address" isWide value={facility} readOnly onChange={() => {}} />;
  if (isCoded) {
    const system = mine.ValCodeSystem in observedSystems ? (mine.ValCodeSystem as ObservedSystem) : "LOINC";
    return (
      <>
        <ChoiceField
          label="Value Code System"
          value={system}
          choices={Object.entries(observedSystems).map(([value, text]) => ({ value: value as ObservedSystem, text }))}
          readOnly={readOnly}
          onChange={(ValCodeSystem) => set({ ValCodeSystem, ValReported: "" })}
        />
        <FindCode
          label="Value"
          system={system}
          value={mine.ValReported}
          text={found?.code === mine.ValReported ? found.text : stored}
          fault={fault}
          readOnly={readOnly}
          onFind={(code, text) => {
            setFound({ code, text });
            set({ ValReported: code, ValCodeSystem: system });
          }}
        />
      </>
    );
  }
  // What is stored stays one of the choices, also where the units aren't imported.
  const units = new Set([mine.UcumCode, ...(ucums.data?.data.Items ?? []).map((one) => one.UcumCode ?? "")]);
  return (
    <>
      <TextField
        label="Value"
        value={mine.ValReported}
        maxLength={255}
        fault={fault}
        readOnly={readOnly}
        onChange={(ValReported) => set({ ValReported })}
      />
      {isNumeric && (
        <PickField
          label="Value Units"
          value={mine.UcumCode || null}
          none="none"
          choices={[...units].filter(Boolean).map((value) => ({ value, text: value }))}
          readOnly={readOnly}
          onChange={(UcumCode) => set({ UcumCode: UcumCode ?? "" })}
        />
      )}
    </>
  );
}
