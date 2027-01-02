// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may read a patient's alerts by name, for every place that shows them: the patient's header, the appointment's page and panel, the tile of the book, its
// card and the list of the day. Who may not is told so, and nothing is asked for: silence would be taken for a patient without any.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Answer } from "../api/client";
import type { Operations } from "../api/types";
import { type Blocked, blockedText } from "../ui/Button";
import { useRights } from "./rights";

/** As `getChartHealthHistory` has it; any one of them is enough. */
const readers = ["ChartModule", "MedicalInfoViewed"] as const;
export const alertsNotShown = "Alerts aren't shown to you";
/** Beside premedication and the urgent note, which everybody reads who sees the book: an allergy can be on file too. */
export const othersNotShown = "Other alerts aren't shown to you";

/** `null` while it isn't known yet: then neither the alerts nor the words above are shown. */
export type MaySeeAlerts = boolean | null;

export function useMaySeeAlerts(): { maySee: MaySeeAlerts; why: string | undefined } {
  const { missingAny, isKnown } = useRights();
  const blocked: Blocked = isKnown ? missingAny(readers) : {};
  return { maySee: isKnown ? !blocked.needs : null, why: blockedText(blocked) };
}

/** Premedication and the urgent note, in words. */
interface Urgent {
  PatNum?: number;
  Premed?: boolean;
  MedUrgNote?: string;
}
type Held = {
  [Name in keyof Operations]?: (
    answer: Operations[Name] extends { Answer: infer Given } ? Given : never,
  ) => readonly (Urgent | undefined)[] | undefined;
};
/** The answers that have them, each for who may ask for it. The header stands on every page, so an answer without what it should have is none. */
const holders: Held = {
  getFamilyModule: ({ Family }) => Family?.Members,
  getPatientFamily: ({ Members }) => Members,
  getAccountModule: ({ Family }) => Family?.Members,
  getTreatPlanModule: ({ Patient }) => [Patient],
  getAppointmentPeriod: ({ Patients }) => Patients,
};
/** From the newest answer that is held anyway. One that something has made old since counts only while it shows, as it is read again then. */
function heldOf(memory: QueryClient, PatNum: number): string {
  let found = { at: 0, words: "[]" };
  for (const [name, peopleOf] of Object.entries(holders)) {
    for (const query of memory.getQueryCache().findAll({ queryKey: [name] })) {
      const { data, dataUpdatedAt: at, isInvalidated } = query.state;
      if (!data || at <= found.at || (isInvalidated && !query.isActive())) continue;
      const people = (peopleOf as (answer: unknown) => readonly (Urgent | undefined)[] | undefined)(
        (data as Answer<unknown>).data,
      );
      const one = people?.find((each) => each?.PatNum === PatNum);
      if (typeof one?.Premed !== "boolean") continue;
      found = { at, words: JSON.stringify([one.Premed ? "Premedicate" : "", one.MedUrgNote?.trim() ?? ""]) };
    }
  }
  return found.words;
}

/**
 * What everybody may read who has one of those answers: nothing is asked for it. Without one it is empty, and that says nothing about the patient.
 * The names as in the patient's header.
 */
export function useUrgentAlerts(PatNum: number | null): readonly { name: string; text: string }[] {
  const memory = useQueryClient();
  const words = useSyncExternalStore(
    useCallback((listener) => memory.getQueryCache().subscribe(listener), [memory]),
    () => (PatNum === null ? "[]" : heldOf(memory, PatNum)),
  );
  return useMemo(() => {
    const [premed = "", note = ""] = JSON.parse(words) as string[];
    return [
      { name: "", text: premed },
      { name: "Med Urgent", text: note },
    ].filter(({ text }) => text !== "");
  }, [words]);
}
