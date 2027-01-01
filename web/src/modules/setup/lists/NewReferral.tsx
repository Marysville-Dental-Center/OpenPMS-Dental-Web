// SPDX-License-Identifier: AGPL-3.0-or-later
// The first question of a new referral source: is it a patient?
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { PatientField } from "../../../app/PatientField";
import { AskPatient } from "../../../app/SelectPatient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { faultText } from "../asking";
import { type Draft, draftOf, ofPatient, type Referral } from "./referral";

/** Whoever is a patient already is taken from there; who is a source already is opened. */
export function NewReferral({
  referrals,
  onOld,
  onNew,
  onClose,
}: {
  referrals: readonly Referral[];
  onOld: (referral: Referral) => void;
  onNew: (first: { PatNum: number | null; draft: Draft }) => void;
  onClose: () => void;
}) {
  const [patient, setPatient] = useState<number | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [isReading, setReading] = useState(false);
  const take = async (PatNum: number) => {
    const old = referrals.find((one) => one.PatNum === PatNum);
    if (old) return onOld(old);
    setReading(true);
    try {
      const { data } = await askApi("getPatient", { Path: { PatNum } });
      onNew({ PatNum, draft: draftOf(ofPatient(data)) });
    } catch (error) {
      setFault(faultText(error));
    }
    setReading(false);
  };
  return (
    <Panel title="Add Referral" message={fault && <Bar kind="danger">{fault}</Bar>} onClose={onClose}>
      <h3>Is the referral source an existing patient?</h3>
      <PatientField label="Yes, this one" value={patient} onChange={setPatient} />
      <p>
        <AskPatient onSelect={setPatient} />
      </p>
      <p>
        <Button
          kind="primary"
          busy={isReading}
          {...(patient === null && { why: "Choose the patient first." })}
          onPress={() => patient !== null && void take(patient)}
        >
          Take this patient
        </Button>
      </p>
      <p>
        <Button onPress={() => onNew({ PatNum: null, draft: draftOf({}) })}>No, somebody else</Button>
      </p>
    </Panel>
  );
}
