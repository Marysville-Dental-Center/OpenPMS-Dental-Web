// SPDX-License-Identifier: AGPL-3.0-or-later
// One insurance payment: its data, the claims it pays in the order of the EOB, and those it can still be for.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { type Saved, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Trouble, useGo, wordsFor } from "../parts";
import { useAgingAtEnd } from "../useAgingAtEnd";
import { AttachedClaims, OutstandingClaims } from "./Claims";
import { EditPayment } from "./EditPayment";
import { Eobs } from "./Eobs";
import * as rules from "./payment";
import { useSettings } from "./useSettings";

const nobody: ReadonlySet<Key> = new Set();
const numsOf = (marked: ReadonlySet<Key>): number[] => [...marked].map(Number);

export function OnePayment({
  ClaimPaymentNum,
  isNew,
  words,
}: {
  ClaimPaymentNum: number;
  isNew: boolean;
  words: Words;
}) {
  const answer = useApi("getClaimPaymentEdit", { Path: { ClaimPaymentNum } });
  const payment = answer.data?.data;
  if (answer.error && !payment) return <Trouble error={answer.error} onRetry={() => void answer.refetch()} />;
  if (!payment) return <Loading>Loading the payment</Loading>;
  return (
    <Shown
      payment={payment}
      isNew={isNew}
      words={words}
      reread={async () => (await answer.refetch()).data?.data ?? payment}
    />
  );
}

function Shown({
  payment,
  isNew,
  words,
  reread,
}: {
  payment: rules.Payment;
  /** Just made from a claim or an ERA: it is kept only once its data and its claims are saved. */
  isNew: boolean;
  words: Words;
  reread: () => Promise<rules.Payment>;
}) {
  const { ClaimPaymentNum, ClaimPayment, HasEob, Deposit } = payment;
  const settings = useSettings(words);
  const [{ enter, eob }, setAddress] = useAddress();
  const { open } = useSidePanel();
  const { missing } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const go = useGo();
  const noteForAging = useAgingAtEnd(words.isOn("AgingCalculateOnBatchClaimReceipt"));
  const [wrong, setWrong] = useState<string | null>(null);
  const [further, setFurther] = useState<readonly { patNum: number; text: string }[]>([]);
  const [markedOn, setMarkedOn] = useState(nobody);
  const [markedOut, setMarkedOut] = useState(nobody);
  const [takenOff, setTakenOff] = useState<readonly rules.Outstanding[]>([]);
  const [isBusy, setBusy] = useState(false);
  const attach = useSave("attachClaimsToClaimPayment").save;
  const detach = useSave("detachClaimsFromClaimPayment").save;
  const setOrder = useSave("setClaimPaymentRowOrder").save;
  const update = useSave("updateClaimPayment").save;
  const finalizeDates = useSave("finalizeClaimPaymentDates", { record: "the insurance payment" }).save;
  const remove = useSave("deleteClaimPayment").save;

  const isLocked = rules.isFinished(payment);
  const day = ClaimPayment.CheckDate ?? undefined;
  const inserts = missing("InsPayCreate");
  const edits = missing("InsPayEdit", { ...(day && { day }) });
  /** While it is partial, whoever may make a payment may change it. */
  const change = isLocked ? edits : inserts.needs ? edits : {};
  const Path = { ClaimPaymentNum };
  const etag = ClaimPayment.ETag;

  /** One thing at a time; then the payment is read again, and what went wrong is said. */
  const isRunning = useRef(false);
  const run = async (work: () => Promise<Saved<never> | { ok: boolean; error?: unknown }>) => {
    if (isRunning.current) return payment;
    isRunning.current = true;
    setBusy(true);
    setWrong(null);
    const saved = await work();
    const now = await reread();
    if (!saved.ok) setWrong(wordsFor((saved as { error: unknown }).error));
    isRunning.current = false;
    setBusy(false);
    return saved.ok ? now : null;
  };

  const attachAll = async (ClaimNums: readonly number[]) => {
    if (ClaimNums.length === 0) return setWrong(rules.attachNothing);
    const now = await run(() => attach({ Path, Body: { ClaimNums: [...ClaimNums] } }, { etag }));
    if (!now) return;
    const nothing = rules.notAttached(ClaimNums, now);
    if (nothing) setWrong(nothing);
    setMarkedOut(nobody);
    noteForAging(rules.patientsOf(now));
  };
  const detachAll = async (claims: readonly rules.Attached[]) => {
    if (claims.length === 0) return setWrong(rules.detachNothing);
    if (!(await ask({ title: "Detach?", text: rules.detachQuestion, yes: "Detach" }))) return;
    const ClaimNums = claims.map(({ ClaimNum }) => ClaimNum);
    noteForAging(rules.patientsOf(payment));
    if (!(await run(() => detach({ Path, Body: { ClaimNums } }, { etag })))) return;
    setTakenOff((before) => [...before, ...claims]);
    setMarkedOn(nobody);
  };
  const move = (order: readonly rules.Attached[]) => {
    const Rows = rules.changedOrder(order);
    if (Rows.length > 0) void run(() => setOrder({ Path, Body: { Rows } }));
  };

  // Somebody went to a claim to enter its payment and is back: it is attached, as the claim was opened for that.
  const attachLast = useRef(attachAll);
  attachLast.current = attachAll;
  const entered = Number(enter);
  useEffect(() => {
    if (!(entered > 0)) return;
    setAddress({ enter: undefined }, { replace: true });
    void attachLast.current([entered]);
  }, [entered, setAddress]);

  const edit = useCallback(
    () =>
      void open(
        <EditPayment payment={payment} isNew={isNew} settings={settings} words={words} onSaved={() => void reread()} />,
        { name: `insurance payment ${ClaimPaymentNum} ${etag}` },
      ),
    [open, payment, isNew, settings, words, reread, ClaimPaymentNum, etag],
  );
  // Of a new one the data come first.
  const isShown = useRef(!isNew);
  useEffect(() => {
    if (isShown.current) return;
    isShown.current = true;
    edit();
  }, [edit]);

  const finish = async () => {
    const isFurtherSaid = !words.isOn("PromptForSecondaryClaim");
    const more = isFurtherSaid
      ? await askApi("getClaimPaymentEdit", { Path, Query: { Parts: ["SecondaryClaims"] } }).catch(() => null)
      : null;
    const now = await run(() => update({ Path, Body: { IsPartial: false } }, { etag }));
    if (!now) return;
    noteForAging(rules.patientsOf(now));
    setFurther(more ? rules.secondaryOf(more.data) : []);
    if (isNew) {
      const dated = await finalizeDates({ Path, Body: {} });
      if (!dated.ok) setWrong(wordsFor(dated.error));
      setAddress({ new: undefined }, { replace: true });
    }
    tell({ kind: "done", text: "The payment is complete and locked." });
  };
  const deleteAll = async () => {
    const title = isNew ? "Delete this payment?" : rules.deleteQuestion;
    const isSure = await ask({
      title,
      text: "Its claims stay as they are, and can go on another payment.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await remove({ Path, ...(isNew && { Query: { DeleteEobs: true } }) }, { etag });
    if (!saved.ok) {
      setWrong(wordsFor(saved.error));
      await reread();
      return;
    }
    tell({ kind: "done", text: "The payment is deleted." });
    go("/insurance/payments");
  };
  const enterPayment = ({ ClaimNum }: rules.Outstanding) => {
    setAddress({ enter: String(ClaimNum) }, { replace: true });
    go(`/claims/${ClaimNum}`);
  };

  const balance = rules.balanceOf(payment);
  const finishOff = rules.finishOff(payment, {
    today: settings.today,
    isFutureAllowed: settings.allowFutureInsPayments || settings.futureTransDatesAllowed,
  });
  const showEobs = () =>
    void open(<Eobs ClaimPaymentNum={ClaimPaymentNum} day={day} onChanged={() => void reread()} />, {
      name: `EOB ${ClaimPaymentNum}`,
    });
  // From a claim one comes here to see the EOB itself.
  const latestEobs = useRef(showEobs);
  latestEobs.current = showEobs;
  useEffect(() => {
    if (!eob) return;
    setAddress({ eob: undefined }, { replace: true });
    latestEobs.current();
  }, [eob, setAddress]);
  const off = useMemo(() => new Set(payment.Claims.map(({ ClaimNum }) => ClaimNum)), [payment.Claims]);
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title={`Insurance payment, ${ClaimPayment.CarrierName || "no carrier"}`}
        actions={
          <>
            <Button onPress={showEobs}>{HasEob ? "View EOB" : "Add EOB"}</Button>
            {!isLocked && (
              <Button
                kind="primary"
                busy={isBusy}
                onPress={() => void finish()}
                {...(finishOff ? { why: finishOff } : change)}
              >
                Save
              </Button>
            )}
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: isNew ? "Cancel: delete this payment" : "Delete",
                  icon: "delete",
                  isDanger: true,
                  onSelect: () => void deleteAll(),
                  ...(isLocked && edits),
                },
              ]}
            >
              More for this payment
            </MenuButton>
          </>
        }
      >
        {isLocked ? <Status kind="good">Locked</Status> : <Status kind="attention">Partial</Status>}
      </PageHead>
      {wrong && (
        <Bar kind="warning" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {further.length > 0 && (
        <Bar kind="info" onClose={() => setFurther([])}>
          <p>Some of the payments have secondary claims. Look at them and send them:</p>
          <ul className={styles.lines}>
            {further.map(({ patNum, text }) => (
              <li key={`${patNum} ${text}`}>{text}</li>
            ))}
          </ul>
        </Bar>
      )}
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card
            title="Payment Details"
            actions={
              <Button kind="subtle" onPress={edit} {...(isNew ? inserts : edits)}>
                Edit
              </Button>
            }
          >
            <Facts
              facts={[
                { name: "Amount", value: <strong>{showMoney(balance.amount)}</strong> },
                { name: "Type", value: words.def(ClaimPayment.PayType ?? null) },
                { name: "Payment Date", value: shortDate(ClaimPayment.CheckDate) },
                { name: "Date Issued", value: shortDate(ClaimPayment.DateIssued) },
                { name: "Check #", value: ClaimPayment.CheckNum },
                { name: "Bank-Branch", value: ClaimPayment.BankBranch },
                { name: "Group", value: words.def(ClaimPayment.PayGroup ?? null) },
                ...(words.clinics.length > 0
                  ? [{ name: "Clinic", value: words.clinic(ClaimPayment.ClinicNum ?? null) }]
                  : []),
                {
                  name: "Deposit",
                  value: Deposit && `${shortDate(Deposit.DateDeposit)}, ${showMoney(toCents(Deposit.Amount))}`,
                },
                { name: "Note", value: ClaimPayment.Note },
              ]}
            />
          </Card>
          <Total balance={balance} isLocked={isLocked} />
        </div>
        <div className={styles.stack}>
          <AttachedClaims
            claims={payment.Claims}
            words={words}
            marked={markedOn}
            onMark={setMarkedOn}
            blocked={change}
            isLocked={isLocked}
            onMove={(by) => move(rules.stepped(payment.Claims, new Set(numsOf(markedOn)), by))}
            onDetach={(some) => void detachAll(some)}
          />
          {!isLocked && (
            <OutstandingClaims
              carrier={ClaimPayment.CarrierName ?? ""}
              attached={off}
              takenOff={takenOff}
              words={words}
              marked={markedOut}
              onMark={setMarkedOut}
              blocked={change}
              onAttach={(nums) => void attachAll(nums)}
              onEnter={enterPayment}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** How much of the amount the claims come to. */
function Total({ balance, isLocked }: { balance: rules.Balance; isLocked: boolean }) {
  const { amount, attached, left } = balance;
  return (
    <Card title="Total Payments">
      <strong className={styles.large}>{showMoney(attached)}</strong>
      {amount > 0 && (
        <progress
          className={styles.progress}
          aria-label={`${showMoney(attached)} of ${showMoney(amount)}`}
          value={Math.min(attached, amount)}
          max={amount}
        />
      )}
      <p className={styles.quiet}>
        {left === 0 ? "The claims come to the amount." : `of ${showMoney(amount)}, ${rules.balanceText(balance)}.`}
        {!isLocked && " Once both are equal, Save locks the payment."}
      </p>
    </Card>
  );
}
