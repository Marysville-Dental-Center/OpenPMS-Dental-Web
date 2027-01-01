// SPDX-License-Identifier: AGPL-3.0-or-later
// A stored deposit slip. Its payments and its amount stay; its day and what is written on it may change.
import { type ReactNode, useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { nameOf } from "../../../app/patient";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { showMoney, toCents } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Find, Trouble, wordsFor } from "../parts";
import { PaymentsOf } from "./Payments";
import { SlipCard } from "./SlipCard";
import * as rules from "./slip";

export function OldSlip({
  DepositNum,
  words,
  slips,
  isToSend,
  onSending,
  onGone,
}: {
  DepositNum: number;
  words: Words;
  slips: ReactNode;
  /** It was just saved as a new one, and goes to QuickBooks Online where the practice makes its deposits there. */
  isToSend: boolean;
  onSending: () => void;
  onGone: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const answer = useApi("getDepositWhole", { Path: { DepositNum } });
  const whole = answer.data?.data;
  const etag = answer.data?.etag;
  const payments = useMemo(() => whole && rules.paymentsOf(whole, nameOf), [whole]);
  const { lists } = useLists("Accounts");
  const save = useSave("saveDeposit").save;
  const remove = useSave("deleteDeposit").save;
  const [search, setSearch] = useState({ checkNum: "", amount: "" });
  const [wrong, setWrong] = useState<string | null>(null);

  const keep = async (form: rules.Form, begun: string | null | undefined) => {
    if (!whole) return null;
    const saved = await save({ Body: rules.storedBody(form, whole, today) }, { etag: begun });
    await answer.refetch();
    if (!saved.ok) return { text: wordsFor(saved.error), error: saved.error };
    tell({ kind: "done", text: "The deposit slip is saved." });
    return null;
  };
  const drop = async () => {
    const isSure = await ask({
      title: "Delete this deposit slip?",
      text: "Its payments can be deposited again.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const Path = { DepositNum };
    let saved = await remove({ Path }, { etag });
    if (!saved.ok && (saved.error as { code?: string }).code === "confirm_required") {
      const isSureAgain = await ask({
        title: "Is it in QuickBooks Online?",
        text: "It isn't known whether QuickBooks Online has this deposit from its last send. Look there first.",
        yes: "Delete all the same",
        isDanger: true,
      });
      if (!isSureAgain) return;
      saved = await remove({ Path, Query: { Confirm: ["send_in_doubt"] } }, { etag });
    }
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    tell({ kind: "done", text: "The deposit slip is deleted." });
    onGone();
  };
  const account = whole?.AccountNum && lists?.Accounts.find(({ AccountNum }) => AccountNum === whole.AccountNum);
  const into = account
    ? [
        account.Description,
        shortDate(whole?.AccountingDate),
        whole?.AccountingAmt != null && `$${showMoney(toCents(whole.AccountingAmt))}`,
      ]
        .filter(Boolean)
        .join(", ")
    : undefined;
  return (
    <>
      <div className={styles.filters}>
        <Find
          label="Check Number"
          value={search.checkNum}
          onChange={(checkNum) => setSearch({ ...search, checkNum })}
        />
        <Find
          label="Amount"
          letters={9}
          value={search.amount}
          onChange={(amount) => setSearch({ ...search, amount })}
        />
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {whole?.IsDraft && (
        <Bar kind="warning">This slip was printed and not saved yet. Save it, or delete it, where it was made.</Bar>
      )}
      <div className={styles.three}>
        {slips}
        {answer.error && !whole ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : !whole || !payments ? (
          <Loading>Loading the deposit slip</Loading>
        ) : (
          <>
            <div className={styles.stack}>
              {(["patient", "insurance"] as const).map((kind) => (
                <PaymentsOf
                  key={kind}
                  kind={kind}
                  rows={payments[kind]}
                  words={words}
                  marked={null}
                  found={rules.foundIn(payments[kind], search)}
                  onMark={() => {}}
                />
              ))}
            </div>
            <SlipCard
              etag={etag}
              words={words}
              first={rules.formOf(whole)}
              sum={{ count: rules.sumOf(payments, null).count, amount: toCents(whole.Deposit.Amount ?? 0) }}
              isNew={false}
              DepositNum={DepositNum}
              {...(into && { into })}
              online={{
                isSent: whole.Deposit.IsSentToQuickBooksOnline ?? false,
                state: whole.QuickBooksOnlineState,
                isDraft: whole.IsDraft,
              }}
              isToSend={isToSend}
              onSending={onSending}
              deleteOff={rules.deleteOff(whole)}
              onSave={keep}
              onCancel={() => {}}
              onDelete={() => void drop()}
            />
          </>
        )}
      </div>
    </>
  );
}
