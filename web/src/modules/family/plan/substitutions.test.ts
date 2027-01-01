// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { changeRows } from "./changes";
import type { Substitution } from "./draft";
import { changeSubst, hasDoubles, isNeverAll, substRows } from "./substitutions";

const codes = [
  { CodeNum: 2, ProcCode: "EX002", AbbrDesc: "Ex2", SubstitutionCode: "EX009", SubstOnlyIf: "Molar" },
  { CodeNum: 1, ProcCode: "EX001", AbbrDesc: "Ex1", SubstitutionCode: "", SubstOnlyIf: "Always" },
] as never;
const own: Substitution = { SubstitutionLinkNum: 5, CodeNum: 1, SubstitutionCode: "EX008", SubstOnlyIf: "Always" };

test("the practice's substitutions stand beside the plan's own, in the order of the codes", () => {
  const rows = substRows([own], codes);
  expect(rows.map((one) => [one.code.ProcCode, one.at, one.link.SubstitutionCode])).toEqual([
    ["EX001", 0, "EX008"],
    ["EX002", null, "EX009"],
  ]);
});

test("a change of the practice's becomes the plan's own, and stands in its place", () => {
  const [, general] = substRows([own], codes);
  const links = general ? changeSubst([own], general, { SubstOnlyIf: "Never" }) : [];
  expect(links[1]).toEqual({ CodeNum: 2, SubstitutionCode: "EX009", SubstOnlyIf: "Never" });
  expect(substRows(links, codes)).toHaveLength(2);
  const [first] = substRows(links, codes);
  expect(first && changeSubst(links, first, { SubstitutionCode: "EX007" })[0]).toEqual({
    ...own,
    SubstitutionCode: "EX007",
  });
});

test("the same line twice is refused, and Never everywhere is noticed", () => {
  expect(hasDoubles([own, { ...own, SubstitutionLinkNum: null }])).toBe(true);
  expect(hasDoubles([own, { ...own, SubstOnlyIf: "Molar" }])).toBe(false);
  const never = { SubstitutionCode: "", SubstOnlyIf: "Never" } as const;
  expect(isNeverAll(substRows([{ CodeNum: 2, ...never }], codes))).toBe(true);
  expect(isNeverAll(substRows([own, { CodeNum: 2, ...never }], codes))).toBe(false);
  expect(isNeverAll(substRows([], codes))).toBe(false);
});

test("a deleted benefit is one line with its fields below, and names stand in place of numbers", () => {
  const change = (more: Partial<Schemas["InsPlanChange"]>) =>
    ({ InsEditLogNum: 1, LogType: "Benefit", FKey: 7, FieldName: "", OldValue: "", NewValue: "", ...more }) as never;
  const rows = changeRows([
    change({ InsEditLogNum: 1, FieldName: "BenefitNum", OldValue: "7", NewValue: "DELETED" }),
    change({ InsEditLogNum: 2, FieldName: "Percent", OldValue: "80", NewValue: "DELETED" }),
    change({
      InsEditLogNum: 3,
      LogType: "InsPlan",
      FieldName: "FeeSched",
      OldValue: "1",
      NewValue: "2",
      NewName: "New fees",
    }),
    change({ InsEditLogNum: null, LogType: "InsPlan", FieldName: "DateLastVerified" }),
  ]);
  expect(rows.map((one) => [one.key, one.parts.length])).toEqual([
    ["1", 1],
    ["3", 0],
    ["verified 3", 0],
  ]);
  expect([rows[1]?.before, rows[1]?.after]).toEqual(["1", "New fees"]);
});
