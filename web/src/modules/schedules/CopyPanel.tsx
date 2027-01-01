// SPDX-License-Identifier: AGPL-3.0-or-later
// Copying a day or a week to other ones, once or again and again (Copy Day, Copy Week, Paste and Repeat of FormSchedule). Before it is done the
// numbers say what comes, what goes, and who only loses.
import { useMemo, useState } from "react";
import { useTell } from "../../app/notice";
import { isCancelled, useSaveAsking } from "../../app/questions";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { addDays, type Day, shortDate } from "../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Segments } from "../../ui/Segments";
import { Loading } from "../../ui/States";
import { ifRead } from "../../ui/wrong";
import { troubleText, useReread } from "./after";
import { Trouble } from "./DayPanel";
import { isIn, mostTimes, targetsOf, type Unit, type View, views, weekAt } from "./days";
import { type Effect, effectOfCopy, type Scope } from "./effect";
import type { People } from "./people";
import styles from "./Schedules.module.css";
import { counted, ScopeFields, scopeBody } from "./ScopeFields";
import { useRows } from "./useRows";

const units = [
  { value: "day" as const, text: "One day" },
  { value: "week" as const, text: "One week" },
];
const nameOf = (people: People, whose: string): string => {
  const num = Number(whose.slice(1));
  return (whose.startsWith("p") ? people.names.provider(num) : people.names.employee(num)).name;
};

/** What stands before the button, and once more in the question. */
export function effectTexts(effect: Effect, isReplacing: boolean, people: People): readonly string[] {
  const { made, removed, kept, holidays, ignored, losing, idle } = effect;
  const isNothing = made === 0 && removed === 0;
  return [
    isNothing
      ? "There is nothing to copy, and nothing that would be replaced."
      : made === 0
        ? "Nothing will be added."
        : `${counted(made, "entry", "entries")} on ${counted(effect.days, "day")} will be added.`,
    isReplacing && removed > 0 && `${counted(removed, "entry", "entries")} already there will be deleted first.`,
    !isNothing &&
      !isReplacing &&
      kept > 0 &&
      `${counted(kept, "entry", "entries")} already there will stay beside the new ones.`,
    losing.size > 0 &&
      `Nothing will be copied for these, but their entries will be deleted: ${[...losing].map(([whose, count]) => `${nameOf(people, whose)} (${count})`).join(", ")}.`,
    isReplacing &&
      idle > 0 &&
      `${counted(idle, "person chosen has", "people chosen have")} no hours in what is copied, and none there that would be deleted.`,
    holidays > 0 && `${counted(holidays, "holiday")} will stay.${isNothing ? " Holidays are changed by hand." : ""}`,
    !isNothing &&
      ignored > 0 &&
      `${counted(ignored, "day is a holiday", "days are holidays")} and will get hours all the same, because the notes aren't copied.`,
  ].filter((text) => text !== false);
}

/** What the question asks: what is copied, to where, and how often. */
export const copyTitle = (own: { from: Day; to: Day }, first: Day, times: number): string => {
  const what = own.from === own.to ? shortDate(own.from) : `${shortDate(own.from)} - ${shortDate(own.to)}`;
  return `Copy the schedule of ${what} to ${times > 1 ? `the days from ${shortDate(first)}, ${times} times` : shortDate(first)}?`;
};

export function CopyPanel({
  people,
  view: firstView,
  day,
  scope: firstScope,
  onDone,
  onClose,
}: {
  people: People;
  view: View;
  /** The day that is open or today: it is proposed as what is copied. */
  day: Day;
  scope: Scope;
  /** The first day that got something. */
  onDone: (day: Day) => void;
  onClose: () => void;
}) {
  const [unit, setUnit] = useState<Unit>("week");
  const [view, setView] = useState<View>(firstView);
  const [scope, setScope] = useState(firstScope);
  const [source, setSource] = useState<Day | null>(day);
  const [target, setTarget] = useState<Day | null>(addDays(day, 7));
  const [times, setTimes] = useState("1");
  const [isReplacing, setReplacing] = useState(true);
  const [warns, setWarns] = useState(true);
  const [trouble, setTrouble] = useState("");
  const { save, isSaving } = useSave("copySchedules");
  const saveAsking = useSaveAsking();
  const reread = useReread();
  const ask = useAsk();
  const tell = useTell();

  const count = /^\d+$/.test(times.trim()) ? Number(times) : 0;
  const isNobody = scope.ProvNums.length + scope.EmployeeNums.length === 0;
  const from = source ? weekAt(source, view) : null;
  const to = target ? weekAt(target, view) : null;
  const fault =
    !source || !target
      ? "Enter both dates first."
      : isNobody
        ? "No providers or employees have been selected."
        : count < 1
          ? "Please enter a repeat number greater than 0."
          : count > mostTimes[unit]
            ? `Repeat is at most ${mostTimes[unit].toLocaleString("en-US")} ${unit}s.`
            : unit === "day" && !isIn(view, target)
              ? "The day to copy to isn't among the days that are shown. Choose another view or day."
              : (unit === "day" ? source === target : from?.from === to?.from) && count === 1
                ? "Not allowed to paste back onto the same date."
                : undefined;
  const pairs = useMemo(
    () => (fault || !source || !target ? [] : targetsOf(unit, source, target, count, view)),
    [fault, unit, source, target, count, view],
  );
  const ranges = useMemo(() => {
    const [first] = pairs;
    const last = pairs.at(-1);
    if (!first || !last || !source) return [];
    const own = unit === "day" ? { from: source, to: source } : weekAt(source, view);
    return [own, { from: first.to, to: last.to }];
  }, [pairs, source, unit, view]);
  const reading = useRows(ranges, scope, !fault);
  const effect = useMemo(
    () => (reading.rows && pairs.length > 0 ? effectOfCopy(pairs, reading.rows, scope, isReplacing) : undefined),
    [reading.rows, pairs, scope, isReplacing],
  );
  const texts = effect ? effectTexts(effect, isReplacing, people) : [];
  const isNothing = effect !== undefined && effect.made === 0 && effect.removed === 0;

  const copy = async () => {
    if (!effect || !source || !target || !from || !to) return;
    setTrouble("");
    const own = unit === "day" ? { from: source, to: source } : from;
    const first = unit === "day" ? target : to.from;
    const isSure = await ask({
      title: copyTitle(own, first, count),
      text: (
        <span className={styles.stack}>
          {texts.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </span>
      ),
      yes: isReplacing && effect.removed > 0 ? "Replace" : "Copy",
      isDanger: isReplacing && effect.removed > 0,
    });
    if (!isSure) return;
    // What the question above has said with its numbers isn't asked a second time. Anything else the server still asks.
    const said = isReplacing ? { ScheduleReplace: "Yes", ScheduleReplaceMissing: "Yes" } : {};
    const { saved } = await saveAsking<"copySchedules">((Answers) =>
      save({
        Body: {
          DateStart: own.from,
          DateEnd: own.to,
          DateTo: first,
          ...(count > 1 && { Repeat: count }),
          View: view,
          ...scopeBody(scope),
          ReplaceExisting: isReplacing,
          WarnOverlap: warns,
          Answers: { ...said, ...Answers },
        },
      }),
    );
    reread();
    if (!saved.ok) {
      if (!isCancelled(saved.error)) setTrouble(troubleText(saved.error));
      return;
    }
    const { Count, CountDeleted = 0, CountHolidays = 0 } = saved.data;
    tell({
      kind: "done",
      text: [
        `${counted(Count, "entry", "entries")} added${CountDeleted > 0 ? `, ${counted(CountDeleted, "entry", "entries")} deleted first` : ""}.`,
        CountHolidays > 0 && `${counted(CountHolidays, "holiday")} stayed. Holidays are changed by hand.`,
      ]
        .filter(Boolean)
        .join(" "),
    });
    onDone(first);
  };
  return (
    <Panel
      title="Copy hours"
      about="Hours and notes of a day or a week, to another one or to many."
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            why={
              (fault && "Something is missing: it stands above.") ??
              (!effect ? "Wait for the numbers." : isNothing ? "There is nothing to copy." : undefined)
            }
            onPress={() => void copy()}
          >
            {effect && effect.days > 0 ? `Copy to ${counted(effect.days, "day")}` : "Copy"}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        <Segments label="What is copied" value={unit} segments={units} onChange={setUnit} />
        <div className={styles.filters}>
          <DateField
            label="Copy"
            hint={unit === "week" && from ? `The week of ${shortDate(from.from)}` : undefined}
            value={source}
            onChange={ifRead(setSource)}
          />
          <DateField
            label="To"
            hint={unit === "week" && to ? `The week of ${shortDate(to.from)}` : undefined}
            value={target}
            onChange={ifRead(setTarget)}
          />
          <TextField
            label="Repeat"
            hint={unit === "day" ? "So many days" : "So many weeks"}
            letters={5}
            inputMode="numeric"
            value={times}
            onChange={setTimes}
          />
          <ChoiceField label="Days" value={view} choices={views} onChange={setView} />
        </div>
        <div className={styles.filters}>
          <ScopeFields scope={scope} people={people} onChange={(change) => setScope({ ...scope, ...change })} />
        </div>
        <CheckField label="Replace Existing" checked={isReplacing} onChange={setReplacing} />
        <CheckField label="Warn on Provider Overlap" checked={warns} onChange={setWarns} />
        {fault ? (
          <p className={styles.quiet}>{fault}</p>
        ) : reading.error && !reading.rows ? (
          <Trouble error={reading.error} onRetry={reading.refetch} />
        ) : !effect ? (
          <Loading>Counting what changes</Loading>
        ) : (
          <Bar kind={effect.removed > 0 || effect.ignored > 0 ? "warning" : "info"}>{texts.join(" ")}</Bar>
        )}
      </div>
    </Panel>
  );
}
