// SPDX-License-Identifier: AGPL-3.0-or-later
// For events that mean more than that an answer is old: "task.popup" says that a task is to come up now.
import { useEffect, useRef } from "react";
import type { Schemas } from "../api/types";

export type ChangeEvent = Schemas["SystemEvent"];

const hearers = new Set<(event: ChangeEvent) => void>();

/** Called by the frame for each change that the stream tells, after the answers in memory have heard of it. */
export const tellHearers = (event: ChangeEvent): void => {
  for (const hear of hearers) hear(event);
};

const fits = (type: string, wanted: string): boolean =>
  wanted.endsWith(".*") ? type.startsWith(wanted.slice(0, -1)) : type === wanted;

/**
 * `useHear(["task.popup"], (event) => ...)`, also "task.*". Each event comes once, when it happens: what was told while the page had no
 * connection never comes. So nothing may depend on it alone; what has to be right is read.
 */
export function useHear(types: readonly string[], hear: (event: ChangeEvent) => void): void {
  const last = useRef({ types, hear });
  last.current = { types, hear };
  useEffect(() => {
    const own = (event: ChangeEvent) => {
      if (last.current.types.some((wanted) => fits(event.Type, wanted))) last.current.hear(event);
    };
    hearers.add(own);
    return () => void hearers.delete(own);
  }, []);
}
