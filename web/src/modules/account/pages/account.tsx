// SPDX-License-Identifier: AGPL-3.0-or-later
// The Account module: what a family owes, every entry of its account, payment plans, repeating charges and what was said. Adjustments and
// statements are made in a panel beside it, claims here, payments and payment plans on pages of their own; all else is only read.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isBuilt } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { permissionName } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { toCents } from "../../../ui/money";
import { Empty, Failed, Loading } from "../../../ui/States";
import styles from "../Account.module.css";
import { AutoOrtho } from "../AutoOrtho";
import { orthoAction, pageActions, programRuns } from "../actions";
import { useAdjust } from "../adjustment/useAdjust";
import { Balances } from "../Balances";
import { CommLog } from "../CommLog";
import { CareCreditPanel, SelfService } from "../cards/CareCreditPanel";
import type { ClaimKind } from "../claims/new-claim";
import { screensOf } from "../claims/saves";
import { useNewClaim } from "../claims/useNewClaim";
import { DateFilter } from "../DateFilter";
import { type Account as Read, type Trouble, useAccount } from "../data";
import type { Entry } from "../entry-words";
import { HiddenSplits } from "../HiddenSplits";
import { Ledger } from "../Ledger";
import type { Lists } from "../lists";
import { Notes } from "../Notes";
import { OrthoCases } from "../OrthoCases";
import { type Options, useOptions } from "../options";
import { orthoShown } from "../ortho";
import { PageActions } from "../Part";
import { PatientInformation } from "../PatientInformation";
import { hasSuperFamily, Patients } from "../Patients";
import { PayPlans } from "../PayPlans";
import { Problems } from "../Problems";
import { usePayment } from "../payments/usePayment";
import { NewInstallment, StoredInstallment } from "../plans/InstallmentPlan";
import { useCharges } from "../plans/useCharges";
import { QuickProcs } from "../quick/QuickProcs";
import { codesIn } from "../quick/quick";
import { useQuickProcs } from "../quick/useQuickProcs";
import { RepeatCharges } from "../RepeatCharges";
import { NewRepeat, StoredRepeat } from "../repeating/EditRepeat";
import { firstBillingDay } from "../repeating/repeating";
import { ServiceDates } from "../ServiceDates";
import { useStatements } from "../statements/useStatements";
import { useView } from "../view";
import { nameLF, peopleOf } from "../words";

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
    <PageHead title="Account" />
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

/** What is owed, then the entries with all lists below them, and beside them the family and its notes, which stay in view. */
function Shown({
  lists,
  account,
  isOther,
  trouble,
  place: { view, setDates, setSuper },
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
  const people = useMemo(() => peopleOf(answer), [answer]);
  const [payPlans, setPayPlans] = useState(none);
  const isSuper = view.isSuper && hasSuperFamily(answer, lists);
  const actions = pageActions(lists, { isWholeFamily: IsFamily && !isSuper });
  const action = (id: string) => actions.find((one) => one.id === id);
  // Ortho stands here for those who have it. For the others one asks for it once.
  const [asksOrtho, setAsksOrtho] = useState(false);
  const ortho = orthoShown(answer, lists, asksOrtho);
  // While another view is on its way, the entries are still those of the one before.
  const about = useRef("");
  if (!isOther) about.current = [PatNum, IsFamily, view.from, view.to].join(" ");
  const shared = { answer, lists, people };
  // What is selected among the entries: an action of the page is for that.
  const marked = useRef<readonly Entry[]>([]);
  const mark = useCallback((entries: readonly Entry[]) => {
    marked.current = entries;
  }, []);
  const router = useRouter();
  const tell = useTell();
  const payment = usePayment(PatNum);
  const { open, close } = useSidePanel();
  const who = nameLF(people.get(PatNum));
  const adjust = useAdjust(PatNum, who);
  const today = useToday();
  const repeat = (RepeatChargeNum?: number) => {
    const day = Math.max(billingDay ?? 1, 1);
    const inUse = (one: number) => (lists.isOn("BillingUseBillingCycleDay") ? one : null);
    const given = { PatNum, who, lists, onClose: close };
    const first = firstBillingDay(day, answer.RepeatCharges, { PatNum, today });
    void open(
      RepeatChargeNum ? (
        <StoredRepeat {...given} billingDay={inUse(day)} RepeatChargeNum={RepeatChargeNum} />
      ) : (
        <NewRepeat {...given} billingDay={inUse(first)} />
      ),
      { name: `repeating charge ${RepeatChargeNum ?? "new"}` },
    );
  };
  const careCredit = (isLink: boolean) => () => {
    const { PriProv, ClinicNum } = answer.Family?.Members.find((one) => one.PatNum === PatNum) ?? {};
    const given = { PatNum, who, PriProv, ClinicNum, onClose: close };
    const balance = toCents(answer.Aging?.PatEstBal ?? 0);
    void open(isLink ? <SelfService {...given} balance={balance} /> : <CareCreditPanel {...given} />, {
      name: `CareCredit ${isLink ? "link" : "of"} ${PatNum}`,
    });
  };
  const quick = useQuickProcs(PatNum, lists);
  const addTax = () => quick.addTaxProcedure(marked.current);
  const openQuick = () =>
    void open(
      <QuickProcs
        {...{ who, lists, onAdd: quick.add, onClose: close }}
        onTax={lists.text("SalesTaxProcCode") ? addTax : undefined}
      />,
      { name: `quick procs ${PatNum}` },
    );
  const charges = lists
    .defs("AccountQuickCharge")
    .map(
      ({ DefNum, ItemValue }) =>
        [`quick ${DefNum}`, () => void quick.add(codesIn(ItemValue), { isTyped: false })] as const,
    );
  const family = answer.Family;
  const guarantor = family?.Members.find((one) => one.PatNum === family.Guarantor);
  const statements = useStatements({
    PatNum,
    guarantor: family?.Guarantor ?? PatNum,
    from: view.from,
    to: view.to,
    balance: answer.Aging?.BalTotal,
    isByServiceDate: options.isByServiceDate,
    superHead: (hasSuperFamily(answer, lists) && guarantor?.HasSuperBilling && family?.SuperFamily) || null,
    entries: account.entries,
    lists,
  });
  const newClaim = useNewClaim({ answer, lists, entries: account.entries, hasOlder: account.hasOlderEntries });
  const make = (kind: ClaimKind) => () => void newClaim(kind, marked.current);
  const memory = useQueryClient();
  const guarantorNum = family?.Guarantor ?? PatNum;
  const installment = (InstallmentPlanNum?: number) => {
    const screens = () => screensOf(memory, "getAccountModule");
    const given = { PatNum: guarantorNum, who: nameLF(guarantor), screens, onClose: close };
    const hasOne = answer.PayPlans?.some((one) => one.Type === "Installment" && one.PatNum === guarantorNum);
    if (!InstallmentPlanNum && hasOne) return tell({ kind: "info", text: "Family already has an installment plan." });
    void open(
      InstallmentPlanNum ? (
        <StoredInstallment {...given} InstallmentPlanNum={InstallmentPlanNum} />
      ) : (
        <NewInstallment {...given} />
      ),
      { name: `installment plan ${InstallmentPlanNum ?? "new"}` },
    );
  };
  const ofPlans = {
    "patient-plan": () => router.history.push(`/payment-plans/new?patient=${PatNum}`),
    "insurance-plan": () => router.history.push(`/payment-plans/new?patient=${PatNum}&kind=insurance`),
    "installment-plan": () => installment(),
  };
  const planCharges = useCharges(lists);
  const serviceDates = `/patients/${PatNum}/service-dates${IsFamily ? "?family=1" : ""}`;
  const serviceWindow = isBuilt("service-dates")
    ? () => void window.open(serviceDates, "_blank", "noopener")
    : undefined;
  const ofLedger = {
    entries: account.entries,
    forward: answer.BalanceForward,
    hasOlder: account.hasOlderEntries,
    isOther,
    lists,
    people,
    about: about.current,
    hasDates: Boolean(view.from || view.to),
    onlyPatNum: IsFamily ? null : PatNum,
    onAdjust: adjust,
    onRefund: payment.refund,
    onServiceWindow: serviceWindow,
    charges: planCharges,
    dates: <DateFilter from={view.from} to={view.to} onChange={setDates} />,
  };
  return (
    <div className={styles.page}>
      <PageHead
        title="Account"
        actions={
          <PageActions
            actions={[...actions, ...(ortho.canAsk ? [orthoAction] : [])]}
            runs={{
              ortho: () => setAsksOrtho(true),
              payment: () => payment.take(marked.current),
              "allocate-unearned": () => payment.take(marked.current, { isAllocating: true }),
              "income-transfer": () => router.history.push(`/patients/${PatNum}/income-transfer`),
              "repeating-charge": () => repeat(),
              "care-credit": careCredit(true),
              "care-credit-window": careCredit(false),
              cards: () => router.history.push(`/patients/${PatNum}/cards`),
              adjustment: () => adjust(marked.current),
              "several-adjustments": () => adjust(marked.current, { isMany: true }),
              "sales-tax-adjustment": () => void quick.applyTax(marked.current),
              "quick-procs": openQuick,
              "sales-tax": () => void addTax(),
              ...Object.fromEntries(charges),
              ...ofPlans,
              ...programRuns(lists, PatNum),
              statement: statements.make("statement"),
              walkout: statements.make("walkout"),
              email: statements.make("email"),
              receipt: statements.make("receipt"),
              invoice: () => statements.invoice(marked.current),
              limited: () => statements.limited(marked.current),
              "limited-custom": () => statements.custom(marked.current),
              "more-options": statements.make("more-options"),
              "service-date-window": serviceWindow,
              "new-claim": make("New"),
              "claim-primary": make("Primary"),
              "claim-secondary": make("Secondary"),
              "claim-medical": make("Medical"),
              "claim-other": make("Other"),
            }}
          />
        }
      />
      {trouble && (
        <Bar kind="warning" actions={<Button onPress={trouble.again}>Retry</Button>}>
          {`${troubleOf(trouble.error).title}. What you see may have changed since.`}
        </Bar>
      )}
      {quick.dialog}
      <Problems procedures={answer.ProblemProcs} lists={lists} />
      <Balances {...shared} />
      <div className={styles.columns}>
        <div className={styles.column}>
          {options.isByServiceDate ? (
            <ServiceDates
              items={answer.ServiceDateView?.Items}
              isFamily={IsFamily}
              {...ofLedger}
              hasDetails={options.hasServiceDetails}
              onDetails={(hasServiceDetails) => setOptions({ hasServiceDetails })}
              onLedger={() => setOptions({ isByServiceDate: false })}
              onMarked={mark}
            />
          ) : (
            <Ledger
              {...ofLedger}
              hasBreakdown={options.hasBreakdown}
              onBreakdown={(hasBreakdown) => setOptions({ hasBreakdown })}
              ClaimNum={view.ClaimNum}
              onPayPlans={setPayPlans}
              onMarked={mark}
              onServiceDates={() => setOptions({ isByServiceDate: true })}
            />
          )}
          <HiddenSplits splits={answer.HiddenSplits} lists={lists} people={people} />
          <RepeatCharges
            charges={answer.RepeatCharges}
            billingDay={billingDay}
            lists={lists}
            action={action("repeating-charge")}
            onAdd={() => repeat()}
            onOpen={repeat}
          />
          <PayPlans
            {...shared}
            marked={payPlans}
            showsCompleted={options.showsCompletedPlans}
            onShowCompleted={(showsCompletedPlans) => setOptions({ showsCompletedPlans })}
            action={action("payment-plan")}
            runs={ofPlans}
            onInstallment={installment}
          />
          {ortho.hasAuto && <AutoOrtho {...shared} />}
          {ortho.hasCases && (
            <OrthoCases
              answer={answer}
              hidesInactive={options.hidesInactiveCases}
              onHideInactive={(hidesInactiveCases) => setOptions({ hidesInactiveCases })}
            />
          )}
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
        </div>
        <div className={styles.side}>
          <Patients answer={answer} lists={lists} isSuper={isSuper} onSuper={setSuper} />
          <Notes answer={answer} />
          <PatientInformation answer={answer} lists={lists} />
        </div>
      </div>
    </div>
  );
}
