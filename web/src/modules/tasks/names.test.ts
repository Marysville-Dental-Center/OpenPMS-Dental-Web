// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { named, stored } from "./names";

const claim = {
  Kind: "Claim",
  Num: 12,
  Text: "claim #12",
  Name: "claim of 01/04/2027, Example Dental",
  Short: "claim of 01/04/2027",
} as const;
const secret = { Kind: "Patient", Num: 7, Text: "patient #7", Name: "Sample", Withheld: true } as const;

test("a name takes the place of the number, and goes back as the number", () => {
  const shown = named("Call about claim #12 and claim #123.\nClaim #12 again", [claim]);
  expect(shown.text).toBe(
    "Call about claim of 01/04/2027, Example Dental and claim #123.\nClaim of 01/04/2027, Example Dental again",
  );
  expect(stored(shown.text, shown.spans)).toBe("Call about claim #12 and claim #123.\nClaim #12 again");
  expect(stored(`Today: ${shown.text}!`, shown.spans)).toBe(
    "Today: Call about claim #12 and claim #123.\nClaim #12 again!",
  );
  // Who takes a name out takes the record out; the others stay.
  expect(stored("Claim of 01/04/2027, Example Dental again", shown.spans)).toBe("Claim #12 again");
  expect(named("claim #12", [claim], { isShort: true }).text).toBe("Claim of 01/04/2027");
});

test("what may not be known stays a number", () => {
  expect(named("About patient #7", [secret]).text).toBe("About patient #7");
  expect(named("About nothing").text).toBe("About nothing");
});
