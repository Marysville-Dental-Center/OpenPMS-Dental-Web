// SPDX-License-Identifier: AGPL-3.0-or-later
// Clear Week, for any time: hours and notes of whoever is ticked go, holidays and blockouts stay (FormSchedule.butClearWeek_Click).
import { useMemo, useState } from "react";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { addDays, type Day } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { ifRead } from "../../ui/wrong";
import { troubleText, useReread } from "./after";
import { Trouble } from "./DayPanel";
import { type View, views, weekAt } from "./days";
import { effectOfClear, type Scope } from "./effect";
import type { People } from "./people";
import styles from "./Schedules.module.css";
import { counted, ScopeFields, scopeBody } from "./ScopeFields";
import { useRows } from "./useRows";

/** What the server gives in one answer, so that the number is a whole one. */
const most = 1_100;
const nothing = "There is nothing to clear in these days.";

/** What stands before the button, and once more in the question. */
export const clearTexts = ({ removed, days, holidays }: ReturnType<typeof effectOfClear>): readonly string[] => [
  removed > 0 ? `${counted(removed, "entry", "entries")} on ${counted(days, "day")} will be deleted.` : nothing,
  ...(holidays > 0 ? [`${counted(holidays, "holiday")} will stay.`] : []),
];

export function ClearPanel({
  people,
  view: firstView,
  day,
  scope: firstScope,
  onClose,
}: {
  people: People;
  view: View;
  day: Day;
  scope: Scope;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>(firstView);
  const [scope, setScope] = useState(firstScope);
  const [{ from, to }, setDays] = useState<{ from: Day | null; to: Day | null }>(() => weekAt(day, firstView));
  const [trouble, setTrouble] = useState("");
  const { save, isSaving } = useSave("clearSchedules");
  const reread = useReread();
  const ask = useAsk();
  const tell = useTell();
  const fault =
    !from || !to
      ? "Enter both dates first."
      : from > to
        ? "The first day is after the last one."
        : addDays(from, most) <= to
          ? `At most ${most.toLocaleString("en-US")} days at once.`
          : scope.ProvNums.length + scope.EmployeeNums.length === 0 && !scope.withPractice && !scope.withClinic
            ? "Nobody and no notes are chosen."
            : undefined;
  const ranges = useMemo(() => (fault || !from || !to ? [] : [{ from, to }]), [fault, from, to]);
  const reading = useRows(ranges, scope, !fault);
  const effect = reading.rows && effectOfClear(reading.rows, view, scope);
  const texts = effect ? clearTexts(effect) : [];
  const clear = async () => {
    if (!from || !to || !effect) return;
    setTrouble("");
    const isSure = await ask({
      title: "Clear schedules?",
      text: texts.join(" "),
      yes: `Delete ${counted(effect.removed, "entry", "entries")}`,
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await save({ Body: { DateStart: from, DateEnd: to, View: view, ...scopeBody(scope) } });
    reread();
    if (!saved.ok) return setTrouble(troubleText(saved.error));
    tell({ kind: "done", text: `${counted(saved.data.Count, "entry", "entries")} deleted.` });
    onClose();
  };
  return (
    <Panel
      title="Clear hours"
      about="Hours and notes of a week, or of any time. Blockouts stay."
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            kind="danger"
            busy={isSaving}
            why={
              (fault && "Something is missing: it stands above.") ??
              (!effect ? "Wait for the number." : effect.removed === 0 ? nothing : undefined)
            }
            onPress={() => void clear()}
          >
            Clear
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        <div className={styles.filters}>
          <DateField label="From" value={from} onChange={ifRead((next) => setDays({ from: next, to }))} />
          <DateField label="To" value={to} onChange={ifRead((next) => setDays({ from, to: next }))} />
          <ChoiceField label="Days" value={view} choices={views} onChange={setView} />
        </div>
        <div className={styles.filters}>
          <ScopeFields scope={scope} people={people} onChange={(change) => setScope({ ...scope, ...change })} />
        </div>
        {fault ? (
          <p className={styles.quiet}>{fault}</p>
        ) : reading.error && !reading.rows ? (
          <Trouble error={reading.error} onRetry={reading.refetch} />
        ) : effect ? (
          <Bar kind={effect.removed > 0 ? "warning" : "info"}>{texts.join(" ")}</Bar>
        ) : (
          <Loading>Counting what goes</Loading>
        )}
      </div>
    </Panel>
  );
}
