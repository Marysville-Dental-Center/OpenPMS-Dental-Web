// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice and the server allow of dictation: whether it is there at all, drafts, visits, and the practice's own texts.
import type { Schemas } from "../../api/types";
import type { Blocked } from "../../ui/Button";
import { useApi } from "../data";
import { useRights } from "../rights";
import { recordingFeature } from "./sending";

export interface VisitSettings {
  isOn: boolean;
  appointmentTypes: readonly number[];
  consentText: string;
  /** Which text it is. Null: it isn't known, and then nobody can be asked. */
  consentVersion: number | null;
  /** What is read aloud as the recording starts. */
  announcement: string;
  /** What is said when it goes on after a pause. */
  resumeLine: string;
  maxMinutes: number;
  agreeSeconds: number;
  otherPatientSeconds: number;
}
export interface Settings {
  isOn: boolean;
  /** Drafts by the language model: a summary, a filled template, the note of a visit. */
  hasDrafts: boolean;
  visits: VisitSettings;
}

const within = (value: unknown, least: number, most: number, usual: number): number =>
  typeof value === "number" && value >= least && value <= most ? value : usual;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** A value that is missing or of another kind is as if it weren't set. */
export function settingsOf(values: Readonly<Record<string, unknown>>, consentVersion: unknown = null): Settings {
  const of = (name: string) => values[`Speech.${name}`];
  const types = of("Ambient.AppointmentTypes");
  return {
    isOn: of("Enabled") === true,
    hasDrafts: of("DraftsEnabled") === true,
    visits: {
      isOn: of("Ambient.Enabled") === true,
      appointmentTypes: Array.isArray(types) ? types.filter((one) => typeof one === "number") : [],
      consentText: text(of("Ambient.ConsentText")),
      consentVersion: typeof consentVersion === "number" && consentVersion > 0 ? consentVersion : null,
      announcement: text(of("Ambient.Announcement")),
      resumeLine: text(of("Ambient.ResumeLine")) || "We're recording again.",
      maxMinutes: within(of("Ambient.MaxMinutes"), 1, 90, 60),
      agreeSeconds: within(of("Ambient.AgreeSeconds"), 30, 600, 120),
      otherPatientSeconds: within(of("Ambient.OtherPatientSeconds"), 10, 600, 60),
    },
  };
}

const ofSpeech = { Query: { Part: "Speech" } } as const;
const changing = { old: { types: ["settings.updated", "speech.settings.updated"] } };

/** `version`: which consent text it is comes with another read, which only asking a patient needs. */
export function useDictationSettings({ version = false, isOn = true }: { version?: boolean; isOn?: boolean } = {}) {
  const values = useApi("getSettingValues", ofSpeech, { ...changing, isOn });
  const catalog = useApi("getSettingsCatalog", ofSpeech, { ...changing, isOn: isOn && version });
  const consent = catalog.data?.data.Items.find((one) => one.Key === "Speech.Ambient.ConsentVersion")?.Value;
  // Another part of the page may have read them already: that alone turns nothing on here.
  const isRead = isOn && values.data !== undefined && (!version || catalog.data !== undefined);
  return {
    settings: isRead ? settingsOf(values.data.data.Values, consent) : undefined,
    error: values.error ?? catalog.error,
    retry: () => {
      void values.refetch();
      if (version) void catalog.refetch();
    },
  };
}

// ---- What the server can --------------------------------------------------------------------------------------------------------------

export interface Can {
  /** It takes a recording from the page. */
  record: boolean;
  /** It takes the name of who speaks, where that is another person than who is signed in. */
  speaker: boolean;
  /** A note can be filled into a template after it was spoken. */
  template: boolean;
  /** What is taken out of a draft says of which kind it was. */
  kinds: boolean;
  /** It marks general aftercare in what it writes for a patient. */
  aftercare: boolean;
  /** What to change in a draft, and the draft before, go beside the text that it is written from. */
  change: boolean;
}
export function canOf(parts: Schemas["SystemCapabilities"]["Parts"]): Can {
  const has = (path: string, feature: string) =>
    parts.some(({ Resources }) =>
      Resources.some(({ Path, Features }) => Path === path && Boolean(Features?.includes(feature))),
    );
  return {
    record: has(recordingFeature.path, recordingFeature.feature),
    speaker: has("/speech/jobs", "SpeakingProvider"),
    template: has("/speech/jobs", "TemplateAnswers"),
    kinds: has("/speech/jobs", "PlaceholderKinds"),
    aftercare: has("/speech/jobs", "Aftercare"),
    change: has("/speech/jobs", "DocumentChange"),
  };
}
export const useDictationCan = (): Can => canOf(useApi("getCapabilities", {}).data?.data.Parts ?? []);

export const comesLater = "This comes with a later version of the server.";

/**
 * What is written from the chart without a recording: the Visit Summary, a letter at a referral, a claim's narrative. Null: the practice doesn't use it,
 * so nothing of it shows; else why this user can't.
 */
export function useDocuments(): Blocked | null {
  const { settings } = useDictationSettings({ isOn: useDictationCan().aftercare });
  const { missing } = useRights();
  return settings?.isOn && settings.hasDrafts ? missing("SpeechDictate") : null;
}

/** Why nobody can dictate here now; empty when one can. The API decides. */
export function useWhyNotRecord(): Blocked {
  const can = useDictationCan();
  // A note is on many pages: with a server that takes no recordings nothing is asked for it.
  const { settings } = useDictationSettings({ isOn: can.record });
  const { missing } = useRights();
  if (!can.record) return { why: comesLater };
  if (settings && !settings.isOn)
    return { why: "Dictation is turned off. An administrator turns it on in Setup > Chart > Dictation." };
  return missing("SpeechDictate");
}

/** Why this visit can't be recorded, in the order in which one would look. */
export function whyNotVisit(
  visits: VisitSettings,
  hasDrafts: boolean,
  appointment: VisitAppointment | null,
): string | null {
  const where = "(Setup > Chart > Dictation, Practice)";
  if (!visits.isOn) return `Recording visits is turned off ${where}.`;
  if (!hasDrafts)
    return `Drafts by the language model are turned off ${where}, so no note could be written from a recording.`;
  if (!visits.consentText) return `The practice has not written its consent text yet ${where}, so nobody can be asked.`;
  if (!visits.announcement) return `The practice has not written what is read aloud as a recording starts ${where}.`;
  if (!appointment) return "Only today's scheduled appointment can be recorded.";
  if (!appointment.isToday || appointment.AptStatus !== "Scheduled")
    return appointment.AptStatus === "Complete"
      ? "This appointment is set complete."
      : "Only today's scheduled appointment can be recorded.";
  if (!visits.appointmentTypes.includes(appointment.AppointmentTypeNum ?? 0))
    return `Visits are not recorded at this type of appointment ${where}.`;
  return null;
}
export interface VisitAppointment {
  AptNum: number;
  PatNum: number;
  AppointmentTypeNum: number | null;
  AptStatus: string;
  isToday: boolean;
}
