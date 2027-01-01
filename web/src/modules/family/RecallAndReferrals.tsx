// SPDX-License-Identifier: AGPL-3.0-or-later
// The cards Recall and Referrals: short lines, and a button for all of it.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { elsewhere } from "../../app/otherProgram";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Mark } from "../../ui/Mark";
import { Nothing } from "../../ui/States";
import styles from "./Family.module.css";
import { customLabel, recallLines, referralLines } from "./lines";
import type { Lists } from "./lists";
import { RecallPanel } from "./recall/RecallPanel";
import { ReferralPanel } from "./referral/ReferralPanel";
import { Words } from "./Value";

interface Given {
  answer: Schemas["FamilyModule"];
  lists: Lists;
}

export function Recall({ answer, lists }: Given) {
  const today = useToday();
  const lines = useMemo(() => recallLines(answer, lists, today), [answer, lists, today]);
  const { open: openPanel, close } = useSidePanel();
  const { PatNum } = answer;
  const openRecall = () =>
    void openPanel(<RecallPanel PatNum={PatNum} onClose={close} />, { name: `recalls of ${PatNum}` });
  return (
    <Card
      title="Recall"
      icon="clock"
      actions={
        <Button onPress={openRecall} {...(lists.isFamilyElsewhere && { why: elsewhere })}>
          Open
        </Button>
      }
    >
      {lines.length === 0 ? (
        <Nothing>No recalls.</Nothing>
      ) : (
        <ul className={styles.lines}>
          {lines.map(({ RecallNum, type, every, due, isOverdue, scheduled, notes }) => (
            <li key={RecallNum}>
              <strong>{type}</strong>
              <span className={isOverdue ? styles.alert : ""}>{due}</span>
              <span className={styles.quiet}>{every}</span>
              <span className={styles.quiet}>{scheduled}</span>
              {notes && (
                <span className={styles.notes}>
                  <Words>{notes}</Words>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Referrals({ answer, lists }: Given) {
  const lines = useMemo(() => referralLines(answer, lists, customLabel(lists)), [answer, lists]);
  const { open, close } = useSidePanel();
  const { PatNum } = answer;
  const openReferrals = () =>
    void open(<ReferralPanel PatNum={PatNum} onClose={close} />, { name: `referrals of ${PatNum}` });
  return (
    <Card title="Referrals" icon="person" actions={<Button onPress={openReferrals}>Open</Button>}>
      {lines.length === 0 ? (
        <Nothing>No referrals.</Nothing>
      ) : (
        <ul className={styles.lines}>
          {lines.map(({ RefAttachNum, name, kind, status, about }) => (
            <li key={RefAttachNum}>
              <strong>{name}</strong>
              <span>{status && <Mark kind="accent">{status}</Mark>}</span>
              <span className={styles.quiet}>{kind}</span>
              {about && (
                <span className={styles.notes}>
                  <Words>{about}</Words>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
