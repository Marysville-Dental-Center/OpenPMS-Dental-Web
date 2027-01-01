// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Lists } from "./lists";
import { comeFromElsewhere, isWorksLinked, worksMode } from "./otherProgram";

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
const both = (lists: Known) => [comeFromElsewhere(lists, "Select Patient"), comeFromElsewhere(lists, "Family")];

test("the modes of eClinicalWorks, and nothing while it is off or has none", () => {
  const modes = [works("0"), works("1"), works("2"), works("2", false), works(null)].map((one) => listsOf(one));
  expect(modes.map(worksMode)).toEqual(["Tight", "Alone", "Full", null, null]);
  expect(modes.map(isWorksLinked)).toEqual([true, false, true, false, false]);
});

test("in tight mode Select Patient adds nobody, and Family does", () => {
  expect(both(listsOf(works("0")))).toEqual([true, false]);
  expect(both(listsOf(works("1")))).toEqual([false, false]);
  expect(both(listsOf(works("2")))).toEqual([true, true]);
  expect(both(listsOf(works("2", false)))).toEqual([false, false]);
});

test("where an HL7 definition is on, only what it says counts", () => {
  for (const mode of ["0", "1", "2"]) {
    expect(both(listsOf(works(mode), hl7("ChangeAndAdd")))).toEqual([false, false]);
    for (const other of ["Hide", "Show", "Change"])
      expect(both(listsOf(works(mode), hl7(other)))).toEqual([true, true]);
  }
  // One that is off, or brings a laboratory's results, leaves it to eClinicalWorks.
  const others = [hl7("Show", "HL7v2_6", false), hl7("Hide", "MedLabv2_3")];
  expect(both(listsOf(works("1"), ...others))).toEqual([false, false]);
  expect(both(listsOf(works("0"), ...others))).toEqual([true, false]);
});
