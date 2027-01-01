// SPDX-License-Identifier: AGPL-3.0-or-later
// Referrals (FrmReferralSelect.xaml.cs): doctors, patients and other sources in one list.

import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useCallEntry } from "../../../app/call";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, prefOf, useLists } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain, versionShown } from "../asking";
import styles from "./Lists.module.css";
import { ReferralPanel } from "./ReferralPanel";
import { Rows } from "./Rows";
import {
  type ClinicSieve,
  draftOf,
  isOfClinic,
  ofPatient,
  type Referral,
  type Sieve,
  showsReferral,
  wordsIn,
} from "./referral";
import { inOrder } from "./rules";

const start: Sieve = { Patient: true, Doctor: true, Other: true, "Preferred Only": false, Hidden: false };

export function Referrals() {
  const { lists, error, refetch } = useLists("Referrals", "Defs", "Prefs", "Clinics", "SheetDefs", "Userods");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const me = useApi("getAuthMe", {}).data?.data;
  const hasClinics = prefOf(lists?.Prefs ?? [], "EasyNoClinics") === "0";
  const links = useApi(
    "listReferralClinicLinks",
    { Query: { Limit: 1000 } },
    { isOn: hasClinics, old: { types: ["referral.*"] } },
  );
  const erase = useSave("deleteReferral");
  const again = useListsAgain();
  const [changed, setChanged] = useState<Partial<Sieve>>({});
  const [clinic, setClinic] = useState<ClinicSieve>("all");
  const sieve = {
    ...start,
    "Preferred Only": prefOf(lists?.Prefs ?? [], "ShowPreferedReferrals") === "1",
    ...changed,
  };
  const may = me?.Clinics.IsRestricted ? me.Clinics.ClinicNums : null;
  const clinics = useClinics(lists)?.shown ?? [];
  const specialties = defsOf(lists?.Defs ?? [], "ProviderSpecialties", { withHidden: true });
  const isReady = lists && me && (!hasClinics || links.data);
  const rows = isReady
    ? inOrder(
        lists.Referrals.filter(
          (row) =>
            showsReferral(row, sieve) &&
            (!hasClinics || isOfClinic(row.ReferralNum, links.data?.data.Items ?? [], clinic, may)),
        ),
        (row) => [row.LName, row.FName],
      )
    : undefined;
  const call = useCallEntry();
  const remove = async (row: Referral): Promise<string | null> => {
    const Path = { ReferralNum: row.ReferralNum };
    const { etag, fault } = await versionShown<object>(() => askApi("getReferral", { Path }), row);
    if (fault) return fault;
    const saved = await erase.save({ Path }, { etag });
    again("Referrals");
    return saved.ok ? null : faultText(saved.error);
  };
  const shared = lists && {
    lists,
    clinics: hasClinics ? clinics : null,
    onClose: close,
    onSaved: () => {
      again("Referrals");
      if (hasClinics) void links.refetch();
    },
  };
  return (
    <Rows<Referral, object>
      title="Referrals"
      one="referral"
      rows={rows}
      error={error ?? links.error}
      onRetry={() => {
        refetch();
        void links.refetch();
      }}
      allowed={missing("ReferralAdd")}
      allowedDelete={missing("ReferralEdit")}
      rowKey={(row) => row.ReferralNum}
      nameOf={(row) => [row.FName, row.LName].filter(Boolean).join(" ")}
      menuOf={(row) => [call(row.Telephone, [row.FName, row.LName].filter(Boolean).join(" "))]}
      wordsOf={wordsIn}
      isQuiet={(row) => row.IsHidden}
      columns={[
        { id: "last", head: "LastName", kind: "show", show: (row) => row.LName },
        { id: "first", head: "FirstName", kind: "show", show: (row) => row.FName },
        { id: "middle", head: "MI", kind: "show", isExtra: "wide", show: (row) => row.MName.slice(0, 1).toUpperCase() },
        { id: "title", head: "Title", kind: "show", isExtra: true, show: (row) => row.Title },
        {
          id: "specialty",
          head: "Specialty",
          kind: "show",
          isExtra: true,
          show: (row) => row.IsDoctor && specialties.find(({ DefNum }) => DefNum === row.Specialty)?.ItemName,
        },
        { id: "business", head: "Business Name", kind: "show", show: (row) => row.BusinessName },
        { id: "note", head: "Note", kind: "show", isExtra: "wide", show: (row) => row.Note },
        {
          id: "marks",
          head: "Marks",
          kind: "show",
          show: (row) => (
            <span className={styles.marks}>
              {row.PatNum && <Mark kind="accent">Patient</Mark>}
              {row.IsPreferred && <Mark>Preferred</Mark>}
              {row.IsHidden && <Mark>Hidden</Mark>}
            </span>
          ),
        },
      ]}
      sieve={
        <>
          {hasClinics && (
            <ChoiceField
              label="Clinic"
              value={clinic}
              choices={[
                { value: "all", text: "All" },
                { value: "none", text: "Unassigned" },
                ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
              ]}
              onChange={(value) => setClinic(value as ClinicSieve)}
            />
          )}
          {(Object.keys(start) as (keyof Sieve)[]).map((name) => (
            <CheckField
              key={name}
              label={name}
              checked={sieve[name]}
              onChange={(isOn) => setChanged({ ...changed, [name]: isOn })}
            />
          ))}
        </>
      }
      remove={remove}
      removeText="Not while a patient, a claim or a procedure names it. Then it can be hidden instead."
      panelOf={(row, removeAsked) => {
        if (!shared) return null;
        if (row) return <ReferralPanel {...shared} number={row.ReferralNum} remove={removeAsked} />;
        return (
          <NewReferral
            referrals={shared.lists.Referrals}
            onOld={(old) =>
              void open(
                <ReferralPanel key={old.ReferralNum} {...shared} number={old.ReferralNum} remove={() => remove(old)} />,
              )
            }
            onNew={(first) => void open(<ReferralPanel key="new" {...shared} first={first} />)}
            onClose={close}
          />
        );
      }}
    />
  );
}

/** Whoever is a patient already is taken from there; who is a source already is opened. */
function NewReferral({
  referrals,
  onOld,
  onNew,
  onClose,
}: {
  referrals: readonly Referral[];
  onOld: (referral: Referral) => void;
  onNew: (first: { PatNum: number | null; draft: ReturnType<typeof draftOf> }) => void;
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
