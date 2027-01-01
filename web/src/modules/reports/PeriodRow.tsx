// SPDX-License-Identifier: AGPL-3.0-or-later
// The period of a report: its name with the arrows beside it, and the two days, typed or picked.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { type Day, useToday } from "../../ui/dates";
import { MenuButton } from "../../ui/Menu";
import styles from "./PeriodRow.module.css";
import { periodName, periods, type Range, step } from "./period";

interface Typed {
  from: Day | null;
  to: Day | null;
  /** What is wrong, once somebody has left the field. */
  fault?: { from?: string; to?: string } | undefined;
}

function faultIn({ from, to }: Typed): Typed["fault"] {
  if (!from) return { from: "Enter a date." };
  if (!to) return { to: "Enter a date." };
  return from > to ? { to: "This day is before the first one." } : undefined;
}

export function PeriodRow({ range, onChange }: { range: Range; onChange: (range: Range) => void }) {
  const today = useToday();
  const name = periodName(range, today);
  // What is typed stays here until both days stand and are in order. Another range from outside takes its place.
  const [typing, setTyping] = useState<{ of: Range; typed: Typed }>({ of: range, typed: range });
  const typed: Typed = typing.of.from === range.from && typing.of.to === range.to ? typing.typed : range;
  const type = (change: Partial<Typed>) => setTyping({ of: range, typed: { ...typed, fault: undefined, ...change } });
  const finish = (change: Partial<Typed>) => {
    const { from, to } = { ...typed, ...change };
    const fault = faultIn({ from, to });
    if (fault || !from || !to) type({ ...change, fault });
    else if (from !== range.from || to !== range.to) onChange({ from, to });
  };
  return (
    <div className={styles.row}>
      <Button icon="left" iconOnly onPress={() => onChange(step(range, -1))}>
        Earlier
      </Button>
      <MenuButton
        entries={periods.map((one) => ({
          text: one.name,
          isChecked: one.name === name,
          onSelect: () => onChange(one.range(today)),
        }))}
      >
        {name}
      </MenuButton>
      <Button icon="right" iconOnly onPress={() => onChange(step(range, 1))}>
        Later
      </Button>
      <div className={styles.day}>
        <DateField
          label="From"
          value={typed.from}
          onChange={(from) => type({ from })}
          onDone={(from) => finish({ from })}
          fault={typed.fault?.from}
        />
      </div>
      <div className={styles.day}>
        <DateField
          label="To"
          value={typed.to}
          onChange={(to) => type({ to })}
          onDone={(to) => finish({ to })}
          fault={typed.fault?.to}
        />
      </div>
    </div>
  );
}
