// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { named, partsOf, type Reference } from "./recordNames";

const claim = (Num: number, Name?: string, more: Partial<Reference> = {}): Reference => ({
  Kind: "Claim",
  Num,
  Text: `claim ${Num}`,
  ...(Name !== undefined && { Name }),
  ...more,
});

test("a record stands by its name, as a whole word, in capitals or not, and no name within another one", () => {
  const all = [claim(12, "the claim of Ines"), claim(123, "the claim of Jon")];
  expect(named("Claim 12 and claim 123 wait. Claim 12 first.", all)).toBe(
    "The claim of Ines and the claim of Jon wait. The claim of Ines first.",
  );
  expect(named("claim 1234", all)).toBe("claim 1234");
  expect(named("claim 1, claim 2", [claim(1, "Claim 2"), claim(2, "Jon")])).toBe("Claim 2, Jon");
});

test("without a name, or for who may not know it, the words stay", () => {
  expect(named("claim 1", [claim(1)])).toBe("claim 1");
  expect(named("claim 1", [claim(1, "Ines", { Withheld: true })])).toBe("claim 1");
  expect(named("claim 1", undefined)).toBe("claim 1");
  expect(named(null)).toBe("");
});

test("the short name where one is there, and the words that each name stands for", () => {
  const one = claim(1, "the claim of Ines of 01/04/2027", { Short: "the claim of 01/04/2027" });
  expect(named("See claim 1.", [one], { isShort: true })).toBe("See the claim of 01/04/2027.");
  expect(partsOf("See claim 1.", [one])[1]).toMatchObject({ words: "claim 1", of: { Num: 1 } });
});
