// SPDX-License-Identifier: AGPL-3.0-or-later
// What stays when one goes to another patient or module and comes back, as long as this person is signed in: only numbers of categories, and a width.
import { currentSession } from "../../api/client";

interface Remembered {
  session: string | undefined;
  category: number | null;
  /** What was opened or closed here; the rest is as the person has it in the Windows app. */
  opened: ReadonlyMap<number, boolean>;
  /** How wide the list was made here. */
  width: number | null;
}

let kept: Remembered = { session: undefined, category: null, opened: new Map(), width: null };

export function remembered(): Remembered {
  const session = currentSession()?.SessionId;
  if (kept.session !== session) kept = { session, category: null, opened: new Map(), width: null };
  return kept;
}

export function remember(what: Partial<Omit<Remembered, "session">>): void {
  kept = { ...remembered(), ...what };
}
