// SPDX-License-Identifier: AGPL-3.0-or-later
// The slip itself: its sum, its day, and what is written on it.

import { useEffect, useRef, useState } from "react";
import { otherText, useBegun } from "../../../app/begun";
import { useLists } from "../../../app/lists";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { useOpenPaper } from "../../../app/paper";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { showMoney } from "../../../ui/money";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { laterEntry } from "../parts";
import { EndsSoon, QuickBooksOnline } from "./QuickBooksOnline";
import { accountsOf, type Form, quickBooksOf, type Sum, slipEntry } from "./slip";

export function SlipCard({
  words,
  first,
  sum,
  isNew,
  etag,
  DepositNum,
  into,
  online,
  isToSend = false,
  onSending,
  deleteOff,
  onSave,
  onCancel,
  onDelete,
}: {
  words: Words;
  /** As it is stored, or as a new one begins. */
  first: Form;
  sum: Sum;
  isNew: boolean;
  /** Of a stored one. The save goes with the one on which somebody began to type. */
  etag?: string | null | undefined;
  /** Of a stored one. */
  DepositNum?: number;
  /** Where a stored one went in accounting, in words. */
  into?: string;
  /** What QuickBooks Online has of a stored one. */
  online?: { isSent: boolean; state?: "Sending" | "InDoubt" | undefined; isDraft: boolean };
  /** Sending it is asked about at once, and only this once. */
  isToSend?: boolean;
  onSending?: () => void;
  deleteOff?: string | null;
  /** The answer says what is wrong, or null when it is saved. */
  onSave: (form: Form, etag: string | null | undefined) => Promise<{ text: string; error?: unknown } | null>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const today = useToday();
  const { missing } = useRights();
  /** Only what somebody changed: the rest shows what is stored, also when a colleague has changed it meanwhile. */
  const [typed, setTyped] = useState<Partial<Form>>({});
  const form: Form = { ...first, ...typed };
  /** Another clinic has another bank account. What is typed elsewhere stays. */
  const [bank, setBank] = useState(first.bankAccount);
  if (bank !== first.bankAccount) {
    setBank(first.bankAccount);
    if (isNew) setTyped(({ bankAccount: _, ...others }) => others);
  }
  const [fault, setFault] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isChanged = JSON.stringify(form) !== JSON.stringify(first);
  useUnsaved(isChanged);
  const { from, refused } = useBegun(!isNew && isChanged, { first, etag });
  const isOther = JSON.stringify(from.first) !== JSON.stringify(first);
  const { lists } = useLists("Accounts", "SheetDefs");
  const openPaper = useOpenPaper();
  const openPanel = useOpenPanel();
  const { open } = useSidePanel();
  const print = () => {
    if (!DepositNum) return;
    const title = "Deposit slip";
    openPaper({
      paper: { Deposit: DepositNum },
      title,
      log: [slipEntry(lists?.SheetDefs ?? [], today)],
      // As the button PDF of the window does.
      save: { name: `${title}.pdf` },
    });
  };
  const quickBooks = quickBooksOf(words.pref);
  const toQuickBooks = async () => {
    if (!DepositNum) return;
    const given = { DepositNum, etag, isSent: online?.isSent ?? false, isInDoubt: online?.state === "InDoubt" };
    await open((close) => <QuickBooksOnline {...given} onClose={close} />, {
      name: `QuickBooks ${DepositNum}`,
      keepsPage: true,
    });
  };
  const isLeft = quickBooks === "Online" && online && !online.isSent && !online.state && !online.isDraft;
  const sendNow = useRef(() => {});
  sendNow.current = () => {
    onSending?.();
    if (isLeft) void toQuickBooks();
  };
  useEffect(() => {
    if (isToSend) sendNow.current();
  }, [isToSend]);
  /** To the accountant, or whoever it is: nobody's address is known, so one types it. From the clinic one works in (FormDepositEdit:905). */
  const email = async () => {
    if (!DepositNum) return;
    const Attach = [
      { name: `Deposit slip ${first.date ?? ""}.pdf`, paper: { kind: "DepositSlip" as const, DepositNum } },
    ];
    await openPanel(
      "email-compose",
      { PatNum: null, Attach, Subject: "Deposit Slip", To: "", From: "Clinic", MsgType: "Sheet" },
      { keepsPage: true },
    );
  };
  const printOff = !DepositNum
    ? { why: "Create the slip first." }
    : isChanged
      ? { why: "Save the slip first." }
      : missing("DepositSlips", { ...(first.date && { day: first.date }) });
  const accounts = isNew ? accountsOf(words.pref) : [];
  const nameOf = (num: number) => lists?.Accounts.find(({ AccountNum }) => AccountNum === num)?.Description ?? "";
  const set = (more: Partial<Form>) => setTyped({ ...typed, ...more });
  /** For the day that it has, and for the one that it gets. */
  const may: Blocked =
    [form.date, first.date]
      .map((day) => missing("DepositSlips", { day: day ?? today }))
      .find(({ needs, why }) => needs || why) ?? {};
  const save = async () => {
    if (fault) return setWrong("Please fix data entry errors first.");
    setSaving(true);
    const left = await onSave({ ...form, account: form.account ?? accounts[0] ?? null }, from.etag);
    setSaving(false);
    setWrong(left?.text ?? null);
    if (left) refused(left.error);
    else if (!isNew) setTyped({});
  };
  return (
    <Card title={isNew ? "New deposit slip" : "Deposit Slip"}>
      <div className={styles.figures}>
        <dl>
          <div>
            <dt>Amount</dt>
            <dd>{`$${showMoney(sum.amount)}`}</dd>
          </div>
          <div>
            <dt>Item Count</dt>
            <dd>{sum.count}</dd>
          </div>
        </dl>
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {isOther && !wrong && <Bar kind="warning">{otherText()}</Bar>}
      {quickBooks === "Online" && <EndsSoon />}
      {isLeft && <Bar kind="warning">Not sent to QuickBooks Online yet.</Bar>}
      <DateField
        label="Date"
        value={form.date}
        onChange={(date, why) => {
          set({ date });
          setFault(why);
        }}
      />
      <TextField label="Batch #" value={form.batch} maxLength={25} onChange={(batch) => set({ batch })} />
      <NoteField
        kind={null}
        label="Bank Account Info"
        rows={3}
        value={form.bankAccount}
        onChange={(bankAccount) => set({ bankAccount })}
      />
      <TextField label="Memo" value={form.memo} onChange={(memo) => set({ memo })} />
      {words.isOn("ShowAutoDeposit") && (
        <ChoiceField
          label="Auto Deposit Account"
          value={form.autoAccount}
          choices={words.defs("AutoDeposit").map(({ num, name }) => ({ value: num, text: name }))}
          none={words.def(form.autoAccount)}
          onChange={(autoAccount) => set({ autoAccount })}
        />
      )}
      {accounts.length > 0 && (
        <ChoiceField
          label="Deposit into Account"
          value={form.account ?? accounts[0] ?? null}
          choices={accounts.map((num) => ({ value: num, text: nameOf(num) }))}
          onChange={(account) => set({ account })}
        />
      )}
      {into && <p className={styles.quiet}>{`Deposited into Account: ${into}`}</p>}
      <div className={styles.row}>
        <Button kind="primary" busy={isSaving} onPress={() => void save()} {...may}>
          Save
        </Button>
        {(isNew || isChanged) && (
          <Button
            onPress={() => {
              setTyped({});
              setFault(null);
              setWrong(null);
              if (isNew) onCancel();
            }}
          >
            Cancel
          </Button>
        )}
        <MenuButton
          icon="more"
          iconOnly
          entries={[
            { text: "Print", icon: "print", onSelect: print, ...printOff },
            {
              text: "Email PDF",
              icon: "mail",
              ...(DepositNum && !isChanged ? missing("EmailSend") : printOff),
              onSelect: () => void email(),
            },
            ...(quickBooks === "Desktop" ? [laterEntry("Send to QuickBooks")] : []),
            ...(quickBooks === "Online"
              ? [
                  {
                    text: online?.state === "InDoubt" ? "Check QBO" : "Send QBO",
                    ...(online?.state === "Sending"
                      ? { why: "This deposit is still being sent to QuickBooks Online. Don't enter it there by hand." }
                      : printOff),
                    onSelect: () => void toQuickBooks(),
                  },
                ]
              : []),
            ...(onDelete
              ? ([
                  "line",
                  {
                    text: "Delete",
                    icon: "delete",
                    isDanger: true,
                    onSelect: onDelete,
                    ...(deleteOff ? { why: deleteOff } : may),
                  },
                ] as const)
              : []),
          ]}
        >
          More for this slip
        </MenuButton>
      </div>
    </Card>
  );
}
