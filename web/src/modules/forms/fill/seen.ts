// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether every picture of a form is shown. Nobody should sign what they can't see: who signs here is told, and a patient isn't let to it. After
// LoadImages and AddUnreadPictureNote of FormSheetFillEdit of the Windows app. A picture that is gone from the practice's files has an empty place
// there too, and doesn't count.
import { createContext, useCallback, useContext, useLayoutEffect, useState } from "react";

export const notShown = "A picture of this form is not shown.";
export const notForPatient = "This form can't be shown right now. Please tell the front desk.";

type State = "reading" | "unseen";
type Report = (key: string, state: State | null) => void;

const Seen = createContext<Report>(() => {});
/** Around the pictures. `value` is the `report` of `useSeen`. */
export const SeenProvider = Seen.Provider;

/** What the pictures inside the provider say. */
export function useSeen(): { report: Report; isReading: boolean; isUnseen: boolean } {
  const [states, setStates] = useState<ReadonlyMap<string, State>>(new Map());
  const report = useCallback<Report>((key, state) => {
    setStates((before) => {
      if ((before.get(key) ?? null) === state) return before;
      const next = new Map(before);
      if (state) next.set(key, state);
      else next.delete(key);
      return next;
    });
  }, []);
  const all = [...states.values()];
  return { report, isReading: all.includes("reading"), isUnseen: all.includes("unseen") };
}

/** A picture says how it stands; null: it is shown, or there is none. */
export function useSay(key: string, state: State | null): void {
  const report = useContext(Seen);
  useLayoutEffect(() => {
    report(key, state);
    return () => report(key, null);
  }, [report, key, state]);
}
