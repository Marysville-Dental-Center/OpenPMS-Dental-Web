// SPDX-License-Identifier: AGPL-3.0-or-later
// Repeat Charge: one amount of many repeating charges becomes another (FormRepeatChargeEditMulti). It says whose before it asks.
import { useState } from "react";
import type { Operations } from "../../../api/types";
import { keep } from "../../../app/exports";
import { PatientField } from "../../../app/PatientField";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { counted, Ended, endingOf, useEnding } from "../jobs/Job";
import styles from "../Tools.module.css";

type Body = Operations["updateRepeatChargeAmounts"]["Body"];
type Changed = Operations["updateRepeatChargeAmounts"]["Answer"]["Changed"];
type Which = NonNullable<Body["Which"]>;
const which: readonly { value: Which; text: string }[] = [
  { value: "Enabled", text: "Enabled" },
  { value: "Disabled", text: "Disabled" },
  { value: "Both", text: "Both" },
];
const nameOf = ({ PatientName, PatNum }: Changed[number]) =>
  PatientName ? `${PatientName.LName}, ${PatientName.FName}` : `#${PatNum}`;

/** The list that the window puts on the desktop. */
export const textOf = (asked: Body, changed: Changed): string => {
  const isOn = changed.filter(({ IsEnabled }) => IsEnabled).length;
  return [
    "Search Criteria:",
    `ProcCode:\t\t${asked.ProcCode}`,
    `Current Charge Amount:\t${asked.ChargeAmt.toFixed(2)}`,
    `New Charge Amount:\t${asked.NewChargeAmt.toFixed(2)}`,
    `Super Family PatNum:\t${asked.SuperFamilyHead ?? "All"}`,
    `Start Date:\t\t${asked.DateStartFrom ? shortDate(asked.DateStartFrom) : "All"}`,
    `Is Enabled:\t\t${asked.Which}`,
    `Number of Repeat Charges updated: ${changed.length}`,
    "",
    ...changed.map((one) => `PatNum: ${one.PatNum}, Is Enabled: ${one.IsEnabled},\tPatient: ${nameOf(one)}`),
    "",
    `Total Enabled Updated: ${isOn}\tTotal Disabled Updated: ${changed.length - isOn}`,
    "",
  ].join("\r\n");
};

export function RepeatChargesPanel({ onClose }: { onClose: () => void }) {
  const today = useToday();
  const ask = useAsk();
  const { ending, setEnding, clear } = useEnding();
  const { save, isSaving } = useSave("updateRepeatChargeAmounts");
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState<Cents | null>(null);
  const [next, setNext] = useState<Cents | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const [unread, setUnread] = useState<{ amount: string | null; next: string | null }>({ amount: null, next: null });
  const [since, setSince] = useState<{ day: Day | null; fault: string | null }>({ day: null, fault: null });
  const [state, setState] = useState<Which>("Enabled");
  const why =
    code.trim() === ""
      ? "Enter a procedure code."
      : unread.amount !== null || unread.next !== null
        ? "Fix the charge amounts first."
        : amount === null || next === null
          ? "Enter both charge amounts."
          : amount === next
            ? "Current Charge Amount and New Charge Amount cannot be the same."
            : since.fault
              ? "Fix the start date first."
              : undefined;
  const run = async () => {
    if (amount === null || next === null) return;
    clear();
    const Body: Body = {
      ProcCode: code.trim(),
      ChargeAmt: toDollars(amount),
      NewChargeAmt: toDollars(next),
      SuperFamilyHead: head,
      DateStartFrom: since.day,
      Which: state,
    };
    const looked = await save({ Body: { ...Body, PreviewOnly: true } });
    if (!looked.ok) return setEnding(endingOf(looked.error, "Nothing was changed yet."));
    const some = looked.data.Changed;
    if (some.length === 0)
      return setEnding({ kind: "info", text: "There are no repeat charges to update for given criteria." });
    const names = [...new Set(some.map(nameOf))];
    const few = 5;
    const isSure = await ask({
      title: `Change ${counted(some.length, "repeating charge")}?`,
      text: `Their amount of ${showMoney(amount)} becomes ${showMoney(next)}. Patients: ${names.slice(0, few).join("; ")}${names.length > few ? ` and ${names.length - few} more` : ""}. Each gets a commlog. This cannot be undone.`,
      yes: "Change",
      isCareful: true,
    });
    if (!isSure) return;
    const saved = await save({ Body });
    if (!saved.ok)
      return setEnding(endingOf(saved.error, "Press Run again: what is changed already is not found any more."));
    const changed = saved.data.Changed;
    keep(`Repeat Charges ${today}.txt`, textOf(Body, changed), "text/plain");
    setEnding({
      kind: "done",
      text: `${counted(changed.length, "repeat charge")} updated. The list was saved as a file.`,
    });
  };
  return (
    <Panel
      title="Multi Repeat Charge Edit"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" why={why} busy={isSaving} onPress={() => void run()}>
            Run
          </Button>
          <Button onPress={onClose}>Close</Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Ended ending={ending} onClose={clear} />
        <TextField
          label="Procedure Code"
          hint="The repeating charges that have this code"
          letters={12}
          maxLength={15}
          value={code}
          onChange={setCode}
        />
        <MoneyField
          label="Current Charge Amount"
          hint="And exactly this amount"
          min={0}
          value={amount}
          onChange={(value, fault) => {
            setAmount(value);
            setUnread((was) => ({ ...was, amount: fault }));
          }}
        />
        <MoneyField
          label="New Charge Amount"
          min={0}
          value={next}
          onChange={(value, fault) => {
            setNext(value);
            setUnread((was) => ({ ...was, next: fault }));
          }}
        />
        <PatientField
          label="Super Family Head"
          hint="Only this super family. Without one, all"
          canBeNone
          value={head}
          onChange={setHead}
        />
        <DateField
          label="Start Date"
          hint="Only charges that start on this day or later. Blank for all"
          value={since.day}
          onChange={(day, fault) => setSince({ day, fault })}
        />
        <ChoiceField label="Repeat Charge Status" value={state} choices={which} onChange={setState} />
      </div>
    </Panel>
  );
}
