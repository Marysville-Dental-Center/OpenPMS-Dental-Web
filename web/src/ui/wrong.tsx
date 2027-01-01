// SPDX-License-Identifier: AGPL-3.0-or-later
// Which fields hold something that can't be read: 13/45, 1x. Such a field gives "nothing" for its value, and in many forms nothing means
// something else: no limit, everybody, from the beginning. So each field for a day, a time or an amount says it here by itself, and as
// long as one of them is wrong, nothing that could have taken its value goes out: not Save in a panel, no form, no `useSave`. No page has to
// think of it.
import { createContext, type ReactNode, type RefObject, use, useLayoutEffect, useRef, useState } from "react";

interface Wrong {
  label: string;
  fault: string;
  field: RefObject<HTMLElement | null>;
}

export const fixFirst = "Please fix data entry errors first.";

/** The fields of a page, or those of a panel. */
export class WrongFields {
  readonly #all = new Map<object, Wrong>();
  /** The fields of the panel beside this page: what the page saves for it goes by them too. */
  readonly #inPanel: () => WrongFields | null;

  constructor(inPanel: () => WrongFields | null = () => null) {
    this.#inPanel = inPanel;
  }

  note(field: object, wrong: Wrong | null): void {
    if (wrong) this.#all.set(field, wrong);
    else this.#all.delete(field);
  }

  /** What to say, with the cursor in the field; null: all of them can be read. */
  refuse(): string | null {
    const isInPanel = document.activeElement?.closest("[data-panel]") != null;
    const [first] = this.#all.values();
    if (!first) return (isInPanel && this.#inPanel()?.refuse()) || null;
    first.field.current?.focus();
    return `${fixFirst} ${first.label}: ${first.fault}`;
  }
}

const nowhere = new WrongFields();
const Context = createContext<WrongFields>(nowhere);
export const WrongFieldsOf = Context.Provider;
export const useWrongFields = (): WrongFields => use(Context);

/**
 * What is saved by itself on a page that saves other things too: a value changed where it stands, a card with a Save of its own. What can't be read
 * in here holds up only the saves that are made in here (`useSave` in a component below this one), and what is wrong elsewhere doesn't hold up these.
 * Whoever saves with a hook from above asks `useWrongFields().refuse()` first.
 */
export function ApartFields({ children }: { children: ReactNode }) {
  const [own] = useState(() => new WrongFields());
  return <Context value={own}>{children}</Context>;
}

/** Each field that reads what is typed calls it. `fault`: null, as long as it can be read. */
export function useWrongField(label: string, fault: string | null, field: RefObject<HTMLElement | null>): void {
  const all = use(Context);
  const own = useRef({});
  useLayoutEffect(() => {
    const key = own.current;
    if (all === nowhere) return;
    all.note(key, fault === null ? null : { label, fault, field });
    return () => all.note(key, null);
  }, [all, label, fault, field]);
}

/**
 * For a list or a report that goes by the field: what can't be read is not taken for empty. The value from before stays, and the field says
 * what is wrong. `onChange={ifRead(setDay)}`
 */
export const ifRead =
  <Value,>(take: (value: Value) => void) =>
  (value: Value, fault: string | null): void => {
    if (fault === null) take(value);
  };
