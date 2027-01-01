// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient is allergic to, for whoever prescribes: read above the drug, and held against its name. Names and RxNorm numbers are all that can be
// compared here. Whether two drugs are of one family, as penicillin and amoxicillin, no name says: so nothing ever says that a drug is safe.
// The rule stands as cases in allergy-cases.json, by which the Windows app asks the same.
import type { Schemas } from "../../api/types";
import data from "./allergy-words.json";

type History = Pick<Schemas["ChartModuleHealthHistory"], "Allergies">;
type Medication = Pick<Schemas["Medication"], "MedicationNum" | "MedName" | "GenericNum" | "RxCui">;
export type Medications = ReadonlyMap<number, Medication>;

export interface Allergy {
  /** As the Chart has it, with the reaction: "Codeine (Hives)"; "Other (made-up nuts)". */
  text: string;
  /** What a drug is compared with: its name, for "Other" the patient's own words, and the names of the medication that the practice's list links to it. */
  names: readonly string[];
  /** The RxNorm numbers of that medication and of its generic one. */
  numbers: readonly number[];
}
/** `isNone`: somebody has entered that there are no known ones. Without that and without any, nobody has asked yet. */
export interface Allergies {
  all: readonly Allergy[];
  isNone: boolean;
}

const isOther = (name: string) => name.toLowerCase() === "other";
const none = new Set(data.none.names);
const isNoneName = (name: string) => none.has(name.trim().toLowerCase().replace(/\.$/, ""));

/** The medication with this number and its generic one, each once. */
const withGeneric = (number: number | null | undefined, medications: Medications): readonly Medication[] => {
  const one = medications.get(number ?? 0);
  const generic = medications.get(one?.GenericNum ?? 0);
  return [...new Set([one, generic])].filter((each) => each !== undefined);
};
export const byNumber = (medications: readonly Medication[]): Medications =>
  new Map(medications.map((one) => [one.MedicationNum ?? 0, one]));

/** The active ones. `noneNum`: the entry of the practice's list that stands for no allergies (AllergiesIndicateNone). */
export function allergiesOf({ Allergies }: History, medications: Medications, noneNum: number): Allergies {
  const active = Allergies.filter(({ Allergy }) => Allergy.StatusIsActive !== false).map(({ Allergy, AllergyDef }) => {
    const name = AllergyDef?.Description?.trim() || "An allergy without a name";
    const said = Allergy.Reaction?.trim() ?? "";
    const linked = withGeneric(AllergyDef?.MedicationNum, medications);
    return {
      isNone:
        (noneNum > 0 && Allergy.AllergyDefNum === noneNum) || isNoneName(name) || (isOther(name) && isNoneName(said)),
      text: said ? `${name} (${said})` : isOther(name) ? `${name} (without saying what)` : name,
      // One without an entry in the list, or called "Other", has only what was typed.
      names: [isOther(name) || !AllergyDef ? said : name, ...linked.map((one) => one.MedName ?? "")].filter(Boolean),
      numbers: linked.flatMap((one) => one.RxCui || []),
    };
  });
  const all = active.filter((one) => !one.isNone).map(({ text, names, numbers }) => ({ text, names, numbers }));
  return { all, isNone: all.length === 0 && active.length > 0 };
}

// ---- Against a drug -----------------------------------------------------------------------------------------------------------------------

// The words stand in allergy-words.json, which the Windows app and the server's check read too.
const common = new Set(data.common.words);
const substanceOf = new Map(
  data.sameSubstance.groups.flatMap((all) => all.map((one) => [one, all[0] ?? one] as const)),
);
/** Substances of one family, as amoxicillin and penicillin. There are none until a dentist has decided which. */
export type Families = readonly (readonly string[])[];
const decided: Families = data.families.groups;

/** Small letters without accents; whatever isn't a letter parts two words. Short ones say nothing. */
const allWordsOf = (name: string): readonly string[] =>
  (
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/\p{L}+/gu) ?? []
  ).filter((one) => one.length >= data.shortestWord.letters);
/** "Penicillins" counts as "penicillin". There is no other likeness by spelling. */
const wordsOf = (name: string): ReadonlySet<string> =>
  new Set(
    allWordsOf(name)
      .filter((one) => !common.has(one))
      .map((one) => (one.length >= data.plural.letters ? one.replace(/s$/, "") : one))
      .map((one) => substanceOf.get(one) ?? one),
  );

function isAlike(one: string, other: string, families: Families): boolean {
  const [mine, theirs] = [wordsOf(one), wordsOf(other)];
  // Two that have only common words are compared whole: "Potassium" and "potassium".
  if (mine.size === 0 && theirs.size === 0) {
    const whole = allWordsOf(one).join(" ");
    return whole !== "" && whole === allWordsOf(other).join(" ");
  }
  return [...mine].some(
    (word) => theirs.has(word) || families.some((all) => all.includes(word) && all.some((kin) => theirs.has(kin))),
  );
}

export interface Drug {
  name: string;
  /** Its RxNorm number, where the template or the stored prescription has one. */
  RxCui?: number | null | undefined;
}
/** Those whose name has a word of the drug's, or the other way round; and those of the same RxNorm number. */
export function matchesOf(
  { name, RxCui }: Drug,
  { all }: Allergies,
  medications: Medications,
  families = decided,
): readonly Allergy[] {
  // A brand of the practice's list stands for its generic drug too: the whole of its name has to be there.
  const own = wordsOf(name);
  const listed = [...medications.values()].filter((one) => {
    if (RxCui && one.RxCui === RxCui) return true;
    const words = wordsOf(one.MedName ?? "");
    return words.size > 0 && [...words].every((word) => own.has(word));
  });
  const same = listed.flatMap((one) => withGeneric(one.MedicationNum, medications));
  const names = [name, ...same.map((one) => one.MedName ?? "")];
  const numbers = new Set([RxCui, ...same.map((one) => one.RxCui)].filter(Boolean));
  return all.filter(
    (one) =>
      one.numbers.some((number) => numbers.has(number)) ||
      one.names.some((theirs) => names.some((mine) => isAlike(theirs, mine, families))),
  );
}

/** "Codeine 30 mg: this patient is allergic to Codeine (Hives)." Nothing without a match. */
export const matchWords = (drug: string, matches: readonly Allergy[]): string =>
  matches.length === 0
    ? ""
    : `${drug.trim() || "This drug"}: this patient is allergic to ${matches.map(({ text }) => text).join(" and ")}.`;
export const question = (words: string): string => `${words} Prescribe it anyway?`;
/** Before stored ones go on paper, a paragraph each: `found` are the sentences about them, `count` is how many would be printed. */
export const printQuestion = (found: readonly string[], count: number): readonly string[] =>
  count === 1 ? found.map(question) : [...found, `Print all ${count} anyway? With No none of them is printed.`];
