// SPDX-License-Identifier: AGPL-3.0-or-later
// The panels of a plan: a current one with its two lists of procedures, and a saved one. To read only.
import { type ReactNode, useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { nameOf } from "../../app/patient";
import { Bar } from "../../ui/Bar";
import { shortDate } from "../../ui/dates";
import { Fields, NoteField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { Later, laterEntry } from "./Later";
import type { Lists } from "./lists";
import { dayOf, type PlanProcedure, procedureLists } from "./plans";
import { refusalOf, useLists } from "./reading";
import styles from "./TreatmentPlan.module.css";

const nothing = () => {};

/** A value that can't be changed here. */
export const Shown = ({ label, children }: { label: string; children: string }) => (
  <TextField label={label} value={children} onChange={nothing} readOnly />
);

/** What a panel has read: that, or why there is nothing, or that it is gone meanwhile while one still sees what it was. */
export function Read<T>({
  data,
  error,
  retry,
  gone,
  children,
}: {
  data: T | undefined;
  error: unknown;
  retry: () => void;
  /** Said when the record isn't there any more. */
  gone: string;
  children: (data: T) => ReactNode;
}) {
  const isGone = error instanceof ApiError && error.status === 404;
  const refusal = error && !isGone ? refusalOf(error) : null;
  if (isGone && data === undefined) return <Bar kind="warning">{gone}</Bar>;
  if (refusal && (refusal.isFinal || data === undefined))
    return (
      <Failed title={refusal.title} request={refusal.request} onRetry={retry}>
        <p>{refusal.text}</p>
      </Failed>
    );
  if (data === undefined) return <Loading />;
  return (
    <>
      {isGone && <Bar kind="warning">{gone}</Bar>}
      {children(data)}
    </>
  );
}

export const gone = "This treatment plan was deleted by someone else.";

// ---- An active or inactive plan ---------------------------------------------------------------------------------------------------

const columns: readonly Column<PlanProcedure>[] = [
  { id: "status", head: "Status", width: 48, text: (row) => row.status },
  { id: "tooth", head: "Tth", width: 36, text: (row) => row.tooth },
  { id: "area", head: "Surf", width: 44, text: (row) => row.area },
  { id: "code", head: "Code", width: 50, text: (row) => row.code },
  { id: "description", head: "Description", width: 90, grow: 1, isWrapped: true, text: (row) => row.description },
  { id: "plans", head: "TPs", width: 36, align: "center", text: (row) => String(row.plans) },
  { id: "appointments", head: "Apt", width: 36, align: "center", text: (row) => row.appointments },
];
const procedureKey = (row: PlanProcedure) => row.ProcNum;
const menu = () => [laterEntry("Go To Appointment"), laterEntry("Go To Planned Appointment")];

function ProcedureList({ title, rows, action }: { title: string; rows: readonly PlanProcedure[]; action: ReactNode }) {
  const [filter, setFilter] = useState("");
  const wanted = filter.trim().toLowerCase();
  const fits = rows.filter((row) =>
    [row.tooth, row.code, row.description].some((text) => text.toLowerCase().includes(wanted)),
  );
  return (
    <Section title={title} actions={action}>
      <TextField
        label={`Filter ${title}`}
        labelHidden
        type="search"
        placeholder="Filter by tooth, code or description"
        value={filter}
        onChange={setFilter}
      />
      <div className={styles.list}>
        <Grid
          label={title}
          rows={fits}
          columns={columns}
          rowKey={procedureKey}
          selection="many"
          menu={menu}
          empty={rows.length > 0 ? "Nothing fits the filter." : "None."}
        />
      </div>
    </Section>
  );
}

export function CurrentPlanPanel({
  PatNum,
  TreatPlanNum,
  onClose,
}: {
  PatNum: number;
  TreatPlanNum: number;
  onClose: () => void;
}) {
  const answer = useApi(
    "getTreatPlanEdit",
    { Path: { PatNum }, Query: { TreatPlanNum } },
    { shown: { PatNums: [PatNum] } },
  );
  const { lists, error, retry } = useLists();
  const window = answer.data?.data;
  const plan = window?.TreatPlan;
  const isUnassigned = TreatPlanNum === window?.TreatPlanNumUnassigned;
  const both = useMemo(() => window && lists && procedureLists(window, lists), [window, lists]);
  return (
    <Panel
      title={plan?.Heading || "Treatment Plan"}
      about={plan && `${plan.TPStatus}. To read here; it is changed in the Windows app.`}
      onClose={onClose}
      buttons={
        <>
          <Later>Make Active Treatment Plan</Later>
          {!isUnassigned && <Later>Delete</Later>}
        </>
      }
    >
      <Read
        data={both}
        error={answer.error ?? error}
        retry={() => {
          void answer.refetch();
          if (error) retry();
        }}
        gone={gone}
      >
        {({ isOn, isAvailable }) => (
          <>
            {!isUnassigned && (
              <Fields>
                <Shown label="Heading">{plan?.Heading ?? ""}</Shown>
                <NoteField label="Note" value={plan?.Note ?? ""} onChange={nothing} rows={3} readOnly />
                <Shown label="Plan Type">{plan?.TPType ?? ""}</Shown>
              </Fields>
            )}
            <ProcedureList
              title={isUnassigned ? "Unassigned Procedures" : "Treatment Planned Procedures"}
              rows={isOn}
              action={!isUnassigned && <Later icon="remove">Take off</Later>}
            />
            {!isUnassigned && (
              <ProcedureList title="Available Procedures" rows={isAvailable} action={<Later icon="add">Add</Later>} />
            )}
          </>
        )}
      </Read>
    </Panel>
  );
}

// ---- A saved plan -----------------------------------------------------------------------------------------------------------------

/** "Anna Sample, 12/14/2026" */
function signature(name: string | undefined, moment: string | null | undefined): string {
  return [name, shortDate(dayOf(moment))].filter(Boolean).join(", ") || "Signed";
}

export function SavedPlanPanel({
  PatNum,
  TreatPlanNum,
  onClose,
}: {
  PatNum: number;
  TreatPlanNum: number;
  onClose: () => void;
}) {
  const answer = useApi("getTreatPlan", { Path: { TreatPlanNum } }, { shown: { PatNums: [PatNum] } });
  const { lists, error, retry } = useLists();
  const plan = answer.data?.data;
  const isSigned = Boolean(plan?.Signature || plan?.SignaturePractice);
  return (
    <Panel
      title={plan?.Heading || "Treatment Plan"}
      about={plan && "Saved. To read here; it is changed in the Windows app."}
      onClose={onClose}
      buttons={
        <>
          {isSigned && <Later>Clear Signature</Later>}
          <Later>Delete</Later>
        </>
      }
    >
      <Read
        data={lists && plan}
        error={answer.error ?? error}
        retry={() => {
          void answer.refetch();
          if (error) retry();
        }}
        gone={gone}
      >
        {(saved) => lists && <SavedPlan plan={saved} lists={lists} />}
      </Read>
    </Panel>
  );
}

function SavedPlan({ plan, lists }: { plan: Schemas["TreatPlan"]; lists: Lists }) {
  const file = plan.Document;
  const person = (UserNum: number | null | undefined) => (UserNum ? (lists.user(UserNum) ?? "(unknown)") : "");
  return (
    <>
      <Fields>
        <Shown label="Date">{shortDate(plan.DateTP)}</Shown>
        <Shown label="Heading">{plan.Heading ?? ""}</Shown>
        <NoteField label="Note" value={plan.Note ?? ""} onChange={nothing} rows={4} readOnly />
        {!lists.hidesPublicHealth && (
          <Shown label="Responsible Party">{plan.ResponsPartyName ? nameOf(plan.ResponsPartyName) : ""}</Shown>
        )}
        <Shown label="Presenter">{person(plan.UserNumPresenter)}</Shown>
        <Shown label="User Entry">{person(plan.SecUserNumEntry)}</Shown>
      </Fields>
      {(plan.Signature || plan.SignaturePractice) && (
        <Section title="Signatures">
          <Fields>
            {plan.Signature && <Shown label="Patient">{signature(plan.SignatureText, plan.DateTSigned)}</Shown>}
            {plan.SignaturePractice && (
              <Shown label="Practice">{signature(plan.SignaturePracticeText, plan.DateTPracticeSigned)}</Shown>
            )}
          </Fields>
        </Section>
      )}
      {plan.DocNum && (
        <Section
          title="Saved Document"
          actions={
            <span className={styles.line}>
              <Later>View</Later>
              <Later>Detach</Later>
            </span>
          }
        >
          <p>
            {file ? file.Description || "Treatment plan" : "(Missing Document)"}
            {file?.IsFileThere === false && " (Unreachable File)"}
          </p>
        </Section>
      )}
    </>
  );
}
