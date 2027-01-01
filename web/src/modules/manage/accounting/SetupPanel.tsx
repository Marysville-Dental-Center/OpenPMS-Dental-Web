// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup Accounting: the software for deposits, and the accounts that deposits and payments make their transactions with (FormAccountingSetup,
// FormAccountingAutoPayEdit).
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import styles from "./Accounting.module.css";
import { accountingWords, useAccounts } from "./useAccounts";

type Setup = Schemas["AccountingSetup"];
const software = ["AccountingSoftware", "AccountingInvoiceAttachmentsSaveInDatabase"] as const;
const softwares = [
  { value: "0", text: "Open PMS - Dental" },
  { value: "1", text: "QuickBooks" },
  { value: "2", text: "QuickBooks Online" },
];

export function SetupPanel({ onClose }: { onClose: () => void }) {
  const answer = useApi(
    "getAccountingSetup",
    {},
    { old: { types: ["referencedata.accountingautopays.changed", "referencedata.prefs.changed"] } },
  );
  const { lists, error, refetch } = useLists("Prefs", "Defs", "Programs");
  if (answer.data && lists)
    return <Edit stored={answer.data.data} etag={answer.data.etag ?? undefined} lists={lists} onClose={onClose} />;
  const wrong = error ?? answer.error;
  const trouble = wrong ? troubleOf(wrong) : null;
  return (
    <Panel title="Setup Accounting" onClose={onClose}>
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void answer.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

type Practice = NonNullable<ReturnType<typeof useLists<"Prefs" | "Defs" | "Programs">>["lists"]>;
interface PayType {
  key: number;
  type: number | null;
  accounts: readonly number[];
}

function Edit({
  stored,
  etag,
  lists,
  onClose,
}: {
  stored: Setup;
  etag: string | undefined;
  lists: Practice;
  onClose: () => void;
}) {
  const tell = useTell();
  const { save: saveSetup, isSaving } = useSave("saveAccountingSetup");
  const { save: savePrefs, isSaving: isSavingPrefs } = useSave("savePreferences");
  const pref = (name: string) => lists.Prefs.find(({ PrefName }) => PrefName === name)?.ValueString ?? "0";
  // As they were when the panel opened: a colleague's change is refused by the version.
  const [before] = useState({ prefs: software.map(pref), etag });
  const [prefs, setPrefs] = useState(before.prefs);
  const [deposits, setDeposits] = useState<readonly number[]>(stored.DepositAccountNums);
  const [income, setIncome] = useState(stored.IncomeAccountNum ?? 0);
  const [cash, setCash] = useState(stored.CashIncomeAccountNum ?? 0);
  const [payTypes, setPayTypes] = useState<readonly PayType[]>(
    stored.PayTypes.map(({ PayType, AccountNums }, key) => ({ key, type: PayType, accounts: AccountNums })),
  );
  const [trouble, setTrouble] = useState<string | null>(null);
  const body = (): Setup => ({
    DepositAccountNums: [...deposits],
    IncomeAccountNum: income || null,
    PayTypes: payTypes.map(({ type, accounts }) => ({ PayType: type ?? 0, AccountNums: [...accounts] })),
    CashIncomeAccountNum: cash || null,
  });
  const [first] = useState(() => JSON.stringify(body()));
  const isSetupChanged = JSON.stringify(body()) !== first;
  const arePrefsChanged = prefs.some((value, index) => value !== before.prefs[index]);
  useUnsaved(isSetupChanged || arePrefsChanged);
  const isOnline = lists.Programs.some((one) => one.ProgName === "QuickBooksOnline" && one.Enabled);
  const types = defsOf(lists.Defs, "PaymentTypes").map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));

  const onSave = async (): Promise<boolean> => {
    if (payTypes.some(({ type }) => !type)) {
      setTrouble("Please select a pay type first.");
      return false;
    }
    if (payTypes.some(({ accounts }) => accounts.length === 0)) {
      setTrouble("Please add at least one account to the pick list first.");
      return false;
    }
    if (arePrefsChanged) {
      const Items = software.flatMap((PrefName, index) => {
        const [ValueString = "0", ValueOld = "0"] = [prefs[index], before.prefs[index]];
        return ValueString === ValueOld ? [] : [{ PrefName, ValueString, ValueOld }];
      });
      const saved = await savePrefs({ Body: { Items } });
      if (!saved.ok) {
        setTrouble(accountingWords(saved.error));
        return false;
      }
    }
    if (isSetupChanged) {
      const saved = await saveSetup({ Body: body() }, { etag: before.etag });
      if (!saved.ok) {
        setTrouble(accountingWords(saved.error));
        return false;
      }
    }
    tell({ kind: "done", text: "The setup of accounting is saved." });
    onClose();
    return true;
  };
  return (
    <Panel
      title="Setup Accounting"
      isUnsaved={isSetupChanged || arePrefsChanged}
      isSaving={isSaving || isSavingPrefs}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onSave={onSave}
      onClose={onClose}
    >
      <div className={styles.form}>
        <ChoiceField
          label="Deposit Software"
          value={prefs[0] ?? "0"}
          choices={softwares.filter(({ value }) => value !== "2" || isOnline || prefs[0] === "2")}
          {...(!isOnline && { hint: "QuickBooks Online must be enabled in Program Links before it can be selected." })}
          onChange={(value) => setPrefs([value, prefs[1] ?? "0"])}
        />
        <CheckField
          label="Save invoice attachments in the database"
          checked={prefs[1] === "1"}
          onChange={(is) => setPrefs([prefs[0] ?? "0", is ? "1" : "0"])}
        />
        <Section title="Automatic Deposit Entries">
          <p className={styles.quiet}>Every time a deposit is created, an accounting entry will also be created.</p>
          <AccountList
            label="Deposit into this account"
            hint="The first one is offered first."
            accounts={deposits}
            onChange={setDeposits}
          />
          <OneAccount label="Income Account" value={income} onChange={setIncome} />
        </Section>
        <Section title="Automatic Payment Entries">
          <p className={styles.quiet}>
            For these payment types, an accounting entry is made with the payment. The first account is taken when none
            is chosen.
          </p>
          {payTypes.map((one, at) => {
            const put = (change: Partial<PayType>) =>
              setPayTypes(payTypes.map((each) => (each.key === one.key ? { ...each, ...change } : each)));
            return (
              // biome-ignore lint/a11y/useSemanticElements: a fieldset would draw a frame around each
              <div key={one.key} role="group" aria-label={`Payment type ${at + 1}`} className={styles.entry}>
                <PickField label="Payment Type" value={one.type} choices={types} onChange={(type) => put({ type })} />
                <AccountList label="Pick List" accounts={one.accounts} onChange={(accounts) => put({ accounts })} />
                <div>
                  <Button icon="delete" onPress={() => setPayTypes(payTypes.filter((each) => each.key !== one.key))}>
                    Delete this payment type
                  </Button>
                </div>
              </div>
            );
          })}
          <div>
            <Button
              icon="add"
              onPress={() =>
                setPayTypes([
                  ...payTypes,
                  { key: Math.max(-1, ...payTypes.map(({ key }) => key)) + 1, type: null, accounts: [] },
                ])
              }
            >
              Add a payment type
            </Button>
          </div>
          <OneAccount label="Income Account for payments" value={cash} onChange={setCash} />
        </Section>
      </div>
    </Panel>
  );
}

function OneAccount({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const { choices } = useAccounts();
  return (
    <PickField
      label={label}
      value={value || null}
      choices={choices}
      canBeNone
      onChange={(account) => onChange(account ?? 0)}
    />
  );
}

/** Accounts in their order, each once. */
function AccountList({
  label,
  hint,
  accounts,
  onChange,
}: {
  label: string;
  hint?: string;
  accounts: readonly number[];
  onChange: (accounts: readonly number[]) => void;
}) {
  const { choices, nameOf } = useAccounts();
  return (
    <div className={styles.entries}>
      {accounts.length > 0 && (
        <ul aria-label={label}>
          {accounts.map((num) => (
            <li key={num} className={styles.source}>
              {nameOf(num)}
              <Button
                kind="subtle"
                icon="remove"
                iconOnly
                onPress={() => onChange(accounts.filter((one) => one !== num))}
              >
                {`Remove ${nameOf(num)}`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PickField
        label={`${label}: add`}
        hint={hint}
        value={null}
        none="Add an account"
        choices={choices.filter(({ value }) => !accounts.includes(value))}
        onChange={(account) => account && onChange([...accounts, account])}
      />
    </div>
  );
}
