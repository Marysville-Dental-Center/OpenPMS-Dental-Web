// SPDX-License-Identifier: AGPL-3.0-or-later
// What the pages of one patient have in common: reading the family, and what to say when there is nobody to show.
import type { ReactNode } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { permissionName } from "../../app/rights";
import { SelectPatient } from "../../app/SelectPatient";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { Empty, Failed, Loading } from "../../ui/States";
import { type OnScreen, type Trouble, useFamily } from "./data";
import styles from "./Family.module.css";
import type { Lists } from "./lists";

export interface ShownPatient {
  answer: Schemas["FamilyModule"];
  patient: Schemas["Patient"];
  lists: Lists;
  trouble: Trouble | null;
  onScreen: OnScreen;
}

/** Reads the family, and shows the page once there is a patient to show. */
export function OnePatient({
  PatNum,
  title,
  children,
}: {
  PatNum: number;
  /** Of the page. */
  title: string;
  children: (given: ShownPatient) => ReactNode;
}) {
  const { lists, answer, lock, trouble, onScreen } = useFamily(PatNum);
  const patient = answer?.Family.Members.find((one) => one.PatNum === PatNum);
  const refused = trouble?.error instanceof ApiError ? trouble.error : undefined;

  if (lock)
    return (
      <NoPatient page={title} title="Not authorized">
        {lock}
      </NoPatient>
    );
  if (refused?.status === 403) return <NotAllowed page={title} error={refused} />;
  const isGone = refused?.status === 404 && refused.code !== "operation_not_allowed";
  if (isGone || patient?.PatStatus === "Deleted")
    return (
      <NoPatient page={title} title="No patient">
        Selected patient has been deleted by another workstation.
      </NoPatient>
    );
  if (lists && answer && patient) return children({ answer, patient, lists, trouble, onScreen });
  return <Plain page={title}>{trouble ? <NoAnswer trouble={trouble} /> : <Loading>Loading...</Loading>}</Plain>;
}

/** Without a patient to show the page still has its name. */
const Plain = ({ page, children }: { page: string; children: ReactNode }) => (
  <div className={styles.page}>
    <PageHead title={page} />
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

export function NoPatient({ page, title, children }: { page: string; title: string; children: string }) {
  const { open } = useSidePanel();
  return (
    <Plain page={page}>
      <Empty title={title}>
        <p>{children}</p>
        <Button onPress={() => void open(<SelectPatient />)}>Select Patient</Button>
      </Empty>
    </Plain>
  );
}

/** Which permission is missing: as the answer names it. */
function NotAllowed({ page, error }: { page: string; error: ApiError }) {
  const isArchived = error.code === "patient_archived";
  const usual = permissionName(isArchived ? "ArchivedPatientSelect" : "FamilyModule");
  return (
    <NoPatient page={page} title={isArchived ? "This patient is archived" : "Not authorized"}>
      {error.problem.Permissions?.length ? troubleOf(error).text : `You need the permission "${usual}".`}
    </NoPatient>
  );
}

/** There is no newer answer: what one sees stays. */
export const Stale = ({ trouble }: { trouble: Trouble }) => (
  <Bar kind="warning" actions={<Button onPress={trouble.again}>Retry</Button>}>
    {`${troubleOf(trouble.error).title}. What you see may have changed since.`}
  </Bar>
);
