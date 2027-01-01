// SPDX-License-Identifier: AGPL-3.0-or-later
// Every time that this coverage and this plan were verified: when, by whom, and the status and note of that time.
import { useApi } from "../../app/data";
import { NotRead } from "../../app/NotRead";
import { shortDate } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { dueOf, type Named, patientOf, type Row, userName } from "./rows";
import styles from "./Verification.module.css";

export function HistoryPanel({ row, lists, onClose }: { row: Row; lists: Named; onClose: () => void }) {
  const { eligibility, benefits } = dueOf(row);
  return (
    <Panel title="History" about={patientOf(row)} onClose={onClose}>
      {eligibility && <One title="Patient eligibility" number={eligibility.InsVerifyNum ?? 0} lists={lists} />}
      {benefits && <One title="Insurance benefits" number={benefits.InsVerifyNum ?? 0} lists={lists} />}
    </Panel>
  );
}

function One({ title, number, lists }: { title: string; number: number; lists: Named }) {
  const { data, error, refetch } = useApi(
    "listInsVerifyHists",
    { Query: { InsVerifyNum: number, Limit: 50 } },
    { old: { types: ["insverify.*"] } },
  );
  const rows = data?.data.Items;
  return (
    <Section title={title}>
      {!rows ? (
        error ? (
          <NotRead error={error} onRetry={() => void refetch()} />
        ) : (
          <Loading />
        )
      ) : rows.length === 0 ? (
        <p className={styles.quiet}>Never verified.</p>
      ) : (
        <ul className={styles.lines}>
          {rows.map((one) => {
            const status = lists.Defs.find(({ DefNum }) => DefNum === one.DefNum)?.ItemName;
            const assigned = userName(lists.Userods, one.UserNum);
            return (
              <li key={one.InsVerifyHistNum}>
                <strong>{shortDate(one.DateLastVerified)}</strong>{" "}
                {[
                  userName(lists.Userods, one.VerifyUserNum) && `by ${userName(lists.Userods, one.VerifyUserNum)}`,
                  assigned && `assigned to ${assigned}`,
                  status,
                ]
                  .filter(Boolean)
                  .join(", ")}
                {one.Note && <p className={styles.note}>{one.Note}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {data?.data.Next && <p className={styles.quiet}>The last 50 are shown.</p>}
    </Section>
  );
}
