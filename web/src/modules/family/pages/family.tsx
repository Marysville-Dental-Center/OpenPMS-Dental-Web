// SPDX-License-Identifier: AGPL-3.0-or-later
// The Family module: who the patient is, the family, recall, insurance, referrals, super family and clones. It reads and changes nothing.
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { PageProps } from "../../../app/built";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { permissionName } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Empty, Failed, Loading } from "../../../ui/States";
import { Clones } from "../Clones";
import { type Trouble, useFamily } from "../data";
import styles from "../Family.module.css";
import { FamilyMembers } from "../FamilyMembers";
import { Insurance } from "../Insurance";
import { startsProgram } from "../later";
import type { Lists } from "../lists";
import { PatientInformation } from "../PatientInformation";
import { Picture } from "../Picture";
import { patientRows } from "../patient-rows";
import { RecallSection } from "../RecallSection";
import { Referrals } from "../Referrals";
import { SuperFamily } from "../SuperFamily";

/** One patient's page: with another patient everything begins anew. */
export default function Family({ number }: PageProps) {
  if (number) return <OnePatient key={number} PatNum={number} />;
  return <NoPatient title="No patient is selected">Select a patient to see the family.</NoPatient>;
}

function OnePatient({ PatNum }: { PatNum: number }) {
  const { lists, answer, trouble } = useFamily(PatNum);
  const patient = answer?.Family.Members.find((one) => one.PatNum === PatNum);
  const refused = trouble?.error instanceof ApiError ? trouble.error : undefined;

  if (refused?.status === 403) return <NotAllowed error={refused} />;
  const isGone = refused?.status === 404 && refused.code !== "operation_not_allowed";
  if (isGone || patient?.PatStatus === "Deleted")
    return <NoPatient title="No patient">Selected patient has been deleted by another workstation.</NoPatient>;
  if (lists && answer && patient) return <Shown answer={answer} patient={patient} lists={lists} trouble={trouble} />;
  return <Plain>{trouble ? <NoAnswer trouble={trouble} /> : <Loading>Loading...</Loading>}</Plain>;
}

/** Without a patient to show the page still has its name. */
const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <h1>Family</h1>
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

/** Room for two columns, the patient at the left and all else at the right: so many times the size of the letters, which are larger on a tablet. */
const wide = 66;

function useIsWide() {
  const box = useRef<HTMLDivElement>(null);
  const [isWide, setWide] = useState(true);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const look = () => {
      const letters = Number.parseFloat(getComputedStyle(element).fontSize) || 13;
      setWide(element.clientWidth >= wide * letters);
    };
    look();
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { box, isWide };
}

function Shown({
  answer,
  patient,
  lists,
  trouble,
}: {
  answer: Schemas["FamilyModule"];
  patient: Schemas["Patient"];
  lists: Lists;
  trouble: Trouble | null;
}) {
  const { box, isWide } = useIsWide();
  const rows = useMemo(() => patientRows(answer, patient, lists), [answer, patient, lists]);
  const shared = { answer, lists };
  const who = (
    <div key="who" className={styles.who}>
      {lists.hasPictures && <Picture document={answer.Picture} />}
      <PatientInformation rows={rows} />
    </div>
  );
  const members = <FamilyMembers key="members" {...shared} />;
  const recall = <RecallSection key="recall" {...shared} />;
  const referrals = <Referrals key="referrals" {...shared} />;
  const insurance = !lists.isOn("EasyHideInsurance") && <Insurance key="insurance" {...shared} />;
  const superFamily = lists.isOn("ShowFeatureSuperfamilies") && <SuperFamily key="super" {...shared} />;
  const clones = lists.isOn("ShowFeaturePatientClone") && <Clones key="clones" {...shared} />;
  const programs = lists
    .all("ToolButItems")
    .filter((one) => one.ToolBar === "FamilyModule" && lists.find("Programs", "ProgramNum", one.ProgramNum)?.Enabled);
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>Family</h1>
        {programs.map((one) => (
          <Button key={one.ToolButItemNum} kind="subtle" {...startsProgram}>
            {one.ButtonText}
          </Button>
        ))}
      </header>
      {trouble && (
        <Bar kind="warning" actions={<Button onPress={trouble.again}>Try again</Button>}>
          {`${troubleOf(trouble.error).title}. What you see may have changed since.`}
        </Bar>
      )}
      {/* The order in which one sees them is the order in which the keyboard goes through them. */}
      <div ref={box} className={isWide ? styles.wide : styles.narrow}>
        {isWide ? (
          <>
            <div className={styles.column}>{[who, referrals]}</div>
            <div className={styles.column}>{[members, recall, insurance, superFamily, clones]}</div>
          </>
        ) : (
          [who, members, insurance, recall, referrals, superFamily, clones]
        )}
      </div>
    </div>
  );
}
