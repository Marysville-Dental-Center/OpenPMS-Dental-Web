// SPDX-License-Identifier: AGPL-3.0-or-later
// What is typed in a panel beside a record that shows by itself what somebody else changes. A save goes with the version that is there by then, so
// what is typed has to stand on that version as well: otherwise a field that nobody here has touched would bring back what was before.
import { useState } from "react";
import { merged } from "../../app/form";

export const clashWords =
  "Someone else changed the same thing just now. Yours still stands here; Save puts it in place of theirs.";

/** `now`: the record as its fields have it. What I haven't touched follows it; what both have changed stays mine, and `isClash` says so. */
export function useOnLatest<D extends object>(now: D, version: string | null | undefined) {
  const [on, setOn] = useState({ version, before: now, draft: now, isClash: false });
  let known = on;
  if (version !== on.version) {
    const { mine, clashes } = merged(on.before, on.draft, now);
    known = { version, before: now, draft: mine, isClash: on.isClash || clashes.length > 0 };
    setOn(known);
  }
  return {
    draft: known.draft,
    isClash: known.isClash,
    change: (next: Partial<D>) => setOn((last) => ({ ...last, draft: { ...last.draft, ...next } })),
  };
}
