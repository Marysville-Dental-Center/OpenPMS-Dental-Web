// SPDX-License-Identifier: AGPL-3.0-or-later
// Who deletes something decides by what stands on the screen. So a deletion goes with the version of that, and not with one that was read a
// moment before it: a colleague's change would go unseen with the rest.
import { useRef } from "react";
import type { Answer } from "../../api/client";
import { date, spaced } from "./words";

/** They say when something was written, and nothing of what. */
const isStamp = (name: string): boolean => /^(SecDateT|DateTStamp)/.test(name);
const shownAs = (value: unknown): string =>
  value === null || value === undefined || value === ""
    ? "empty"
    : typeof value === "boolean"
      ? value
        ? "yes"
        : "no"
      : /^\d{4}-\d\d-\d\d$/.test(String(value))
        ? date(String(value)) || "empty"
        : String(value);

/** What is stored otherwise than it is shown: the fields with what they have now. Of another record's number only the field. */
export const differences = (shown: object, stored: object): readonly string[] =>
  Object.entries(shown).flatMap(([name, value]) => {
    const now = (stored as Record<string, unknown>)[name];
    if (isStamp(name) || JSON.stringify(value ?? null) === JSON.stringify(now ?? null)) return [];
    const isNumber = name.endsWith("Num") && [value, now].some((one) => typeof one === "number");
    return [isNumber ? spaced(name.slice(0, -3)) : `${spaced(name)} (now: ${shownAs(now)})`];
  });

/**
 * Before the question: the row with its version, or why it isn't asked. What is said once isn't said again: who still wants it presses once
 * more, and the question is then about the row as it was told.
 */
export function useAsShown() {
  const told = useRef<string | null>(null);
  return <Row extends object>(
    shown: Row,
    stored: Answer<Row>,
  ): { etag: string | null; changed?: never } | { changed: string } => {
    const both = differences(shown, stored.data);
    const text = JSON.stringify(stored.data);
    if (both.length === 0 || told.current === text) return { etag: stored.etag };
    told.current = text;
    return {
      changed: `Somebody else has changed it meanwhile: ${both.join(", ")}. Nothing was deleted. If it is still to go, please choose it once more.`,
    };
  };
}
