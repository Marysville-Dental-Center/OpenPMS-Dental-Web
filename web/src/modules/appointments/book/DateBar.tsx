// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { addDays, addMonths, type Day, longDate, useToday } from "../../../ui/dates";
import { useKeys } from "../../../ui/keys";
import { MenuButton } from "../../../ui/Menu";
import type { BookLists } from "./answers";
import styles from "./DateBar.module.css";

type Move = readonly [words: string, short: string, to: (day: Day) => Day];
const back: readonly Move[] = [
  ["One month back", "‹M", (day) => addMonths(day, -1)],
  ["One week back", "‹W", (day) => addDays(day, -7)],
  ["One day back", "‹D", (day) => addDays(day, -1)],
];
const ahead: readonly Move[] = [
  ["One day ahead", "D›", (day) => addDays(day, 1)],
  ["One week ahead", "W›", (day) => addDays(day, 7)],
  ["One month ahead", "M›", (day) => addMonths(day, 1)],
  ...[3, 4, 6].map((count): Move => [`${count} months ahead`, `+${count}`, (day) => addMonths(day, count)]),
];

/** The day and the view, by mouse and by key. */
export function DateBar({
  day,
  onDay,
  views,
  view,
  hasNone,
  onView,
  isList,
  onList,
}: {
  day: Day;
  onDay: (day: Day) => void;
  views: BookLists["ApptViews"];
  /** 0 is the view "none"; `undefined` while it isn't known yet. */
  view: number | undefined;
  hasNone: boolean;
  onView: (view: number) => void;
  /** As a list, in words. */
  isList: boolean;
  onList: (isList: boolean) => void;
}) {
  const today = useToday();
  useKeys([
    { keys: "ArrowLeft", does: "One day back", run: () => onDay(addDays(day, -1)) },
    { keys: "ArrowRight", does: "One day ahead", run: () => onDay(addDays(day, 1)) },
    { keys: "T", does: "Today", run: () => onDay(today) },
    ...views.slice(0, 12).map((one, index) => ({
      keys: `F${index + 1}`,
      does: `View: ${one.Description}`,
      run: () => onView(one.ApptViewNum),
    })),
  ]);
  const buttons = (moves: readonly Move[]) =>
    moves.map(([words, short, to]) => (
      <button
        key={words}
        type="button"
        className={styles.move}
        title={words}
        aria-label={words}
        onClick={() => onDay(to(day))}
      >
        {short}
      </button>
    ));
  return (
    <div className={styles.bar}>
      <fieldset className={styles.moves} aria-label="Another day">
        {buttons(back)}
        <Button onPress={() => onDay(today)}>Today</Button>
        {buttons(ahead)}
      </fieldset>
      <DateField
        label="Day"
        labelHidden
        value={day}
        onChange={() => {}}
        onDone={(chosen) => chosen && chosen !== day && onDay(chosen)}
      />
      <h1 className={styles.day}>{longDate(day)}</h1>
      <MenuButton
        entries={[
          ...views.map((one, index) => ({
            text: one.Description,
            isChecked: one.ApptViewNum === view,
            ...(index < 12 && { keys: `F${index + 1}` }),
            onSelect: () => onView(one.ApptViewNum),
          })),
          ...(hasNone ? [{ text: "none", isChecked: view === 0, onSelect: () => onView(0) }] : []),
        ]}
      >
        {`View: ${views.find((one) => one.ApptViewNum === view)?.Description ?? (view === 0 ? "none" : "")}`}
      </MenuButton>
      <Button pressed={isList} onPress={() => onList(!isList)}>
        As a list
      </Button>
    </div>
  );
}
