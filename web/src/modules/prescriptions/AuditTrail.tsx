// SPDX-License-Identifier: AGPL-3.0-or-later
// Audit Trail for Rx. It takes the place of the fields, which stay as they are.
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { shortDate, timeText } from "../../ui/dates";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Prescriptions.module.css";

export function AuditTrail({
  PatNum,
  RxNum,
  onBack,
  onClose,
}: {
  PatNum: number;
  RxNum: number;
  onBack: () => void;
  onClose: () => void;
}) {
  const inPractice = useInPractice();
  const answer = useApi(
    "getRecordAuditTrail",
    { Query: { Kind: "Prescription", PatNum, Key: RxNum } },
    { old: { types: ["rxpat.*"], PatNum } },
  );
  const lines = answer.data?.data.Items;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const when = (time: string | null) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  return (
    <Panel title="Audit Trail for Rx" buttons={<Button onPress={onBack}>Back</Button>} onClose={onClose}>
      {lines?.length === 0 && <Nothing>There is no entry yet.</Nothing>}
      {lines && lines.length > 0 && (
        <ul className={styles.trail} aria-label="Audit Trail">
          {lines.map((line) => (
            <li key={line.SecurityLogNum}>
              <span>{[when(line.LogDateTime), line.UserName, line.CompName].filter(Boolean).join(" · ")}</span>
              <p>{line.LogText}</p>
            </li>
          ))}
        </ul>
      )}
      {!lines &&
        (trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading>Reading the audit trail</Loading>
        ))}
    </Panel>
  );
}
