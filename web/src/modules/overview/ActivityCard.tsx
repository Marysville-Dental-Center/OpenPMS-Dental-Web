// SPDX-License-Identifier: AGPL-3.0-or-later
// The card Recent activity.
import { useEffect, useRef, useState } from "react";
import { Link } from "../../app/Link";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { type Day, dayWords, timeText } from "../../ui/dates";
import type { IconName } from "../../ui/Icon";
import { ActivityRow, Rows } from "../../ui/Rows";
import { Segments } from "../../ui/Segments";
import { Nothing } from "../../ui/States";
import { type Filter, filters, type Happening, type Kind, shownOf } from "./activity";
import styles from "./Overview.module.css";
import type { Overview } from "./reading";
import { Missing, Said } from "./Said";
import { pageOf, useOpens } from "./useOpens";
import { joined } from "./words";

const icons: Readonly<Record<Kind, IconName>> = {
  Visit: "appointments",
  Treatment: "chart",
  Note: "edit",
  Call: "call",
  Text: "chat",
  Email: "mail",
  Letter: "letter",
  Form: "forms",
  Claim: "insurance",
  Payment: "account",
  Adjustment: "account",
  Statement: "print",
  PayPlan: "account",
};

/** So many lines at first, and so many more each time. */
const first = 8;
const next = 20;

export function ActivityCard({ card, PatNum, today }: { card: Overview["activity"]; PatNum: number; today: Day }) {
  const [filter, setFilter] = useState<Filter>("All");
  const [count, setCount] = useState(first);
  return (
    <Card
      title="Recent activity"
      icon="clock"
      actions={
        <Segments
          label="Which activity"
          value={filter}
          segments={filters.map((value) => ({ value, text: value }))}
          onChange={(value) => {
            setFilter(value);
            setCount(first);
          }}
        />
      }
    >
      <Said card={card}>
        {({ rows: all, gaps }) => {
          const { rows, more } = shownOf(all, filter, count);
          return (
            <>
              <Lines key={filter} rows={rows} today={today} />
              {/* Only when everything was read: what is missing says so itself. */}
              {rows.length === 0 && gaps.length === 0 && <Nothing>Nothing in the last 12 months.</Nothing>}
              {gaps.map((gap) => (
                <Missing key={gap.what} {...gap} />
              ))}
              {more > 0 ? (
                <div className={styles.buttons}>
                  <Button onPress={() => setCount(count + next)}>{`Show more (${more})`}</Button>
                </div>
              ) : (
                <p className={styles.small}>
                  {"Older than 12 months: "}
                  <Link to={pageOf("account", PatNum)}>Account</Link>
                  {" · "}
                  <Link to={pageOf("communication", PatNum)}>Communication</Link>
                  {" · "}
                  <Link to={pageOf("patient-appointments", PatNum)}>Appointments</Link>
                </p>
              )}
            </>
          );
        }}
      </Said>
    </Card>
  );
}

function Lines({ rows, today }: { rows: readonly Happening[]; today: Day }) {
  const open = useOpens();
  // "Show more" is gone when everything is there. Whoever pressed it goes on at the first new line that leads somewhere.
  const list = useRef<HTMLDivElement>(null);
  const before = useRef(rows.length);
  useEffect(() => {
    const from = before.current;
    before.current = rows.length;
    if (from === 0 || rows.length <= from || document.activeElement !== document.body) return;
    const added = [...(list.current?.querySelectorAll("li") ?? [])].slice(from);
    added
      .map((line) => line.querySelector("button"))
      .find(Boolean)
      ?.focus();
  }, [rows.length]);
  if (rows.length === 0) return null;
  return (
    <div ref={list}>
      <Rows label="Recent activity">
        {rows.map(({ key, kind, at, title, detail, who, opens }, index) => (
          <ActivityRow
            key={key}
            day={at.day === rows[index - 1]?.at.day ? "" : dayWords(at.day, today)}
            icon={icons[kind]}
            title={title}
            about={detail}
            aside={joined(at.minutes !== null && timeText(at.minutes), who)}
            onOpen={opens && (() => open(opens))}
          />
        ))}
      </Rows>
    </div>
  );
}
