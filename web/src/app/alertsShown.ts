// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may read a patient's alerts by name, for every place that shows them: the patient's header, the appointment's page and panel, the tile of the book, its
// card and the list of the day. Who may not is told so, and nothing is asked for: silence would be taken for a patient without any.
import { notifyManager, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type Answer, ApiError } from "../api/client";
import type { Operations } from "../api/types";
import { type Blocked, blockedText } from "../ui/Button";
import { useApi } from "./data";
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
  getPatient: (patient) => [patient],
};
const notHeld = "";
/** `isComing`: one of them is on its way for this patient, or for a family or a day that may have them. */
const onItsWay = "...";

/** From the newest answer that is held anyway. One that something has made old since counts only while it shows, as it is read again then. */
function heldOf(memory: QueryClient, PatNum: number): string {
  let found = { at: 0, words: notHeld };
  let isComing = false;
  for (const [name, peopleOf] of Object.entries(holders)) {
    for (const query of memory.getQueryCache().findAll({ queryKey: [name] })) {
      const { data, dataUpdatedAt: at, isInvalidated, fetchStatus } = query.state;
      if (!data && fetchStatus !== "idle") {
        const of = (query.queryKey[1] as { Path?: { PatNum?: number } } | undefined)?.Path?.PatNum;
        if (of === undefined || of === PatNum) isComing = true;
      }
      if (!data || at <= found.at || (isInvalidated && !query.isActive())) continue;
      const people = (peopleOf as (answer: unknown) => readonly (Urgent | undefined)[] | undefined)(
        (data as Answer<unknown>).data,
      );
      const one = people?.find((each) => each?.PatNum === PatNum);
      if (typeof one?.Premed !== "boolean") continue;
      found = { at, words: JSON.stringify([one.Premed ? "Premedicate" : "", one.MedUrgNote?.trim() ?? ""]) };
    }
  }
  return found.words === notHeld && isComing ? onItsWay : found.words;
}

/** The places whose page reads one of these answers for itself. */
const ownReaders: ReadonlySet<string> = new Set([
  ...["overview", "account", "family", "patient-insurance", "treatment-plan", "communication", "patient-forms"],
]);
/** So long such a page has to begin that read, in milliseconds: its code may come after the header. It can also be closed to this person. */
const patience = 2000;
/** How long the header waits for the page before it asks itself. */
export const waitsFor = (place: string | undefined): number => (place && ownReaders.has(place) ? patience : 0);

export interface UrgentAlerts {
  /** The names as in the patient's header. `null`: not known, and that says nothing about the patient. */
  alerts: readonly { name: string; text: string }[] | null;
  /** They were asked for, and the server didn't say. */
  isFailed: boolean;
  readAgain: () => void;
}

/**
 * What everybody may read who has the book or any module of a patient. `asksAfter`: where no answer on the page has them, and none is on its way
 * or has come after so many milliseconds (`waitsFor`), the patient's row is read (`getPatient`, the smallest that has both; it is no opening of the record). Whether somebody needs premedication mustn't
 * depend on the way one came to the page.
 */
export function useUrgentAlerts(PatNum: number | null, asksAfter: number | null = null): UrgentAlerts {
  const memory = useQueryClient();
  const words = useSyncExternalStore(
    // Told afterwards: a read can begin while another part of the page is being drawn, and this one may not change then.
    useCallback((listener) => memory.getQueryCache().subscribe(notifyManager.batchCalls(listener)), [memory]),
    () => (PatNum === null ? notHeld : heldOf(memory, PatNum)),
  );
  /** Whose row is read. From then on it is kept, and read again when something of it changes. */
  const [asked, setAsked] = useState<number | null>(null);
  const isWanted = asksAfter !== null && PatNum !== null && asked !== PatNum && words === notHeld;
  useEffect(() => {
    if (!isWanted) return;
    const timer = setTimeout(() => setAsked(PatNum), asksAfter);
    return () => clearTimeout(timer);
  }, [isWanted, PatNum, asksAfter]);
  const isOn = asksAfter !== null && PatNum !== null && asked === PatNum;
  const { error, refetch } = useApi("getPatient", { Path: { PatNum: PatNum ?? 0 } }, { isOn });
  const alerts = useMemo(() => {
    if (words === notHeld || words === onItsWay) return null;
    const [premed = "", note = ""] = JSON.parse(words) as string[];
    return [
      { name: "", text: premed },
      { name: "Med Urgent", text: note },
    ].filter(({ text }) => text !== "");
  }, [words]);
  // Who may not have the row either isn't told to try again.
  const isNever = error instanceof ApiError && error.status === 403;
  return {
    alerts: alerts ?? (isOn && isNever ? [] : null),
    isFailed: isOn && alerts === null && error !== null && !isNever,
    readAgain: () => void refetch(),
  };
}
