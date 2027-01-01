// SPDX-License-Identifier: AGPL-3.0-or-later
// Who belongs to the family, and what each of them owes; or all families that belong together. Each is a link to that account.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Link } from "../../app/Link";
import { Card } from "../../ui/Card";
import { CheckField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Nothing } from "../../ui/States";
import styles from "./Account.module.css";
import type { Lists } from "./lists";
import { members, superFamily } from "./members";

type Answer = Schemas["AccountModule"];
const addressOf = (PatNum: number) => `/patients/${PatNum}/account`;

export const hasSuperFamily = ({ Family }: Answer, lists: Lists): boolean =>
  lists.isOn("ShowFeatureSuperfamilies") && Boolean(Family?.SuperFamily);

/** `isSuper`: the super family shows, which only some patients have. */
export function Patients({
  answer,
  lists,
  isSuper,
  onSuper,
}: {
  answer: Answer;
  lists: Lists;
  isSuper: boolean;
  onSuper: (isSuper: boolean) => void;
}) {
  return (
    <Card title={isSuper ? "SuperFamily" : "Patients"}>
      {isSuper ? <Families answer={answer} lists={lists} /> : <Members answer={answer} lists={lists} />}
      {hasSuperFamily(answer, lists) && <CheckField label="Show SuperFamily" checked={isSuper} onChange={onSuper} />}
    </Card>
  );
}

function Members({ answer, lists }: { answer: Answer; lists: Lists }) {
  const { PatNum, IsFamily } = answer;
  const rows = useMemo(() => members(answer, lists), [answer, lists]);
  return (
    <ul className={styles.people}>
      {rows.map((row) => (
        <li key={row.PatNum}>
          <Link
            to={row.PatNum ? addressOf(row.PatNum) : `${addressOf(PatNum)}?family=1`}
            aria-current={row.PatNum === (IsFamily ? 0 : PatNum) ? "true" : undefined}
            className={row.isBold ? styles.strong : undefined}
          >
            <span>
              {row.name}
              {row.specialty && <span className={styles.more}>{row.specialty}</span>}
            </span>
            <span>{row.balance}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Families({ answer, lists }: { answer: Answer; lists: Lists }) {
  const rows = useMemo(() => superFamily(answer, lists), [answer, lists]);
  if (rows.length === 0) return <Nothing>Nobody else belongs to this super family.</Nothing>;
  return (
    <ul className={styles.people}>
      {rows.map((row) => (
        <li key={row.PatNum}>
          <Link
            to={`${addressOf(row.PatNum)}?super=1`}
            aria-current={row.PatNum === answer.Family?.Guarantor ? "true" : undefined}
            className={row.isHead ? styles.strong : undefined}
          >
            <span>{row.name}</span>
            {row.isHead && <Mark>Head</Mark>}
          </Link>
          {row.others.length > 0 && <p className={styles.others}>{row.others.join("\n")}</p>}
        </li>
      ))}
    </ul>
  );
}
