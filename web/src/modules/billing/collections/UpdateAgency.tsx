// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts that the agency has are suspended or canceled there, and get the billing type that they have from now on.
import { useRef, useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { dollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import { momentOf, momentText } from "../moments";
import { wordsFor } from "../parts";
import { nameOf } from "./AccountList";
import { type Account, type BillingTypes, dueOf, serviceText, transText } from "./accounts";
import * as rules from "./sending";
import type { Done } from "./useSendToAgency";

export function UpdateAgency({
  accounts,
  billingTypes,
  onDone,
}: {
  accounts: readonly Account[];
  billingTypes: BillingTypes;
  onDone: (done: Done) => void;
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const { save, isSaving } = useSave("updateTransworldAccountStatus");
  const [status, setStatus] = useState<"SS" | "CN" | null>(null);
  const [type, setType] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const isRunning = useRef(false);
  const [one] = accounts;
  const isOne = accounts.length === 1;

  const update = async () => {
    if (isRunning.current) return;
    if (!status) return setWrong("Please select a new status first.");
    if (type === null) return setWrong("Please select a new billing type for the accounts that leave the agency.");
    setWrong(null);
    isRunning.current = true;
    try {
      const isSuspending = status === "SS";
      const isSure = await ask({
        title: `${isSuspending ? "Suspend" : "Cancel"} ${rules.sumText(accounts)}?`,
        text: isSuspending
          ? rules.suspendText
          : "The agency stops its work on them. To start it again they have to be sent anew.",
        yes: isSuspending ? "Suspend" : "Cancel with the agency",
        no: "Go back",
        isCareful: true,
      });
      if (!isSure) return;
      const PatNums = accounts.map(({ PatNum }) => PatNum);
      const saved = await save({ Body: { PatNums, TransType: status, NewBillingType: type, Source: "ArManager" } });
      if (!saved.ok) {
        const text = isInDoubt(saved.error) ? rules.maybeSent(PatNums.length) : wordsFor(saved.error);
        // Nobody knows what the agency has: the list is read again, and nothing is sent twice from here.
        if (!isInDoubt(saved.error)) return setWrong(text);
        onDone({ told: { kind: "danger", lines: [text] }, stays: PatNums });
        return close();
      }
      const { sent, notSent, lines } = rules.outcomeOf(saved.data, PatNums);
      onDone({
        told:
          lines.length > 0
            ? { kind: "warning", lines }
            : { kind: "done", lines: [`${rules.countText(sent)} ${isSuspending ? "suspended" : "canceled"}.`] },
        stays: notSent,
      });
      close();
    } finally {
      isRunning.current = false;
    }
  };
  return (
    <Panel
      title={isOne && one ? `Update Agency: ${nameOf(one)}` : `Update Agency: ${rules.countText(accounts.length)}`}
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <Button kind="primary" busy={isSaving} onPress={() => void update()}>
          Update Agency
        </Button>
      }
    >
      <div className={styles.stack}>
        <Facts
          facts={[
            { name: "Balance", value: dollars(rules.totalOf(accounts) / 100) },
            ...(isOne && one
              ? [
                  { name: "Service", value: serviceText(one.ServiceType) },
                  {
                    name: "Last Transaction",
                    value: `${transText(one.LastTransType)} ${momentText(momentOf(one.LastTransDateTime))}`.trim(),
                  },
                  { name: "Last payment", value: shortDate(one.DateLastPay) },
                ]
              : []),
          ]}
        />
        <ChoiceField
          label="New Status"
          value={status}
          choices={[
            { value: "SS" as const, text: "Suspend" },
            { value: "CN" as const, text: "Cancel" },
          ]}
          onChange={setStatus}
        />
        <ChoiceField
          label="New Billing Type"
          hint="For accounts that the agency no longer manages"
          value={type}
          choices={billingTypes.others.map(({ num, name }) => ({ value: num, text: name }))}
          onChange={setType}
        />
        {!isOne && (
          <ul className={styles.lines}>
            {accounts.map((account) => (
              <li key={account.PatNum}>{`${nameOf(account)}: ${dollars(dueOf(account) / 100)}`}</li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
