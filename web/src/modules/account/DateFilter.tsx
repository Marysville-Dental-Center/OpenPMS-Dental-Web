// SPDX-License-Identifier: AGPL-3.0-or-later
// The days whose entries show: a button that says which, and below it the two dates and the usual ranges. It applies when a date stands;
// while one of the two is none, nothing changes.
import { type RefObject, useEffect, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { type Day, useToday } from "../../ui/dates";
import { usePopover } from "../../ui/popover";
import popover from "../../ui/popover.module.css";
import styles from "./Account.module.css";
import { type Dates, datesText, ranges } from "./view";

interface DateProps extends Dates {
  onChange: (dates: Dates) => void;
}

export function DateFilter(props: DateProps) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        icon="appointments"
        aria={{ "aria-haspopup": "dialog", "aria-expanded": isOpen }}
        onPress={() => setOpen(!isOpen)}
      >
        {datesText(props)}
      </Button>
      {isOpen && <Box {...props} at={button} onClose={() => setOpen(false)} />}
    </>
  );
}

interface Typed {
  value: Day | null;
  fault: string | null;
}

function Box({
  from,
  to,
  onChange,
  at,
  onClose,
}: DateProps & { at: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const today = useToday();
  const [start, setStart] = useState<Typed>({ value: from, fault: null });
  const [end, setEnd] = useState<Typed>({ value: to, fault: null });
  const done = (dates: Dates) => {
    if (start.fault === null && end.fault === null) onChange(dates);
  };
  // A click elsewhere is no reason to forget what was typed.
  const box = usePopover(at, () => {
    done({ from: start.value, to: end.value });
    onClose();
  });
  const leave = () => {
    onClose();
    at.current?.focus();
  };
  useEffect(() => box.current?.querySelector("input")?.focus(), [box]);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label="Dates shown"
      className={`${popover.box} ${styles.dates}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        event.preventDefault();
        leave();
      }}
    >
      <DateField
        label="Start Date"
        value={start.value}
        fault={start.fault}
        onChange={(value, fault) => setStart({ value, fault })}
        onDone={(value) => done({ from: value, to: end.value })}
      />
      <DateField
        label="End Date"
        value={end.value}
        fault={end.fault}
        onChange={(value, fault) => setEnd({ value, fault })}
        onDone={(value) => done({ from: start.value, to: value })}
      />
      <div className={styles.ranges}>
        {ranges.map(({ name, of }) => {
          const range = of(today);
          return (
            <Button
              key={name}
              pressed={range.from === from && range.to === to}
              onPress={() => {
                onChange(range);
                leave();
              }}
            >
              {name}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
