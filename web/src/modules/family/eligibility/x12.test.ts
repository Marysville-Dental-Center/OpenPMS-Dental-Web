// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { masked, messageOf } from "./x12";

const start = `ISA*00*${" ".repeat(10)}*00*${" ".repeat(10)}*ZZ*${"EX".padEnd(15)}*ZZ*${"EX".padEnd(15)}*261201*0900*^*00501*000000001*0*T*:~`;
const textOf = (body: string, hidden: Parameters<typeof masked>[1]) => {
  const message = messageOf(start + body);
  return message
    ? masked(message, hidden)
        .segments.slice(1)
        .map((one) => one.join("*"))
    : [];
};
const nothing = { birthdate: false, ssn: false };
const all = { birthdate: true, ssn: true };

test("the first line names the signs by which the others are cut, with or without new lines", () => {
  const message = messageOf(`${start}\r\nEB*1~\nEB*C~`);
  expect(message?.segments.slice(1)).toEqual([
    ["EB", "1"],
    ["EB", "C"],
  ]);
  expect(message).toMatchObject({ component: ":", repetition: "^" });
  expect(messageOf("")).toBeNull();
  expect(messageOf("ISA*too short~")).toBeNull();
});

test("who it is and the member number never stand in the raw text, and the payer's name does", () => {
  const lines = textOf("NM1*PR*2*EXAMPLE PLAN~NM1*IL*1*EXAMPLE*ALEX*Q***MI*EX-123~", nothing);
  expect(lines).toEqual(["NM1*PR*2*EXAMPLE PLAN", "NM1*IL*1*xxxxxxx*xxxx*x***MI*xx-xxx"]);
});

test("a birth date and a Social Security number stand there only for those who may see them", () => {
  const body = "DMG*D8*19800101*F~REF*SY*000-00-1234~MSG*000001234~REF*EJ:SY:000001234~";
  expect(textOf(body, nothing)).toEqual(body.split("~").slice(0, -1));
  expect(textOf(body, all)).toEqual([
    "DMG*D8*xxxxxxxx*F",
    "REF*SY*xxxxx1234",
    // The same number once more, without saying what it is.
    "MSG*xxxxx1234",
    "REF*EJ:SY:xxxxx1234",
  ]);
});
