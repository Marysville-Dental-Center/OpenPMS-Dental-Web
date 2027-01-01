// SPDX-License-Identifier: AGPL-3.0-or-later
// Family relationships: those of the whole family are saved with the patient, so all changes are made in the list first.
import type { Schemas } from "../../../api/types";
import type { Draft } from "./draft";

export type Guardian = Schemas["PatientEditGuardian"];
type Relationship = Schemas["GuardianRelationship"];
type Window = Schemas["PatientEditWindow"];

/** By name. None is only for what comes from a form. */
export const relationships: readonly Exclude<Relationship, "None">[] = [
  "Brother",
  "CareGiver",
  "Child",
  "Father",
  "FosterChild",
  "Friend",
  "Grandchild",
  "Grandfather",
  "Grandmother",
  "Grandparent",
  "Guardian",
  "LifePartner",
  "Mother",
  "Other",
  "Parent",
  "Self",
  "Sibling",
  "Sister",
  "Sitter",
  "Spouse",
  "Stepchild",
  "Stepfather",
  "Stepmother",
];

/** Those of one patient, as the window lists them. */
export const ofPatient = (all: readonly Guardian[], PatNum: number): readonly Guardian[] =>
  all.filter((one) => one.PatNumChild === PatNum);

/** What a new one begins with. A child's is a guardian unless one says otherwise. */
export const newRelationship = (PatNumChild: number, position: Draft["Position"]): Guardian => ({
  PatNumChild,
  PatNumGuardian: 0,
  Relationship: "Father",
  IsGuardian: position === "Child",
});

export function checkRelationship({ PatNumGuardian, Relationship }: Guardian): string | undefined {
  if (!PatNumGuardian) return "Please select a family member.";
  return Relationship === "None" ? "Please select a relationship." : undefined;
}

const unchanged = (why: string) => ({ fault: `${why}\nFamily relationships will not be changed.` });

export const replaceQuestion = "Replace existing relationships with default relationships for entire family?";

/**
 * Defaults: each child with the eldest woman and the eldest man of the family, both ways. They take the place of all that the family has. The
 * position of the patient counts as it is chosen now.
 */
export function defaultRelationships(
  { Patient: { PatNum }, Family, MemberFacts }: Pick<Window, "Patient" | "Family" | "MemberFacts">,
  position: Draft["Position"],
): { guardians: readonly Guardian[] } | { fault: string } {
  const isChild = (one: Schemas["Patient"]) => (one.PatNum === PatNum ? position : one.Position) === "Child";
  const ageOf = (one: Schemas["Patient"]) => MemberFacts.find((facts) => facts.PatNum === one.PatNum)?.AgeYears ?? 0;
  const children = Family.Members.filter(isChild);
  const adults = Family.Members.filter((one) => !isChild(one));
  const eldest = (gender: Schemas["PatientGender"]) =>
    adults
      .filter((one) => one.Gender === gender)
      .reduce<Schemas["Patient"] | undefined>(
        (found, one) => (found && ageOf(found) >= ageOf(one) ? found : one),
        undefined,
      );
  if (adults.length === 0) return unchanged("No adults found.");
  if (children.length === 0) return unchanged("No children found.");
  const parents = (
    [
      [eldest("Female"), "Mother"],
      [eldest("Male"), "Father"],
    ] as const
  ).flatMap(([parent, Relationship]) => (parent?.PatNum ? [{ parent: parent.PatNum, Relationship }] : []));
  if (parents.length === 0) return unchanged("No male or female adults found.");
  return {
    guardians: children.flatMap(({ PatNum: child = 0 }) =>
      parents.flatMap(({ parent, Relationship }): Guardian[] => [
        { PatNumChild: parent, PatNumGuardian: child, Relationship: "Child", IsGuardian: false },
        { PatNumChild: child, PatNumGuardian: parent, Relationship, IsGuardian: true },
      ]),
    ),
  };
}
