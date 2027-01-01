// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody wants done with an appointment, from the book's menu or from the panel. It is done over the page (over/appointment-acts.tsx),
// as the panel may close and the book move on while a question is open.
import { useSyncExternalStore } from "react";
import type { Schemas } from "../../../api/types";
import type { Kind, Next, Subject } from "./rules";

/** What is printed of one appointment. */
export type Paper = "label" | "card" | "family" | "slip";

export type Wanted =
  | { act: "print"; one: Subject; paper: Paper }
  | { act: "break"; one: Subject; kind?: Kind; next?: Next }
  | { act: "asap"; one: Subject; to: Schemas["ApptPriority"] }
  /** What follows from a move: it was broken before it went to another day, or it got its first place. */
  | { act: "wasBroken"; one: Subject; hasCommlog: boolean }
  | { act: "wasScheduled"; one: Subject }
  | { act: "pin" | "unschedule" | "complete" | "delete"; one: Subject };

/** What changes the appointment, or follows from that. */
export type ToDo = Exclude<Wanted, { act: "print" }>;

let wanted: Wanted | null = null;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function set(next: Wanted | null): void {
  wanted = next;
  for (const listener of listeners) listener();
}

/** One after the other: as long as one is being done, nothing else begins. */
export const want = (next: Wanted): void => {
  if (!wanted) set(next);
};
export const done = (): void => set(null);
export const useWanted = (): Wanted | null => useSyncExternalStore(listen, () => wanted);
