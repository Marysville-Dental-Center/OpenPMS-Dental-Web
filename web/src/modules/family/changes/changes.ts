// SPDX-License-Identifier: AGPL-3.0-or-later
// Changes of a family: whom one may move where, what then happens, what a clone may be, and what was said and done in words.
import type { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { namedBeside } from "../../../app/recordNames";
import type { Lists } from "../lists";
import { billingType, clinic, date, feeSchedule, nameFL, spaced } from "../words";

type Family = Pick<Schemas["PatientFamily"], "Guarantor" | "SuperFamily" | "SuperFamilyGuarantors">;

/** What one does to a family is done and not saved: so it is called when no answer came. */
export const inDoubt = { done: "done", again: "Try again" } as const;

type Ties = Pick<Schemas["FamilyModule"], "Family" | "SuperFamilyMembers" | "Clones">;
const numbers = (all: readonly { PatNum?: number }[] = []) => all.map((one) => one.PatNum).join();
/** Whether the super family, or the clones, are still those about which one was asked. The API takes no version for what ends them. */
export const areSame = {
  SuperFamily: (one: Ties, other: Ties): boolean =>
    one.Family.SuperFamily === other.Family.SuperFamily &&
    numbers(one.SuperFamilyMembers) === numbers(other.SuperFamilyMembers),
  Clones: (one: Ties, other: Ties): boolean => numbers(one.Clones) === numbers(other.Clones),
};
export const otherNow = "Somebody else has changed this meanwhile, so nothing was done. Look at it, and do it again.";

export type Way = "existing" | "new";

/** What is said before a move, as in the questions of the Windows app. */
export const moveFacts = (isGuarantor: boolean, way: Way): readonly { name: string; value: string }[] => [
  { name: "Popups", value: "are copied; both families keep them" },
  {
    name: "Financial notes",
    value: isGuarantor ? "of both families are combined and may need to be edited" : "are not transferred",
  },
  { name: "Super family", value: way === "new" ? "stays as it is" : "becomes that of the new family, or none" },
];

/** Why nobody can be moved into this family. */
export const moveFault = (own: Family, chosen: Family | undefined): string | undefined =>
  chosen?.Guarantor === own.Guarantor ? "This is the family that the patient is in already." : undefined;

/** Why this family can't join the super family of `own`. */
export const joinFault = (own: Family, chosen: Family | undefined): string | undefined =>
  chosen && own.SuperFamily && chosen.SuperFamily === own.SuperFamily
    ? "That patient is already part of this superfamily."
    : undefined;

/** The family heads another super family that has more families than this one. */
export const headsAnother = ({ Guarantor, SuperFamily, SuperFamilyGuarantors = [] }: Family): boolean =>
  SuperFamily === Guarantor && SuperFamilyGuarantors.length > 1;

export const headChoices: readonly {
  value: NonNullable<Operations["addToSuperFamily"]["Body"]["WhenHeadOfAnother"]>;
  title: string;
  about: string;
}[] = [
  {
    value: "MoveAll",
    title: "Yes, move all of them",
    about: "All members of the selected super family will be moved to this super family.",
  },
  {
    value: "Disband",
    title: "No, only this family",
    about:
      "The selected patient's current super family will be disbanded and only the selected patient's family will be added to this super family.",
  },
];

/** The families that came along: with a whole super family each of its families, else the chosen one. */
export const joinedOf = (
  family: Schemas["PatientFamily"],
  what: "MoveAll" | "Disband" | null,
): readonly { Guarantor: number; name: string }[] => {
  const { Guarantor, Members, SuperFamilyGuarantors = [] } = family;
  const own = Members.find((one) => one.PatNum === Guarantor) ?? {};
  const heads = what === "MoveAll" ? SuperFamilyGuarantors.filter((one) => one.PatNum !== Guarantor) : [];
  return [
    { Guarantor, name: nameFL(own) },
    ...heads.flatMap((one) => (one.PatNum ? [{ Guarantor: one.PatNum, name: nameFL(one) }] : [])),
  ];
};

/** "Appointments, Images: 3": only some are counted, and the API says them as they are. */
export function inUseText({ problem }: ApiError): string {
  const kinds = (problem.Kinds ?? []).map(({ Kind, Count }) =>
    Kind === "eForms" || Kind === "Images" ? `${Kind}: ${Count}` : Kind,
  );
  const what = kinds.join(", ") || namedBeside(problem, problem.detail);
  return `You cannot delete this patient without first deleting the following data: ${what}`;
}

type Row<N extends "Clinics" | "Defs" | "UserClinics"> = ListRows[N];

/** The clinics that somebody may see, without hidden ones, in the practice's order. */
export function clinicsOf(
  user: Pick<ListRows["Userods"], "UserNum" | "ClinicIsRestricted"> | undefined,
  clinics: readonly Row<"Clinics">[],
  own: readonly Row<"UserClinics">[],
): readonly Row<"Clinics">[] {
  const allowed = new Set(own.filter((one) => one.UserNum === user?.UserNum).map((one) => one.ClinicNum));
  return clinics
    .filter((one) => !one.IsHidden && (!user?.ClinicIsRestricted || allowed.has(one.ClinicNum)))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
}

export interface Specialty {
  /** 0: unspecified. */
  DefNum: number;
  name: string;
  /** Where such a clone may be, 0 being no clinic. Without clinics there is none to choose. */
  ClinicNums: readonly number[];
}

/**
 * What a new clone may be. A specialty that a clone has already is out. With clinics a specialty is there only where a clinic has it, and the
 * clinics that are left without any take one that is unspecified.
 */
export function specialtiesFor(
  used: readonly (number | null)[],
  defs: readonly Row<"Defs">[],
  links: readonly Schemas["DefLink"][],
  /** `null`: the practice has no clinics. */
  clinics: readonly Row<"Clinics">[] | null,
): readonly Specialty[] {
  const own = defs
    .filter((one) => one.Category === "ClinicSpecialty" && !one.IsHidden)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const isFree = (DefNum: number | null | undefined) => !used.includes(DefNum ?? 0);
  const unspecified = { DefNum: 0, name: "Unspecified" };
  if (!clinics)
    return [
      { ...unspecified, ClinicNums: [] },
      ...own
        .filter((one) => isFree(one.DefNum))
        .map((one) => ({ DefNum: one.DefNum, name: one.ItemName, ClinicNums: [] })),
    ];
  const free = links.filter((one) => one.LinkType === "ClinicSpecialty" && isFree(one.DefNum));
  const has = (ClinicNum: number, DefNum?: number) =>
    free.some((one) => one.FKey === ClinicNum && (DefNum === undefined || one.DefNum === DefNum));
  const numbers = clinics.map((one) => one.ClinicNum);
  const without = own.length > 0 ? numbers.filter((one) => !has(one)) : numbers;
  return [
    ...(without.length > 0 ? [{ ...unspecified, ClinicNums: [0, ...without] }] : []),
    ...own
      .filter((one) => free.some((link) => link.DefNum === one.DefNum))
      .map((one) => ({
        DefNum: one.DefNum,
        name: one.ItemName,
        ClinicNums: numbers.filter((number) => has(number, one.DefNum)),
      })),
  ];
}

export const noSpecialty =
  "This patient already has a clone for every Clinic Specialty available. New specialties are added in Setup, Definitions, Clinic Specialties, and a clinic gets its specialty in Lists, Clinics.";

/** The specialties that the clones have. The first of the group is the original, whose own doesn't count. */
export const usedBy = (clones: Schemas["FamilyModule"]["Clones"] = []): readonly (number | null)[] =>
  clones.slice(1).map((one) => one.Specialty);

const cloneNames: Partial<Record<string, string>> = { HmPhone: "Home Phone", WkPhone: "Work Phone", SSN: "SS#" };

function valueText(field: string, value: unknown, lists: Lists): string {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  const number = Number(value);
  if (field === "Birthdate") return date(String(value)) || "none";
  if (field === "BillingType") return billingType(lists, number);
  if (field === "FeeSched") return feeSchedule(lists, number);
  if (field === "ClinicNum") return clinic(lists, number);
  if (field === "ResponsParty") return `#${value}`;
  return spaced(String(value));
}

export interface Synced {
  PatNum: number;
  lines: readonly string[];
}

/** What synchronizing has changed, for each chart that was changed. */
export function syncedOf({ Patients }: Schemas["PatientCloneSync"], lists: Lists): readonly Synced[] {
  return Patients.map(({ PatNum, Changes, Coverage }) => ({
    PatNum,
    lines: [
      ...Changes.map(({ Field, Was, Now }) => {
        const name = cloneNames[Field] ?? spaced(Field);
        return `${name}: ${valueText(Field, Was, lists)} changed to ${valueText(Field, Now, lists)}`;
      }),
      ...(Coverage?.Lines ?? []),
      ...(Coverage?.Kept.length ? ["Insurance with a claim dated today was left as it is."] : []),
    ],
  })).filter((one) => one.lines.length > 0);
}

/** "the family of Jay Demo" */
export const familyName = ({ Guarantor, Members }: Pick<Schemas["PatientFamily"], "Guarantor" | "Members">): string =>
  `the family of ${nameFL(Members.find((one) => one.PatNum === Guarantor) ?? {})}`;
