// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment plan with a fixed schedule on its page: what an insurance is expected to pay, and the patient plans of earlier years. The schedule is
// made here from the terms, and the whole plan is saved at once.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { changedText, maybeOwnText } from "../../../app/ownSave";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, type OwnSave, ownSaveOf } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { useKeys } from "../../../ui/keys";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import accountStyles from "../Account.module.css";
import { isDenied } from "../adjustment/rules";
import { wordsOf } from "../claims/FinalizePayment";
import { planRows } from "../claims/other-plan";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { cents, currency, date, nameLF } from "../words";
import { completedTx, creditsFault, freeCredit, isOfOther, lockedUntil, totalTx, workRows } from "./credits";
import { DraftCharge } from "./DraftCharge";
import {
  costOf,
  type Draft,
  type Fixed,
  type FixedTerms,
  firstDayOf,
  fixedBody,
  fixedFault,
  fixedOf,
  hasOpenTerms,
  nextNum,
  noteWith,
  principalOfCharges,
  scheduleFault,
  scheduleOf,
  shownWith,
  takenOff,
  withStart,
} from "./fixed";
import own from "./Plan.module.css";
import { PlanStanding } from "./PlanStanding";
import type { PlanRow } from "./plan-rows";
import { adjusted, balanceOf, interestLost, recalculated, recalculateFault } from "./recalculate";
import { Schedule } from "./Schedule";
import { AdjustPanel, RecalculatePanel } from "./SchedulePanels";
import { usePlanSaves } from "./saves";
import { NumberField } from "./TermsFields";
import { TxCredits } from "./TxCredits";
import { deletePlanQuestion, frequencies, readCount, readRate } from "./terms";
import type { PlanWindow } from "./usePlanWindow";

const inCollections =
  "The guarantor of this family has been sent to TSI for a past due balance. Make this plan in the Windows app for now: it also suspends the account there.";
const neverPaid =
  "This payment plan will never be paid off. The interest being charged on each payment is greater than the payment amount. Choose a lower interest rate or a higher payment amount.";

const firstOf = (...all: readonly (Blocked | false)[]): Blocked =>
  all.find((one): one is Blocked => one !== false && Boolean(one.needs || one.why)) ?? {};
const isOff = (blocked: Blocked): boolean => Boolean(blocked.needs || blocked.why);

export function FixedPlanForm({
  begun,
  owed,
  lists,
  isNewer,
  onShowNewer,
  onChanged,
}: {
  /** As it was when one began: what is saved goes with its version. */
  begun: PlanWindow;
  /** What the patient owes, with which a new plan begins. */
  owed: Cents;
  lists: Lists;
  /** Somebody else has saved it since. */
  isNewer: boolean;
  onShowNewer: () => void;
  onChanged: (isChanged: boolean) => void;
}) {
  const { PayPlan: stored, PatNum, WholeETag, Figures } = begun;
  const isInsurance = begun.Type !== "Patient";
  const PayPlanNum = stored?.PayPlanNum ?? 0;
  const isClosed = stored?.IsClosed === true;
  const account = `/patients/${PatNum}/account`;
  const today = useToday();
  const router = useRouter();
  const ask = useAsk();
  const tell = useTell();
  const panel = useSidePanel();
  const { missing, may, isKnown } = useRights();
  const saves = usePlanSaves();

  const [first] = useState(() => fixedOf(begun, { today, total: owed }));
  const [mine, setMine] = useState<Fixed>(first);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  /** The answer to one's own save got lost: a newer plan is then probably one's own. */
  const [ownSave, setOwnSave] = useState<OwnSave>(null);
  const [busy, setBusy] = useState<"save" | "other" | null>(null);
  /** It is saved or gone: where one goes then, or nowhere, and the plan shows as it is stored. */
  const [end, setEnd] = useState<{ address: string | null } | null>(null);
  const isChanged = end === null && (wrong.size > 0 || JSON.stringify(mine) !== JSON.stringify(first));
  useUnsaved(isChanged);
  useEffect(() => onChanged(isChanged), [isChanged, onChanged]);
  // One goes once the form knows that nothing of it waits any more.
  useEffect(() => {
    if (end?.address) router.history.replace(end.address);
  }, [end, router]);

  const beside = useLists("SheetDefs", "GroupPermissions").lists;
  const me = useApi("getAuthMe", {}).data?.data.User;
  /** What is left of the patient's procedures, for the credits of a patient plan. */
  const work = useApi(
    "getAccountCharges",
    { Path: { PatNum }, Query: { Scope: "Family", Planned: true } },
    { isOn: !isInsurance },
  );

  const change = (more: Partial<Fixed>) => {
    setMessage(null);
    setMine((now) => ({ ...now, ...more }));
  };
  const changeTerms = (more: Partial<FixedTerms>) => {
    setMessage(null);
    setMine((now) => ({ ...now, terms: { ...now.terms, ...more } }));
  };
  const note = (field: string, fault: string | null) =>
    setWrong((before) => {
      if (before.has(field) === (fault !== null)) return before;
      const next = new Set(before);
      if (fault === null) next.delete(field);
      else next.add(field);
      return next;
    });
  const say = (text: string) => setMessage({ text, isDoubt: false });

  // ---- The schedule ---------------------------------------------------------------------------------------------------------------------

  const { terms, charges } = mine;
  /** With charges the amount and the first day are theirs, and the terms are those with which they were made. */
  const withCharges = (now: Fixed, next: readonly Draft[]): Fixed => {
    const shown = (of: FixedTerms): FixedTerms => ({
      ...of,
      ...(next.length > 0 && { total: principalOfCharges(next), firstDay: firstDayOf(next) ?? of.firstDay }),
    });
    return { ...now, charges: next, terms: shown(now.terms), made: shown(now.made) };
  };
  const changeCharges = (act: (charges: readonly Draft[]) => readonly Draft[]) => {
    setMessage(null);
    setMine((now) => withCharges(now, act(now.charges)));
  };
  /** With these charges, made with these terms, and the note that says so. */
  const laidOut = (now: Fixed, next: readonly Draft[], by: FixedTerms): Fixed => {
    const { terms: shown } = withCharges({ ...now, terms: by }, next);
    const off = takenOff(next);
    return {
      ...now,
      charges: next,
      terms: shown,
      made: shown,
      PayAmt: by.count > 0 ? 0 : toDollars(by.payment),
      Note: noteWith(first.Note, {
        today: date(today),
        day: date(now.day),
        total: showMoney(principalOfCharges(next)),
        APR: String(by.APR),
        cost: showMoney(costOf(next)),
        adjustment: off < 0 ? showMoney(off) : undefined,
      }),
    };
  };
  const create = async () => {
    const terms = withStart(mine.terms);
    const fault = wrong.size > 0 ? "Please fix data entry errors first." : scheduleFault(terms, terms.count > 0);
    if (fault) return say(fault);
    const text = "The charges that show now are taken away.";
    if (charges.length > 0 && !(await ask({ title: "Replace existing amortization schedule?", text, yes: "OK" })))
      return;
    const made = scheduleOf(terms, today);
    if (!made) return say(neverPaid);
    // None has the number of one that it takes the place of, so that the old ones go.
    change({ ...laidOut(mine, made, terms), isNewSchedule: true });
  };
  /** As it is then: the page can be worked on beside a panel. */
  const redo = (act: (now: Fixed) => Fixed) => {
    setMessage(null);
    setMine(act);
  };
  const payments = begun.Splits.map((one) => ({ day: one.DatePay ?? "", amount: cents(one.SplitAmt) }));
  const paid = payments.reduce((all, one) => all + one.amount, 0);
  const latest = useRef(mine);
  latest.current = mine;
  const recalculate = () => {
    const by = withStart(mine.terms);
    const fault = wrong.size > 0 ? "Please fix data entry errors first." : recalculateFault(mine.charges, by, paid);
    if (fault) return say(fault);
    void panel.open(
      <RecalculatePanel
        lostWith={(how) => {
          const now = latest.current;
          return interestLost(now.charges, withStart(now.terms), payments, how, today);
        }}
        onDone={(how) =>
          redo((now) => ({
            ...laidOut(
              now,
              recalculated(now.charges, withStart(now.terms), payments, how, today),
              withStart(now.terms),
            ),
            isNewSchedule: true,
          }))
        }
        onClose={panel.close}
      />,
      { name: "recalculate", keepsPage: true },
    );
  };
  /** Why an adjustment can't go to the account: the right, or the type that is set for payment plans. The API refuses the whole plan otherwise. */
  const noAdjustment = (type: number): Blocked => {
    const create = missing("AdjustmentCreate", { day: today });
    if (isOff(create)) return create;
    if (!beside) return { why: "One moment: who may use the adjustment type is being read." };
    return isDenied(type, me?.UserGroupNums ?? [], beside.GroupPermissions)
      ? { why: `You may not use the adjustment type "${lists.defName(type)}", which is set for payment plans.` }
      : {};
  };
  const adjust = () => {
    const type = Number(lists.text("PayPlanAdjType"));
    if (!type)
      return say(
        "Adjustments cannot be created for payment plans until a default adjustment type has been selected in account preferences.",
      );
    void panel.open(
      <AdjustPanel
        balance={balanceOf(mine.charges, paid, today)}
        account={noAdjustment(type)}
        onDone={(amount, isInAccount) =>
          redo((now) => {
            const next = laidOut(now, adjusted(now.charges, amount, today), now.made);
            return {
              ...next,
              // Terms that were typed wait as before.
              terms: { ...now.terms, total: next.made.total },
              // What the plan is for becomes as much less.
              ...(completedTx(now.credits) > 0 && {
                credits: [...now.credits, { ...freeCredit(now.credits, today), amount: -amount, Note: "Adjustment" }],
              }),
              ...(isInAccount && { adjustments: [...now.adjustments, amount] }),
            };
          })
        }
        onClose={panel.close}
      />,
      { name: "plan adjustment", keepsPage: true },
    );
  };
  const clear = async () => {
    const text = "Clear all charges and adjustments from amortization schedule? Credits will not be cleared.";
    if (!(await ask({ title: "Clear the schedule?", text, yes: "Clear", isDanger: true }))) return;
    change({ charges: [], isNewSchedule: true });
  };
  const openCharge = (draft: Draft, isNew: boolean) =>
    void panel.open(
      <DraftCharge
        draft={draft}
        isNew={isNew}
        hasRate={mine.made.APR !== 0}
        mayChangeDay={!isOff(missing("PayPlanChargeDateEdit"))}
        onDone={(next) =>
          changeCharges((all) => (isNew ? [...all, next] : all.map((one) => (one.num === next.num ? next : one))))
        }
        onClose={panel.close}
      />,
      { name: `draft ${draft.num}`, keepsPage: true },
    );
  const addCharge = () =>
    openCharge({ num: nextNum(charges), day: today, principal: 0, interest: 0, Note: "", isDownPayment: false }, true);
  const removeCharge = ({ PayPlanChargeNums }: PlanRow) =>
    changeCharges((all) => all.filter((one) => !PayPlanChargeNums.includes(one.num)));

  // ---- Saving ---------------------------------------------------------------------------------------------------------------------------

  const edit = missing("PayPlanEdit");
  const noSave = firstOf(
    edit,
    begun.IsUnfinished && { why: "A save of this plan isn't finished yet. It can be changed when it is." },
    !stored && begun.IsGuarantorInCollections && { why: inCollections },
    isNewer &&
      ownSave !== "lost" && {
        why: ownSave ? "This plan has changed since you opened it." : "Someone else changed this plan meanwhile.",
      },
  );
  const noChange = firstOf(noSave, isClosed && { why: "The plan is closed. Reopen it first." });
  const isHeld = isOff(noChange);

  const failed = (error: unknown) => {
    if (isCancelled(error)) return setMessage(null);
    const isOld = error instanceof ApiError && error.status === 412;
    if (isOld) saves.reread();
    const mayBe = ownSaveOf(error);
    setOwnSave(mayBe);
    // The bar says it, with the way to what is stored.
    if (mayBe === "maybe" && isNewer) return setMessage(null);
    setMessage({
      text: isOld
        ? changedText(error, "This plan", "Someone else changed this plan meanwhile. What you typed is not saved.")
        : wordsOf(error),
      isDoubt: isInDoubt(error),
    });
  };
  const during = async (what: "save" | "other", act: () => Promise<void>) => {
    if (busy) return;
    setMessage(null);
    setBusy(what);
    try {
      await act();
    } finally {
      setBusy(null);
    }
  };
  const send = (more: { Close?: true; IsClosed?: false } = {}) =>
    during("save", async () => {
      const how = { isInsurance, today, mayBeLater: lists.isOn("FutureTransDatesAllowed") };
      const fault =
        wrong.size > 0
          ? "Please fix data entry errors first."
          : (fixedFault(mine, how) ?? (isInsurance || more.Close ? undefined : creditsFault(mine.credits, lists)));
      if (fault) return say(fault);
      if (mine.credits !== first.credits) {
        const rows = workRows(begun, work.data?.data.Charges ?? [], mine.credits, lists);
        const title = "Credits of another provider?";
        const text = "Provider(s) for procedure credits do not match the provider on the payment plan. Continue?";
        if (isOfOther(rows, mine.ProvNum) && !(await ask({ title, text, yes: "Continue" }))) return;
      }
      const saved = await saves.saveFixed({ ...fixedBody(begun, mine), ...more }, WholeETag);
      if (!saved.ok) return failed(saved.error);
      tell({ kind: "done", text: more.Close ? "The payment plan was closed." : "Payment plan saved." });
      setEnd({ address: stored ? null : `/payment-plans/${saved.data.PayPlan.PayPlanNum}` });
    });
  const closePlan = async () => {
    const isPlanned = (begun.CreditedProcedures ?? []).some((one) => one.ProcStatus !== "C");
    const text = isInsurance
      ? "Closing out an insurance payment plan will change the Tx Completed Amt to match the amount insurance actually paid. Do you want to continue?"
      : `${isPlanned ? "Credits for treatment planned procedures will be removed and total principal may be reduced. " : ""}Interest will be removed from future charges and they will be made due immediately. Would you like to continue?`;
    if (await ask({ title: "Close this payment plan?", text, yes: "Close Plan", isCareful: true }))
      await send({ Close: true });
  };
  const remove = async () => {
    if (!WholeETag) return;
    const text = deletePlanQuestion;
    if (!(await ask({ title: "Delete payment plan?", text, yes: "Delete", isDanger: true }))) return;
    await during("other", async () => {
      const gone = await saves.remove(PayPlanNum, WholeETag);
      if (!gone.ok) return failed(gone.error);
      tell({ kind: "done", text: "The payment plan was deleted." });
      setEnd({ address: account });
    });
  };
  useKeys([{ keys: "Ctrl+S", does: "Save", run: () => void (!isHeld && (isChanged || !stored) && send()) }]);

  // ---- On the screen --------------------------------------------------------------------------------------------------------------------

  const people = useMemo(() => new Map(begun.Patients.map((one) => [one.PatNum, one])), [begun.Patients]);
  const nameOf = (number: number | null | undefined) =>
    nameLF(people.get(number ?? 0)) || (number ? `Patient ${number}` : "None");
  const shown = useMemo(() => shownWith(begun, mine), [begun, mine]);
  /** The first day is past: only a cleared schedule begins anew. */
  const hasBegun = stored !== null && first.terms.firstDay < today && !mine.isNewSchedule;
  const chooses = isInsurance && !isHeld;
  const insurance = useApi("getInsPlansToChoose", { Path: { PatNum } }, { isOn: chooses });
  const plans = useMemo(
    () =>
      insurance.data
        ? planRows(insurance.data.data, { hasUnused: true })
            .filter((one) => !one.plan.IsPlanGone)
            .map((one) => ({ value: one.key, text: [one.carrier, one.subscriber, one.use].join(", "), plan: one.plan }))
        : [],
    [insurance.data],
  );
  const known = begun.InsurancePlan;
  const planChoices =
    known && !plans.some((one) => one.value === known.InsSubNum)
      ? [
          {
            value: known.InsSubNum,
            text: [!known.IsOfFamily && "(other fam)", known.CarrierName].filter(Boolean).join(" "),
            plan: undefined,
          },
          ...plans,
        ]
      : plans;
  const papers = (beside?.SheetDefs ?? [])
    .filter((one) => one.SheetType === "PaymentPlan")
    .toSorted((one, other) => one.Description.localeCompare(other.Description) || one.SheetDefNum - other.SheetDefNum);
  const providers = lists.all("Providers").filter((one) => !one.IsHidden || one.ProvNum === mine.ProvNum);
  const clinics = lists.all("Clinics").filter((one) => !one.IsHidden || one.ClinicNum === mine.ClinicNum);
  const categories = lists.defs("PayPlanCategories").filter((one) => !one.IsHidden || one.DefNum === mine.PlanCategory);
  const hasPayments = begun.Splits.length > 0;
  const take = (field: string, act: (value: Cents) => void) => (value: Cents | null, fault: string | null) => {
    note(field, fault);
    if (fault === null) act(value ?? 0);
  };
  const more: MenuEntries = [
    {
      text: "Clear",
      onSelect: () => void clear(),
      ...firstOf(noChange, charges.length === 0 && { why: "There is no schedule." }),
    },
    { text: "Add Charge", onSelect: addCharge, ...noChange },
    ...(isInsurance
      ? []
      : [
          {
            text: "Recalculate",
            onSelect: recalculate,
            ...firstOf(
              noChange,
              !(stored !== null && first.terms.firstDay < today) && {
                why: "The plan hasn't begun yet: make its schedule anew.",
              },
            ),
          },
          {
            text: "Negative Adjustment",
            onSelect: adjust,
            ...firstOf(noChange, charges.length === 0 && { why: "There is no schedule." }),
          },
        ]),
    "line",
    {
      text: "Delete",
      onSelect: () => void remove(),
      isDanger: true,
      ...firstOf(
        edit,
        !stored && { why: "It isn't saved yet." },
        isChanged && { why: "Save the plan first." },
        isClosed && { why: "The plan is closed. Reopen it first." },
      ),
    },
  ];
  return (
    <div className={styles.page}>
      <PageHead
        title={isInsurance ? "Insurance Payment Plan" : "Payment Plan"}
        actions={
          <>
            {isChanged || !stored ? (
              <Button onPress={() => router.history.push(account)}>Cancel</Button>
            ) : (
              !isClosed && (
                <Button {...noChange} onPress={() => void closePlan()}>
                  Close Plan
                </Button>
              )
            )}
            {isClosed ? (
              <Button kind="primary" busy={busy === "save"} {...noSave} onPress={() => void send({ IsClosed: false })}>
                Reopen
              </Button>
            ) : (
              <Button
                kind="primary"
                busy={busy === "save"}
                {...firstOf(noChange, stored !== null && !isChanged && { why: "Nothing was changed." })}
                onPress={() => void send()}
              >
                Save
              </Button>
            )}
            <MenuButton entries={more} icon="more" iconOnly>
              More actions
            </MenuButton>
          </>
        }
      >
        <Link to={account} className={styles.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
        {stored ? (
          <Mark kind={isClosed ? "plain" : "good"}>{isClosed ? "Closed" : "Active"}</Mark>
        ) : (
          <Mark kind="accent">New</Mark>
        )}
        {!isInsurance && <Mark>Fixed schedule</Mark>}
      </PageHead>
      {isNewer && (
        <Bar kind="warning" actions={<Button onPress={onShowNewer}>Show it as it is now</Button>}>
          {ownSave === "lost"
            ? "The plan has changed since you saved it. That was probably your own save, whose answer got lost. Press Save once more to be sure: it is saved only once."
            : ownSave
              ? maybeOwnText("This plan")
              : "Someone else changed this plan meanwhile. What you typed can't be saved any more."}
        </Bar>
      )}
      {!stored && isOff(noSave) && <Bar kind="info">{blockedText(noSave) ?? ""}</Bar>}
      {begun.IsUnfinished && <Bar kind="warning">A save of this plan isn't finished yet.</Bar>}
      {message && (
        <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.text}
        </Bar>
      )}
      <section aria-label="Figures" className={accountStyles.balances}>
        <dl>
          {(
            [
              ["Total Cost of Loan", currency(costOf(charges))],
              ...(Figures
                ? ([
                    ["Accumulated Due", showMoney(cents(Figures.AccumulatedDue))],
                    ["Paid so far", showMoney(cents(Figures.Paid))],
                    ["Principal paid so far", showMoney(cents(Figures.PrincipalPaid))],
                  ] as const)
                : []),
            ] as const
          ).map(([name, text], at) => (
            <div key={name} className={at === 0 ? accountStyles.main : undefined}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
      {stored && begun.Standing && (
        <PlanStanding
          standing={begun.Standing}
          PatNum={stored.Guarantor ?? begun.PatNum}
          lists={lists}
          blocked={isChanged ? { why: "Save the plan first." } : {}}
          onMoved={saves.reread}
        />
      )}
      <div className={own.steps}>
        <Card title="About this plan">
          <div className={styles.form}>
            <Fields columns={4}>
              {isInsurance ? (
                <PickField
                  label="Insurance Plan"
                  required
                  value={mine.InsSubNum || null}
                  choices={planChoices}
                  readOnly={isHeld}
                  onChange={(InsSubNum) => {
                    const chosen = planChoices.find((one) => one.value === InsSubNum);
                    change({
                      InsSubNum: InsSubNum ?? 0,
                      PlanNum: chosen?.plan?.PlanNum ?? (InsSubNum === known?.InsSubNum ? (known?.PlanNum ?? 0) : 0),
                    });
                  }}
                />
              ) : (
                <ChoiceField
                  label="Guarantor"
                  value={mine.Guarantor}
                  choices={begun.Patients.filter(
                    (one) => (one.IsInFamily && !one.IsMerged) || one.PatNum === mine.Guarantor,
                  ).map((one) => ({ value: one.PatNum, text: nameOf(one.PatNum) }))}
                  readOnly={isHeld || hasPayments || charges.length > 0}
                  onChange={(Guarantor) => change({ Guarantor })}
                />
              )}
              <DateField
                label="Date of Agreement"
                required
                value={mine.day}
                readOnly={isHeld}
                onChange={(day, fault) => {
                  note("day", fault);
                  if (fault === null) change({ day });
                }}
              />
              <MoneyField
                label="Tx Completed Amt"
                value={isInsurance || mine.credits === first.credits ? mine.completed : completedTx(mine.credits)}
                readOnly={isHeld || !isInsurance}
                onChange={take("completed", (completed) => change({ completed }))}
              />
              <ChoiceField
                label="Category"
                value={mine.PlanCategory}
                choices={[
                  { value: 0, text: "None" },
                  ...categories.map((one) => ({ value: one.DefNum, text: one.ItemName })),
                ]}
                readOnly={isHeld}
                onChange={(PlanCategory) => change({ PlanCategory })}
              />
              <PickField
                label="Provider"
                value={mine.ProvNum || null}
                choices={providers.map((one) => ({ value: one.ProvNum, text: one.Abbr }))}
                readOnly={isHeld}
                onChange={(ProvNum) => change({ ProvNum: ProvNum ?? 0 })}
              />
              {lists.hasClinics && (
                <PickField
                  label="Clinic"
                  value={mine.ClinicNum || null}
                  choices={clinics.map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
                  readOnly={isHeld}
                  onChange={(ClinicNum) => change({ ClinicNum: ClinicNum ?? 0 })}
                />
              )}
              {lists.isOn("PayPlansUseSheets") && (
                <ChoiceField
                  label="Sheet"
                  value={papers.some((one) => one.SheetDefNum === mine.SheetDefNum) ? mine.SheetDefNum : 0}
                  choices={[
                    { value: 0, text: "Default" },
                    ...papers.map((one) => ({ value: one.SheetDefNum, text: one.Description })),
                  ]}
                  readOnly={isHeld}
                  onChange={(SheetDefNum) => change({ SheetDefNum })}
                />
              )}
              <div className={styles.note}>
                <NoteField
                  kind="PayPlan"
                  label="Note"
                  rows={mine.Note.length > 90 || mine.Note.includes("\n") ? 4 : 1}
                  value={mine.Note}
                  readOnly={isHeld}
                  onChange={(Note) => change({ Note })}
                />
              </div>
            </Fields>
          </div>
        </Card>
        <Card
          title="Terms"
          actions={
            <Button {...noChange} onPress={() => void create()}>
              Create Schedule
            </Button>
          }
        >
          <div className={styles.form}>
            <Fields columns={4}>
              <MoneyField
                label="Total Amount"
                value={terms.total}
                readOnly={isHeld}
                onChange={take("total", (total) => changeTerms({ total }))}
              />
              <DateField
                label="Date of First Payment"
                value={terms.firstDay || null}
                readOnly={isHeld || hasBegun}
                onChange={(day, fault) => {
                  note("first", fault);
                  // Left empty it is today.
                  if (fault === null) changeTerms({ firstDay: day ?? today });
                }}
              />
              <MoneyField
                label="Down Payment"
                min={0}
                value={terms.downPayment}
                readOnly={isHeld || hasBegun}
                onChange={take("down", (downPayment) => changeTerms({ downPayment }))}
              />
              <NumberField
                label="APR (for example 0 or 18)"
                value={terms.APR}
                read={readRate}
                readOnly={isHeld}
                onChange={(APR, fault) => {
                  note("APR", fault);
                  if (fault === null) changeTerms({ APR, ...(APR === 0 && { interestFrom: null, interestDelay: 0 }) });
                }}
              />
              {terms.APR > 0 && (
                <NumberField
                  label="No interest for the first … payments"
                  value={terms.interestDelay ?? 0}
                  read={readCount}
                  readOnly={isHeld || hasBegun}
                  onChange={(interestDelay, fault) => {
                    note("delay", fault);
                    if (fault === null)
                      changeTerms({ interestDelay, ...(interestDelay > 0 && { interestFrom: null }) });
                  }}
                />
              )}
              {terms.APR > 0 && (
                <DateField
                  label="Interest Start Date"
                  value={withStart(terms).interestFrom}
                  readOnly={isHeld || hasBegun}
                  onChange={(interestFrom, fault) => {
                    note("interest", fault);
                    if (fault === null && interestFrom !== withStart(terms).interestFrom)
                      changeTerms({ interestFrom, interestDelay: 0 });
                  }}
                />
              )}
              <NumberField
                label="Number of Payments"
                value={terms.count}
                read={readCount}
                readOnly={isHeld}
                onChange={(count, fault) => {
                  note("count", fault);
                  if (fault === null) changeTerms({ count, ...(count > 0 && { payment: 0 }) });
                }}
              />
              <MoneyField
                label="Payment Amount"
                min={0}
                value={terms.payment || null}
                readOnly={isHeld}
                onChange={take("payment", (payment) => changeTerms({ payment, ...(payment > 0 && { count: 0 }) }))}
              />
              <ChoiceField
                label="Charge Frequency"
                value={terms.frequency}
                choices={frequencies}
                readOnly={isHeld}
                onChange={(frequency) => changeTerms({ frequency })}
              />
            </Fields>
            {hasOpenTerms(mine) && (
              <p className={styles.quiet}>These terms count once Create Schedule has made the charges with them.</p>
            )}
            {!isInsurance && charges.length === 0 && totalTx(mine.credits) !== terms.total && (
              <div className={styles.tools}>
                <span className={styles.quiet}>{`Total Tx Amt is ${showMoney(totalTx(mine.credits))}.`}</span>
                <Button {...noChange} onPress={() => changeTerms({ total: totalTx(mine.credits) })}>
                  Use it as Total Amount
                </Button>
              </div>
            )}
          </div>
        </Card>
        <Schedule
          window={shown}
          lists={lists}
          today={today}
          onDelete={removeCharge}
          deleting={noChange}
          onEdit={(num) => {
            const draft = charges.find((one) => one.num === num);
            if (draft) openCharge(draft, false);
          }}
          editing={noChange}
        />
        {mine.adjustments.length > 0 && (
          <p className={styles.quiet}>
            {`With Save ${mine.adjustments.map((one) => currency(-one)).join(" and ")} goes to the account as an adjustment.`}
          </p>
        )}
        {!isInsurance && (
          <TxCredits
            window={begun}
            charges={work.data?.data.Charges}
            credits={mine.credits}
            lists={lists}
            today={today}
            locked={lockedUntil(lists, today, isKnown && may("SecurityAdmin"))}
            blocked={noChange}
            onChange={(act) => redo((now) => ({ ...now, credits: act(now.credits) }))}
          />
        )}
      </div>
    </div>
  );
}
