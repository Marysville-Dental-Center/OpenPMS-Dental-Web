// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient is allergic to, for whoever prescribes: read above the drug, and held against its name. Names and RxNorm numbers are all that can be
// compared here, and the related drugs that a dentist has approved. Nobody knows all of them: so nothing ever says that a drug is safe.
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
/** The first words of its groups: a brand of two substances stands in two. */
const substancesOf = new Map<string, readonly string[]>();
for (const all of data.sameSubstance.groups)
  for (const one of all) substancesOf.set(one, [...(substancesOf.get(one) ?? []), all[0] ?? one]);
/** Related drugs, as amoxicillin and penicillin: only the groups that a dentist has approved, the narrower ones first. */
interface Family {
  name: string;
  /** "a penicillin" */
  oneOfThem: string;
  members: readonly string[];
  approved: boolean;
  /** Other words for a mixed group. */
  say?: string;
}
export type Families = readonly Family[];
export const familiesIn = (groups: Families): Families =>
  groups.filter((one) => one.approved).toSorted((one, other) => one.members.length - other.members.length);
const approved = familiesIn(data.families.groups);
export const comparesFamilies = approved.length > 0;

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
      .flatMap((one) => substancesOf.get(one) ?? one),
  );

/** What stands between two names. `""`: a word of one is in the other, which needs no explanation. `null`: nothing that is known here. */
function reasonFor(drug: string, allergy: string, families: Families): string | null {
  const [mine, theirs] = [wordsOf(drug), wordsOf(allergy)];
  // Two that have only common words are compared whole: "Potassium" and "potassium".
  if (mine.size === 0 && theirs.size === 0) {
    const whole = allWordsOf(drug).join(" ");
    return whole !== "" && whole === allWordsOf(allergy).join(" ") ? "" : null;
  }
  if ([...mine].some((word) => theirs.has(word))) return "";
  for (const { members, oneOfThem, say } of families) {
    const own = members.find((one) => mine.has(one));
    const other = members.find((one) => theirs.has(one));
    if (!own || !other) continue;
    if (say) return say.replace("{drug}", own).replace("{allergy}", other);
    // Nobody is told that penicillin is a penicillin.
    return `${oneOfThem.split(" ").includes(own) ? other : own} is ${oneOfThem}`;
  }
  return null;
}

export interface Drug {
  name: string;
  /** Its RxNorm number, where the template or the stored prescription has one. */
  RxCui?: number | null | undefined;
}
/** An allergy that is asked about, and why, where the names alone don't say it. */
export interface Match {
  allergy: Allergy;
  why: string;
}
/** Those whose name has a word of the drug's, or the other way round; those of the same RxNorm number; and those of a related drug. */
export function matchesOf(
  { name, RxCui }: Drug,
  { all }: Allergies,
  medications: Medications,
  families = approved,
): readonly Match[] {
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
  return all.flatMap((allergy) => {
    if (allergy.numbers.some((number) => numbers.has(number))) return { allergy, why: "" };
    const reasons = allergy.names
      .flatMap((theirs) => names.map((mine) => reasonFor(mine, theirs, families)))
      .filter((one) => one !== null);
    return reasons.length > 0 ? { allergy, why: reasons.includes("") ? "" : (reasons[0] ?? "") } : [];
  });
}

/**
 * "Codeine 30 mg: this patient is allergic to Codeine (Hives)." Of a related drug it says what is known, and no more: "... is allergic to Penicillin
 * (Rash), and amoxicillin is a penicillin." Nothing without a match.
 */
export function matchWords(drug: string, matches: readonly Match[]): string {
  const same = matches.filter((one) => !one.why).map((one) => one.allergy.text);
  const sentences = [
    ...(same.length > 0 ? [`allergic to ${same.join(" and ")}.`] : []),
    ...matches.filter((one) => one.why).map(({ allergy, why }) => `allergic to ${allergy.text}, and ${why}.`),
  ];
  return sentences.length === 0
    ? ""
    : `${drug.trim() || "This drug"}: ${sentences.map((one, at) => (at === 0 ? `this patient is ${one}` : `This patient is also ${one}`)).join(" ")}`;
}
export const question = (words: string): string => `${words} Prescribe it anyway?`;
/** Before stored ones go on paper, a paragraph each: `found` are the sentences about them, `count` is how many would be printed. */
export const printQuestion = (found: readonly string[], count: number): readonly string[] =>
  count === 1 ? found.map(question) : [...found, `Print all ${count} anyway? With No none of them is printed.`];
