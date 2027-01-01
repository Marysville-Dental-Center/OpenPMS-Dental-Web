// SPDX-License-Identifier: AGPL-3.0-or-later
// All that decides what shows, at once: the tab Show as staff know it. The same as the views, the dates and the boxes above the list.
import { useState } from "react";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import { CheckField, Fields } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { type Dates, dateChoices, datesOf, everything, none, ticked } from "./filters";
import { useKept } from "./kept";
import { type Live, useNow } from "./live";
import { boxGroups, limitsOf, showingOf, showsAutomatic } from "./showing";

export function ShowPanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const [kept, keep] = useKept();
  const today = useToday();
  const { User } = useSession().session;
  const { save } = useSave("setUserOdPrefs");
  const tell = useTell();
  /** For this user on every computer, as in the Windows app. */
  const setAutomatic = async (is: boolean) => {
    keep({ isAutomatic: is });
    const Items = [{ FkeyType: "ShowAutomatedCommlog" as const, ValueString: is ? "1" : "0" }];
    const saved = await save({ Body: { Items } });
    if (!saved.ok) tell({ kind: "danger", text: `Your choice could not be kept. ${troubleOf(saved.error).title}.` });
  };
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
      <Section title="View">
        <div className={styles.boxes}>
          <CheckField
            label="Is TP View"
            checked={hasPlans}
            onChange={(is) => keep({ isTpView: is, ...(!is && { showsPlans: false }) })}
          />
          <CheckField
            label="Show Auto Commlogs"
            checked={kept.isAutomatic ?? showsAutomatic(lists, User.UserNum)}
            onChange={(is) => void setAutomatic(is)}
          />
        </div>
      </Section>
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
