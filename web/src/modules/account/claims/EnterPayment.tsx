// SPDX-License-Identifier: AGPL-3.0-or-later
// Enter Payment, in the place of the claim's procedures: as a total, by procedure, or a supplemental payment. What the fields begin with and
// what is sent stand in claim-payment.ts; what becomes of it is the API's.
import { Fragment, useEffect, useRef, useState } from "react";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import type { Saved } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { ChoiceField, TextField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import {
  beginPayment,
  changeLine,
  compare,
  edited,
  isSpread,
  type Mode,
  moveDeductible,
  type PayLine,
  type Payment,
  patientOf,
  paymentBody,
  paymentFault,
  paymentTotals,
  toEdit,
  writeOffUnpaid,
} from "./claim-payment";
import { type ClaimProc, type Data, rowOf } from "./claim-rows";
import { PaymentProcedure } from "./PaymentProcedure";

export const modeNames: Readonly<Record<Mode, string>> = {
  ByTotal: "As Total",
  ByProcedure: "By Procedure",
  Supplemental: "Supplemental",
  InPlace: "Correct Payment",
};
const modes = ["ByTotal", "ByProcedure", "Supplemental"] as const satisfies readonly Mode[];

export function EnterPayment({
  data,
  lists,
  first,
  blocks,
  chosen,
  notHere,
  onSave,
  onClose,
}: {
  data: Data;
  lists: Lists;
  /** How it begins. */
  first: Payment;
  blocks: Readonly<Record<Mode, Blocked>>;
  /** What was selected in the list, for a change to another way. */
  chosen: readonly ClaimProc[];
  /** Why such a payment belongs to another claim. */
  notHere: (mode: Mode, begun: ReturnType<typeof beginPayment>) => string | undefined;
  onSave: (body: ReturnType<typeof paymentBody>) => Promise<{ saved: Saved<"receiveClaimPayment">; text?: string }>;
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  // Of the oldest entry of these procedures, as the window asks it.
  const entered = data.Procedures.flatMap(({ DateEntryC }) => DateEntryC ?? []).toSorted()[0];
  const writeOffOff = useRights().missing("InsWriteOffEdit", entered ? { day: entered.slice(0, 10) } : {});
  const isWriteOffOff = Boolean(writeOffOff.needs || writeOffOff.why);
  const [payment, setPayment] = useState(first);
  const [begun, setBegun] = useState(first);
  const [total, setTotal] = useState<Cents | null>(null);
  const [day, setDay] = useState<Day | null>(today);
  const [key, setKey] = useState<string | null>(null);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [hasChosenPlan, setHasChosenPlan] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isTotalSpread = payment.mode === "ByTotal" && isSpread(data, lists);
  const isOneTotal = payment.lines.some(({ kind }) => kind === "Total");
  const isChanged = payment !== begun || total !== null || wrong.size > 0;
  useUnsaved(isChanged);

  // A row's form goes with the rows: when they are others, or this is closed, nobody waits for it.
  const { open, mayLeave } = useSidePanel();
  const closeRow = useRef<(() => void) | undefined>(undefined);
  const isRowOpen = useRef(false);
  /** Something came back from a row's form, which rows that begin anew don't have. */
  const hasTaken = useRef(false);
  /** With each the field for the total begins again with the amount that counts. */
  const [refusals, setRefusals] = useState(0);
  useEffect(() => () => closeRow.current?.(), []);
  const openRow = (one: PayLine) => {
    if (wrong.size > 0) return setMessage("Please fix data entry errors first.");
    setMessage(null);
    void open(
      (close) => {
        closeRow.current = close;
        return (
          <PaymentProcedure
            isOpen={isRowOpen}
            ClaimNum={data.ClaimNum}
            row={toEdit(payment, one, (one.kind === "Total" && day) || today)}
            isNew={one.kind !== "stored"}
            givesStatus
            takesPlan
            onBack={(changes, before) => {
              hasTaken.current = true;
              const { DateCP, ...others } = changes;
              const isDay = one.kind === "Total" && DateCP;
              if (isDay) setDay(DateCP);
              setPayment((now) => ({
                ...now,
                lines: now.lines.map((line) =>
                  line.key === one.key ? edited(line, isDay ? others : changes, before) : line,
                ),
              }));
            }}
            onDelete={() => {
              hasTaken.current = true;
              setPayment((now) => ({ ...now, lines: now.lines.filter((line) => line.key !== one.key) }));
            }}
            onClose={() => {
              setMessage(null);
              close();
            }}
          />
        );
      },
      { name: `payment row ${data.ClaimNum} ${one.key}`, keepsPage: true },
    );
  };

  /** Other rows take the place of these, without what Edit Claim Procedure changed in them. */
  const replace = async (begin: () => void) => {
    const beginAnew = () => {
      hasTaken.current = false;
      closeRow.current?.();
      setMessage(null);
      begin();
    };
    if (!hasTaken.current && !isRowOpen.current) return beginAnew();
    const text = isRowOpen.current
      ? "Edit Claim Procedure is open. It is closed, and what was changed there is lost."
      : "What was changed in Edit Claim Procedure is lost.";
    if (await ask({ title: "Begin the rows anew?", text, yes: "Begin anew" })) beginAnew();
    else setRefusals((now) => now + 1);
  };
  const start = (mode: Mode) => {
    const why = blockedText(blocks[mode]);
    const next = why ? { refusal: why } : beginPayment(mode, data, lists, { chosen });
    const elsewhere = why ? undefined : notHere(mode, next);
    if (elsewhere) return setMessage(elsewhere);
    if ("refusal" in next) return setMessage(next.refusal);
    void replace(() => {
      setPayment(next.payment);
      setBegun(next.payment);
      setTotal(null);
      setKey(null);
      setWrong(new Set());
    });
  };
  const spreadOut = (amount: Cents | null) =>
    void replace(() => {
      setTotal(amount);
      const next = beginPayment("ByTotal", data, lists, { total: amount ?? 0 });
      if ("refusal" in next) return setMessage(next.refusal);
      setPayment(next.payment);
      setWrong(new Set());
    });
  const note = (field: string, fault: string | null) =>
    setWrong((before) => {
      if (before.has(field) === (fault !== null)) return before;
      const next = new Set(before);
      if (fault === null) next.delete(field);
      else next.add(field);
      return next;
    });

  const save = async () => {
    if (isSaving) return;
    if (isRowOpen.current)
      return setMessage("Edit Claim Procedure is still open. Take it into the payment, or cancel it, and then save.");
    const isMissing = (isTotalSpread && total === null) || (isOneTotal && !day);
    const fault =
      (wrong.size > 0 && "Please fix data entry errors first.") ||
      (isMissing && (isOneTotal ? "Please enter a date." : "Please enter an amount.")) ||
      paymentFault(payment, hasChosenPlan);
    if (fault) return setMessage(fault);
    setMessage(null);
    const body = paymentBody(payment, isOneTotal ? (day ?? undefined) : undefined);
    if (body.Mode !== "ByTotal" && body.Procedures?.length === 0) return onClose();
    setSaving(true);
    const { saved, text } = await onSave(body);
    setSaving(false);
    if (!saved.ok) setMessage(text ?? null);
  };
  useKeys([{ keys: "Ctrl+S", does: "Save Payment", run: () => void save() }]);

  const writeOff = async () => {
    const title = "Write off unpaid amount on each procedure?";
    const text = "What is left of each fee becomes a write-off. Nothing is saved yet.";
    if (await ask({ title, text, yes: "Write off" })) setPayment((now) => writeOffUnpaid(now));
  };

  // Where there is little room, what is typed stays in view; on a tablet held upright the words stand below the amounts.
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const table = useRef<HTMLTableElement>(null);
  const { mode } = begun;
  // One begins with the amount that the insurance paid. With each way to enter it anew.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another way brings other fields
  useEffect(() => {
    if (!isTotalSpread) table.current?.querySelector<HTMLInputElement>("[data-first] input")?.focus();
  }, [mode]);

  const { isPreAuth } = payment;
  const isCorrection = payment.mode === "InPlace";
  const totals = paymentTotals(payment);
  const compared = compare(data, payment);
  const showsPatient = lists.isOn("ClaimEditShowPatResponsibility");
  const showsTracking = !isPreAuth && lists.isOn("ClaimEditShowPayTracking");
  const trackings = lists.defs("ClaimPaymentTracking").filter((one) => !one.IsHidden);

  const field = (one: PayLine, name: "deduct" | "allowed" | "insEst" | "insPay" | "writeOff", label: string) => (
    <td className={styles.field} {...(name === (isPreAuth ? "insEst" : "insPay") && { "data-first": "" })}>
      <MoneyField
        label={`${label}, ${nameOf(one, data, lists)}`}
        labelHidden
        value={one[name]}
        readOnly={name === "writeOff" && isWriteOffOff}
        onChange={(value, fault) => {
          note(`${one.key} ${name}`, fault);
          // An empty field is nothing; only Allowed may have none.
          if (fault === null)
            setPayment((now) => changeLine(now, one.key, { [name]: value ?? (name === "allowed" ? null : 0) }));
        }}
      />
    </td>
  );

  return (
    <>
      <Card
        title={
          isPreAuth
            ? "Enter Estimates for PreAuth"
            : isCorrection
              ? modeNames.InPlace
              : `Enter Payment \u00b7 ${modeNames[payment.mode]}`
        }
        isFlush
        actions={
          !isPreAuth &&
          !isCorrection && (
            <Segments
              label="Enter Payment"
              value={payment.mode as (typeof modes)[number]}
              segments={modes.map((value) => ({ value, text: modeNames[value] }))}
              onChange={start}
            />
          )
        }
      >
        {(message || isTotalSpread || isOneTotal || payment.payPlans.length > 0) && (
          <div className={styles.padded}>
            {message && (
              <Bar kind="danger" onClose={() => setMessage(null)}>
                {message}
              </Bar>
            )}
            {isTotalSpread && (
              <div className={styles.total}>
                <MoneyField
                  key={refusals}
                  label="Please enter an amount"
                  value={total}
                  min={0}
                  onChange={(value, fault) => {
                    note("total", fault);
                    if (fault === null) spreadOut(value);
                  }}
                />
                <p className={styles.quiet}>
                  The amount fills each procedure up to its Ins Est, in order. Before you save, the Deductible and the
                  Ins Pay amounts should exactly match the insurance EOB.
                </p>
              </div>
            )}
            {isOneTotal && (
              <div className={styles.total}>
                <DateField
                  label="Payment Date"
                  required
                  value={day}
                  onChange={(value, fault) => {
                    note("day", fault);
                    setDay(value);
                  }}
                />
              </div>
            )}
            {payment.payPlans.length > 0 && (
              <div className={styles.total}>
                <ChoiceField
                  label="Insurance Payment Plan"
                  value={
                    payment.PayPlanNum || hasChosenPlan || payment.payPlans.length === 1 ? payment.PayPlanNum : null
                  }
                  choices={[
                    ...payment.payPlans.map((one) => ({
                      value: one.PayPlanNum ?? 0,
                      text: `Payment plan ${one.PayPlanNum ?? ""}`,
                    })),
                    { value: 0, text: "None" },
                  ]}
                  onChange={(PayPlanNum) => {
                    setHasChosenPlan(true);
                    setPayment((now) => ({ ...now, PayPlanNum }));
                  }}
                />
              </div>
            )}
          </div>
        )}
        {payment.lines.length === 0 && (
          <div className={styles.padded}>
            <Bar kind="info">
              {payment.mode === "ByTotal"
                ? "The total payment was deleted. Saved like this, the procedures are received without a payment."
                : "All rows were deleted. There is nothing to save."}
            </Bar>
          </div>
        )}
        <div className={styles.scroll}>
          <table ref={table} className={styles.typed}>
            <caption className="only-read">{isPreAuth ? "Estimates by procedure" : "Payment by procedure"}</caption>
            <thead>
              <tr>
                {["#", ...(isNarrow ? [] : ["Prov"]), "Code", "Tth", "Description"].map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
                {[
                  "Fee",
                  ...(isNarrow ? [] : ["Billed to Ins"]),
                  "Deduct",
                  "Allowed",
                  isPreAuth ? "Ins Est" : "Ins Pay",
                  "Write-off",
                  ...(showsPatient ? ["Pat Resp"] : []),
                ].map((head) => (
                  <th key={head} scope="col" className={styles.amount}>
                    {head}
                  </th>
                ))}
                {showsTracking && !isUpright && <th scope="col">Pay Tracking</th>}
                {!isUpright && <th scope="col">Remarks</th>}
              </tr>
            </thead>
            <tbody>
              {payment.lines.map((one) => {
                const row = rowOf(one.of, data, lists, one.key);
                const tracking = (
                  <ChoiceField
                    label={`Pay Tracking, ${nameOf(one, data, lists)}`}
                    labelHidden={!isUpright}
                    value={one.tracking}
                    choices={[
                      { value: 0, text: "None" },
                      ...trackings.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
                    ]}
                    onChange={(tracking) => setPayment((now) => changeLine(now, one.key, { tracking }))}
                  />
                );
                const remarks = (
                  <TextField
                    label={`Remarks, ${nameOf(one, data, lists)}`}
                    labelHidden={!isUpright}
                    value={one.remarks}
                    onChange={(remarks) => setPayment((now) => changeLine(now, one.key, { remarks }))}
                  />
                );
                const line = (
                  <tr
                    key={one.key}
                    data-chosen={one.key === key}
                    onFocus={() => setKey(one.key)}
                    onDoubleClick={(event) => {
                      // In a field it marks the word. What was entered before is opened from the claim's list.
                      const isInField = (event.target as Element).closest("input, select, button");
                      if (!isInField && !isCorrection) openRow(one);
                    }}
                  >
                    <td>{one.kind === "Total" ? "" : row.number}</td>
                    {!isNarrow && (
                      <td>
                        {one.more.ProvNum
                          ? (lists.find("Providers", "ProvNum", one.more.ProvNum)?.Abbr ?? "")
                          : row.provider}
                      </td>
                    )}
                    <td>{row.code}</td>
                    <td>{toothShown(row.procedure?.ToothNum ?? "", lists.numbering)}</td>
                    <td>
                      {isCorrection ? (
                        row.description
                      ) : (
                        <Button kind="link" onPress={() => openRow(one)}>
                          {(one.kind === "Total" ? "Total Payment" : row.description) || "Procedure"}
                        </Button>
                      )}
                    </td>
                    <td className={styles.amount}>{showMoney(one.fee)}</td>
                    {!isNarrow && <td className={styles.amount}>{showMoney(one.billed)}</td>}
                    {field(one, "deduct", "Deduct")}
                    {field(one, "allowed", "Allowed")}
                    {isPreAuth ? field(one, "insEst", "Ins Est") : field(one, "insPay", "Ins Pay")}
                    {field(one, "writeOff", "Write-off")}
                    {showsPatient && <td className={styles.amount}>{showMoney(patientOf(one))}</td>}
                    {!isUpright && (
                      <>
                        {showsTracking && <td className={styles.words}>{tracking}</td>}
                        <td className={styles.words}>{remarks}</td>
                      </>
                    )}
                  </tr>
                );
                if (!isUpright) return line;
                return (
                  <Fragment key={one.key}>
                    {line}
                    <tr data-chosen={one.key === key} onFocus={() => setKey(one.key)}>
                      <td />
                      <td colSpan={showsPatient ? 9 : 8}>
                        <div className={styles.below}>
                          {remarks}
                          {showsTracking && tracking}
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={isNarrow ? 4 : 5}>
                  Totals
                </th>
                {[
                  totals.fee,
                  ...(isNarrow ? [] : [totals.billed]),
                  totals.deduct,
                  totals.allowed,
                  isPreAuth ? totals.insEst : totals.insPay,
                  totals.writeOff,
                  ...(showsPatient ? [totals.patient] : []),
                ].map((amount, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the columns never change their order
                  <td key={at} className={styles.amount}>
                    {showMoney(amount)}
                  </td>
                ))}
                {showsTracking && !isUpright && <td />}
                {!isUpright && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
        <div className={styles.foot}>
          <Button
            onPress={() => {
              if (key === null)
                return setMessage(
                  "Please select one procedure. Then click this button to assign the deductible to that procedure.",
                );
              const next = moveDeductible(payment, key);
              if (next) setPayment(next);
              else
                setMessage(
                  "There does not seem to be a deductible to apply. You can still type one in the field of a procedure.",
                );
            }}
          >
            Deductible
          </Button>
          <Button onPress={() => void writeOff()} {...writeOffOff}>
            Write-off
          </Button>
          <p className={styles.quiet}>Deductible: on the marked procedure. Write-off: all unpaid amounts.</p>
          <div className={styles.end}>
            <Button onPress={() => void mayLeave().then((isFree) => isFree && onClose())}>Cancel</Button>
            <Button kind="primary" busy={isSaving} onPress={() => void save()}>
              {isPreAuth ? "Save Estimates" : isCorrection ? "Save Correction" : "Save Payment"}
            </Button>
          </div>
        </div>
      </Card>
      {compared && (
        <div className={styles.two}>
          <Card title={isPreAuth ? "Compare with the answer" : "Compare with the EOB"}>
            <Figures
              of={[
                ["Expected from the insurance", compared.expected],
                ...(isPreAuth
                  ? ([["Entered", totals.insEst]] as const)
                  : ([
                      ["Entered", compared.entered],
                      ["Difference", compared.difference],
                    ] as const)),
              ]}
            />
          </Card>
          {!isPreAuth && (
            <Card title="Patient part">
              <Figures
                of={[
                  ["Estimated", compared.patientExpected],
                  ["After this payment", compared.patientAfter],
                ]}
              />
            </Card>
          )}
        </div>
      )}
    </>
  );
}

/** What one hears before each field: the code with its tooth, or the total. */
function nameOf({ of, kind }: PayLine, data: Data, lists: Lists): string {
  if (kind === "Total") return "Total Payment";
  const { code, tooth, description } = rowOf(of, data, lists);
  return [code, tooth && `tooth ${tooth}`, description].filter(Boolean).join(" ");
}

const Figures = ({ of }: { of: readonly (readonly [string, Cents])[] }) => (
  <dl className={styles.figures}>
    {of.map(([name, amount]) => [<dt key={name}>{name}</dt>, <dd key={`${name} amount`}>{showMoney(amount)}</dd>])}
  </dl>
);
