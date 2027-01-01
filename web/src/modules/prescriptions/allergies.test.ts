// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { allergiesOf, byNumber, matchesOf, matchWords, printQuestion, question } from "./allergies";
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

test.each((cases as Case[]).map((one) => [`${one.allergies.map(({ name }) => name).join(", ")} | ${one.drug}`, one]))(
  "%s",
  (_, one) => {
    const { allergies, medications } = read(one as Case);
    const { drug, drugRxNorm, words: asked, asks } = one as Case;
    const said = matchWords(drug, matchesOf({ name: drug, RxCui: drugRxNorm }, allergies, medications));
    expect(said ? question(said) : null).toBe(asked);
    expect(said !== "").toBe(asks);
  },
);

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

test("a family of drugs is one line in a table, once somebody has decided it", () => {
  const Allergies = [of("PCN", { AllergyDefNum: 2 })];
  const allergies = allergiesOf({ Allergies }, new Map(), 0);
  const drug = { name: "Amoxicillin 500 mg" };
  expect(matchesOf(drug, allergies, new Map())).toEqual([]);
  expect(matchesOf(drug, allergies, new Map(), [["penicillin", "amoxicillin"]])).toHaveLength(1);
});

test("the words are written as they are compared: small letters, no accents, each once, and no common one stands for a substance", () => {
  const { common, sameSubstance, families, none } = words;
  const groups = [...sameSubstance.groups, ...(families.groups as string[][])];
  for (const word of [...common.words, ...groups.flat()]) expect(word).toMatch(/^[a-z]{3,}$/);
  for (const name of none.names) expect(name).toBe(name.toLowerCase().trim());
  const all = [...common.words, ...sameSubstance.groups.flat()];
  expect(new Set(all).size).toBe(all.length);
});
