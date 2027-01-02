// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment on its page: what came, what it pays, what is owed afterwards. Everything is typed here first; one Save sends all of it. Who
// charges a card instead gets the payment from the server, with the approval.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import { useCareCredit } from "../../../app/careCredit";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { changedText, maybeOwnText } from "../../../app/ownSave";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { hasFeature } from "../../../app/picking/server";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, type OwnSave, ownSaveOf, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, RadioField, TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { useKeys } from "../../../ui/keys";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { PanelPlace } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { worksIn } from "../adjustment/rules";
import { CardEntry, type Task } from "../cards/CardEntry";
import { cardText, chargeDays, frequencyText } from "../cards/cards";
import { careCreditType, isByProvider, providersToAsk, wasSetUp } from "../cards/careCreditSetup";
import {
  type Draft,
  draftOf,
  originalOf,
  outcomeOf,
  type Source,
  type Transaction,
  waitsForPerson,
} from "../cards/charge";
import { companyType } from "../cards/companyType";
import { hasCareCredit, notKnown, useMayCharge } from "../cards/openCharges";
import { wordsOf } from "../claims/FinalizePayment";
import { makingAfter } from "../claims/saves";
import { useGoOn } from "../claims/useGoOn";
import type { Lists } from "../lists";
import { planFeature } from "../plans/standing";
import { cents, date, nameLF } from "../words";
import { AfterPayment } from "./AfterPayment";
import { allocate, unearnedOf } from "./allocate";
import { EditSplit } from "./EditSplit";
import { OpenCard } from "./OpenCard";
import styles from "./Payment.module.css";
import { type Overpaid, type PlanAnswers, PlanOverpaid } from "./PlanOverpaid";
import { PlansAfter } from "./PlansAfter";
import { onPlan } from "./pay-plans";
import {
  achAnswer,
  achStatus,
  balanceSaved,
  deleteQuestion,
  depositAccounts,
  isFromOnline,
  leftToSplit,
  newFields,
  paymentBlocks,
  paymentBody,
  paymentFault,
  paymentTypes,
  planOverpayment,
  storedFields,
  surchargeField,
  type Fields as Typed,
  withRest,
} from "./payment-save";
import { overpaidOf, planKey, usePlanPreview } from "./plan-preview";
import { Receipt } from "./ReceiptPanel";
import { Refund } from "./Refund";
import { receiptForm, receiptName } from "./receipt";
import { workOf } from "./refund-work";
import { SelectPayPlan } from "./SelectPayPlan";
import { type ProviderChoice, SelectProvider } from "./SelectProvider";
import { SplitList } from "./SplitList";
import { usePaymentSaves } from "./saves";
import {
  type ChargeRow,
  chargeKey,
  chargeRows,
  freeSplit,
  freeSplits,
  isByHand,
  isForPayer,
  overFamily,
  type Payer,
  partsOf,
  payCharge,
  payRows,
  propose,
  restName,
  type Split,
  storedSplits,
} from "./splits";
import type { PaymentWindow } from "./usePaymentWindow";

const inUse: Blocked = { why: "A card is being charged for it." };
const atCareCredit: Blocked = { why: "CareCredit's page is open for this payment." };
const cardFirst: Blocked = { why: "Close the card's panel first." };
const moment: Blocked = { why: "One moment: something else is being done with this payment." };
const notSettled: Blocked = { why: "A card was used for it, and that isn't settled yet." };
const isOff = ({ needs, why }: Blocked) => Boolean(needs || why);

export interface FormProps {
  /** As it was when one began: what is saved goes with its version. */
  begun: PaymentWindow;
  /** As it is now: what is owed may change meanwhile. */
  window: PaymentWindow;
  lists: Lists;
  /** What was selected in the account, by its `chargeKey`. */
  first: ReadonlySet<string>;
  /** Allocate Unearned, for a new one. */
  isAllocating: boolean;
  /** Where a new payment of this patient is booked, as the practice has it. Known when one begins (`paymentClinicOf`). */
  clinicOf: (patient: { ClinicNum?: number | null }) => number | undefined;
  /** Somebody else has saved it since. */
  isNewer: boolean;
  onShowNewer: () => void;
  onChanged: (isChanged: boolean) => void;
  isSuper: boolean;
  onSuper: (is: boolean) => void;
  /** Begins with Refund. */
  wantsRefund: boolean;
}

/** Stands for it among the payment types, which count from 1. */
const ofTransfer = -1;

export function PaymentForm({
  begun,
  window,
  lists,
  first,
  isAllocating,
  clinicOf,
  isNewer,
  onShowNewer,
  onChanged,
  isSuper,
  onSuper,
  wantsRefund,
}: FormProps) {
  const { Payment: stored, PatNum } = begun;
  const { Charges } = window.AccountCharges;
  const today = useToday();
  const router = useRouter();
  const rights = useRights();
  const ask = useAsk();
  const tell = useTell();
  const saves = usePaymentSaves();
  const account = `/patients/${PatNum}/account`;
  const panel = useSidePanel();
  const openPanel = useOpenPanel();
  const { save: upload } = useSave("uploadEmailAttach");
  const memory = useQueryClient();
  const goOn = useGoOn(PatNum);
  /** New Claim asked for this: the claims of the other plans are made afterwards, also when one allocates nothing. */
  const [making] = useState(() => (isAllocating ? makingAfter(memory, PatNum) : undefined));

  // ---- What is typed --------------------------------------------------------------------------------------------------------------------

  const people = useMemo(() => new Map(window.Patients.map((one) => [one.PatNum, one])), [window.Patients]);
  const nameOf = (number: number) => nameLF(people.get(number)) || (number ? `Patient ${number}` : "");
  const [begunFields] = useState<Typed>(() =>
    stored
      ? storedFields(stored)
      : {
          ...newFields(today, lists, clinicOf(people.get(PatNum) ?? {}) ?? 0),
          ...(isAllocating && { isTransfer: true, PayType: 0 }),
        },
  );
  const [begunSplits] = useState(() => storedSplits(begun.Splits));
  const [fields, setFields] = useState(begunFields);
  const [payerNum, setPayerNum] = useState(stored?.PatNum ?? PatNum);
  const [typedSplits, setTypedSplits] = useState<readonly Split[]>(begunSplits);
  /** Somebody has changed a split: from then on none is proposed. */
  const [isOwn, setOwn] = useState(stored !== null);
  const [prefersPayer, setPrefersPayer] = useState(false);
  /** Allocate Unearned: what each chosen charge gets at most. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, Cents>>(
    () =>
      new Map(
        isAllocating
          ? Charges.filter((one) => first.has(chargeKey(one))).map((one) => [chargeKey(one), cents(one.LeftAttached)])
          : [],
      ),
  );
  const [attachedOnly, setAttachedOnly] = useState(false);
  const [source, setSource] = useState<"Family" | "Agency" | null>(null);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  /** The amount that is being typed for a charge or a group, and the keys of the charges as they stood then. */
  const [typing, setTyping] = useState<{ key: string; which: readonly string[]; amount: Cents | null } | null>(null);
  const [editing, setEditing] = useState<{ split: Split; isNew: boolean } | null>(null);
  const [refunding, setRefunding] = useState<"payment" | "work" | null>(wantsRefund ? "payment" : null);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  /** The answer to one's own save got lost: a newer payment is then probably one's own. */
  const [ownSave, setOwnSave] = useState<OwnSave>(null);
  const [busy, setBusy] = useState<"save" | "delete" | "leave" | "email" | "ach" | "careCredit" | "plans" | null>(null);
  /** Saved or gone, and where one goes then. */
  const [end, setEnd] = useState<{ address: string | null } | null>(null);
  const [card, setCard] = useState<Task | null>(null);
  const [isCharging, setCharging] = useState(false);
  /** The card was charged, or given its money back: the payment that is there now. */
  const [choosing, setChoosing] = useState<{
    plans: PaymentWindow["PayPlans"];
    choose: (PayPlanNum: number) => void;
  } | null>(null);
  const [picking, setPicking] = useState<(ProviderChoice & { choose: (ProvNum: number | null) => void }) | null>(null);
  const [overpaid, setOverpaid] = useState<{
    plans: readonly Overpaid[];
    answer: (answers: PlanAnswers | null) => void;
  } | null>(null);
  const [charged, setCharged] = useState<number | null>(null);
  /** One that isn't settled. Where a person has to settle it, the payment can be entered by hand meanwhile; no card is charged again. */
  const [openCard, setOpenCard] = useState<Transaction | null>(null);

  const unearned = unearnedOf(window.AccountCharges);
  const isTransfer = fields.isTransfer;
  const splits = useMemo(
    () => (isAllocating ? allocate(Charges, chosen, unearned, lists) : typedSplits),
    [isAllocating, Charges, chosen, unearned, lists, typedSplits],
  );
  const capabilities = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  /** The server works out what the money of a plan pays. The page shows its answer, and names no installment on a new split. */
  const isReckoned = hasFeature(capabilities, ...planFeature);
  const plans = usePlanPreview(
    isReckoned && fields.PayDate
      ? paymentBody({ PatNum: payerNum, Payment: stored }, fields, splits, { isReckoned })
      : null,
  );
  const rowsWith = useCallback(
    (own: readonly Split[]) =>
      chargeRows(Charges, own, lists, { attachedOnly: attachedOnly || isTransfer, standings: plans.standings }),
    [Charges, lists, attachedOnly, isTransfer, plans.standings],
  );
  const rows = useMemo(() => rowsWith(splits), [rowsWith, splits]);
  const free = useMemo(() => freeSplits(Charges, splits), [Charges, splits]);
  const payerOf = (number: number): Payer => ({
    PatNum: number,
    ClinicNum: fields.ClinicNum,
    ProvNum: people.get(number)?.PriProv || Number(lists.text("PracticeDefaultProv")) || 0,
  });
  const payer = payerOf(payerNum);

  const isChanged =
    end === null &&
    (fields !== begunFields ||
      splits !== begunSplits ||
      payerNum !== (stored?.PatNum ?? PatNum) ||
      wrong.size > 0 ||
      typing !== null) &&
    // A new one that begins empty has nothing yet.
    (stored !== null || splits.length > 0 || fields !== begunFields || wrong.size > 0 || typing !== null);
  useUnsaved(isChanged);
  const say = useRef(onChanged);
  say.current = onChanged;
  // While the panel of a card is open the page isn't begun anew, or its end would be lost with it.
  const isHeld = isChanged || card !== null || openCard !== null;
  useEffect(() => say.current(isHeld), [isHeld]);
  useEffect(() => {
    if (end?.address) router.history.replace(end.address);
  }, [end, router]);

  const books = useLists("AccountingAutoPays", "Accounts").lists;
  // Of a stored payment the account stays as it is booked, unless it gets another type.
  const isBooked = stored !== null && fields.PayType === stored.PayType;
  const accounts = books && !isTransfer && !isBooked ? depositAccounts(fields.PayType, books) : [];
  /** Cards of the payer whose recurring charge this can be. */
  const recurring = window.CreditCards.filter(
    (one) =>
      one.PatNum === payerNum && Boolean(one.ChargeAmt && one.DateStart) && !(one.DateStop && one.DateStop <= today),
  );
  const recurringDays = (CreditCardNum: number | null) => {
    const found = recurring.find((one) => one.CreditCardNum === CreditCardNum);
    return found ? chargeDays(found, today) : [];
  };
  /** The day of the charge is the payment's too, where the practice books them so. */
  const chooseDay = (recurringDay: Day | null) =>
    change({
      recurringDay,
      ...(!lists.isOn("RecurringChargesUseTransDate") && { PayDate: recurringDay ?? begunFields.PayDate }),
    });
  const applyTo = (CreditCardNum: number | null) => {
    const [latest] = recurringDays(CreditCardNum);
    if (CreditCardNum && !latest)
      return setMessage({
        text: "There is no recurring charge of this card that a payment can be for yet.",
        isDoubt: false,
      });
    change({ recurringCard: CreditCardNum ?? 0 });
    chooseDay(latest ?? null);
  };
  const properties = useLists("ProgramProperties").lists?.ProgramProperties;
  const surcharge = surchargeField(stored, fields, lists, properties);
  const proposeFor = (amount: Cents, by: Payer, prefers: boolean) => {
    if (!isOwn && !isAllocating)
      setTypedSplits(propose({ amount, payer: by, charges: Charges, first, prefersPayer: prefers }, lists));
  };
  const change = (more: Partial<Typed>) => setFields((now) => ({ ...now, ...more }));
  const note = (field: string, fault: string | null) =>
    setWrong((before) => {
      if (before.has(field) === (fault !== null)) return before;
      const next = new Set(before);
      if (fault === null) next.delete(field);
      else next.add(field);
      return next;
    });
  const setSplits = (next: readonly Split[]) => {
    setOwn(true);
    setTypedSplits(next);
    setMessage(null);
  };

  // ---- Splits ---------------------------------------------------------------------------------------------------------------------------

  /**
   * The amount of a charge or of a whole group. It is only kept while somebody types: each key would take splits away, with the provider and
   * the clinic that somebody gave them, and the list would change.
   */
  const typeAmount = (key: string, which: readonly ChargeRow[], amount: Cents | null, fault: string | null) => {
    note(key, fault);
    setTyping(fault === null ? { key, which: which.map((row) => row.key), amount } : null);
  };
  /** The splits with what is typed: when its field is left, with Enter, and before a save. The API asks whether a charge gets too much. */
  const settled = (): readonly Split[] => {
    if (!typing) return splits;
    setTyping(null);
    const which = typing.which.flatMap((key) => rows.find((row) => row.key === key) ?? []);
    const parts = [...partsOf(which, typing.amount ?? 0)];
    if (isAllocating) {
      const next = new Map([...chosen, ...parts.map(([row, part]) => [row.key, part] as const)]);
      setChosen(next);
      return allocate(Charges, next, unearned, lists);
    }
    const next = parts.reduce((all, [row, part]) => payCharge(row.charge, part, all, lists), splits);
    setSplits(next);
    return next;
  };
  /** The check mark. An amount that is still being typed is laid first. */
  const pay = (which: readonly ChargeRow[], isPaid: boolean) => {
    const own = settled();
    if (isAllocating)
      return setChosen((before) => {
        const next = new Map(before);
        for (const one of which)
          if (isPaid) next.set(one.key, one.open);
          else next.delete(one.key);
        return next;
      });
    if (!isPaid) return setSplits(which.reduce((all, one) => payCharge(one.charge, 0, all, lists), own));
    const keys = new Set(which.map((one) => one.key));
    const now = own === splits ? which : rowsWith(own).filter((one) => keys.has(one.key));
    const next = payRows(now, fields.amount, own, lists);
    if (next.length > own.length) return setSplits(next);
    setMessage({
      text: "Nothing is left to split. Enter a larger amount, or take it off another charge.",
      isDoubt: false,
    });
  };
  /** A field isn't there any more, by another grouping or filter: nobody could put right what is typed in it. */
  const leaveField = (key: string) => {
    note(key, null);
    setTyping((now) => (now?.key === key ? null : now));
  };
  const drop = (split: Split) => {
    setSplits(splits.filter((one) => one.key !== split.key));
    setEditing(null);
  };
  const left = leftToSplit(fields, splits);
  /** A transfer is a payment of nothing: its splits take money from one and give it to another. Only what is attached counts there. */
  const pickType = (PayType: number) => {
    const isNow = PayType === ofTransfer;
    if (isNow !== isTransfer) {
      setSplits([]);
      if (!isNow) setOwn(false);
    }
    change({ PayType: isNow ? 0 : PayType, depositAccount: 0, isTransfer: isNow, ...(isNow && { amount: 0 }) });
  };
  const changeClinic = async (ClinicNum: number) => {
    change({ ClinicNum });
    if (splits.every((one) => one.ClinicNum === ClinicNum)) return;
    if (
      await ask({
        title: "Change clinic for all splits?",
        text: "Each split of this payment gets it.",
        yes: "Change",
        no: "Leave",
      })
    )
      setSplits(splits.map((one) => ({ ...one, ClinicNum })));
  };

  // ---- What one does --------------------------------------------------------------------------------------------------------------------

  const allowed = paymentBlocks(begun, rights, { today });
  // What the card company is asked for is this payment: nobody saves or deletes it meanwhile.
  const isAtCareCredit = busy === "careCredit";
  const isInUse = isAtCareCredit
    ? atCareCredit
    : isCharging || charged !== null
      ? inUse
      : openCard && !waitsForPerson(openCard)
        ? notSettled
        : null;
  const blocks = isInUse
    ? {
        change: stored ? allowed.change : isInUse,
        save: isInUse,
        delete: isInUse,
        refund: isInUse,
        changeAmount: isInUse,
        addSplit: isInUse,
      }
    : allowed;
  const isSecond: Blocked = openCard ? notSettled : {};
  /** One payment is charged once: by a card or by CareCredit, and not while it is saved or deleted. */
  const isActing: Blocked = isAtCareCredit ? atCareCredit : busy ? moment : {};
  const isCard =
    begun.CardTransactions.length > 0 ||
    begun.OnlineTransaction !== null ||
    !["None", undefined].includes(stored?.PaymentSource);
  // Also where the permission is there and the payment is too old for it.
  const isLocked = isOff(blocks.change);
  const isAmountFixed = isLocked || isTransfer || isCard || isOff(blocks.changeAmount);

  const hasAgency = lists.find("Programs", "ProgName", "Transworld")?.Enabled === true;
  const agency = useApi("getNewAdjustmentEdit", { Query: { PatNum } }, { isOn: hasAgency && !stored && !isAllocating });
  const asksSource = agency.data?.data.IsGuarantorInCollections === true;

  const failed = (error: unknown) => {
    if (isCancelled(error)) return null;
    const isOld = error instanceof ApiError && error.status === 412;
    const text = isOld
      ? changedText(error, "This payment", "Someone else changed this payment meanwhile. What you typed is not saved.")
      : isInDoubt(error)
        ? "No answer came, so the payment may be saved already. Press Save again: it is saved only once. Or look at the account first."
        : wordsOf(error);
    setOwnSave(ownSaveOf(error));
    return { text, isDoubt: isInDoubt(error) };
  };
  /** What a save sends, or why it can't. */
  const ready = (own = splits): string | ReturnType<typeof paymentBody> => {
    const all = withRest(fields, own, payer, lists);
    const fault =
      (surcharge && wrong.has("surcharge") && "Please enter a valid amount for 'Surcharge Fee'.") ||
      ([...wrong].some((field) => field !== "surcharge") && "Please fix data entry errors first.") ||
      (asksSource && source === null && "Please choose whom the payment is from.") ||
      paymentFault(fields, all, lists, { today });
    if (fault) return fault;
    return paymentBody({ PatNum: payerNum, Payment: stored }, fields, all, {
      isFromCollections: source === "Agency",
      isReckoned,
    });
  };
  const planName = (number: number) => {
    const plan = window.PayPlans.find((one) => one.PayPlanNum === number);
    return [plan?.Date ? `Payment plan of ${date(plan.Date)}` : "Payment plan", plan && nameOf(plan.PatNum)]
      .filter(Boolean)
      .join(", ");
  };
  /**
   * More than a plan has charged: what becomes of it is asked before anything is saved or charged. `null`: back to the payment, or the plans could
   * not be worked out.
   */
  const withPlanAnswers = async (body: ReturnType<typeof paymentBody>) => {
    if (!isReckoned || !planKey(body)) return body;
    const now = await plans.askNow(body);
    if ("error" in now) {
      const text = isInDoubt(now.error)
        ? "The payment plan could not be worked out now. Nothing was saved and no card was charged. Try again."
        : wordsOf(now.error);
      setMessage({ text, isDoubt: false });
      return null;
    }
    const over = overpaidOf(now.standings).map((one) => ({ ...one, name: planName(one.PayPlanNum) }));
    if (over.length === 0) return body;
    const answers = await new Promise<PlanAnswers | null>((resolve) => setOverpaid({ plans: over, answer: resolve }));
    setOverpaid(null);
    return answers && { ...body, PlanOverpayments: [...answers] };
  };
  /** Splits by hand, and there are none: whom and what the payment is for. `null`: somebody goes back to it. */
  const splitsByHand = async (own: readonly Split[]): Promise<readonly Split[] | null> => {
    if (!isByHand(lists) || isTransfer || fields.amount <= 0 || own.length > 0) return own;
    const family = window.Patients.filter((one) => one.IsInFamily);
    if (family.length > 1) {
      const query = { Path: { PatNum }, Query: { IsFamily: true, Entries: false } } as const;
      const { Family, InsEstimates = [] } = (await askApi("getAccountModule", query)).data;
      const isWhole = lists.isOn("BalancesDontSubtractIns");
      const owing = (Family?.Members ?? []).map(({ PatNum: number = 0, EstBalance }) => ({
        ...payerOf(number),
        owes:
          cents(EstBalance) -
          InsEstimates.filter((one) => !isWhole && one.PatNum === number).reduce(
            (all, one) => all + cents(one.InsPayEst) + cents(one.WriteOff),
            0,
          ),
      }));
      const ordered = owing.toSorted(
        (one, other) => Number(other.PatNum === payerNum) - Number(one.PatNum === payerNum),
      );
      const [first] = ordered;
      const text = `The payment is more than ${nameOf(payerNum)} owes.`;
      const title = "Apply part of payment to other family members?";
      if (first && first.PatNum === payerNum && fields.amount > first.owes)
        if (await ask({ title, text, yes: "Apply", no: "No" }))
          return overFamily(fields.amount, ordered, fields.ClinicNum, lists);
    }
    const choices = window.PayPlans.filter(
      (one) => one.PayPlanNum && (one.Type === "Patient" || one.Type === "Dynamic"),
    );
    const split = freeSplit(payer, fields.amount, lists);
    if (choices.length === 0) return [split];
    const PayPlanNum = await new Promise<number>((resolve) => setChoosing({ plans: choices, choose: resolve }));
    setChoosing(null);
    const payerOfPlan = choices.find((one) => one.PayPlanNum === PayPlanNum)?.Guarantor;
    const isForThem = isReckoned && isForPayer(lists) && payerOfPlan;
    return [{ ...onPlan(split, PayPlanNum), ...(isForThem && { PatNum: payerOfPlan }) }];
  };
  const prepay = async () => {
    if (fields.amount === 0) return setMessage({ text: "Amount cannot be zero.", isDoubt: false });
    const text = "This will replace all Payment Splits with one split for the total amount. Continue?";
    if (splits.length > 0 && !(await ask({ title: "Prepay", text, yes: "Continue" }))) return;
    const UnearnedType = Number(lists.text("PrepaymentUnearnedType")) || 0;
    const all = [{ ...freeSplit(payer, fields.amount, lists), ProvNum: 0, UnearnedType }];
    setSplits(all);
    await save(all);
  };
  const save = async (given?: readonly Split[]) => {
    if (busy || isOff(blocks.save)) return;
    // Ctrl+S comes while the field of an amount still has the keyboard.
    const own = settled();
    let all = given;
    try {
      all ??= (await splitsByHand(own)) ?? undefined;
    } catch (error) {
      return setMessage(failed(error));
    }
    if (!all) return;
    if (all !== own) setSplits(all);
    const asItStands = ready(all);
    if (typeof asItStands === "string") return setMessage({ text: asItStands, isDoubt: false });
    setMessage(null);
    setBusy("save");
    const body = await withPlanAnswers(asItStands);
    if (!body) return setBusy(null);
    const saved = await saves.save(body, begun.WholeETag);
    if (!saved.ok) {
      setBusy(null);
      return setMessage(failed(saved.error));
    }
    const { Payment, AccountingTransactionSkipped } = saved.data;
    tell({
      kind: AccountingTransactionSkipped ? "info" : "done",
      text: [
        "Payment saved.",
        balanceSaved(saved.data, lists),
        AccountingTransactionSkipped && "Its accounting transaction was not made.",
      ]
        .filter(Boolean)
        .join(" "),
    });
    const address = making ? await goOn(making) : isAllocating ? account : `/payments/${Payment.PayNum}`;
    setBusy(null);
    setEnd({ address: stored ? null : address });
  };
  const remove = async () => {
    if (!stored?.PayNum || !begun.WholeETag || busy) return;
    if (!(await ask({ title: "Delete this payment?", text: deleteQuestion, yes: "Delete", isDanger: true }))) return;
    setMessage(null);
    setBusy("delete");
    const gone = await saves.remove(stored.PayNum, begun.WholeETag);
    setBusy(null);
    if (!gone.ok) return setMessage(failed(gone.error));
    tell({ kind: "done", text: "The payment was deleted." });
    setEnd({ address: account });
  };
  const leave = async () => {
    if (!making) return router.history.push(account);
    if (busy) return;
    if (
      isChanged &&
      !(await ask({ title: "Leave without allocating?", text: "What you chose here is lost.", yes: "Leave" }))
    )
      return;
    setBusy("leave");
    const address = await goOn(making);
    setBusy(null);
    setEnd({ address });
  };
  useKeys([{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);

  const careCredit = useCareCredit();
  const original = originalOf(begun);
  const undo = (Kind: "Refund" | "Void"): MenuEntry => ({
    text: Kind === "Refund" ? "Return" : "Void",
    onSelect: () => original && setCard({ is: "undo", Kind, original }),
    ...firstOf(
      isCard ? {} : { why: "Only for a payment by card." },
      original ? {} : { why: "There is no charge here that could go back." },
      rights.missing("PaymentCreate", Kind === "Refund" ? { day: today } : {}),
      isInUse ?? isSecond,
      isActing,
      unsaved,
    ),
  });
  const byCard: Blocked = isCard ? { why: "A payment by card goes back with Return or Void." } : {};
  const unsaved: Blocked = isChanged ? { why: "Save the payment first." } : {};
  const firstOf = (...all: readonly Blocked[]): Blocked => all.find(isOff) ?? {};
  const openReceipt = () =>
    void panel.open(
      <Receipt receipt={stored?.Receipt ?? ""} PatNum={stored?.PatNum ?? PatNum} onClose={panel.close} />,
      {
        name: `receipt ${stored?.PayNum}`,
      },
    );
  /** The same paper as Print Receipt, with an e-mail to the patient whose payment it is, from that patient's clinic (FormPayment:597). */
  const emailReceipt = async () => {
    if (busy || !stored) return;
    setMessage(null);
    setBusy("email");
    const kept = await upload({ Body: await receiptForm(stored.Receipt ?? "") });
    setBusy(null);
    if (!kept.ok)
      return setMessage({ text: `The receipt could not be attached. ${wordsOf(kept.error)}`, isDoubt: false });
    const { ActualFileName } = kept.data;
    await openPanel("email-compose", {
      PatNum: stored.PatNum ?? PatNum,
      Attach: [{ name: receiptName, ActualFileName }],
      Subject: `Receipt for payment received ${date(stored.PayDate)}`,
      From: "Clinic",
      MsgType: "PaymentReceipt",
    });
  };
  const noReceipt: Blocked = stored?.Receipt?.trim() ? {} : { why: "There is no receipt for this payment." };
  const wordsForSplit = ({ ProcNum, AdjNum, PatNum: whose }: (typeof begun.Splits)[number]) => {
    const isOnIt = ({ charge }: ChargeRow) =>
      ProcNum
        ? charge.Type === "Procedure" && charge.ProcNum === ProcNum
        : charge.Type === "Adjustment" && charge.AdjNum === AdjNum;
    const row = rows.find(isOnIt);
    const name = row ? [row.date, row.tooth && `#${row.tooth}`, row.code].filter(Boolean).join(" ") : "";
    return [name || (ProcNum ? "Procedure" : "Adjustment"), nameOf(whose ?? 0)].filter(Boolean).join(", ");
  };
  const refundType = lists.text("RefundAdjustmentType");
  const noWorkRefund: Blocked = Number(refundType)
    ? {}
    : {
        why: "Refund adjustment type has not been set. Please go to Setup | Preferences | Account - General | Adjustments to fix this.",
      };
  const ach = achStatus(stored, lists);
  const checkAch = async () => {
    if (!stored?.PayNum || busy) return;
    setMessage(null);
    setBusy("ach");
    const checked = await saves.checkAch(stored.PayNum);
    setBusy(null);
    if (!checked.ok) return setMessage(failed(checked.error));
    tell({ kind: checked.data.Checked ? "info" : "warning", text: achAnswer(checked.data) });
  };
  /** What was bought with CareCredit goes back on its own page (FormPayment:765). It can't be voided. */
  const bought =
    begun.OnlineTransaction?.Processor === "CareCredit" && begun.OnlineTransaction.TransType === "Purchase"
      ? begun.OnlineTransaction
      : null;
  const returnCareCredit = async () => {
    if (!bought || busy) return;
    const title = "Are you sure you want to return this transaction?";
    if (!(await ask({ title, text: "CareCredit's page opens for it.", yes: "Return" }))) return;
    setMessage(null);
    setBusy("careCredit");
    const purchase = { CareCreditWebResponseNum: bought.Number, ClinicNum: bought.ClinicNum ?? 0 };
    if (!(await careCredit.refund(purchase, "Payment", () => setEnd({ address: account })))) setBusy(null);
  };
  const ofCareCredit: readonly MenuEntry[] = [
    {
      text: "Return",
      onSelect: () => void returnCareCredit(),
      ...firstOf(rights.missing("PaymentCreate", { day: today }), isInUse ?? isSecond, isActing, unsaved),
    },
    { text: "Void", onSelect: () => {}, why: "CareCredit can't void a purchase. Use Return." },
  ];
  const more: MenuEntries = [
    ...(lists.isOn("AllowEmailCCReceipt")
      ? [
          {
            text: "E-Mail Receipt",
            onSelect: () => void emailReceipt(),
            ...firstOf(rights.missing("EmailSend"), noReceipt),
          },
        ]
      : []),
    ...(ach?.canCheck
      ? [
          {
            text: "Check ACH status",
            onSelect: () => void checkAch(),
            ...firstOf(
              rights.missing("PaymentEdit", { day: stored?.PayDate ?? undefined }),
              isInUse ?? {},
              card ? cardFirst : {},
              unsaved,
            ),
          },
        ]
      : []),
    "line",
    {
      text: "Delete Splits",
      onSelect: () => setSplits([]),
      ...(isAllocating || splits.length === 0 ? { why: "There are none." } : isLocked ? blocks.changeAmount : {}),
    },
    { text: "Refund", onSelect: () => setRefunding("payment"), ...firstOf(byCard, blocks.refund, unsaved) },
    {
      text: "Refund (work not performed)",
      onSelect: () => setRefunding("work"),
      ...firstOf(byCard, blocks.refund, noWorkRefund, unsaved),
    },
    ...(bought ? ofCareCredit : [undo("Refund"), undo("Void")]),
    "line",
    { text: "Delete", onSelect: () => void remove(), isDanger: true, ...blocks.delete },
  ];

  /** What was answered about the plans before the card, and of which splits. */
  const answered = useRef<{ key: string; PlanOverpayments?: Draft["PlanOverpayments"] }>({ key: "" });
  /** False: back to the payment. */
  const answerPlans = async (now: ReturnType<typeof paymentBody>): Promise<boolean> => {
    const body = await withPlanAnswers(now);
    if (!body) return false;
    const { PlanOverpayments } = body;
    answered.current = { key: planKey(body), ...(PlanOverpayments && { PlanOverpayments }) };
    return true;
  };
  const charge = async () => {
    if (busy) return;
    const now = ready();
    if (typeof now === "string") return setMessage({ text: now, isDoubt: false });
    setMessage(null);
    setBusy("plans");
    const isAnswered = await answerPlans(now);
    setBusy(null);
    if (!isAnswered) return;
    setCard({ is: "sale", amount: fields.amount, draft: () => "", mayCharge });
  };
  /** As it stands now, and not as it was when the panel opened. */
  const draft = (typeOfCompany?: number): Draft | string => {
    const body = ready();
    if (typeof body === "string") return body;
    if (body.CheckNum || body.BankBranch) return "Clear Check # and Bank-Branch first: a payment by card has none.";
    if (stored && fields.PayNote !== (stored.PayNote ?? ""))
      return "Save the note first: a card payment leaves the note of a stored payment as it is.";
    const { key, PlanOverpayments } = answered.current;
    if (isReckoned && planKey(body) !== key)
      return "What goes on the payment plan has changed. Close this, and press Charge card again.";
    return {
      ...draftOf(body, { hasChosenType: lists.isOn("PaymentsPromptForPayType"), typeOfCompany }),
      ...(PlanOverpayments && { PlanOverpayments }),
    };
  };
  const readSetup = useLists("Programs", "ProgramProperties", "Prefs", "ProviderClinicLinks", "Userods", "UserClinics");
  const cardSetup = readSetup.lists;
  /** Why nothing can be charged yet. What couldn't be read is asked for again, so that the next press may find it. */
  const withoutSetup = (): string => {
    if (!readSetup.error) return "One moment: CareCredit's setup is looked at.";
    readSetup.refetch();
    return notKnown(readSetup.error);
  };
  const mayCharge = useMayCharge(lists, { hadCareCredit: cardSetup && wasSetUp(cardSetup), why: withoutSetup });
  /** Without the setup the account goes along as it is chosen, and the server refuses one that isn't of the company's type. */
  const draftBy = (Source: Source) => {
    const types = lists.defs("PaymentTypes").filter((one) => !one.IsHidden);
    const { ClinicNum } = fields;
    return draft(cardSetup && companyType(cardSetup, { Source, ClinicNum, types: types.map((one) => one.DefNum) }));
  };
  /** Whose merchant number it goes by; 0 where the practice's or the clinic's counts. `null`: somebody was asked, and chose none. */
  const careCreditProvider = async (all: Draft["Splits"]): Promise<number | null> => {
    if (!cardSetup || !isByProvider(cardSetup)) return 0;
    const shown = lists.all("Providers").filter((one) => !one.IsHidden);
    const own = payer.ProvNum;
    const numbers = providersToAsk(all, {
      own,
      atClinic: shown
        .filter((one) => worksIn(fields.ClinicNum || null, one.ProvNum, cardSetup))
        .map((one) => one.ProvNum),
      isStrict: !isByHand(lists),
    });
    const [only] = numbers;
    if (only !== undefined && numbers.length === 1) return only;
    if (only === undefined) {
      setMessage({ text: "No providers found.", isDoubt: false });
      return null;
    }
    const choices = numbers.map((value) => ({ value, text: lists.provider(value) || `Provider ${value}` }));
    const chosen = await new Promise<number | null>((resolve) =>
      setPicking({ choices, first: numbers.includes(own) ? own : null, choose: resolve }),
    );
    setPicking(null);
    return chosen;
  };
  /** Nothing of the payment is saved here: the server writes it when CareCredit has the purchase, also days later (FormPayment:455). */
  const payByCareCredit = async () => {
    if (busy || card) return;
    if (!cardSetup) return setMessage({ text: withoutSetup(), isDoubt: false });
    const type = careCreditType(cardSetup, fields.ClinicNum);
    if (!lists.defs("PaymentTypes").some((one) => one.DefNum === type && !one.IsHidden)) {
      const where = lists.hasClinics ? " for this clinic" : "";
      return setMessage({ text: `CareCredit's setup does not have a payment type${where}.`, isDoubt: false });
    }
    const now = ready();
    if (typeof now === "string") return setMessage({ text: now, isDoubt: false });
    setMessage(null);
    setBusy("careCredit");
    const whole = (await answerPlans(now)) ? draft(type) : null;
    if (whole === null || typeof whole === "string") {
      setBusy(null);
      if (whole !== null) setMessage({ text: whole, isDoubt: false });
      return;
    }
    const ProvNum = await careCreditProvider(whole.Splits);
    if (ProvNum === null) return setBusy(null);
    const may = await mayCharge(whole.PatNum, "careCredit");
    if (may !== true) {
      setBusy(null);
      if (may) setMessage({ text: may, isDoubt: false });
      return;
    }
    const isOpen = await careCredit.start(
      {
        LandingPage: "PR",
        PatNum: whole.PatNum,
        ClinicNum: whole.ClinicNum ?? 0,
        ProvNum,
        PurchaseAmount: toDollars(fields.amount),
        EstimatedFeeAmount: toDollars(fields.amount),
        Payment: whole,
      },
      {
        title: "CareCredit, purchase",
        withAnswers: (asking, { plan_overpaid, ...others }) => ({
          ...asking,
          Payment: { ...whole, ...planOverpayment(plan_overpaid) },
          Answers: others as Record<string, "Yes" | "No">,
        }),
        // Entered by hand as well it would be there twice, so this form ends either way.
        onDone: (answer) => setEnd({ address: answer?.PayNum ? `/payments/${answer.PayNum}` : account }),
      },
    );
    if (!isOpen) setBusy(null);
  };
  const showCharged = (PayNum: number) => {
    if (PayNum === stored?.PayNum) onShowNewer();
    else setEnd({ address: `/payments/${PayNum}` });
  };
  const closeCard = () => {
    setCard(null);
    if (charged !== null) showCharged(charged);
  };
  const cardSettled = (one: Transaction) => {
    setOpenCard(null);
    if (one.State !== "Approved") {
      const { title, text } = outcomeOf(one, cents(one.Amount));
      return setMessage({ text: `${title}. ${text}`, isDoubt: false });
    }
    const PayNum = one.PayNum ?? stored?.PayNum ?? null;
    setCharged(PayNum);
    if (PayNum) showCharged(PayNum);
    else setEnd({ address: null });
  };

  // One begins with the amount.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!stored && !isAllocating) box.current?.querySelector<HTMLInputElement>("[data-amount] input")?.focus();
  }, [stored, isAllocating]);

  const noRefund = firstOf(byCard, blocks.refund);
  const isOpen = isChanged || !stored;
  return (
    <div className={styles.page}>
      <PageHead
        title={isAllocating ? "Allocate Unearned" : "Payment"}
        actions={
          <>
            {isOpen ? (
              <Button busy={busy === "leave"} onPress={() => void leave()}>
                Cancel
              </Button>
            ) : (
              <Button onPress={() => router.history.push(account)}>Back to Account</Button>
            )}
            {isOpen ? (
              <Button kind="primary" busy={busy === "save"} {...blocks.save} onPress={() => void save()}>
                Save
              </Button>
            ) : (
              <Button icon="print" {...noReceipt} onPress={openReceipt}>
                Print Receipt
              </Button>
            )}
            {!isAllocating && hasCareCredit(lists) && (
              <Button
                busy={isAtCareCredit}
                onPress={() => void payByCareCredit()}
                {...firstOf(
                  card ? cardFirst : {},
                  blocks.save,
                  isActing,
                  isSecond,
                  // Its page is opened for the payment that stands here.
                  stored ? { why: "Enter the CareCredit purchase as a new payment." } : {},
                  fields.amount > 0 ? {} : { why: "Enter an amount first." },
                )}
              >
                CareCredit
              </Button>
            )}
            {!isAllocating && (
              <MenuButton entries={more} icon="more" iconOnly>
                More actions
              </MenuButton>
            )}
          </>
        }
      >
        <Link to={account} className={styles.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
        {stored ? !isChanged && <Mark kind="good">Saved</Mark> : <Mark kind="accent">New</Mark>}
      </PageHead>
      {isNewer && (
        <Bar kind="warning" actions={<Button onPress={onShowNewer}>Show it as it is now</Button>}>
          {ownSave === "lost"
            ? "The payment has changed since you saved it. That was probably your own save, whose answer got lost. Press Save once more to be sure: it is saved only once."
            : ownSave
              ? maybeOwnText("This payment")
              : "Someone else changed this payment meanwhile. What you typed can't be saved any more."}
        </Bar>
      )}
      {refunding && isOff(noRefund) && (
        <Bar kind="info" onClose={() => setRefunding(null)}>
          {`Refund: ${blockedText(noRefund)}`}
        </Bar>
      )}
      {openCard && !card && <OpenCard one={openCard} onSettled={cardSettled} />}
      {/* Before anybody types, and not only at Save. */}
      {stored && isLocked && (
        <Bar kind="info">
          {`${blockedText(blocks.change) ?? ""}${isOff(blocks.save) ? "" : " Splits can be added all the same."}`}
        </Bar>
      )}
      {message && (
        <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.text}
        </Bar>
      )}
      <div ref={box}>
        <Card
          title="Payment"
          actions={
            <>
              {ach && <Quiet>{ach.text}</Quiet>}
              <Quiet>{`Entry Date ${date(stored?.DateEntry ?? today)}`}</Quiet>
              {!isAllocating && !isTransfer && !isCard && (
                <Button
                  busy={busy === "plans"}
                  onPress={() => void charge()}
                  {...firstOf(
                    blocks.save,
                    isSecond,
                    isActing,
                    fields.amount > 0 ? {} : { why: "Enter an amount first." },
                    begun.Deposit ? { why: "The payment is on a deposit." } : {},
                  )}
                >
                  Charge card...
                </Button>
              )}
            </>
          }
        >
          <div className={styles.form}>
            {asksSource && (
              <RadioField
                label="The guarantor of this family has been sent to TSI for a past due balance. Is the payment you are applying directly from the debtor or guarantor?"
                value={source}
                choices={[
                  { value: "Family" as const, text: "Yes - this payment is directly from the debtor/guarantor" },
                  { value: "Agency" as const, text: "No - this payment is from TSI" },
                ]}
                onChange={setSource}
              />
            )}
            <Fields columns={4}>
              {(stored || isAllocating) && isTransfer ? (
                <TextField label="Payment Type" value="None (Income Transfer)" readOnly onChange={() => {}} />
              ) : (
                <PickField
                  label="Payment Type"
                  value={isTransfer ? ofTransfer : fields.PayType || null}
                  choices={[
                    ...paymentTypes(lists, fields.PayType),
                    ...(stored ? [] : [{ value: ofTransfer, text: "None (Income Transfer)" }]),
                  ]}
                  readOnly={isLocked}
                  onChange={(PayType) => pickType(PayType ?? 0)}
                />
              )}
              <div data-amount="">
                <MoneyField
                  label="Amount"
                  value={fields.amount === 0 && !stored && !isTransfer ? null : fields.amount}
                  readOnly={isAmountFixed}
                  hint={blocks.changeAmount.why}
                  onChange={(amount, fault) => {
                    note("amount", fault);
                    if (fault !== null) return;
                    change({ amount: amount ?? 0 });
                    proposeFor(amount ?? 0, payer, prefersPayer);
                  }}
                />
              </div>
              <DateField
                label="Payment Date"
                required
                value={fields.PayDate || null}
                readOnly={isLocked}
                onChange={(PayDate, fault) => {
                  note("day", fault);
                  change({ PayDate: PayDate ?? "" });
                }}
              />
              <PickField
                label="Paid By"
                value={payerNum}
                readOnly={stored !== null || isAllocating || isInUse !== null}
                choices={window.Patients.filter((one) => !one.IsMerged || one.PatNum === payerNum).map((one) => ({
                  value: one.PatNum,
                  text: nameOf(one.PatNum),
                }))}
                onChange={(next) => {
                  if (!next) return;
                  // As if the payment had been begun for that patient, unless somebody has chosen a clinic.
                  const isUsual = fields.ClinicNum === clinicOf(people.get(payerNum) ?? {});
                  const ClinicNum = (isUsual ? clinicOf(people.get(next) ?? {}) : undefined) ?? fields.ClinicNum;
                  setPayerNum(next);
                  change({ recurringCard: 0, recurringDay: null, ClinicNum });
                  proposeFor(fields.amount, { ...payerOf(next), ClinicNum }, prefersPayer);
                }}
              />
              {lists.hasClinics && (
                <PickField
                  label="Clinic"
                  none="Unassigned"
                  canBeNone
                  readOnly={isLocked}
                  value={fields.ClinicNum || null}
                  choices={lists
                    .all("Clinics")
                    .filter((one) => !one.IsHidden || one.ClinicNum === fields.ClinicNum)
                    .map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
                  onChange={(ClinicNum) => void changeClinic(ClinicNum ?? 0)}
                />
              )}
              {accounts.length > 0 && (
                <ChoiceField
                  label="Pay into Account"
                  value={fields.depositAccount || (accounts[0]?.value ?? 0)}
                  choices={accounts}
                  readOnly={isLocked}
                  onChange={(depositAccount) => change({ depositAccount })}
                />
              )}
              <TextField
                label="Check #"
                value={fields.CheckNum}
                readOnly={isLocked}
                onChange={(CheckNum) => change({ CheckNum })}
              />
              <TextField
                label="Bank-Branch"
                value={fields.BankBranch}
                readOnly={isLocked}
                onChange={(BankBranch) => change({ BankBranch })}
              />
              {surcharge && (
                <MoneyField
                  label="Surcharge Fee"
                  value={fields.surcharge}
                  readOnly={isLocked || surcharge.readOnly}
                  onChange={(amount, fault) => {
                    note("surcharge", fault);
                    if (fault === null) change({ surcharge: amount ?? 0 });
                  }}
                />
              )}
              {recurring.length > 0 && !isTransfer && !stored?.IsRecurringCC && (
                <PickField
                  label="Apply to Recurring Charge"
                  none="No"
                  canBeNone
                  value={fields.recurringCard || null}
                  choices={recurring.map((one) => ({
                    value: one.CreditCardNum,
                    text: [cardText(one), showMoney(cents(one.ChargeAmt)), frequencyText(one.ChargeFrequency)]
                      .filter(Boolean)
                      .join(", "),
                  }))}
                  readOnly={isLocked}
                  onChange={applyTo}
                />
              )}
              {fields.recurringCard !== 0 && (
                <ChoiceField
                  label="Recurring charge date"
                  value={fields.recurringDay}
                  choices={recurringDays(fields.recurringCard).map((day) => ({ value: day, text: date(day) }))}
                  readOnly={isLocked}
                  onChange={chooseDay}
                />
              )}
              <div className={styles.note}>
                <NoteField
                  kind="Payment"
                  label="Note"
                  rows={fields.PayNote.includes("\n") ? 4 : 1}
                  value={fields.PayNote}
                  readOnly={isLocked}
                  onChange={(PayNote) => change({ PayNote })}
                />
              </div>
            </Fields>
            {isFromOnline(stored) && (
              <CheckField
                label="Mark as Processed"
                checked={fields.isProcessed}
                readOnly={isOff(blocks.save)}
                onChange={(isProcessed) => change({ isProcessed })}
              />
            )}
            {!stored && !isAllocating && isTransfer && (
              <p className={styles.quiet}>
                Each split takes money from where it is, below 0, or puts it where it belongs; together they are
                nothing. <Link to={`/patients/${PatNum}/income-transfer`}>Income Transfer</Link> finds them by itself.
              </p>
            )}
            {!stored && !isAllocating && window.Patients.length > 1 && !isByHand(lists) && !isTransfer && (
              <CheckField
                label="Prefer this patient"
                checked={prefersPayer}
                readOnly={isOwn || isInUse !== null}
                onChange={(prefers) => {
                  setPrefersPayer(prefers);
                  proposeFor(fields.amount, payer, prefers);
                }}
              />
            )}
          </div>
        </Card>
      </div>
      <div className={styles.columns}>
        <SplitList
          rows={rows}
          free={free}
          splits={splits}
          lists={lists}
          people={window.Patients.map((one) => one.PatNum)}
          isInFamily={(number) => people.has(number)}
          invoices={window.AccountCharges.Invoices ?? []}
          nameOf={nameOf}
          isLocked={isLocked}
          isAllocating={isAllocating}
          attachedOnly={attachedOnly}
          onAttachedOnly={setAttachedOnly}
          isSuper={isSuper}
          onSuper={window.HasSuperFamily ? onSuper : undefined}
          onPay={pay}
          onType={typeAmount}
          onDone={() => void settled()}
          onLeaveField={leaveField}
          typing={typing}
          wrong={wrong}
          onEdit={(split) => setEditing({ split, isNew: false })}
          onDelete={drop}
          foot={
            <div className={styles.foot}>
              {!isAllocating && (
                <>
                  <Button
                    icon="add"
                    {...blocks.addSplit}
                    onPress={() => setEditing({ split: freeSplit(payer, Math.max(0, left), lists), isNew: true })}
                  >
                    Add Split
                  </Button>
                  <Button
                    {...firstOf(
                      blocks.addSplit,
                      blocks.save,
                      isAmountFixed ? { why: "The amount stays as it is." } : {},
                    )}
                    onPress={() => void prepay()}
                  >
                    Prepay
                  </Button>
                  <Button
                    {...(splits.length === 0 ? { why: "There are none." } : isLocked ? blocks.changeAmount : {})}
                    onPress={() => setSplits([])}
                  >
                    Delete All
                  </Button>
                </>
              )}
              <p className={styles.rest}>
                {isAllocating ? (
                  <>
                    Unearned <strong>{showMoney(unearned)}</strong>, allocated{" "}
                    <strong>{showMoney(splits.reduce((all, one) => all + Math.max(0, one.amount), 0))}</strong>
                  </>
                ) : left < 0 ? (
                  <>
                    The splits are <strong>{showMoney(-left)}</strong> more than the payment.
                  </>
                ) : (
                  <>
                    Left to split <strong>{showMoney(left)}</strong>
                    {!isTransfer && `, the rest would become ${restName(payer, lists)}`}
                  </>
                )}
              </p>
            </div>
          }
        />
        <div className={styles.side}>
          <PanelPlace />
          <AfterPayment
            PatNum={PatNum}
            before={begunSplits}
            now={splits}
            lists={lists}
            isInFamily={(number) => people.get(number)?.IsInFamily ?? false}
          />
          <PlansAfter standings={plans.standings} state={plans.state} nameOf={planName} />
          <Card title="Deposit">
            <p className={styles.quiet}>
              {begun.Deposit
                ? `On the deposit of ${date(begun.Deposit.DateDeposit) || "no date"}.`
                : "Not attached to a deposit yet."}
            </p>
            {begun.Accounting && (
              <p className={styles.quiet}>
                {`Accounting entry: ${[date(begun.Accounting.DateDisplayed), showMoney(cents(begun.Accounting.Amount))].filter(Boolean).join(", ")}.`}
              </p>
            )}
            {begun.RecurringChargeNum && <p className={styles.quiet}>Made by a recurring charge.</p>}
          </Card>
        </div>
      </div>
      {overpaid && <PlanOverpaid plans={overpaid.plans} onAnswer={overpaid.answer} />}
      {choosing && <SelectPayPlan plans={choosing.plans} lists={lists} nameOf={nameOf} onChoose={choosing.choose} />}
      {picking && <SelectProvider choices={picking.choices} first={picking.first} onChoose={picking.choose} />}
      {editing && (
        <EditSplit
          key={editing.split.key}
          split={editing.split}
          rows={rows}
          others={splits}
          payment={fields.amount}
          payDay={fields.PayDate}
          window={window}
          lists={lists}
          nameOf={nameOf}
          isReckoned={isReckoned}
          onSave={(split) => {
            setSplits(editing.isNew ? [...splits, split] : splits.map((one) => (one.key === split.key ? split : one)));
            setEditing(null);
          }}
          onDelete={editing.isNew || isLocked ? undefined : () => drop(editing.split)}
          onClose={() => setEditing(null)}
        />
      )}
      {card && (
        <CardEntry
          key={card.is === "undo" ? card.Kind : card.is}
          task={card.is === "sale" ? { ...card, amount: fields.amount, draft: draftBy, mayCharge } : card}
          PatNum={payerNum}
          ClinicNum={card.is === "undo" ? card.original.ClinicNum : fields.ClinicNum}
          who={`${nameOf(payerNum)}, payment of ${date(card.is === "sale" ? fields.PayDate : today)}`}
          cards={window.CreditCards.filter((one) => one.PatNum === payerNum)}
          lists={lists}
          blocked={isActing}
          onBusy={setCharging}
          onApproved={(one) => {
            if (waitsForPerson(one)) return;
            // The server has written the payment with the approval, so nothing is left to be saved here.
            setCharged(one.PayNum ?? stored?.PayNum ?? null);
            setEnd({ address: null });
          }}
          onLeftOpen={setOpenCard}
          onClose={closeCard}
        />
      )}
      {refunding && stored && !isOff(noRefund) && (
        <Refund
          amount={cents(stored.PayAmt)}
          PayType={stored.PayType ?? 0}
          lists={lists}
          key={refunding}
          work={refunding === "work" ? workOf(begun.Splits, Number(refundType), wordsForSplit) : undefined}
          onClose={() => setRefunding(null)}
          onRefund={async (body) => {
            const back = await saves.refund(stored.PayNum ?? 0, body, begun.WholeETag ?? "");
            if (!back.ok) return failed(back.error) ?? { text: "Nothing was refunded.", isDoubt: false };
            tell({ kind: "done", text: "The refund was saved." });
            setEnd({ address: account });
            return null;
          }}
        />
      )}
    </div>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <span className={styles.quiet}>{children}</span>;
