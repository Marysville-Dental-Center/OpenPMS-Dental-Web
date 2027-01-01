// SPDX-License-Identifier: AGPL-3.0-or-later
// The Family module: who the patient is, the family, recall, insurance, referrals, super family and clones. Patient fields and payor types are changed here.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useRef } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { PageProps } from "../../../app/built";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { addressFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { permissionName, useRights } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import { Actions } from "../Actions";
import { Clones } from "../Clones";
import { Contact } from "../Contact";
import { cardActions } from "../card-actions";
import { type OnScreen, type Trouble, useFamily } from "../data";
import styles from "../Family.module.css";
import { Insurance } from "../Insurance";
import { divide } from "../information";
import type { Lists } from "../lists";
import { MemberCards } from "../MemberCards";
import { PatientFields } from "../PatientFields";
import { PatientInformation } from "../PatientInformation";
import { PayorTypes } from "../PayorTypes";
import { patientRows } from "../patient-rows";
import { programLinks } from "../program-links";
import { Recall, Referrals } from "../RecallAndReferrals";
import { SuperFamily } from "../SuperFamily";

/** One patient's page: with another patient everything begins anew. */
export default function Family({ number }: PageProps) {
  if (number) return <OnePatient key={number} PatNum={number} />;
  return <NoPatient title="No patient is selected">Select a patient to see the family.</NoPatient>;
}

function OnePatient({ PatNum }: { PatNum: number }) {
  const { lists, answer, trouble, onScreen } = useFamily(PatNum);
  const patient = answer?.Family.Members.find((one) => one.PatNum === PatNum);
  const refused = trouble?.error instanceof ApiError ? trouble.error : undefined;

  if (refused?.status === 403) return <NotAllowed error={refused} />;
  const isGone = refused?.status === 404 && refused.code !== "operation_not_allowed";
  if (isGone || patient?.PatStatus === "Deleted")
    return <NoPatient title="No patient">Selected patient has been deleted by another workstation.</NoPatient>;
  if (lists && answer && patient) return <Shown {...{ answer, patient, lists, trouble, onScreen }} />;
  return <Plain>{trouble ? <NoAnswer trouble={trouble} /> : <Loading>Loading...</Loading>}</Plain>;
}

/** Without a patient to show the page still has its name. */
const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <PageHead title="Family" />
    {children}
  </div>
);

function NoAnswer({ trouble: { error, again, isTrying } }: { trouble: Trouble }) {
  const { title, text, request, isAway } = troubleOf(error);
  return (
    <Failed title="The patient cannot be shown now." request={request} onRetry={again}>
      <p>{isAway ? `${title}.` : [title, text].filter(Boolean).join(". ")}</p>
      {isTrying && <p>Open PMS keeps trying. The patient shows here as soon as there is an answer.</p>}
    </Failed>
  );
}

function NoPatient({ title, children }: { title: string; children: string }) {
  const { open } = useSidePanel();
  return (
    <Plain>
      <Empty title={title}>
        <p>{children}</p>
        <Button onPress={() => void open(<SelectPatient />)}>Select Patient</Button>
      </Empty>
    </Plain>
  );
}

/** Which permission is missing: as the answer names it. */
function NotAllowed({ error }: { error: ApiError }) {
  const isArchived = error.code === "patient_archived";
  const usual = permissionName(isArchived ? "ArchivedPatientSelect" : "FamilyModule");
  return (
    <NoPatient title={isArchived ? "This patient is archived" : "Not authorized"}>
      {error.problem.Permissions?.length ? troubleOf(error).text : `You need the permission "${usual}".`}
    </NoPatient>
  );
}

function Shown({
  answer,
  patient,
  lists,
  trouble,
  onScreen,
}: {
  answer: Schemas["FamilyModule"];
  patient: Schemas["Patient"];
  lists: Lists;
  trouble: Trouble | null;
  onScreen: OnScreen;
}) {
  const { PatNum } = answer;
  const router = useRouter();
  const { missing } = useRights();
  const actions = useMemo(
    () => cardActions(answer, { missing, isElsewhere: lists.isElsewhere }),
    [answer, missing, lists],
  );
  const { contact, rest, fields } = useMemo(
    () => divide(patientRows(answer, patient, lists)),
    [answer, patient, lists],
  );
  const openPanel = useOpenPanel();
  const edit = () => void openPanel("patient-edit", { PatNum });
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
              entries={programLinks(lists, PatNum)}
            />
          }
        />
        {trouble && (
          <Bar kind="warning" actions={<Button onPress={trouble.again}>Retry</Button>}>
            {`${troubleOf(trouble.error).title}. What you see may have changed since.`}
          </Bar>
        )}
      </div>
      <MemberCards {...shared} actions={actions.members} />
      {/* The order in which one sees them is the order in which the keyboard goes through them, however many columns there are. */}
      <div className={styles.cards}>
        <Contact rows={contact} actions={actions.contact} onEdit={edit} />
        {!lists.isOn("EasyHideInsurance") && <Insurance {...shared} actions={actions.insurance} />}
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
              {hasSuperFamily && <SuperFamily {...shared} actions={actions["super family"]} />}
              {hasClones && <Clones {...shared} actions={actions.clones} />}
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
