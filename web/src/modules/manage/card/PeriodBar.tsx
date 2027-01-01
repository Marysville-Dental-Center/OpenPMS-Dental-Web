// SPDX-License-Identifier: AGPL-3.0-or-later
// The pay period with the way to the one before and the next, above a time card and above all of them.
import type { ReactNode } from "react";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import styles from "./Card.module.css";
import type { Period } from "./periods";

export function PeriodBar({
  period,
  periods,
  onPeriod,
  children,
}: {
  period: Period;
  /** In their order. */
  periods: readonly Period[];
  onPeriod: (period: Period) => void;
  children?: ReactNode;
}) {
  const index = periods.indexOf(period);
  const go = (by: 1 | -1) => {
    const next = periods[index + by];
    if (next) onPeriod(next);
  };
  return (
    <section className={styles.period} aria-label="Pay Period">
      <Button icon="left" iconOnly {...(index <= 0 && { why: "This is the first pay period." })} onPress={() => go(-1)}>
        Previous pay period
      </Button>
      <Button
        icon="right"
        iconOnly
        {...(index === periods.length - 1 && { why: "This is the last pay period." })}
        onPress={() => go(1)}
      >
        Next pay period
      </Button>
      <div className={styles.fact}>
        <span>Pay Period</span>
        <strong>{`${shortDate(period.DateStart)} - ${shortDate(period.DateStop)}`}</strong>
      </div>
      <div className={styles.fact}>
        <span>Paycheck Date</span>
        <strong>{shortDate(period.DatePaycheck) || "-"}</strong>
      </div>
      {children}
    </section>
  );
}
