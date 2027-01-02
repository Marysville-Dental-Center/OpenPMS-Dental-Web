// SPDX-License-Identifier: AGPL-3.0-or-later
// A server with `AllergyAsked` compares a drug with the allergies itself, and asks about what nobody has read here: an allergy that a colleague entered
// a moment ago, or one that only its newer words find. The page says what a person has read and gone on with, so that nobody is asked twice.
import { useCallback } from "react";
import type { Operations } from "../../api/types";
import { useSaveAsking } from "../../app/questions";
import type { Saved } from "../../app/saving";

/** By number, for this drug: the allergies that were shown, and the practice's own alerts about its template. */
export interface Seen {
  AllergiesSeen: number[];
  RxAlertsSeen: number[];
}
type More = Partial<Seen> & { Answers?: Record<string, string> };

/** `seen` is null with an earlier server: it refuses these members, and asks nothing. */
export function useAskedThere() {
  const saveAsking = useSaveAsking();
  return useCallback(
    async <N extends keyof Operations>(
      seen: Seen | null,
      send: (more: More) => Promise<Saved<N>>,
    ): Promise<Saved<N>> => (seen ? (await saveAsking<N>((Answers) => send({ ...seen, Answers }))).saved : send({})),
    [saveAsking],
  );
}
