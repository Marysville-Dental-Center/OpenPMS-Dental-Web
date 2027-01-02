// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands below a claim that is opened in the account: its procedures with their amounts, as the claim itself has them.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { showMoney } from "../../ui/money";
import { Failed, Loading, Locked, Nothing } from "../../ui/States";
import styles from "./Account.module.css";
import { claimActions } from "./actions";
import { claimRows, storedTotals, type Totals } from "./claims/claim-rows";
import { claimBlocks, usualPayment } from "./claims/claim-state";
import type { Lists } from "./lists";
import { ActionButton } from "./Part";

const amounts = [
  ["Fee", "fee"],
  ["Billed to Ins", "billed"],
  ["Deduct", "deduct"],
  ["Ins Est", "insEst"],
  ["Ins Pay", "insPay"],
  ["Write-off", "writeOff"],
  ["Pat Resp", "patient"],
] as const satisfies readonly (readonly [string, keyof Totals])[];

export function ClaimDetails({ ClaimNum, lists }: { ClaimNum: number; lists: Lists }) {
  const { missing } = useRights();
  const router = useRouter();
  const today = useToday();
  const blocked = missing("ClaimView");
  const isAllowed = !blocked.needs;
  const { data, error, refetch } = useApi("getClaimEdit", { Path: { ClaimNum } }, { isOn: isAllowed });
  const rows = useMemo(() => (data ? claimRows(data.data, lists) : []), [data, lists]);

  const end = useRef<HTMLSpanElement>(null);
  const isHere = data !== undefined;
  // The newest claims are at the foot of the list: what opens there would be below its edge.
  useEffect(() => {
    if (isHere) end.current?.scrollIntoView({ block: "nearest" });
  }, [isHere]);

  if (!isAllowed) return <Locked {...blocked} />;
  if (!data) {
    if (!error) return <Loading>Loading...</Loading>;
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title="The claim cannot be shown now." request={request} onRetry={() => void refetch()}>
        <p>{[title, text].filter(Boolean).join(". ")}</p>
      </Failed>
    );
  }
  const doing: Record<string, (() => void) | undefined> = {
    "open-claim": () => router.history.push(`/claims/${ClaimNum}`),
    "enter-payment": () => router.history.push(`/claims/${ClaimNum}?enter=payment`),
    "claim-attachments": () => router.history.push(`/claims/${ClaimNum}?enter=attachments`),
    "print-claim": () => router.history.push(`/claims/${ClaimNum}?enter=paper`),
  };
  const blocks = claimBlocks(data.data, lists, { missing }, { today });
  const off: Record<string, Blocked> = {
    "enter-payment": blocks[usualPayment(blocks)],
    "claim-attachments": blocks.save,
    "print-claim": missing("ClaimSend"),
  };
  const totals = storedTotals(data.data, rows);
  return (
    <div className={styles.claim}>
      {rows.length === 0 ? (
        <Nothing>No procedures on this claim.</Nothing>
      ) : (
        <table>
          <caption className="only-read">Procedures of this claim</caption>
          <thead>
            <tr>
              {["Code", "Tth", "Description"].map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
              {amounts.map(([head]) => (
                <th key={head} scope="col" className={styles.amount}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>{row.code}</td>
                <td>{row.tooth}</td>
                <td>{row.description}</td>
                {amounts.map(([head, name]) => (
                  <td key={head} className={styles.amount}>
                    {showMoney(row[name])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                Totals
              </th>
              {amounts.map(([head, name]) => (
                <td key={head} className={styles.amount}>
                  {showMoney(totals[name])}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      )}
      <div className={styles.actions}>
        {claimActions.map((one) => {
          const notNow = blockedText(off[one.id] ?? {});
          return <ActionButton key={one.id} action={{ ...one, ...(notNow && { notNow }) }} onPress={doing[one.id]} />;
        })}
      </div>
      <span ref={end} className={styles.end} />
    </div>
  );
}
