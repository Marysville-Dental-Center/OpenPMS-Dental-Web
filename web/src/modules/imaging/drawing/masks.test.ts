// SPDX-License-Identifier: AGPL-3.0-or-later
// The cases of the Windows app's own test (PictureTextMaskDbTests.cs, WithoutTheValues_...), and what only this program does. Invented data.
import { expect, test } from "vitest";
import type { Drawing } from "../changes/drawings";
import { shownDrawing, shownSlotText, shownText } from "./masks";

const both = { birthdate: true, ssn: true };
const date = { birthdate: true, ssn: false };
const number = { birthdate: false, ssn: true };

test.each([
  ["3/17/1984", "x/xx/xxxx"],
  ["3/17/84", "x/xx/xx"],
  ["17.03.1984", "xx.xx.xxxx"],
  ["84-03-17", "xx-xx-xx"],
  ["1984-03-17 09:15", "xxxx-xx-xx 09:15"],
  ["19840317", "xxxxxxxx"],
  ["03171984", "xxxxxxxx"],
  ["031784", "xxxxxx"],
  ["3 17 1984", "x xx xxxx"],
  ["1984 3 17", "xxxx x xx"],
  ["Mar 17, 1984", "xxx xx, xxxx"],
  ["March 17th 1984", "xxxxx xxxx xxxx"],
  ["17 March 1984", "xx xxxxx xxxx"],
  ["17-Mar-84", "xx-xxx-xx"],
  ["17Mar1984", "xxxxxxxxx"],
  ["1984 Mar 17", "xxxx xxx xx"],
  ["Sept. 5, 2012", "xxxx. x, xxxx"],
  ["taken 12/01/2026 by JD", "taken xx/xx/xxxx by JD"],
  ["DOB 03/17/1984, #14, 12.5 mm", "DOB xx/xx/xxxx, #14, 12.5 mm"],
  ["Mar 17, 1984; #14", "xxx xx, xxxx; #14"],
  // By the word before it, though it has no date's shape.
  ["DOB: 1984-17-3", "DOB: xxxx-xx-x"],
  ["born 99/99/1984", "born xx/xx/xxxx"],
])("a date is hidden: %s", (text, shown) => {
  expect(shownText(text, both)).toBe(shown);
  expect(shownText(text, date)).toBe(shown);
  expect(shownText(text, number)).toBe(text);
});

test.each([
  ["000-45-1234", "xxx-xx-1234"],
  ["000 45 1234", "xxx xx 1234"],
  ["000451234", "xxxxx1234"],
  ["SSN 1234", "SSN xxxx"],
  ["SSN 000-45-1234", "SSN xxx-xx-1234"],
  ["SSN000451234", "SSNxxxxx1234"],
  ["SS# 1234", "SS# xxxx"],
  ["ssn: ***-**-1234", "ssn: ***-**-xxxx"],
  // By the word before it, and then wherever it stands.
  ["Member ID 000-451234, 000.451234", "Member ID xxx-xx1234, xxx.xx1234"],
])("a Social Security number is hidden: %s", (text, shown) => {
  expect(shownText(text, both)).toBe(shown);
  expect(shownText(text, number)).toBe(shown);
  expect(shownText(text, date)).toBe(text);
});

test.each([
  ...[
    "#14",
    "14, 19, 30",
    "#3-14",
    "3 14 19",
    "12.5 mm",
    "14 mm x 9.5 mm",
    "May 5, 14 mm",
    "1984",
    "in 1984",
    "03/1984",
  ],
  ...[
    "Mar 1984",
    "9:15",
    "09:15:30",
    "70 kV, 7 mA, 0.12 s",
    "70kV 0.080s 1024x1536",
    "1:1",
    "2/3",
    "100%",
    "13/45/1984",
  ],
  ...["99.99.99", "Plan 2026: #8, #9", "206-555-0101", "ISO 12345", "3.2 mm; mesial", "Exposure 160 ms", "0.123456"],
  ...["Line 1\r\n#5", "", "Upper left, tooth 14", "born\n99/99/1984"],
])("anything else stays: %s", (text) => {
  expect(shownText(text, both)).toBe(text);
});

test("each right by itself, and the words of the image analysis", () => {
  const text = "3/17/1984 000-45-1234";
  expect(shownText(text, number)).toBe("3/17/1984 xxx-xx-1234");
  expect(shownText(text, date)).toBe("x/xx/xxxx 000-45-1234");
  expect(shownText(text, { birthdate: false, ssn: false })).toBe(text);

  const written: Drawing = { ImageDrawNum: 1, DrawType: "Text", DrawText: `25,123;${text}; #14` };
  const shown = shownDrawing(written, both);
  expect(shown).toEqual({ ...written, DrawText: "25,123;x/xx/xxxx xxx-xx-1234; #14" });
  expect(written.DrawText).toContain(text);
  expect(shownDrawing(written, { birthdate: false, ssn: false })).toBe(written);
  const found: Drawing = { ...written, Finding: { Service: "Pearl", Layer: 1 } };
  expect(shownDrawing(found, both)).toBe(found);
});

test("a text of a mount: its two fields have their mask, and what somebody typed there", () => {
  const TextShowing = "[NameLF]\r\n[Birthdate] [birthdate_yyyyMMdd] [SSN]\r\nfor 3/17/1984, 000-45-1234";
  expect(shownSlotText({ TextShowing }, both)).toBe(
    "[NameLF]\r\nxx/xx/xxxx xxxxxxxx xxx-xx-xxxx\r\nfor x/xx/xxxx, xxx-xx-1234",
  );
  expect(shownSlotText({ TextShowing }, date)).toContain("[SSN]\r\nfor x/xx/xxxx, 000-45-1234");
  expect(shownSlotText({ TextShowing }, { birthdate: false, ssn: false })).toBe(TextShowing);
});
