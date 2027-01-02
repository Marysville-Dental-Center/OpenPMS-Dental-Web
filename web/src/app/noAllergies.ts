// SPDX-License-Identifier: AGPL-3.0-or-later
// An entry in a patient's list of allergies that says there are none. It is no allergy, and no alert. An empty list is something else: nobody has
// asked yet, or nothing is active. So that one is never said in these words.
export const noKnownAllergies = "No known allergies";

/** How a practice may have called its entry. The same as in modules/prescriptions/allergy-words.json; a test there compares them. */
export const namesOfNone: readonly string[] = [
  "none",
  "no allergies",
  "no allergy",
  "no known allergies",
  "no known allergy",
  "no drug allergies",
  "no drug allergy",
  "no known drug allergies",
  "no known drug allergy",
  "no medication allergies",
  "no medication allergy",
  "no known medication allergies",
  "no known medication allergy",
  "nka",
  "nkda",
];
const names = new Set(namesOfNone);
const isNoneName = (name: string) => names.has(name.trim().toLowerCase().replace(/\.$/, ""));

/** By the practice's own entry (preference `AllergiesIndicateNone`), or by its name, or by what was typed with "Other". */
export const saysNoAllergies = (name: string, said: string, isPracticesEntry = false): boolean =>
  isPracticesEntry || isNoneName(name) || (name.trim().toLowerCase() === "other" && isNoneName(said));
