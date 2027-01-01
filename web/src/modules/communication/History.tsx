// SPDX-License-Identifier: AGPL-3.0-or-later
// A commlog as it was before each change, below the entry itself.
import { useState } from "react";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { dayWords, timeText, useToday } from "../../ui/dates";
import { Section } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./commlog.module.css";
import { modes, ways, type Zone } from "./draft";

const readers = ["FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule"] as const;

export function History({
  CommlogNum,
  zone,
  userName,
}: {
  CommlogNum: number;
  zone: Zone;
  userName: (number: number | null | undefined) => string;
}) {
  const [isOpen, setOpen] = useState(false);
  const { missingAny } = useRights();
  return (
    <div className={styles.part}>
      <div className={styles.buttons}>
        <Button
          icon="history"
          aria={{ "aria-expanded": isOpen }}
          {...missingAny(readers)}
          onPress={() => setOpen(!isOpen)}
        >
          History
        </Button>
      </div>
      {isOpen && <Versions CommlogNum={CommlogNum} zone={zone} userName={userName} />}
    </div>
  );
}

function Versions({ CommlogNum, zone, userName }: Parameters<typeof History>[0]) {
  const today = useToday();
  const { data, error, refetch } = useApi(
    "listCommlogHists",
    { Query: { CommlogNum } },
    { old: { types: ["commlog.*"] } },
  );
  if (error && !data) {
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={() => void refetch()}>
        <p>{text}</p>
      </Failed>
    );
  }
  if (!data) return <Loading />;
  const versions = [...(data.data.Items ?? [])].sort(
    (one, other) => (other.CommlogHistNum ?? 0) - (one.CommlogHistNum ?? 0),
  );
  if (versions.length === 0) return <Nothing>No earlier version is kept.</Nothing>;
  return (
    <Section title="Earlier versions">
      <ul className={styles.history}>
        {versions.map(({ CommlogHistNum, Note, UserNum, Mode_, SentOrReceived, Signature, DateTEntry }) => {
          const until = DateTEntry ? zone(DateTEntry) : null;
          const about = [
            userName(UserNum),
            Mode_ !== "None" && modes.find(({ value }) => value === Mode_)?.text,
            SentOrReceived !== "Neither" && ways.find(({ value }) => value === SentOrReceived)?.text,
            Signature && "Signed",
          ];
          return (
            <li key={CommlogHistNum}>
              <span className={styles.old}>{Note || "No note"}</span>
              <span className={styles.quiet}>
                {until &&
                  `Until ${dayWords(until.day, today).replace(/^[TY](?=(oday|esterday))/, (first) => first.toLowerCase())}, ${timeText(until.minutes)}`}
              </span>
              <span className={styles.quiet}>{about.filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
