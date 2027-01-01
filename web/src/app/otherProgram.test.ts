// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Lists } from "./lists";
import { comeFromElsewhere, hasSmallFamily, isWorksLinked, mayChooseFees, worksMode } from "./otherProgram";

type Known = Lists<"HL7Defs" | "Programs" | "ProgramProperties">;
const works = (mode: string | null, Enabled = true) => ({
  Programs: [
    { ProgramNum: 3, ProgName: "Xcharge", Enabled: true },
    { ProgramNum: 4, ProgName: "eClinicalWorks", Enabled },
  ],
  ProgramProperties: [
    // Another program's property of the same name says nothing.
    { ProgramNum: 3, PropertyDesc: "eClinicalWorksMode", PropertyValue: "2" },
    ...(mode === null ? [] : [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue: mode }]),
  ],
});
const hl7 = (ShowDemographics: string, InternalType = "HL7v2_6", IsEnabled = true) => ({
  InternalType,
  IsEnabled,
  ShowDemographics,
});
const listsOf = (given: { Programs: object[]; ProgramProperties: object[] }, ...HL7Defs: object[]) =>
  ({ ...given, HL7Defs }) as unknown as Known;

test("the modes of eClinicalWorks, and nothing while it is off or has none", () => {
  const modes = [works("0"), works("1"), works("2"), works("2", false), works(null)].map((one) => listsOf(one));
  expect(modes.map(worksMode)).toEqual(["Tight", "Alone", "Full", null, null]);
  expect(modes.map(isWorksLinked)).toEqual([true, false, true, false, false]);
});

test("in tight and full mode nobody is added by hand", () => {
  expect(comeFromElsewhere(listsOf(works("0")))).toBe(true);
  expect(comeFromElsewhere(listsOf(works("1")))).toBe(false);
  expect(comeFromElsewhere(listsOf(works("2")))).toBe(true);
  expect(comeFromElsewhere(listsOf(works("2", false)))).toBe(false);
});

test("where an HL7 definition is on, only what it says counts", () => {
  for (const mode of ["0", "1", "2"]) {
    expect(comeFromElsewhere(listsOf(works(mode), hl7("ChangeAndAdd")))).toBe(false);
    for (const other of ["Hide", "Show", "Change"])
      expect(comeFromElsewhere(listsOf(works(mode), hl7(other)))).toBe(true);
  }
  // One that is off, or brings a laboratory's results, leaves it to eClinicalWorks.
  const others = [hl7("Show", "HL7v2_6", false), hl7("Hide", "MedLabv2_3")];
  expect(comeFromElsewhere(listsOf(works("1"), ...others))).toBe(false);
  expect(comeFromElsewhere(listsOf(works("0"), ...others))).toBe(true);
});

test("the small Family module is that of tight mode and of a definition that hides the demographics, and of nothing else", () => {
  const modes = ["0", "1", "2"].map((mode) => hasSmallFamily(listsOf(works(mode))));
  expect(modes).toEqual([true, false, false]);
  const kinds = ["Hide", "Show", "Change", "ChangeAndAdd"];
  for (const mode of ["0", "1", "2"])
    expect(kinds.map((kind) => hasSmallFamily(listsOf(works(mode), hl7(kind))))).toEqual([true, false, false, false]);
  expect(hasSmallFamily(listsOf(works("1"), hl7("Hide", "MedLabv2_3")))).toBe(false);
  // Its fee schedule is chosen only where eClinicalWorks says so; with the whole module that isn't asked.
  expect([listsOf(works("0")), listsOf(works("0"), hl7("Hide")), listsOf(works("2"))].map(mayChooseFees)).toEqual([
    false,
    false,
    true,
  ]);
});
