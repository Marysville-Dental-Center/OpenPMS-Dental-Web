// SPDX-License-Identifier: AGPL-3.0-or-later
// What is compared of two charts before they are merged (PatientForMerge, ApiPatientMerge.GetPatFieldConflicts).
import type { Schemas } from "../../../api/types";

export type Person = Schemas["PatientsToMerge"]["Patients"][number];
type Chart = Schemas["FamilyModule"];

/** As the window has it: first name first, with the preferred one in quotes. */
export const nameIn = ({
  FName,
  LName,
  MiddleI,
  Preferred,
}: {
  FName?: string;
  LName?: string;
  MiddleI?: string;
  Preferred?: string;
}): string => [FName, Preferred && `"${Preferred}"`, MiddleI, LName].filter(Boolean).join(" ");

const plain = (text: string) => text.trim().toLowerCase();
export const isSamePerson = (one: Person, other: Person): boolean =>
  plain(one.FName) === plain(other.FName) &&
  plain(one.LName) === plain(other.LName) &&
  one.Birthdate === other.Birthdate;

/** One whose subscription or plan is gone counts too: the merge moves it all the same. */
export const hasInsurance = ({ PatNum, Insurance = [], HasInvalidPatPlans }: Chart): boolean =>
  Boolean(HasInvalidPatPlans) || Insurance.some((one) => one.PatNum === PatNum && one.Items.length > 0);

export const hasDiscountPlan = ({ DiscountPlanSub }: Chart): boolean => Boolean(DiscountPlanSub);

/** Who moves into the other family with a guarantor, beside the guarantor. */
export const movingWith = ({ PatNum, Family }: Chart) =>
  Family.Guarantor === PatNum
    ? Family.Members.filter((member) => member.PatNum !== PatNum && member.PatStatus !== "Deleted")
    : [];

export interface Conflict {
  name: string;
  from: string;
  into: string;
}

/** The fields that both have with different values, in the order of the one that goes. A field that only one has needs no choice. */
export function conflictsOf(from: Chart, into: Chart): readonly Conflict[] {
  const found = new Map<string, Conflict>();
  for (const { FieldName = "", FieldValue = "" } of from.PatFields ?? [])
    for (const own of into.PatFields ?? [])
      if (own.FieldName === FieldName && (own.FieldValue ?? "") !== FieldValue && !found.has(FieldName))
        found.set(FieldName, { name: FieldName, from: FieldValue, into: own.FieldValue ?? "" });
  return [...found.values()];
}
