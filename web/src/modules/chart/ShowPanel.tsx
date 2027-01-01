// SPDX-License-Identifier: AGPL-3.0-or-later
// All that decides what shows, at once: the tab Show as staff know it. The same as the views, the dates and the boxes above the list.
import { useState } from "react";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import { CheckField, Fields } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { type Dates, dateChoices, datesOf, everything, none, ticked } from "./filters";
import { useKept } from "./kept";
import { type Live, useNow } from "./live";
import { boxGroups, limitsOf, showingOf } from "./showing";

export function ShowPanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const [kept, keep] = useKept();
  const today = useToday();
  const { boxes, dates, hasPlans } = showingOf(lists, kept, today);
  const limits = limitsOf(lists, kept.showsPlans && hasPlans);
  return (
    <Panel title="What shows" onClose={close}>
      {boxGroups(boxes, limits).map((group) => (
        <Section key={group.title} title={group.title}>
          <div className={styles.boxes}>
            {group.boxes.map(({ box, name, isOn, why }) => (
              <CheckField
                key={box}
                label={name}
                checked={isOn}
                readOnly={why !== undefined}
                onChange={(is) => keep({ boxes: ticked(boxes, box, is) })}
              />
            ))}
          </div>
        </Section>
      ))}
      {!limits.isPlain && (
        <div className={styles.row}>
          <Button onPress={() => keep({ boxes: { ...everything(boxes.audit) } })}>All</Button>
          <Button onPress={() => keep({ boxes: none(boxes) })}>None</Button>
        </div>
      )}
      <Section title="Dates">
        <DateLimits dates={dates} onDates={(next) => keep({ dates: next })} />
        <div className={styles.row}>
          {dateChoices.map(([choice, name]) => (
            <Button key={choice} kind="subtle" onPress={() => keep({ dates: datesOf(choice, today) })}>
              {name}
            </Button>
          ))}
        </div>
      </Section>
    </Panel>
  );
}

function DateLimits({ dates, onDates }: { dates: Dates; onDates: (dates: Dates) => void }) {
  const [typed, setTyped] = useState(dates);
  const [given, setGiven] = useState(dates);
  const [faults, setFaults] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  if (dates.from !== given.from || dates.to !== given.to) {
    setGiven(dates);
    setTyped(dates);
  }
  const one = (end: "from" | "to", label: string) => (
    <DateField
      label={label}
      value={typed[end]}
      fault={faults[end]}
      onChange={(value, fault) => {
        setTyped({ ...typed, [end]: value });
        setFaults({ ...faults, [end]: fault });
      }}
      onDone={(value) => value !== dates[end] && onDates({ ...dates, [end]: value })}
    />
  );
  return (
    <Fields>
      {one("from", "From")}
      {one("to", "To")}
    </Fields>
  );
}
