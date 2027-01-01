// SPDX-License-Identifier: AGPL-3.0-or-later
// The Family module: who the patient is, the family, recall, insurance, referrals, super family and clones. Patient fields and payor types are changed here.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import type { PageProps } from "../../../app/built";
import { useOpenPanel } from "../../../app/panels";
import { addressFor } from "../../../app/places";
import { programLinks } from "../../../app/program-links";
import { useRights } from "../../../app/rights";
import { PageHead } from "../../../ui/Card";
import { Actions } from "../Actions";
import { Clones } from "../Clones";
import { Contact } from "../Contact";
import { cardActions } from "../card-actions";
import { useFamilyChanges } from "../changes/useFamilyChanges";
import styles from "../Family.module.css";
import { Insurance } from "../Insurance";
import { divide } from "../information";
import { MemberCards } from "../MemberCards";
import { NoPatient, OnePatient, type ShownPatient, Stale } from "../OnePatient";
import { PatientFields } from "../PatientFields";
import { PatientInformation } from "../PatientInformation";
import { PayorTypes } from "../PayorTypes";
import { patientRows } from "../patient-rows";
import { Recall, Referrals } from "../RecallAndReferrals";
import { SuperFamily } from "../SuperFamily";
import { nameFL } from "../words";

/** One patient's page: with another patient everything begins anew. */
export default function Family({ number }: PageProps) {
  if (number)
    return (
      <OnePatient key={number} PatNum={number} title="Family">
        {(given) => <Shown {...given} />}
      </OnePatient>
    );
  return (
    <NoPatient page="Family" title="No patient is selected">
      Select a patient to see the family.
    </NoPatient>
  );
}

function Shown({ answer, patient, lists, trouble, onScreen }: ShownPatient) {
  const { PatNum } = answer;
  const router = useRouter();
  const { missing } = useRights();
  const actions = useMemo(
    () => cardActions(answer, { missing, isElsewhere: lists.isElsewhere, isFamilyElsewhere: lists.isFamilyElsewhere }),
    [answer, missing, lists],
  );
  const { contact, rest, fields } = useMemo(
    () => divide(patientRows(answer, patient, lists)),
    [answer, patient, lists],
  );
  const openPanel = useOpenPanel();
  const edit = () => void openPanel("patient-edit", { PatNum });
  const changes = useFamilyChanges({ answer, lists, onScreen });
  const referrals = useRef<HTMLDivElement>(null);
  const shared = { answer, lists };
  const hasSuperFamily = lists.isOn("ShowFeatureSuperfamilies");
  const hasClones = lists.isOn("ShowFeaturePatientClone");
  const hasPayorTypes = lists.fields("PatientInformation").some((field) => field.InternalName === "Payor Types");
  return (
    <div className={styles.page}>
      <div>
        <PageHead
          title="Family"
          actions={
            <Actions
              of={actions.page}
              more="More for this page"
              doing={{
                "Edit patient": edit,
                Communication: () => router.history.push(addressFor("communication", "", PatNum) ?? "/"),
              }}
              entries={programLinks(
                { ToolButItems: lists.all("ToolButItems"), Programs: lists.all("Programs") },
                "FamilyModule",
                PatNum,
              )}
            />
          }
        />
        {trouble && <Stale trouble={trouble} />}
      </div>
      <MemberCards {...shared} actions={actions.members} doing={changes.ofMember} />
      {/* The order in which one sees them is the order in which the keyboard goes through them, however many columns there are. */}
      <div className={styles.cards}>
        <Contact rows={contact} who={nameFL(patient)} actions={actions.contact} onEdit={edit} />
        {!lists.isOn("EasyHideInsurance") && <Insurance {...shared} onScreen={onScreen} actions={actions.insurance} />}
        <div className={styles.side}>
          <Recall {...shared} />
          <div ref={referrals} tabIndex={-1} className={styles.jump}>
            <Referrals {...shared} />
          </div>
        </div>
        <div className={styles.main}>
          <PatientInformation
            PatNum={PatNum}
            rows={rest}
            actions={actions.information}
            onEdit={edit}
            onReferrals={() => referrals.current?.focus()}
          />
          {(hasSuperFamily || hasClones) && (
            <div className={styles.pair}>
              {hasSuperFamily && (
                <SuperFamily {...shared} actions={actions["super family"]} doing={changes.ofSuperFamily} />
              )}
              {hasClones && <Clones {...shared} actions={actions.clones} doing={changes.ofClones} />}
            </div>
          )}
        </div>
        {(fields.length > 0 || hasPayorTypes) && (
          <div className={styles.side}>
            {fields.length > 0 && <PatientFields rows={fields} {...shared} onScreen={onScreen} />}
            {hasPayorTypes && (
              <PayorTypes PatNum={PatNum} lists={lists} onScreen={onScreen} actions={actions["payor types"]} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
