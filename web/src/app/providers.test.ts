// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type ClinicLists, worksIn } from "./providers";

const lists = (EasyNoClinics: string) =>
  ({
    Prefs: [{ PrefName: "EasyNoClinics", ValueString: EasyNoClinics }],
    ProviderClinicLinks: [
      { ProvNum: 1, ClinicNum: 7 },
      { ProvNum: 4, ClinicNum: 7 },
    ],
    Userods: [
      { UserNum: 20, ProvNum: 2 },
      { UserNum: 30, ProvNum: 3 },
      { UserNum: 31, ProvNum: 3 },
      { UserNum: 40, ProvNum: 4 },
    ],
    UserClinics: [
      { UserNum: 20, ClinicNum: 8 },
      { UserNum: 30, ClinicNum: 8 },
      { UserNum: 40, ClinicNum: 8 },
    ],
  }) as unknown as ClinicLists;
const who = (ClinicNum: number, EasyNoClinics = "0") =>
  [1, 2, 3, 4, 5].filter((ProvNum) => worksIn(ClinicNum, ProvNum, lists(EasyNoClinics)));

test("kept to a clinic themselves, or by their user; somebody with a second user who isn't works everywhere", () => {
  expect(who(7)).toEqual([1, 3, 5]);
  expect(who(8)).toEqual([2, 3, 5]);
  expect(who(0)).toEqual([3, 5]);
  expect(who(0, "1")).toEqual([1, 2, 3, 4, 5]);
});
