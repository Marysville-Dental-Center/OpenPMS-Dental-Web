// SPDX-License-Identifier: AGPL-3.0-or-later
// The period of a report: its name with the arrows beside it, and the two days, typed or picked.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { type Day, useToday } from "../../ui/dates";
import { MenuButton } from "../../ui/Menu";
import { ifRead } from "../../ui/wrong";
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

const none = { from: null, to: null };
const same = (one: Range | null, other: Range | null) => one?.from === other?.from && one?.to === other?.to;

export function PeriodRow({
  range,
  onChange,
}: {
  /** `null`: all dates, for a report that can go without. */
  range: Range | null;
  onChange: (range: Range) => void;
}) {
  const today = useToday();
  const name = range ? periodName(range, today) : "All dates";
  const why = range ? undefined : "Choose a period first.";
  // What is typed stays here until both days stand and are in order. Another range from outside takes its place.
  const [typing, setTyping] = useState<{ of: Range | null; typed: Typed }>({ of: range, typed: range ?? none });
  const typed: Typed = same(typing.of, range) ? typing.typed : (range ?? none);
  const type = (change: Partial<Typed>) => setTyping({ of: range, typed: { ...typed, fault: undefined, ...change } });
  const finish = (change: Partial<Typed>) => {
    const { from, to } = { ...typed, ...change };
    const fault = faultIn({ from, to });
    if (fault || !from || !to) type({ ...change, fault });
    else if (!same(range, { from, to })) onChange({ from, to });
  };
  return (
    <div className={styles.row}>
      <Button icon="left" iconOnly why={why} onPress={() => range && onChange(step(range, -1))}>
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
      <Button icon="right" iconOnly why={why} onPress={() => range && onChange(step(range, 1))}>
        Later
      </Button>
      <div className={styles.day}>
        <DateField
          label="From"
          value={typed.from}
          onChange={ifRead((from) => type({ from }))}
          onDone={(from) => finish({ from })}
          fault={typed.fault?.from}
        />
      </div>
      <div className={styles.day}>
        <DateField
          label="To"
          value={typed.to}
          onChange={ifRead((to) => type({ to }))}
          onDone={(to) => finish({ to })}
          fault={typed.fault?.to}
        />
      </div>
    </div>
  );
}
