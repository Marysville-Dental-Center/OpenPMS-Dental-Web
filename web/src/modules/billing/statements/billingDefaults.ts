// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing Defaults: what new statements start with, for the practice, and the messages that a clinic can have of its own.
import type { Operations } from "../../../api/types";
import { areTagsClosed } from "../../../app/xml";

/** What a clinic can have a value of its own for. */
export const messageKeys = [
  "BillingDefaultsNote",
  "BillingEmailSubject",
  "BillingEmailBodyText",
  "BillingEmailType",
  "BillingEmailIncludeAutograph",
  "BillingDefaultsInvoiceNote",
] as const;
export type MessageKey = (typeof messageKeys)[number];
export const practiceKeys = [
  "BillingDefaultsLastDays",
  "BillingDefaultsIntermingle",
  "BillingDefaultsSinglePatient",
  "BillingShowTransSinceBalZero",
  "StatementAutoSendEmail",
  "StatementAutoSendSMS",
] as const;
export type PracticeKey = (typeof practiceKeys)[number];
/** Settings of the program itself. */
export const barcodeKey = "BillingStatementInserterBarcode";
export const sendingIsSavedKey = "StatementSendSetupSaved";
type Key = MessageKey | PracticeKey;
type Values<K extends string> = Partial<Record<K, string>>;

/** As it was read. What was saved since is put into it. */
export interface Stored {
  prefs: Readonly<Record<string, string | undefined>>;
  settings: Readonly<Record<string, string | undefined>>;
  /** Only what the clinic has of its own. */
  clinics: ReadonlyMap<number, Values<MessageKey>>;
}
/** Only what was changed here. */
export interface Draft {
  prefs: Values<Key>;
  settings: Values<typeof barcodeKey | typeof sendingIsSavedKey>;
  clinics: ReadonlyMap<number, { usesPractice: boolean; values: Values<MessageKey> }>;
}
export const noDraft: Draft = { prefs: {}, settings: {}, clinics: new Map() };

export function storedFrom(
  prefs: readonly { PrefName: string; ValueString: string }[],
  settings: readonly { SettingKey: string; SettingValue: string }[],
  clinicPrefs: readonly { ClinicNum: number | null; PrefName: string; ValueString: string }[],
): Stored {
  const clinics = new Map<number, Values<MessageKey>>();
  for (const { ClinicNum, PrefName, ValueString } of clinicPrefs)
    if (ClinicNum && (messageKeys as readonly string[]).includes(PrefName))
      clinics.set(ClinicNum, { ...clinics.get(ClinicNum), [PrefName]: ValueString });
  return {
    prefs: Object.fromEntries(prefs.map((one) => [one.PrefName, one.ValueString])),
    settings: Object.fromEntries(settings.map((one) => [one.SettingKey, one.SettingValue])),
    clinics,
  };
}

export const practiceValue = (stored: Stored, draft: Draft, key: Key): string =>
  draft.prefs[key] ?? stored.prefs[key] ?? "";
export const settingValue = (stored: Stored, draft: Draft, key: keyof Draft["settings"]): string =>
  draft.settings[key] ?? stored.settings[key] ?? "";

const usedPractice = (stored: Stored, clinic: number): boolean =>
  Object.keys(stored.clinics.get(clinic) ?? {}).length === 0;
/** A clinic without a value of its own has the practice's. */
export const usesPractice = (stored: Stored, draft: Draft, clinic: number): boolean =>
  draft.clinics.get(clinic)?.usesPractice ?? usedPractice(stored, clinic);
/** `clinic` 0: the practice. What a clinic has no value for follows the practice's, also as it is changed here. */
export const messageValue = (stored: Stored, draft: Draft, clinic: number, key: MessageKey): string =>
  clinic === 0 || usesPractice(stored, draft, clinic)
    ? practiceValue(stored, draft, key)
    : (draft.clinics.get(clinic)?.values[key] ??
      stored.clinics.get(clinic)?.[key] ??
      practiceValue(stored, draft, key));

export function withMessage(stored: Stored, draft: Draft, clinic: number, key: MessageKey, value: string): Draft {
  if (clinic === 0) return { ...draft, prefs: { ...draft.prefs, [key]: value } };
  const values = { ...draft.clinics.get(clinic)?.values, [key]: value };
  return {
    ...draft,
    clinics: new Map(draft.clinics).set(clinic, { usesPractice: usesPractice(stored, draft, clinic), values }),
  };
}
/** What was typed is kept, in case one thinks again. */
export const withUse = (draft: Draft, clinic: number, is: boolean): Draft => ({
  ...draft,
  clinics: new Map(draft.clinics).set(clinic, { usesPractice: is, values: draft.clinics.get(clinic)?.values ?? {} }),
});

type ClinicItems = Operations["setClinicPrefs"]["Body"]["Items"];
/** A body and its type belong together: neither is ever read with the other's. */
const together: readonly MessageKey[] = ["BillingEmailBodyText", "BillingEmailType"];

export function clinicItems(stored: Stored, draft: Draft, clinic: number): ClinicItems {
  const own = stored.clinics.get(clinic) ?? {};
  const row = (PrefName: MessageKey, ValueString: string | null) => ({
    PrefName,
    ValueString,
    ValueOld: own[PrefName] ?? null,
  });
  if (!draft.clinics.has(clinic)) return [];
  if (usesPractice(stored, draft, clinic))
    return messageKeys.filter((key) => own[key] !== undefined).map((key) => row(key, null));
  const now = (key: MessageKey) => messageValue(stored, draft, clinic, key);
  const isStarting = usedPractice(stored, clinic);
  const isChanged = (key: MessageKey) => now(key) !== (own[key] ?? practiceValue(stored, draft, key));
  return messageKeys
    .filter((key) => isStarting || (together.includes(key) ? together : [key]).some(isChanged))
    .filter((key) => isStarting || together.includes(key) || isChanged(key))
    .map((key) => row(key, now(key)));
}
export function practiceBody(stored: Stored, draft: Draft): Operations["savePreferences"]["Body"] | null {
  const Items = Object.entries(draft.prefs)
    // Without a row it is off, so off is no change.
    .filter(([key, value]) => value !== (stored.prefs[key] || (value === "0" ? "0" : "")))
    .map(([PrefName, ValueString]) => ({ PrefName, ValueString, ValueOld: stored.prefs[PrefName] ?? null }));
  const ProgramSettings = Object.entries(draft.settings)
    .filter(([key, value]) => value !== (stored.settings[key] ?? "0"))
    .map(([SettingKey, SettingValue]) => ({
      SettingKey,
      SettingValue,
      ValueOld: stored.settings[SettingKey] ?? null,
    }));
  if (Items.length + ProgramSettings.length === 0) return null;
  return { ...(Items.length > 0 && { Items }), ...(ProgramSettings.length > 0 && { ProgramSettings }) };
}
export const hasChanges = (stored: Stored, draft: Draft): boolean =>
  practiceBody(stored, draft) !== null ||
  [...draft.clinics.keys()].some((clinic) => clinicItems(stored, draft, clinic).length > 0);

/** What is true from now on, where the lists are not read again yet. */
export const prefOfStored =
  (stored: Stored, clinics: readonly number[]) =>
  (name: string): string => {
    const [only, ...others] = clinics;
    const own = only && others.length === 0 ? stored.clinics.get(only) : undefined;
    return own?.[name as MessageKey] ?? stored.prefs[name] ?? "";
  };

/** After a save, so that a second one sends only what is left. */
export function practiceSaved(stored: Stored, draft: Draft): Stored {
  return { ...stored, prefs: { ...stored.prefs, ...draft.prefs }, settings: { ...stored.settings, ...draft.settings } };
}
export function clinicSaved(stored: Stored, clinic: number, items: ClinicItems): Stored {
  const own = { ...stored.clinics.get(clinic) };
  for (const { PrefName, ValueString } of items)
    if (ValueString === null) delete own[PrefName as MessageKey];
    else own[PrefName as MessageKey] = ValueString;
  return { ...stored, clinics: new Map(stored.clinics).set(clinic, own) };
}

/** Why an e-mail of this body could not be sent. Only HTML is looked at: raw HTML goes out as it was written. */
export function faultOfBody(body: string, type: string): string | null {
  if (type !== "1" || !body) return null;
  const opened = body.split("[[").length - 1;
  if (!areTagsClosed(body))
    return "The email body is not valid HTML: each tag needs its end, as in <b>text</b>. Correct it, or choose Plain Text.";
  return opened > body.split("]]").length - 1 ? "The email body has [[ without its ]]." : null;
}
export function faultOfPractice(stored: Stored, draft: Draft): string | null {
  const value = (key: Key) => practiceValue(stored, draft, key);
  const days = value("BillingDefaultsLastDays").trim();
  if (!/^\d{1,3}$/.test(days) || Number(days) > 255) return "Start Date Last is a number of days from 0 to 255.";
  if (value("BillingDefaultsIntermingle") === "1" && value("BillingDefaultsSinglePatient") === "1")
    return "Cannot select both 'Intermingle family members' and 'Single patient only' as defaults.";
  return null;
}
/** Whether the e-mail of this clinic, or of the practice (0), is another than it was. */
export const isBodyChanged = (stored: Stored, draft: Draft, clinic: number): boolean =>
  clinic === 0
    ? together.some((key) => draft.prefs[key] !== undefined)
    : !usesPractice(stored, draft, clinic) && clinicItems(stored, draft, clinic).length > 0;

/** The first body that is wrong, and whose it is: only of what was changed. */
export function bodyFault(stored: Stored, draft: Draft): { clinic: number; text: string } | null {
  for (const clinic of [0, ...draft.clinics.keys()]) {
    const text =
      isBodyChanged(stored, draft, clinic) &&
      faultOfBody(
        messageValue(stored, draft, clinic, "BillingEmailBodyText"),
        messageValue(stored, draft, clinic, "BillingEmailType"),
      );
    if (text) return { clinic, text };
  }
  return null;
}
