// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's chart letters, the newest first. Each leads to its Properties.
import { useState } from "react";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { shortDate } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import { Status } from "../../ui/Mark";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Letters.module.css";
import { wordsFor } from "./words";

export const states = {
  Current: { text: "Current", kind: "good" },
  Superseded: { text: "Old version", kind: "plain" },
  Deleted: { text: "Deleted", kind: "attention" },
} as const;

export function ChartPart({ PatNum, onOpen }: { PatNum: number; onOpen: (DocNum: number) => void }) {
  const inPractice = useInPractice();
  const [History, setHistory] = useState(false);
  const answer = useApi(
    "listChartLetters",
    { Query: { PatNum, History } },
    { keepsLast: true, old: { types: ["document.*"], PatNum } },
  );
  const letters = answer.data?.data.Items;
  if (!letters)
    return answer.error ? (
      <Failed title={wordsFor(answer.error)} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading>Reading the chart letters</Loading>
    );
  return (
    <div className={styles.part}>
      <CheckField label="Old versions and deleted ones too" checked={History} onChange={setHistory} />
      {letters.length === 0 && (
        <Nothing>This patient has no chart letters. Letter Merge makes one with Chart Letter.</Nothing>
      )}
      <ul className={styles.choices} aria-label="Chart letters">
        {letters.toReversed().map((one) => (
          <li key={one.DocNum}>
            <button type="button" onClick={() => onOpen(one.DocNum)}>
              <span>{one.Description || "Chart letter"}</span>
              <span className={styles.about}>
                {shortDate(inPractice(one.DateCreated).day)}
                {one.IsSigned && " · signed"}
                {one.Status !== "Current" && (
                  <>
                    {" "}
                    <Status kind={states[one.Status].kind}>{states[one.Status].text}</Status>
                  </>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
