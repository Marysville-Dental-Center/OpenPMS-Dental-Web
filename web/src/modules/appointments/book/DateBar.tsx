// SPDX-License-Identifier: AGPL-3.0-or-later
// The title row of the book: which day, how it is shown, and by which of the practice's views.
import { type ReactNode, useRef, useState } from "react";
import { Button } from "../../../ui/Button";
import { Calendar } from "../../../ui/Calendar";
import { addDays, addMonths, type Day, longDate, useToday } from "../../../ui/dates";
import { Icon } from "../../../ui/Icon";
import { useKeys } from "../../../ui/keys";
import { MenuButton } from "../../../ui/Menu";
import { usePopover } from "../../../ui/popover";
import popover from "../../../ui/popover.module.css";
import { Segments } from "../../../ui/Segments";
import type { BookLists } from "./answers";
import styles from "./DateBar.module.css";

type Move = readonly [words: string, to: (day: Day) => Day];
/** Beside the day back and ahead: what the buttons at the top of the Windows app do. */
const far: readonly (readonly [name: string, moves: readonly Move[]])[] = [
  [
    "Back",
    [
      ["1 month", (day) => addMonths(day, -1)],
      ["1 week", (day) => addDays(day, -7)],
    ],
  ],
  [
    "Ahead",
    [
      ["1 week", (day) => addDays(day, 7)],
      ["1 month", (day) => addMonths(day, 1)],
      ...[3, 4, 6].map((count): Move => [`${count} months`, (day) => addMonths(day, count)]),
    ],
  ],
];

/** Thursday, December 31, and the year where it isn't this one. */
const titleOf = (day: Day, today: Day) =>
  day.slice(0, 4) === today.slice(0, 4) ? longDate(day).replace(/, \d{4}$/, "") : longDate(day);

export type Shape = "day" | "list";
const shapes = [
  { value: "day", text: "Day" },
  { value: "list", text: "List" },
] as const;

/** The day and the view, by mouse and by key. */
export function DateBar({
  day,
  onDay,
  views,
  view,
  hasNone,
  onView,
  shape,
  onShape,
  children,
}: {
  day: Day;
  onDay: (day: Day) => void;
  views: BookLists["ApptViews"];
  /** 0 is the view "none"; `undefined` while it isn't known yet. */
  view: number | undefined;
  hasNone: boolean;
  onView: (view: number) => void;
  /** As the drawing, or as a list in words. */
  shape: Shape;
  onShape: (shape: Shape) => void;
  /** At the right end. */
  children?: ReactNode;
}) {
  const today = useToday();
  const [isOpen, setOpen] = useState(false);
  const title = useRef<HTMLButtonElement>(null);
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
  const name = views.find((one) => one.ApptViewNum === view)?.Description ?? (view === 0 ? "none" : "");
  return (
    <header className={styles.bar}>
      <h1>
        <button
          ref={title}
          type="button"
          className={styles.title}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          title="Another day"
          onClick={() => setOpen(!isOpen)}
        >
          {titleOf(day, today)}
          <Icon name="down" />
        </button>
      </h1>
      {isOpen && (
        <Days
          at={title}
          day={day}
          onDay={(next) => {
            setOpen(false);
            title.current?.focus();
            onDay(next);
          }}
          onLeave={() => setOpen(false)}
          onClose={() => {
            setOpen(false);
            title.current?.focus();
          }}
        />
      )}
      <fieldset className={styles.moves} aria-label="Another day">
        <Button icon="left" iconOnly onPress={() => onDay(addDays(day, -1))}>
          One day back
        </Button>
        <Button onPress={() => onDay(today)}>Today</Button>
        <Button icon="right" iconOnly onPress={() => onDay(addDays(day, 1))}>
          One day ahead
        </Button>
      </fieldset>
      <Segments label="Show as" value={shape} segments={shapes} onChange={onShape} />
      <div className={styles.end}>
        <MenuButton
          label={`View: ${name}`}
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
          {name || "View"}
        </MenuButton>
        {children}
      </div>
    </header>
  );
}

function Days({
  at,
  day,
  onDay,
  onLeave,
  onClose,
}: {
  at: React.RefObject<HTMLElement | null>;
  day: Day;
  onDay: (day: Day) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const box = usePopover(at, onLeave);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label="Another day"
      className={`${popover.box} ${styles.days}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
    >
      <Calendar day={day} onChoose={onDay} focus />
      <div className={styles.far}>
        {far.map(([name, moves]) => (
          <fieldset key={name}>
            <legend>{name}</legend>
            {moves.map(([words, to]) => (
              <Button key={words} onPress={() => onDay(to(day))}>
                {words}
              </Button>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
