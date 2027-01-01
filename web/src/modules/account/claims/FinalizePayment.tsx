// SPDX-License-Identifier: AGPL-3.0-or-later
// Finalize Payment: the check or transfer behind what was entered on the claim. Save makes the insurance payment, writes what stands on the
// check, and gives the procedures the day on which insurance paid. Later leaves the amounts without a check.
import { useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, toDollars } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import { notFinalized } from "./claim-facts";
import type { Data } from "./claim-rows";
import { checkBody, checkFault, makesDeposit, missingFields } from "./finalize";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";

type Made = { payment: Schemas["ClaimPayment"]; etag: string };

export const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text]
    .filter(Boolean)
    .join(". ")
    .replace(/([.?!])\. /g, "$1 ");
};

export const FinalizePayment = (given: Opened & { isAfterEntry: boolean }) => (
  <OfClaim title="Finalize Payment" {...given}>
    {(read) => <Form {...read} {...given} />}
  </OfClaim>
);

function Form({
  data,
  lists,
  isAfterEntry,
  onClose,
}: {
  data: Data;
  lists: Lists;
  /** The amounts were entered just now. */
  isAfterEntry: boolean;
  onClose: () => void;
}) {
  const today = useToday();
  const saves = useClaimSaves({ ClaimNum: data.ClaimNum, ETag: data.Claim.ETag });
  const carrier = data.InsPlans.find((one) => one.PlanNum === data.Claim.PlanNum)?.CarrierNum;
  const types = lists.defs("InsurancePaymentType");
  const waiting = notFinalized(data);
  const [isThisClaim, setThisClaim] = useState(true);
  const [type, setType] = useState<number | null>(
    lists.isOn("ClaimPaymentPickStatementType") ? null : (types.find((one) => !one.IsHidden)?.DefNum ?? null),
  );
  const ask = useAsk();
  const rights = useRights();
  const required = useLists("RequiredFields").lists;
  const groups = lists.defs("ClaimPaymentGroups").filter((one) => !one.IsHidden);
  const [PayGroup, setPayGroup] = useState<number | null>(groups[0]?.DefNum ?? null);
  const hasDeposit = makesDeposit(type, lists);
  const [deposit, setDeposit] = useState<{ day: Day | null; Batch: string; account: number | null }>({
    day: today,
    Batch: "",
    account: null,
  });
  /** Nobody typed one: what was entered on this claim. Empty: what the procedures add up to. */
  const [typed, setTyped] = useState<Cents | null | undefined>(undefined);
  const amount = typed === undefined ? (isThisClaim ? waiting : null) : typed;
  const [CheckNum, setCheckNum] = useState("");
  const [BankBranch, setBankBranch] = useState("");
  const [CheckDate, setCheckDate] = useState<Day | null>(today);
  const [DateIssued, setDateIssued] = useState<Day | null>(null);
  const [CarrierName, setCarrierName] = useState(lists.carrier(carrier));
  const [Note, setNote] = useState("");
  const [wrong, setWrong] = useState<Partial<Record<"amount" | "posted" | "issued" | "deposit", boolean>>>({});
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isDone = useRef(false);
  /** It is there without its check: a step after it went wrong. */
  const [made, setMade] = useState<Made | null>(null);
  const [isWritten, setWritten] = useState(false);
  const hasWrong = Object.values(wrong).some(Boolean);
  const isChanged = Boolean(CheckNum || BankBranch || Note || DateIssued || made || typed !== undefined);
  useUnsaved(isChanged);

  /** It could not be taken back: then Later leaves it, and says where it is. */
  const [stays, setStays] = useState(false);

  const failed = (error: unknown) => {
    setSaving(false);
    const isDoubt = isInDoubt(error);
    setMessage({
      // The same save has the same key, so a second try finishes the first one and makes no second check.
      text: isDoubt
        ? "No answer came, so the insurance payment may be saved already. Press Save again: it is saved only once."
        : wordsOf(error),
      isDoubt,
    });
    return false;
  };
  const save = async () => {
    if (isSaving) return false;
    const refuse = (text: string) => {
      setMessage({ text, isDoubt: false });
      return false;
    };
    setMessage(null);
    if (hasWrong) return refuse("Please fix data entry errors first.");
    const fault = checkFault({ CheckDate, CarrierName, PayType: type }, lists, today);
    if (fault) return refuse(fault);
    const { day, Batch, account } = deposit;
    const missing = missingFields(required ?? { RequiredFields: [] }, {
      PaymentType: type,
      CheckDate: DateIssued,
      PaymentAmount: amount,
      CheckNumber: CheckNum.trim(),
      ...(hasDeposit && { DepositDate: day, BatchNumber: Batch.trim(), DepositAccountNumber: account }),
    });
    const text = "Required fields are missing or incorrect. Save anyway?";
    if (missing.length > 0 && !(await ask({ title: "Finalize Payment", text, yes: "Save" }))) return false;
    if (hasDeposit) {
      if (!day) return refuse("Please enter a valid Auto Deposit Date.");
      const why = blockedText(rights.missing("DepositSlips", { day }));
      if (why) return refuse(why);
    }
    setSaving(true);
    let check = made;
    if (!check) {
      const batch = await saves.finalize(isThisClaim);
      if (!batch.ok) return failed(batch.error);
      check = { payment: batch.data, etag: batch.etag ?? "" };
      setMade(check);
    }
    const ClaimPaymentNum = check.payment.ClaimPaymentNum ?? 0;
    if (!isWritten) {
      const attached = check.payment.CheckAmt ?? 0;
      const CheckAmt = amount === null ? attached : toDollars(amount);
      const fields = {
        CheckAmt,
        CheckNum,
        BankBranch,
        CheckDate,
        DateIssued,
        CarrierName,
        Note,
        PayType: type,
        PayGroup,
      };
      const body = {
        ...checkBody(check.payment, fields, attached),
        ...(hasDeposit &&
          day && { AutoDeposit: { DateDeposit: day, Batch, ...(account && { DepositAccountNum: account }) } }),
        ...(missing.length > 0 && { SavedWithRequiredFieldsMissing: true }),
      };
      const written = await saves.saveCheck(ClaimPaymentNum, body, check.etag);
      if (!written.ok) return failed(written.error);
      setWritten(true);
    }
    const finished = await saves.finish(ClaimPaymentNum, isThisClaim);
    if (!finished.ok) return failed(finished.error);
    setSaving(false);
    isDone.current = true;
    onClose();
    return true;
  };
  /** What was made without its check is taken back, as Cancel in Open PMS does it. */
  const later = async () => {
    // With Ctrl+Enter the panel closes after Save has.
    if (isSaving || isDone.current) return;
    if (made && !isWritten && !stays) {
      setSaving(true);
      const dropped = await saves.dropCheck(made.payment.ClaimPaymentNum ?? 0, made.etag);
      if (!dropped.ok) {
        setSaving(false);
        setStays(true);
        setMessage({
          text: `The insurance payment could not be taken back. ${wordsOf(dropped.error)} Press Later once more to leave it: it then stands in Batch Insurance.`,
          isDoubt: true,
        });
        return;
      }
    }
    isDone.current = true;
    onClose();
  };

  return (
    <Panel
      title="Finalize Payment"
      onClose={() => void later()}
      isUnsaved={isChanged}
      isSaving={isSaving}
      onSave={save}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {made && !message.isDoubt
              ? `${message.text} The insurance payment is there already; Save goes on from here.`
              : message.text}
          </Bar>
        )
      }
      buttons={<Button onPress={() => void later()}>Later</Button>}
    >
      <div className={styles.panel}>
        <Bar kind="info">
          {isAfterEntry
            ? "The payment is on the procedures. Now enter the check, so that it can go on a deposit."
            : "The check or transfer that pays what was entered on the procedures."}
        </Bar>
        <div>
          <Segments
            label="What does the check pay?"
            value={isThisClaim ? "this" : "batch"}
            segments={[
              { value: "this", text: "This Claim" },
              { value: "batch", text: "Batch" },
            ]}
            onChange={(next) => {
              if (made) return;
              // What waits on other claims is the API's to add up.
              setThisClaim(next === "this");
              setTyped(undefined);
              setWrong((before) => ({ ...before, amount: false }));
            }}
          />
          <p className={styles.quiet}>
            {isThisClaim
              ? "Batch: several claims on one EOB."
              : "All that was entered and waits for a check, on any claim."}
          </p>
        </div>
        <Fields>
          <PickField
            label="Payment Type"
            none="None"
            value={type}
            choices={types
              .filter((one) => !one.IsHidden || one.DefNum === type)
              .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={setType}
          />
          <MoneyField
            label="Amount"
            value={amount}
            hint={isThisClaim ? undefined : "Left empty it is what the procedures add up to."}
            onChange={(value, fault) => {
              setTyped(value);
              setWrong((before) => ({ ...before, amount: fault !== null }));
            }}
          />
          <TextField label="Check #" value={CheckNum} onChange={setCheckNum} />
          <TextField label="Bank-Branch" value={BankBranch} onChange={setBankBranch} />
          <DateField
            label="Payment Posting Date"
            required
            value={CheckDate}
            onChange={(day, fault) => {
              setCheckDate(day);
              setWrong((before) => ({ ...before, posted: fault !== null }));
            }}
          />
          <DateField
            label="Check EFT Issue Date"
            value={DateIssued}
            onChange={(day, fault) => {
              setDateIssued(day);
              setWrong((before) => ({ ...before, issued: fault !== null }));
            }}
          />
        </Fields>
        {groups.length > 0 && (
          <PickField
            label="Claim Payment Group"
            value={PayGroup}
            choices={groups.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={setPayGroup}
          />
        )}
        {hasDeposit && (
          <Section title="Auto Deposit Details">
            <Fields>
              <DateField
                label="Deposit Date"
                required
                value={deposit.day}
                onChange={(day, fault) => {
                  setDeposit((before) => ({ ...before, day }));
                  setWrong((before) => ({ ...before, deposit: fault !== null }));
                }}
              />
              <TextField
                label="Batch #"
                value={deposit.Batch}
                onChange={(Batch) => setDeposit((before) => ({ ...before, Batch }))}
              />
              <PickField
                label="Auto Deposit Account"
                none="None"
                canBeNone
                value={deposit.account}
                choices={lists
                  .defs("AutoDeposit")
                  .filter((one) => !one.IsHidden)
                  .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
                onChange={(account) => setDeposit((before) => ({ ...before, account }))}
              />
            </Fields>
            <p className={styles.quiet}>A deposit of the same amount is made with this payment.</p>
          </Section>
        )}
        <TextField label="Carrier Name" value={CarrierName} onChange={setCarrierName} />
        <NoteField label="Note" rows={2} value={Note} onChange={setNote} />
        {isThisClaim && amount !== null && amount !== waiting && (
          <p className={styles.quiet}>
            The amount differs from what was entered on the procedures, so the payment stays partial.
          </p>
        )}
      </div>
    </Panel>
  );
}
