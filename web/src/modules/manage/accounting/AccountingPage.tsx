// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounting: the chart of accounts, or the history of the account that the address names (docs/pages/accounting.md).
import { useEffect, useRef } from "react";
import { useAddress } from "../../../app/address";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { PageHead } from "../../../ui/Card";
import { Locked } from "../../../ui/States";
import styles from "./Accounting.module.css";
import { Chart } from "./Chart";
import { Journal } from "./Journal";
import { TransactionPanel } from "./TransactionPanel";

export function AccountingPage() {
  const { missing, isKnown } = useRights();
  const blocked = missing("Accounting");
  if (isKnown && blocked.needs)
    return (
      <div className={styles.page}>
        <PageHead title="Accounting" />
        <Locked {...blocked} />
      </div>
    );
  return <Parts />;
}

function Parts() {
  const [{ account, transaction }] = useAddress();
  const { open, close } = useSidePanel();
  const AccountNum = Number(account) || null;
  const TransactionNum = Number(transaction) || null;
  const opened = useRef<number | null>(null);
  // From a deposit or a payment, which know their transaction and not whose history it is.
  useEffect(() => {
    if (!TransactionNum || opened.current === TransactionNum) return;
    opened.current = TransactionNum;
    void open(
      <TransactionPanel TransactionNum={TransactionNum} origin={null} onDone={async () => {}} onClose={close} />,
      { name: `transaction ${TransactionNum}` },
    );
  }, [TransactionNum, open, close]);
  return AccountNum ? <Journal key={AccountNum} AccountNum={AccountNum} /> : <Chart />;
}
