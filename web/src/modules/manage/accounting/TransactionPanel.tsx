// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Transaction: in the simple view one amount between two accounts, else all entries, each in its place (FormTransactionEdit,
// FormJournalEntryEdit). Nothing is stored before Save.
import { useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { isPrefOn, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useOpenPaper } from "../../../app/paper";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, Fields as FieldGrid, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { dollars, showMoney } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import { useWhen } from "../alerts/useAlerts";
import { FileView } from "../FileView";
import styles from "./Accounting.module.css";
import { checkEntry, checkFault } from "./check";
import { creditHead, debitHead } from "./ledger";
import {
  areShared,
  asSimple,
  bodyOf,
  type Draft,
  draftOf,
  type EntryDraft,
  entriesFault,
  type Invoice,
  isSimple,
  mostInvoice,
  newDraft,
  newEntry,
  type Stored,
  simpleOf,
  spread,
  sums,
  type Whole,
  withSimple,
} from "./transaction";
import { accountingWords, useAccounts, useLocked } from "./useAccounts";

interface Props {
  /** The account whose history it was opened from; `null` from a payment or a deposit. */
  origin: number | null;
  onDone: () => Promise<void>;
  onClose: () => void;
}

export function TransactionPanel({ TransactionNum, ...rest }: Props & { TransactionNum: number | null }) {
  return TransactionNum === null ? (
    <Edit whole={null} readAgain={async () => undefined} {...rest} />
  ) : (
    <One TransactionNum={TransactionNum} {...rest} />
  );
}

function One({ TransactionNum, ...rest }: Props & { TransactionNum: number }) {
  const answer = useApi("getTransactionEdit", { Path: { TransactionNum } });
  if (answer.data)
    return (
      <Edit
        whole={answer.data.data}
        readAgain={async () => {
          const { data, error } = await answer.refetch();
          if (error) return error instanceof ApiError && error.status === 404 ? null : undefined;
          return data?.data;
        }}
        {...rest}
      />
    );
  const isGone = answer.error instanceof ApiError && answer.error.status === 404;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title="Edit Transaction" onClose={rest.onClose}>
      {isGone ? (
        <p>Cannot edit this transaction since it was removed by another user.</p>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Edit({
  whole,
  origin,
  readAgain,
  onDone,
  onClose,
}: Props & {
  whole: Whole | null;
  /** `null`: it is gone. */
  readAgain: () => Promise<Whole | null | undefined>;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const when = useWhen();
  const { accountOf, choices } = useAccounts();
  const { mayChange } = useLocked();
  const { save: saveIt } = useSave("saveTransaction", { record: "the transaction" });
  const { save: remove } = useSave("deleteTransaction");
  const number = useRef(0);
  const nextKey = () => {
    number.current += 1;
    return `new ${number.current}`;
  };
  const type = accountOf(origin)?.AcctType;
  const first = whole ? draftOf(whole) : newDraft(today, origin ?? 0);
  const TransactionNum = whole?.Transaction.TransactionNum ?? null;
  const [isSimpleShown, setSimpleShown] = useState(origin !== null && isSimple(first.entries, origin));
  const [isSame, setSame] = useState(areShared(first.entries));
  const permission = whole ? "AccountingEdit" : "AccountingCreate";
  // By the day on which it stands, and not by the day on which it was entered.
  const blocked = whole ? mayChange("AccountingEdit", first.date) : {};
  const isFixed = Boolean(blocked.needs || blocked.why);

  /** As it was saved last: its numbers are needed for the paper, also of one that is new. */
  const saved = useRef<Stored | null>(whole);
  const form = useForm<Draft>({
    stored: { fields: first, etag: whole?.WholeETag },
    isNew: whole === null,
    check: (mine) => {
      const day = mayChange(permission, mine.date);
      return {
        date: mine.date
          ? (day.why ?? (day.needs ? `You need the permission "${String(day.needs)}".` : null))
          : "Please enter a date.",
        entries: entriesFault(mine.entries, isSimpleShown),
      };
    },
    send: async (mine, _, etag) => {
      const answer = await saveIt(
        { Body: bodyOf(mine, first, { TransactionNum, origin }) },
        {
          etag,
          ...(TransactionNum && { screens: [{ name: "getTransactionEdit", inputs: { Path: { TransactionNum } } }] }),
        },
      );
      if (answer.ok) saved.current = answer.data;
      return answer;
    },
    readAgain: async () => {
      const found = await readAgain();
      return found && { fields: draftOf(found), etag: found.WholeETag };
    },
    words: accountingWords,
  });
  const { mine, set, take, faults } = form;
  const put = (entries: readonly EntryDraft[]) => set({ entries });

  const toSimple = async () => {
    if (origin === null) return;
    const next = asSimple(mine.entries, origin, type, nextKey);
    if (!next) {
      form.say(
        mine.entries.length > 2
          ? "Not allowed to switch to simple view when there are more than two entries."
          : "The simple view needs an entry of the account whose history this is.",
      );
      return;
    }
    const isSure =
      areShared(mine.entries) ||
      (await ask({ title: "Switch to the simple view?", text: "Note might be lost. Continue?", yes: "Switch" }));
    if (!isSure) return;
    put(next);
    setSimpleShown(true);
  };
  const onDelete = async () => {
    const isSure = await ask({
      title: "Delete this entire transaction?",
      text: "All its entries and its invoice go with it.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure || TransactionNum === null) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path: { TransactionNum } }, { etag }), { isAnyway: true });
    await onDone();
    if (!isDone) return;
    tell({ kind: "done", text: "The transaction is deleted." });
    onClose();
  };
  const openPaper = useOpenPaper();
  const choose = useChoose();
  const { lists: layouts } = useLists("SheetDefs");
  /** Its name and address stand on the check, at the headquarters the practice's (CheckSheets.GetPracticeOrClinic). */
  const here = useClinicHere();
  const [isPrinting, setPrinting] = useState(false);
  /** What stands here is looked at and saved first, and the check is printed of what is stored then (FormTransactionEdit:737). */
  const printCheck = async () => {
    const entries = isFixed && whole ? draftOf(whole).entries : mine.entries;
    const fault = checkFault(entries, origin);
    if (fault) return form.say(fault);
    const own = (layouts?.SheetDefs ?? []).filter(({ SheetType }) => SheetType === "Check");
    let SheetDefNum = own[0]?.SheetDefNum;
    if (own.length > 1) {
      const choices = own.map((one) => ({ value: String(one.SheetDefNum), label: one.Description }));
      const text = "The practice has several layouts for checks.";
      const chosen = await choose({ title: "On which check?", text, choices });
      if (chosen === null) return;
      SheetDefNum = Number(chosen);
    }
    setPrinting(true);
    const isDone = isFixed || (await form.save());
    await onDone();
    setPrinting(false);
    const now = saved.current;
    const one = now && checkEntry(draftOf(now).entries, origin);
    if (!isDone || !now?.Transaction.TransactionNum || !one?.JournalEntryNum || origin === null) return;
    // A new one would be made twice from here.
    if (!isFixed) onClose();
    openPaper({
      paper: {
        Check: now.Transaction.TransactionNum,
        AccountNum: origin,
        ...(SheetDefNum && { SheetDefNum }),
        ...(here && { ClinicNum: here }),
      },
      title: "Check",
      log: [{ Kind: "Check", JournalEntryNum: one.JournalEntryNum }],
      asks: {
        question: "Did the check print correctly? If not, press Print again: the check number stays the same.",
        yes: "Yes",
        onYes: async () => null,
      },
    });
  };
  const entered = whole && [when(whole.Transaction.DateTimeEntry), whole.UserName && `by ${whole.UserName}`];
  const edited = whole?.Transaction.SecDateTEdit && [
    when(whole.Transaction.SecDateTEdit),
    whole.UserNameEdit && `by ${whole.UserNameEdit}`,
  ];
  return (
    <Panel
      title={whole ? "Edit Transaction" : "Add Entry"}
      about={accountOf(origin)?.Description}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      message={
        form.trouble ? (
          <Bar kind="danger">{form.trouble}</Bar>
        ) : (
          isFixed && <Bar kind="info">{blocked.why ?? `You need the permission "${String(blocked.needs)}".`}</Bar>
        )
      }
      {...(!isFixed && {
        onSave: async () => {
          const isDone = await form.save();
          await onDone();
          if (!isDone) return false;
          tell({ kind: "done", text: "The transaction is saved." });
          onClose();
          return isDone;
        },
      })}
      buttons={
        <>
          {type === "Asset" && (
            <Button
              icon="print"
              busy={isPrinting}
              onPress={() => void printCheck()}
              why={
                here === undefined
                  ? "The clinic that you work in isn't known yet. It is chosen in the header."
                  : undefined
              }
            >
              Print Check
            </Button>
          )}
          {whole && (
            <Button kind="danger" {...blocked} onPress={() => void onDelete()}>
              Delete
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={styles.form}>
        {origin !== null && !whole?.IsReconciled && (
          <CheckField
            label="Simple"
            checked={isSimpleShown}
            onChange={(is) => (is ? void toSimple() : setSimpleShown(false))}
          />
        )}
        <CheckField label="Needs Review" checked={mine.needsReview} readOnly={isFixed} onChange={take("needsReview")} />
        <DateField
          label="Date"
          required
          value={mine.date}
          fault={faults.date}
          readOnly={isFixed}
          onChange={take("date")}
        />
        {whole?.IsReconciled && (
          <p
            className={styles.quiet}
          >{`Reconciled on ${shortDate(whole.DateReconcile) || "a day that isn't known"}.`}</p>
        )}
        {isSimpleShown && origin !== null ? (
          <SimpleView
            entries={mine.entries}
            origin={origin}
            exclude={TransactionNum}
            fault={faults.entries}
            readOnly={isFixed}
            onChange={put}
          />
        ) : (
          <Section title="Splits">
            <CheckField
              label="Memo, payee and notes same for all"
              checked={isSame}
              readOnly={isFixed}
              onChange={(is) => {
                setSame(is);
                const [one] = mine.entries;
                if (is && one) put(spread(mine.entries, one));
              }}
            />
            {mine.entries.map((one, at) => (
              <EntryFields
                key={one.key}
                one={one}
                at={at}
                type={accountOf(one.account)?.AcctType}
                choices={choices}
                exclude={TransactionNum}
                readOnly={isFixed}
                onChange={(change) => {
                  const next = { ...one, ...change };
                  const all = mine.entries.map((each) => (each.key === one.key ? next : each));
                  put(isSame ? spread(all, next) : all);
                }}
                onRemove={() => put(mine.entries.filter((each) => each.key !== one.key))}
              />
            ))}
            <Sums entries={mine.entries} />
            {faults.entries && <p role="alert">{faults.entries}</p>}
            {!isFixed && (
              <div>
                <Button
                  icon="add"
                  onPress={() => {
                    const [shared] = mine.entries;
                    const words =
                      isSame && shared ? { memo: shared.memo, payee: shared.payee, notes: shared.notes } : {};
                    put([...mine.entries, newEntry(nextKey(), words)]);
                  }}
                >
                  Add an entry
                </Button>
              </div>
            )}
          </Section>
        )}
        <Sources whole={whole} mine={mine} readOnly={isFixed} onChange={set} onWrong={form.say} />
        {entered && <p className={styles.quiet}>{`Entered ${entered.filter(Boolean).join(" ")}`}</p>}
        {edited && <p className={styles.quiet}>{`Last edited ${edited.filter(Boolean).join(" ")}`}</p>}
      </div>
    </Panel>
  );
}

function Sums({ entries }: { entries: readonly EntryDraft[] }) {
  const { debit, credit } = sums(entries);
  return (
    <p className={styles.sums}>
      <span>{`Debits ${showMoney(debit)}`}</span>
      <span>{`Credits ${showMoney(credit)}`}</span>
      {debit !== credit && (
        <strong className={styles.off}>{`Out of balance by ${showMoney(Math.abs(debit - credit))}`}</strong>
      )}
    </p>
  );
}

/** The number after the highest one of the account. It is only proposed: nothing is reserved. */
function CheckNumber({
  value,
  account,
  exclude,
  readOnly,
  onChange,
}: {
  value: string;
  /** `null`: no checks are written from it. */
  account: number | null;
  exclude: number | null;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const [wrong, setWrong] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const next = async () => {
    if (account === null) return;
    setWrong(null);
    try {
      const { data } = await read("getNextCheckNumber", {
        Query: { AccountNum: account, ...(exclude && { TransactionNumExclude: exclude }) },
      });
      onChange(data.CheckNumber);
      input.current?.focus();
    } catch (error) {
      setWrong(accountingWords(error));
    }
  };
  return (
    <TextField
      ref={input}
      label="Check Number"
      maxLength={255}
      value={value}
      fault={wrong}
      readOnly={readOnly}
      onChange={onChange}
      {...(account !== null &&
        !readOnly && {
          after: (
            <Button kind="link" onPress={() => void next()}>
              Next
            </Button>
          ),
        })}
    />
  );
}

function SimpleView({
  entries,
  origin,
  exclude,
  fault,
  readOnly,
  onChange,
}: {
  entries: readonly EntryDraft[];
  origin: number;
  exclude: number | null;
  fault: string | null | undefined;
  readOnly: boolean;
  onChange: (entries: readonly EntryDraft[]) => void;
}) {
  const { accountOf, choices } = useAccounts();
  const type = accountOf(origin)?.AcctType;
  const shown = simpleOf(entries, origin, type);
  const [wrong, setWrong] = useState<string | null>(null);
  const put = (change: Partial<typeof shown>) => onChange(withSimple(entries, origin, type, change));
  return (
    <>
      <FieldGrid>
        <MoneyField
          label="Amount"
          hint="Less than 0 for what goes out of this account"
          value={shown.amount}
          fault={wrong}
          readOnly={readOnly}
          onChange={(amount, typed) => {
            setWrong(typed);
            put({ amount });
          }}
        />
        <PickField
          label="Other Account"
          required
          value={shown.other || null}
          none="Pick an account"
          choices={choices.filter(({ value }) => value !== origin)}
          fault={fault}
          readOnly={readOnly}
          onChange={(other) => put({ other: other ?? 0 })}
        />
      </FieldGrid>
      <TextField label="Memo" value={shown.memo} readOnly={readOnly} onChange={(memo) => put({ memo })} />
      <FieldGrid>
        <CheckNumber
          value={shown.check}
          account={type === "Asset" ? origin : null}
          exclude={exclude}
          readOnly={readOnly}
          onChange={(check) => put({ check })}
        />
        <TextField
          label="Payee"
          maxLength={255}
          value={shown.payee}
          readOnly={readOnly}
          onChange={(payee) => put({ payee })}
        />
      </FieldGrid>
      <NoteField label="Notes" rows={2} value={shown.notes} readOnly={readOnly} onChange={(notes) => put({ notes })} />
    </>
  );
}

function EntryFields({
  one,
  at,
  type,
  choices,
  exclude,
  readOnly,
  onChange,
  onRemove,
}: {
  one: EntryDraft;
  at: number;
  type: Parameters<typeof debitHead>[0];
  choices: ReturnType<typeof useAccounts>["choices"];
  exclude: number | null;
  readOnly: boolean;
  onChange: (change: Partial<EntryDraft>) => void;
  onRemove: () => void;
}) {
  const isHeld = readOnly || one.isReconciled;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would draw a frame around each
    <div role="group" aria-label={`Entry ${at + 1}`} className={styles.entry}>
      <PickField
        label="Account"
        required
        value={one.account || null}
        none="Pick an account"
        choices={choices}
        readOnly={isHeld}
        hint={one.isReconciled ? "On a reconcile: the account and the amounts stay." : undefined}
        onChange={(account) => onChange({ account: account ?? 0 })}
      />
      <FieldGrid>
        <MoneyField
          label={type ? debitHead(type) : "Debit"}
          min={0}
          value={one.debit}
          readOnly={isHeld}
          onChange={ifRead((debit) => onChange({ debit: debit || null }))}
        />
        <MoneyField
          label={type ? creditHead(type) : "Credit"}
          min={0}
          value={one.credit}
          readOnly={isHeld}
          onChange={ifRead((credit) => onChange({ credit: credit || null }))}
        />
        <TextField label="Memo" value={one.memo} readOnly={readOnly} onChange={(memo) => onChange({ memo })} />
        <CheckNumber
          value={one.check}
          account={type === "Asset" ? one.account : null}
          exclude={exclude}
          readOnly={readOnly}
          onChange={(check) => onChange({ check })}
        />
        <TextField
          label="Payee"
          maxLength={255}
          value={one.payee}
          readOnly={readOnly}
          onChange={(payee) => onChange({ payee })}
        />
        <TextField label="Notes" value={one.notes} readOnly={readOnly} onChange={(notes) => onChange({ notes })} />
      </FieldGrid>
      {!readOnly && (
        <div>
          <Button
            icon="delete"
            why={one.isReconciled ? "It is attached to a reconcile." : undefined}
            onPress={onRemove}
          >
            {`Delete entry ${at + 1}`}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What it belongs to: a deposit, a payment, and the document of it. */
function Sources({
  whole,
  mine,
  readOnly,
  onChange,
  onWrong,
}: {
  whole: Whole | null;
  mine: Draft;
  readOnly: boolean;
  onChange: (change: Partial<Draft>) => void;
  onWrong: (text: string) => void;
}) {
  const [isPicking, setPicking] = useState(false);
  const payment = mine.payment === null ? null : whole?.Payment;
  const name = payment && [payment.LName, payment.FName].filter(Boolean).join(", ");
  return (
    <Section title="Source documents">
      <div className={styles.source}>
        <span>Deposit:</span>
        {mine.deposit === null ? <span>none</span> : <DepositName num={mine.deposit} whole={whole} />}
        {!readOnly &&
          (mine.deposit === null ? (
            <Button kind="link" onPress={() => setPicking(!isPicking)}>
              Attach
            </Button>
          ) : (
            <Button kind="link" onPress={() => onChange({ deposit: null })}>
              Detach the deposit
            </Button>
          ))}
      </div>
      {isPicking && mine.deposit === null && (
        <DepositPick
          onPick={(deposit) => {
            onChange({ deposit });
            setPicking(false);
          }}
        />
      )}
      {mine.payment !== null && (
        <div className={styles.source}>
          <span>Payment:</span>
          <span>{payment ? `${name} ${shortDate(payment.PayDate)} ${dollars(payment.PayAmt)}` : "deleted"}</span>
          {!readOnly && (
            <Button kind="link" onPress={() => onChange({ payment: null })}>
              Detach the payment
            </Button>
          )}
        </div>
      )}
      <InvoiceLine
        whole={whole}
        invoice={mine.invoice}
        readOnly={readOnly}
        onChange={(invoice) => onChange({ invoice })}
        onWrong={onWrong}
      />
    </Section>
  );
}

const depositText = ({ DateDeposit, Amount }: { DateDeposit?: string | null; Amount?: number }) =>
  `${shortDate(DateDeposit)} ${dollars(Amount ?? 0)}`;

function useDeposits(isOn: boolean) {
  return useApi("getDepositList", { Query: { Unattached: true } }, { isOn }).data?.data.Items ?? [];
}
function DepositName({ num, whole }: { num: number; whole: Whole | null }) {
  const isStored = whole?.Transaction.DepositNum === num;
  const chosen = useDeposits(!isStored).find(({ DepositNum }) => DepositNum === num);
  const deposit = isStored ? whole?.Deposit : chosen;
  return <span>{deposit ? depositText(deposit) : "deleted"}</span>;
}
function DepositPick({ onPick }: { onPick: (num: number) => void }) {
  const deposits = useDeposits(true);
  return (
    <PickField
      label="Attach the deposit"
      hint="Those without a transaction, the newest first"
      value={null}
      none="Pick a deposit"
      choices={[...deposits]
        .reverse()
        .map((one) => ({ value: one.DepositNum ?? 0, text: depositText(one), about: one.Memo }))}
      onChange={(num) => num && onPick(num)}
    />
  );
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));

async function dataOf(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

function InvoiceLine({
  whole,
  invoice,
  readOnly,
  onChange,
  onWrong,
}: {
  whole: Whole | null;
  invoice: Invoice;
  readOnly: boolean;
  onChange: (invoice: Invoice) => void;
  onWrong: (text: string) => void;
}) {
  const ask = useAsk();
  const { lists } = useLists("Prefs");
  const input = useRef<HTMLInputElement>(null);
  const isInDatabase = isPrefOn(lists?.Prefs ?? [], "AccountingInvoiceAttachmentsSaveInDatabase");
  const name = invoice.is === "new" ? invoice.name : invoice.is === "kept" ? (whole?.InvoiceFileName ?? "") : "";
  const [shown, setShown] = useState<{ name: string; file: Blob } | null>(null);
  const show = (fileName: string, data: string) => setShown({ name: fileName, file: new Blob([bytesOf(data)]) });
  const open = async () => {
    if (shown) return setShown(null);
    if (invoice.is === "new") return show(invoice.name, invoice.data);
    try {
      const { data } = await read("getTransactionInvoice", {
        Path: { TransactionInvoiceNum: whole?.Transaction.TransactionInvoiceNum ?? 0 },
      });
      if (data.InvoiceData) return show(data.FileName ?? name, data.InvoiceData);
      onWrong(`It is a file on a computer of the office, which a browser can't open: ${data.FilePath}`);
    } catch (error) {
      onWrong(
        error instanceof ApiError && error.status === 404
          ? "This invoice was deleted by another user."
          : accountingWords(error),
      );
    }
  };
  const detach = async () => {
    const isSure = await ask({ title: "Detach invoice file?", text: "It is deleted when you save.", yes: "Detach" });
    if (!isSure) return;
    setShown(null);
    onChange({ is: "none" });
  };
  return (
    <>
      <div className={styles.source}>
        <span>Invoice:</span>
        <span>{name || "none"}</span>
        {invoice.is !== "none" && (
          <Button kind="link" onPress={() => void open()}>
            {shown ? "Close" : "Open"}
          </Button>
        )}
        {!readOnly &&
          (invoice.is === "none" ? (
            <Button
              kind="link"
              why={
                isInDatabase
                  ? undefined
                  : "This practice keeps only where the file lies, which a browser doesn't know. Attach it in the Windows app, or let the setup of accounting save invoices in the database."
              }
              onPress={() => input.current?.click()}
            >
              Attach an invoice
            </Button>
          ) : (
            <Button kind="link" onPress={() => void detach()}>
              Detach the invoice
            </Button>
          ))}
        <input
          ref={input}
          type="file"
          hidden
          aria-label="File of the invoice"
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = "";
            if (!file) return;
            void dataOf(file).then(
              (data) =>
                data.length > mostInvoice
                  ? onWrong("Invoice cannot be greater than about 12MB.")
                  : onChange({ is: "new", name: file.name.slice(-255), data }),
              () => onWrong("File does not exist or cannot be read."),
            );
          }}
        />
      </div>
      {shown && <FileView file={shown.file} name={shown.name} />}
    </>
  );
}
