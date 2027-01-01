// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has chosen on this page: the view, the boxes, the dates, which parts are open. It goes along from patient to patient and ends
// with the sign-in; nothing of a patient is in it. View and dates stand in the address too, as numbers.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { type InAddress, useAddress } from "../../app/address";
import { type Day, readDate } from "../../ui/dates";
import { type Chosen, forNextPatient, nothingChosen } from "./enter/picks";
import type { Boxes, Dates } from "./filters";
import type { Part } from "./showing";

export type Tab = Part;

export interface Kept {
  /** Its number. Null: the first one. */
  view: number | null;
  /** When somebody has changed them by hand. Null: as the view has them. */
  boxes: Boxes | null;
  dates: Dates | null;
  /** The box Is TP View, when somebody has changed it. Null: as the view has it. */
  isTpView: boolean | null;
  /** Show Auto Commlogs, as chosen now; the server keeps it for the user. Null: as it is kept. */
  isAutomatic: boolean | null;
  tab: Tab;
  showsPlans: boolean;
  /** Teeth and what one does are away, so that the list has the whole page. */
  isNotesOnly: boolean;
  /** The tooth chart is large, with what one does beside it; the list is away. */
  isLarge: boolean;
  /** Pictures of one category, or all. Null: the strip is closed. */
  pictures: number | "all" | null;
  showsCompleted: boolean;
  /** The hardware on the teeth: of which exam, for whom it was chosen, and whether it shows. */
  ortho: { of: number | null; day: Day | null; showsGraphics: boolean; showsHidden: boolean };
  /** What stands in Enter Treatment, and for whom it was chosen. */
  entry: { of: number | null; chosen: Chosen };
}

const start: Kept = {
  view: null,
  boxes: null,
  dates: null,
  isTpView: null,
  isAutomatic: null,
  tab: "enter",
  showsPlans: false,
  isNotesOnly: false,
  isLarge: false,
  pictures: null,
  showsCompleted: false,
  ortho: { of: null, day: null, showsGraphics: true, showsHidden: false },
  entry: { of: null, chosen: nothingChosen },
};

/** One for the page and for the panel beside it, so that both say the same. */
class Memory {
  #kept = start;
  readonly #listeners = new Set<() => void>();
  readonly get = (): Kept => this.#kept;
  set(next: Kept): void {
    this.#kept = next;
    for (const tell of this.#listeners) tell();
  }
  readonly subscribe = (tell: () => void): (() => void) => {
    this.#listeners.add(tell);
    return () => this.#listeners.delete(tell);
  };
}
const memories = new WeakMap<QueryClient, Memory>();

/** As it was left for this patient; for another one only what goes along. */
export const chosenFor = ({ of, chosen }: Kept["entry"], PatNum: number, resetsStatus: boolean): Chosen =>
  of === PatNum || of === null ? chosen : forNextPatient(chosen, resetsStatus);

const day = (text: string | undefined) => (text && readDate(text, text).value === text ? text : null);

/** `?view=41&from=2026-01-01&to=2026-12-31`. What can't be read is as if it weren't there. */
function readAddress({ view, from, to }: InAddress): Partial<Kept> {
  const number = /^[1-9]\d{0,15}$/.test(view ?? "") ? Number(view) : null;
  const dates = { from: day(from), to: day(to) };
  return { ...(number && { view: number }), ...((dates.from || dates.to) && { dates }) };
}

const toAddress = ({ view, dates }: Kept): InAddress => ({
  view: view ? String(view) : undefined,
  from: dates?.from ?? undefined,
  to: dates?.to ?? undefined,
});

export function useKept(): readonly [Kept, (change: Partial<Kept>) => void] {
  const client = useQueryClient();
  const memory = memories.get(client) ?? new Memory();
  memories.set(client, memory);
  const [given, setAddress] = useAddress();
  const own = useSyncExternalStore(memory.subscribe, memory.get);
  const address = useMemo(() => readAddress(given), [given]);
  const kept = { ...own, ...address };
  const keep = (change: Partial<Kept>) => {
    // Asked for now: two changes can come before the page is drawn again.
    const next = { ...memory.get(), ...address, ...change };
    memory.set(next);
    // In the place of this address: another view is no step that Back goes through.
    if ("view" in change || "dates" in change) setAddress(toAddress(next), { replace: true });
  };
  return [kept, keep];
}
