// SPDX-License-Identifier: AGPL-3.0-or-later
// One treatment credit of a plan while the plan is edited: it is saved with the plan, not by itself.
import { useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import type { Day } from "../../../ui/dates";
import { Fields, NoteField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import type { Lists } from "../lists";
import { type Credit, creditFault, lockedText } from "./credits";

export function CreditPanel({
  credit,
  about,
  isPlanned,
  lists,
  locked,
  onDone,
  onClose,
}: {
  credit: Credit;
  /** What it is for. */
  about: string;
  /** Of work that isn't done yet: it gets its day when it is. */
  isPlanned: boolean;
  lists: Lists;
  /** The last day that is closed (`lockedUntil`). */
  locked: Day | null;
  onDone: (credit: Credit) => void;
  onClose: () => void;
}) {
  const [mine, setMine] = useState(credit);
  const [wrong, setWrong] = useState<{ amount?: string | null; day?: string | null }>({});
  const [trouble, setTrouble] = useState<string | null>(null);
  const isChanged = mine !== credit;
  useUnsaved(isChanged);
  const set = (change: Partial<Credit>) => {
    setTrouble(null);
    setMine((now) => ({ ...now, ...change }));
  };
  const done = async () => {
    const fault =
      wrong.amount || wrong.day
        ? "Please fix data entry errors first."
        : (lockedText(mine.day, locked) ?? creditFault(mine, lists));
    if (!fault && !isPlanned && !mine.day) setTrouble("Please enter a valid date.");
    else if (fault) setTrouble(fault);
    else {
      onDone(mine);
      onClose();
      return true;
    }
    return false;
  };
  return (
    <Panel
      title="Tx Credit"
      about={`${about}. It is stored when the plan is saved.`}
      isNarrow
      onClose={onClose}
      isUnsaved={isChanged}
      onSave={done}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
    >
      <Fields>
        <MoneyField
          label="Amount"
          value={mine.amount}
          onChange={(amount, fault) => {
            setWrong((now) => ({ ...now, amount: fault }));
            if (fault === null) set({ amount: amount ?? 0 });
          }}
        />
        <DateField
          label="Date"
          value={mine.day}
          readOnly={isPlanned}
          hint={isPlanned ? "It gets its day when the work is done." : undefined}
          onChange={(day, fault) => {
            setWrong((now) => ({ ...now, day: fault }));
            if (fault === null) set({ day });
          }}
        />
      </Fields>
      <NoteField kind="Adjustment" label="Note" value={mine.Note} onChange={(Note) => set({ Note })} />
    </Panel>
  );
}
