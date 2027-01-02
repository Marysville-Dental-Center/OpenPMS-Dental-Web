// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import { namesOfNone } from "../../app/noAllergies";
import {
  allergiesOf,
  byNumber,
  comparesFamilies,
  type Families,
  familiesIn,
  matchesOf,
  matchWords,
  printQuestion,
  question,
} from "./allergies";
import { cases, printing } from "./allergy-cases.json";
import words from "./allergy-words.json";

interface Linked {
  name: string;
  RxNorm: number;
  generic?: Linked;
}
interface Case {
  why: string;
  allergies: { name: string; reaction: string; isActive: boolean; medication?: Linked }[];
  drug: string;
  drugRxNorm?: number;
  /** Others of the practice's list. */
  medications?: Linked[];
  asks: boolean;
  words: string | null;
  /** Of related drugs: what is asked once the list is approved. */
  isUndecided?: boolean;
  wordsWhenApproved?: string;
}

/** As the practice's list would have them, and the patient's allergies with them. */
function read({ allergies, medications = [] }: Case) {
  const list: { MedicationNum: number; MedName: string; GenericNum: number; RxCui: number }[] = [];
  const add = ({ name, RxNorm, generic }: Linked): number => {
    const there = list.find((one) => one.MedName === name);
    if (there) return there.MedicationNum;
    const MedicationNum = list.length + 1;
    const one = { MedicationNum, MedName: name, GenericNum: MedicationNum, RxCui: RxNorm };
    list.push(one);
    if (generic) one.GenericNum = add(generic);
    return MedicationNum;
  };
  for (const one of medications) add(one);
  const Allergies = allergies.map(({ name, reaction, isActive, medication }, at) => ({
    Allergy: { AllergyNum: at + 1, AllergyDefNum: at + 50, Reaction: reaction, StatusIsActive: isActive },
    AllergyDef: { Description: name, MedicationNum: medication ? add(medication) : 0 },
  }));
  const all = byNumber(list);
  return { medications: all, allergies: allergiesOf({ Allergies }, all, 0) };
}

/** As it will be when a dentist has approved every group. */
const all = familiesIn(words.families.groups.map((one) => ({ ...one, approved: true })));

describe.each(
  (cases as Case[]).map((one) => [`${one.allergies.map(({ name }) => name).join(", ")} | ${one.drug}`, one]),
)("%s", (_, given) => {
  const one = given as Case;
  const { allergies, medications } = read(one);
  const drug = { name: one.drug, RxCui: one.drugRxNorm };
  const asked = (families?: typeof all) => {
    const said = matchWords(one.drug, matchesOf(drug, allergies, medications, families));
    return said ? question(said) : null;
  };
  test("with what is approved now", () => {
    expect(asked()).toBe(one.words);
    expect(asked() !== null).toBe(one.asks);
  });
  test("with every group approved", () => {
    expect(asked(all)).toBe(one.isUndecided ? one.wordsWhenApproved : one.words);
  });
});

test.each(printing.map((one) => [one.why, one] as const))("on paper: %s", (_, { allergies, drugs, words: asked }) => {
  const all = allergiesOf(historyOf(allergies), new Map(), 0);
  const said = drugs.map((name) => matchWords(name, matchesOf({ name }, all, new Map()))).filter(Boolean);
  expect(said.length > 0 ? printQuestion([...new Set(said)], drugs.length) : null).toEqual(asked);
});
const historyOf = (allergies: Case["allergies"]) => ({
  Allergies: allergies.map(({ name, reaction, isActive }, at) => ({
    Allergy: { AllergyDefNum: at + 50, Reaction: reaction, StatusIsActive: isActive },
    AllergyDef: { Description: name },
  })),
});

const of = (Description: string, more: object = {}) => ({
  Allergy: { AllergyDefNum: 7, StatusIsActive: true, Reaction: "", ...more },
  AllergyDef: { Description },
});
test("none are known, and nobody has asked, are two different things; one real allergy counts beside an entry for none", () => {
  const read = (...Allergies: ReturnType<typeof of>[]) => allergiesOf({ Allergies }, new Map(), 7);
  expect(read()).toEqual({ all: [], isNone: false });
  expect(read(of("The practice's own words for none"))).toEqual({ all: [], isNone: true });
  expect(read(of("NKA", { AllergyDefNum: 1 })).isNone).toBe(true);
  const both = read(of("None"), of("Codeine", { AllergyDefNum: 2 }));
  expect([both.all.map(({ text }) => text), both.isNone]).toEqual([["Codeine"], false]);
  // Only an old one: nobody knows how it is now.
  expect(read(of("Codeine", { AllergyDefNum: 2, StatusIsActive: false }))).toEqual({ all: [], isNone: false });
});

test("one whose entry is gone from the practice's list is still said", () => {
  const Allergies = [{ Allergy: { AllergyDefNum: 9, StatusIsActive: true, Reaction: "codeine" }, AllergyDef: null }];
  const { all } = allergiesOf({ Allergies }, new Map(), 0);
  expect(all[0]?.text).toBe("An allergy without a name (codeine)");
  expect(matchesOf({ name: "Codeine" }, { all, isNone: false }, new Map())).toHaveLength(1);
});

test("a group counts only once it is approved, and the narrower one first", () => {
  const { groups } = words.families;
  expect(familiesIn(groups.map((one) => ({ ...one, approved: false })))).toEqual([]);
  expect(comparesFamilies).toBe(groups.some((one) => one.approved));
  const sizes = all.map((one) => one.members.length);
  expect(sizes).toEqual(sizes.toSorted((one, other) => one - other));
});

test("the members are words as they are compared: the first of their group, and no brand", () => {
  const later = words.sameSubstance.groups.flatMap((all) => all.slice(1));
  for (const { members, oneOfThem, say } of words.families.groups as Families) {
    expect(new Set(members).size).toBe(members.length);
    for (const one of members) {
      expect(one).toMatch(/^[a-z]{3,}$/);
      expect(one).not.toMatch(/s$/);
      expect([...later, ...words.common.words]).not.toContain(one);
    }
    expect(oneOfThem).toMatch(/^an? /);
    if (say) expect([say.includes("{drug}"), say.includes("{allergy}")]).toEqual([true, true]);
  }
});

test("the words are written as they are compared: small letters, no accents, each once, and no common one stands for a substance", () => {
  const { common, sameSubstance, none } = words;
  for (const word of [...common.words, ...sameSubstance.groups.flat()]) expect(word).toMatch(/^[a-z]{3,}$/);
  for (const name of none.names) expect(name).toBe(name.toLowerCase().trim());
  const firsts = sameSubstance.groups.map(([one]) => one);
  expect(new Set(firsts).size).toBe(firsts.length);
  const others = new Set(sameSubstance.groups.flatMap((all) => all.slice(1)));
  // A brand may stand in two groups, but never for a substance and as one.
  for (const one of firsts) expect(others.has(one ?? "")).toBe(false);
  for (const one of common.words) expect([...firsts, ...others]).not.toContain(one);
  expect(new Set(common.words).size).toBe(common.words.length);
});

test("the patient's header and the book know the same names for no allergies", () => {
  expect(namesOfNone).toEqual(words.none.names);
});
