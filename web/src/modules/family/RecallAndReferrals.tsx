// SPDX-License-Identifier: AGPL-3.0-or-later
// The cards Recall and Referrals: short lines, and a button for all of it.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Mark } from "../../ui/Mark";
import { Nothing } from "../../ui/States";
import styles from "./Family.module.css";
import { later } from "./later";
import { recallLines, referralLines } from "./lines";
import type { Lists } from "./lists";
import { Words } from "./Value";

interface Given {
  answer: Schemas["FamilyModule"];
  lists: Lists;
}
const open = <Button {...later}>Open</Button>;

export function Recall({ answer, lists }: Given) {
  const today = useToday();
  const lines = useMemo(() => recallLines(answer, lists, today), [answer, lists, today]);
  return (
    <Card title="Recall" icon="clock" actions={open}>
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
  const lines = useMemo(() => {
    const field = lists.fields("PatientInformation").find((one) => one.InternalName === "Referrals");
    return referralLines(answer, lists, field?.Description);
  }, [answer, lists]);
  return (
    <Card title="Referrals" icon="person" actions={open}>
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
