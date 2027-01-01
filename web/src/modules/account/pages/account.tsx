// SPDX-License-Identifier: AGPL-3.0-or-later
// The Account module: what a family owes, every entry of its account, payment plans, repeating charges and what was said. It reads and
// changes nothing.
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { ApiError } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useSidePanel } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { permissionName, useRights } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import { Empty, Failed, Loading } from "../../../ui/States";
import styles from "../Account.module.css";
import { AutoOrtho } from "../AutoOrtho";
import { buttonsOf, pageActions } from "../actions";
import { Balances } from "../Balances";
import { CommLog } from "../CommLog";
import { DateFilter } from "../DateFilter";
import { type Account as Read, type Trouble, useAccount } from "../data";
import { HiddenSplits } from "../HiddenSplits";
import { Ledger } from "../Ledger";
import type { Lists } from "../lists";
import { FinancialNotes, UrgentNote } from "../Notes";
import { OrthoCases } from "../OrthoCases";
import { type Options, useOptions } from "../options";
import { ActionButton, ActionMenu } from "../Part";
import { PatientInformation } from "../PatientInformation";
import { hasSuperFamily, Patients, ShowSuperFamily, SuperFamily } from "../Patients";
import { PayPlans } from "../PayPlans";
import { Problems } from "../Problems";
import { RepeatCharges } from "../RepeatCharges";
import { ServiceDates } from "../ServiceDates";
import { useView } from "../view";
import { peopleOf } from "../words";

/** What one has chosen to see stays from patient to patient, as long as one is here. All else begins anew. */
export default function Account({ number }: PageProps) {
  const options = useOptions();
  if (number) return <OnePatient key={number} PatNum={number} {...options} />;
  return <NoPatient title="No patient is selected">Select a patient to see the account.</NoPatient>;
}

type Chosen = ReturnType<typeof useOptions>;

function OnePatient({ PatNum, ...chosen }: { PatNum: number } & Chosen) {
  const place = useView();
  const { lists, account, isOther, trouble } = useAccount(PatNum, place.view, chosen.optionsOf);
  const patient = account?.answer.Family?.Members.find((one) => one.PatNum === PatNum);
  const refused = trouble?.error instanceof ApiError ? trouble.error : undefined;

  if (refused?.status === 403) return <NotAllowed error={refused} />;
  const isGone = refused?.status === 404 && refused.code !== "operation_not_allowed";
  if (isGone || patient?.PatStatus === "Deleted")
    return <NoPatient title="No patient">Selected patient has been deleted by another workstation.</NoPatient>;
  if (!lists || !account)
    return <Plain>{trouble ? <NoAnswer trouble={trouble} /> : <Loading>Loading...</Loading>}</Plain>;
  return (
    <Shown
      {...{ lists, account, isOther, trouble, place }}
      options={chosen.optionsOf(lists)}
      setOptions={chosen.setOptions}
      billingDay={patient?.BillingCycleDay}
    />
  );
}

/** Without a patient to show the page still has its name. */
const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <h1>Account</h1>
    {children}
  </div>
);

function NoAnswer({ trouble: { error, again, isTrying } }: { trouble: Trouble }) {
  const { title, text, request, isAway } = troubleOf(error);
  return (
    <Failed title="The account cannot be shown now." request={request} onRetry={again}>
      <p>{isAway ? `${title}.` : [title, text].filter(Boolean).join(". ")}</p>
      {isTrying && <p>Open PMS keeps trying. The account shows here as soon as there is an answer.</p>}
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
  const usual = permissionName(isArchived ? "ArchivedPatientSelect" : "AccountModule");
  return (
    <NoPatient title={isArchived ? "This patient is archived" : "Not authorized"}>
      {error.problem.Permissions?.length ? troubleOf(error).text : `You need the permission "${usual}".`}
    </NoPatient>
  );
}

const none: ReadonlySet<number> = new Set();

/** The sections one below the other, in the order of the Windows app from left to right. */
function Shown({
  lists,
  account,
  isOther,
  trouble,
  place: { view, setDates, setFamily, setSuper },
  options,
  setOptions,
  billingDay,
}: {
  lists: Lists;
  account: Read;
  isOther: boolean;
  trouble: Trouble | null;
  place: ReturnType<typeof useView>;
  options: Options;
  setOptions: (changes: Partial<Options>) => void;
  billingDay: number | undefined;
}) {
  const { answer } = account;
  const { PatNum, IsFamily } = answer;
  const { select } = usePatient();
  const { missing } = useRights();
  const people = useMemo(() => peopleOf(answer), [answer]);
  const [payPlans, setPayPlans] = useState(none);
  const isSuper = view.isSuper && hasSuperFamily(answer, lists);
  const actions = pageActions(lists, { isWholeFamily: IsFamily && !isSuper });
  const chooseFamily = useCallback(
    (guarantor: number) => void select(guarantor).then(() => setSuper(true, { replace: true })),
    [select, setSuper],
  );
  const shared = { answer, lists, people };
  const ofLedger = {
    entries: account.entries,
    forward: answer.BalanceForward,
    hasOlder: account.hasOlderEntries,
    isOther,
    lists,
    people,
    about: [PatNum, IsFamily, view.from, view.to].join(" "),
  };
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>Account</h1>
        {buttonsOf(actions, missing).map((one) => (
          <ActionButton key={one.id} action={one} />
        ))}
        <ActionMenu title="More actions" actions={actions} />
      </header>
      {trouble && (
        <Bar kind="warning" actions={<Button onPress={trouble.again}>Try again</Button>}>
          {`${troubleOf(trouble.error).title}. What you see may have changed since.`}
        </Bar>
      )}
      <Balances {...shared} />
      <Problems procedures={answer.ProblemProcs} lists={lists} />
      <RepeatCharges charges={answer.RepeatCharges} billingDay={billingDay} lists={lists} />
      <PayPlans
        {...shared}
        marked={payPlans}
        showsCompleted={options.showsCompletedPlans}
        onShowCompleted={(showsCompletedPlans) => setOptions({ showsCompletedPlans })}
      />
      <DateFilter from={view.from} to={view.to} onChange={setDates} />
      <CheckField
        label="Show Proc Breakdowns"
        checked={options.hasBreakdown}
        onChange={(hasBreakdown) => setOptions({ hasBreakdown })}
      />
      {options.isByServiceDate ? (
        <ServiceDates
          items={answer.ServiceDateView?.Items}
          isFamily={IsFamily}
          {...ofLedger}
          hasDetails={options.hasServiceDetails}
          onDetails={(hasServiceDetails) => setOptions({ hasServiceDetails })}
          onLedger={() => setOptions({ isByServiceDate: false })}
        />
      ) : (
        <Ledger
          {...ofLedger}
          hasBreakdown={options.hasBreakdown}
          ClaimNum={view.ClaimNum}
          onPayPlans={setPayPlans}
          onServiceDates={() => setOptions({ isByServiceDate: true })}
        />
      )}
      {lists.isOn("OrthoEnabled") && <AutoOrtho {...shared} />}
      {lists.hasOrthoCases && (
        <OrthoCases
          answer={answer}
          hidesInactive={options.hidesInactiveCases}
          onHideInactive={(hidesInactiveCases) => setOptions({ hidesInactiveCases })}
        />
      )}
      <HiddenSplits splits={answer.HiddenSplits} lists={lists} people={people} />
      <CommLog
        rows={account.communication}
        hasOlder={account.hasOlderCommunication}
        lists={lists}
        people={people}
        PatNum={PatNum}
        isFamily={IsFamily}
        ofFamily={options.ofFamily}
        ofAutomation={options.ofAutomation}
        onOfFamily={(ofFamily) => setOptions({ ofFamily })}
        onOfAutomation={(ofAutomation) => setOptions({ ofAutomation })}
      />
      <ShowSuperFamily answer={answer} lists={lists} isSuper={isSuper} onSuper={setSuper} />
      {isSuper ? (
        <SuperFamily answer={answer} onChoose={chooseFamily} />
      ) : (
        <Patients answer={answer} lists={lists} onFamily={setFamily} />
      )}
      <UrgentNote answer={answer} />
      <FinancialNotes answer={answer} />
      <PatientInformation answer={answer} lists={lists} />
    </div>
  );
}
