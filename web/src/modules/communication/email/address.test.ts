// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { ListRows } from "../../../app/lists";
import {
  autographOf,
  behind,
  fromText,
  isAddress,
  isFormatted,
  join,
  nameIn,
  offered,
  simple,
  split,
  usual,
  withAutograph,
} from "./address";

const address = (EmailAddressNum: number, EmailUsername: string, more: Partial<ListRows["EmailAddresses"]> = {}) =>
  ({ EmailAddressNum, EmailUsername, SenderAddress: "", UserNum: null, ...more }) as ListRows["EmailAddresses"];
const autograph = (EmailAddress: string, AutographText = "Example Dental Practice") =>
  ({ EmailAutographNum: 1, Description: "", EmailAddress, AutographText }) as ListRows["EmailAutographs"];

test("several addresses in one line, with names that have a comma", () => {
  expect(split('"Demo, Ines" <ines@example.com>; jon@example.com,, leo@example.com ')).toEqual([
    '"Demo, Ines" <ines@example.com>',
    "jon@example.com",
    "leo@example.com",
  ]);
  expect(split("")).toEqual([]);
  expect(split(join(['"Demo, Ines" <ines@example.com>', "jon@example.com"]))).toHaveLength(2);
  expect(simple("Ines Demo <ines@example.com>")).toBe("ines@example.com");
  expect(simple(" ines@example.com ")).toBe("ines@example.com");
  expect(nameIn('"Demo, Ines" <ines@example.com>')).toBe("Demo, Ines");
  expect(["ines@example.com", "Ines <ines@example.com>"].every(isAddress)).toBe(true);
  expect(["ines", "ines@", "a b@example.com", "a@b@example.com", ""].some(isAddress)).toBe(false);
});

test("From: one's own, else the clinic's, else the practice's, else the first of nobody", () => {
  const [practice, clinics, mine, other] = [
    address(1, "office@example.com"),
    address(2, "north@example.com", { SenderAddress: "north@example.com" }),
    address(3, "me@example.com", { UserNum: 7 }),
    address(4, "other@example.com", { UserNum: 8 }),
  ] as const;
  const all = [other, practice, clinics, mine];
  const clinic = { ClinicNum: 5, EmailAddressNum: 2, EmailAliasOverride: "North Side" };
  expect(usual(all, 7, clinic, 1)).toBe(mine);
  expect(usual(all, 9, clinic, 1)).toBe(clinics);
  expect(usual(all, 9, undefined, 1)).toBe(practice);
  expect(usual(all, 9, undefined, 0)).toBe(practice);
  expect(usual([other], 9, undefined, 0)).toBeUndefined();
  // Nobody is offered a colleague's.
  expect(offered(all, 7, clinic, 1)).toEqual([clinics, practice, mine]);
  expect(fromText(clinics, clinic)).toBe("North Side <north@example.com>");
  expect(fromText({ ...clinics, SenderAddress: "N <north@example.com>" }, clinic)).toBe("N <north@example.com>");
  expect(fromText(practice, clinic)).toBe("office@example.com");
  expect(behind(all, "North Side <NORTH@example.com>")).toBe(clinics);
  expect(behind(all, "")).toBeUndefined();
});

test("the autograph of the address, below the text and only once", () => {
  const from = address(1, "office@example.com");
  const own = autograph("billing@example.com, Office@example.com");
  expect(autographOf([autograph("lab@example.com"), own], from)).toBe(own);
  expect(autographOf([autograph("")], address(1, ""))).toBeUndefined();
  const text = withAutograph("Hello", own);
  expect(text).toBe("Hello\n\nExample Dental Practice");
  expect(withAutograph(`${text}\n`, own)).toBe(`${text}\n`);
  expect(isFormatted(own)).toBe(false);
  expect(isFormatted(autograph("", "<b>Example</b>"))).toBe(true);
  expect(isFormatted(autograph("", "[[img:logo.PNG]]"))).toBe(true);
  expect(isFormatted(autograph("", "Mail <office@example.com>"))).toBe(false);
});
