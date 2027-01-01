// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Account, or a new one (FrmAccountEdit).
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "./Accounting.module.css";
import { type Account, type AccountType, accountTypes, colorNumber, colorOf } from "./ledger";
import { accountingWords } from "./useAccounts";

interface Fields {
  description: string;
  type: AccountType;
  bank: string;
  isInactive: boolean;
  color: string;
}
const fieldsOf = (one: Partial<Account>): Fields => ({
  description: one.Description ?? "",
  type: one.AcctType ?? "Asset",
  bank: one.BankNumber ?? "",
  isInactive: one.Inactive ?? false,
  color: colorOf(one.AccountColor) ?? "#ffffff",
});
const bodyOf = ({ description, type, bank, isInactive, color }: Partial<Fields>) => ({
  ...(description !== undefined && { Description: description }),
  ...(type !== undefined && { AcctType: type }),
  ...(bank !== undefined && { BankNumber: bank }),
  ...(isInactive !== undefined && { Inactive: isInactive }),
  ...(color !== undefined && { AccountColor: colorNumber(color) }),
});

export function AccountPanel({
  account,
  readAgain,
  onClose,
}: {
  account: Account | null;
  /** The accounts as they are now. */
  readAgain: () => Promise<readonly Account[] | undefined>;
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const edit = useRights().missing("AccountingEdit");
  const { save: create } = useSave("createAccount");
  const { save: update } = useSave("updateAccount");
  const { save: remove } = useSave("deleteAccount");
  const Path = { AccountNum: account?.AccountNum ?? 0 };
  const isRetained = account?.IsRetainedEarnings ?? false;
  const form = useForm<Fields>({
    stored: { fields: fieldsOf(account ?? {}), etag: account?.ETag },
    isNew: account === null,
    check: ({ description }) => ({ description: description.trim() ? null : "Description is required." }),
    send: async (mine, changes, etag) => {
      if (!account)
        return await create({ Body: { ...bodyOf(mine), Description: mine.description, AcctType: mine.type } });
      const isSure =
        changes.description === undefined ||
        (await ask({
          title: "Change the name of this account?",
          text: "This will update the Splits column for all Transactions attached to this account that have a date after the Accounting Lock Date.",
          yes: "Change it",
        }));
      return isSure ? await update({ Path, Body: bodyOf(changes) }, { etag }) : null;
    },
    readAgain: async () => {
      const all = await readAgain();
      if (!all) return undefined;
      const now = all.find((one) => one.AccountNum === account?.AccountNum);
      return now ? { fields: fieldsOf(now), etag: now.ETag } : null;
    },
    words: accountingWords,
  });
  const { mine, take, faults } = form;
  const done = (text: string) => {
    void readAgain();
    tell({ kind: "done", text });
  };
  const onDelete = async () => {
    const isSure = await ask({
      title: "Delete this account?",
      text: `${account?.Description} is deleted. One with entries can only be made inactive.`,
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure || !(await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true }))) return;
    done("The account is deleted.");
    onClose();
  };
  const isBlocked = Boolean(edit.needs || edit.why);
  return (
    <Panel
      title={account ? "Edit Account" : "Add Account"}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      {...(!isBlocked && {
        onSave: async () => {
          const isDone = await form.save();
          if (isDone) done("The account is saved.");
          return isDone;
        },
      })}
      buttons={
        account && (
          <Button
            kind="danger"
            {...edit}
            {...(isRetained && { why: "The retained earnings account can't be deleted." })}
            onPress={() => void onDelete()}
          >
            Delete
          </Button>
        )
      }
      onClose={onClose}
    >
      <div className={styles.form}>
        {isRetained && (
          <p className={styles.quiet}>
            This is the retained earnings account. It takes over the income less the expenses at the end of each year.
          </p>
        )}
        <TextField
          label="Description"
          required
          maxLength={255}
          value={mine.description}
          fault={faults.description}
          readOnly={isBlocked}
          onChange={take("description")}
        />
        <ChoiceField
          label="Type"
          value={mine.type}
          choices={accountTypes.map((value) => ({ value, text: value }))}
          readOnly={isBlocked || isRetained}
          onChange={take("type")}
        />
        <TextField
          label="Bank Number"
          hint="For deposits"
          maxLength={255}
          value={mine.bank}
          readOnly={isBlocked}
          onChange={take("bank")}
        />
        <CheckField
          label="Inactive"
          checked={mine.isInactive}
          readOnly={isBlocked || isRetained}
          onChange={take("isInactive")}
        />
        <ColorField label="Color" value={mine.color} readOnly={isBlocked} onChange={take("color")} />
      </div>
    </Panel>
  );
}
