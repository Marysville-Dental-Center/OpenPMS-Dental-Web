// SPDX-License-Identifier: AGPL-3.0-or-later
// What the save of Edit patient sends: only what differs from what was read, so that a colleague's change of another field stays.
import type { Schemas } from "../../../api/types";
import { type Day, readDate } from "../../../ui/dates";
import { sentDayTime, type TimeAt } from "./dates";
import { choiceFields, type Draft, type Field, keyFields, textFields } from "./draft";
import { type EditLists, same } from "./lists";
import { boxesToSend } from "./same";

type Save = Schemas["PatientEditSave"];

/** What somebody said on the way to this save. */
export interface Said {
  isMissingOk?: boolean;
  isDuplicateOk?: boolean;
  isDeletingAppointments?: boolean;
}

/** Nine digits without dashes; any other number as it was typed. */
export const storedSsn = (typed: string): string =>
  /^\d{3}-\d{2}-\d{4}$/.test(typed) ? typed.replaceAll("-", "") : typed;

export const siteNum = (site: string, { Sites }: EditLists): number | null | undefined =>
  site === "" ? null : Sites.find((one) => same(one.Description, site))?.SiteNum;

const sameJson = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

/** With `isNew` it is the save that finishes a patient who was started. */
export function saveOf(
  before: Draft,
  now: Draft,
  {
    lists,
    today,
    timeAt,
    isNew,
    said = {},
  }: { lists: EditLists; today: Day; timeAt: TimeAt; isNew: boolean; said?: Said },
): Save {
  const isChanged = (field: Field) => !sameJson(before[field], now[field]);
  /** The changed ones of these fields with what is stored for them; nothing when there is none. */
  const changed = <Name extends Field, Value>(fields: readonly Name[], value: (field: Name) => Value) => {
    const entries = fields.filter(isChanged).map((field) => [field, value(field)] as const);
    return entries.length > 0 ? (Object.fromEntries(entries) as Partial<Record<Name, Value>>) : undefined;
  };
  const asIs = <Name extends Field>(fields: readonly Name[]) =>
    changed(fields, (field) => now[field]) as Partial<Pick<Draft, Name>> | undefined;
  const day = (text: string) => readDate(text, today).value;

  const Patient: Save["Patient"] = {
    ...changed(textFields, (field) => (field === "State" || field === "Zip" ? now[field].trim() : now[field])),
    ...changed(keyFields, (field) => now[field] || null),
    ...asIs(choiceFields),
    ...changed(["Birthdate", "DateFirstVisit", "AdmitDate"], (field) => day(now[field])),
    ...changed(["DateTimeDeceased"], (field) => sentDayTime(now[field], today, timeAt)),
    ...changed(["AskToArriveEarly"], (field) => Number(now[field])),
    ...changed(["SSN"], (field) => storedSsn(now[field])),
    ...(isChanged("Site") && { SiteNum: siteNum(now.Site, lists) ?? null }),
  };
  const Note: Save["Note"] = asIs(["ICEName", "ICEPhone", "Pronoun"]);
  const ehr = asIs([
    "MotherMaidenFname",
    "MotherMaidenLname",
    "MedicaidState",
    "SexualOrientation",
    "SexualOrientationNote",
    "GenderIdentity",
    "GenderIdentityNote",
  ]);
  const discharged = changed(["DischargeDate"], (field) => sentDayTime(now[field], today, timeAt));
  // One box for each: out of everything, or of nothing.
  const outOf = (isOut: boolean): Schemas["PatientCommOptOutType"][] => (isOut ? ["All"] : []);
  const optOuts = {
    ...(isChanged("IsOutOfTexts") && { Text: outOf(now.IsOutOfTexts) }),
    ...(isChanged("IsOutOfEmail") && { Email: outOf(now.IsOutOfEmail) }),
  };
  const isFilled = (part: object) => Object.keys(part).length > 0;
  return {
    ...(isFilled(Patient) && { Patient }),
    ...(isChanged("EmployerName") && { EmployerName: now.EmployerName }),
    ...(Note && { Note }),
    ...((ehr || discharged) && { EhrPatient: { ...ehr, ...discharged } }),
    ...(isChanged("Races") && { Races: [...now.Races] }),
    ...(isChanged("Guardians") && { Guardians: [...now.Guardians] }),
    ...(isChanged("IsApptScheduleRestricted") && { IsApptScheduleRestricted: now.IsApptScheduleRestricted }),
    ...(isChanged("SpecialtyDefNum") && { SpecialtyDefNum: now.SpecialtyDefNum || null }),
    ...(isFilled(optOuts) && { CommOptOuts: optOuts }),
    SameForFamily: boxesToSend(before, now),
    ...(isNew && { IsNew: true }),
    ...(said.isMissingOk && { SavedWithRequiredFieldsMissing: true }),
    ...(said.isDuplicateOk && { DuplicateOk: true }),
    ...(said.isDeletingAppointments && { DeleteFutureAppointments: true }),
  };
}
