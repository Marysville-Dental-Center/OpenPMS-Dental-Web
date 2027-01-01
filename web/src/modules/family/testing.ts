// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: made-up answers. Everybody and everything in them is invented, the codes too.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { Lists } from "./lists";

type Given = { [Name in keyof ListRows]?: readonly Partial<ListRows[Name]>[] };

/** Every list that isn't given is empty. */
export const rowsOf = ({ prefs = {}, ...given }: Given & { prefs?: Record<string, string> } = {}): Given => ({
  ...given,
  Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
});
export const listsOf = (given: Parameters<typeof rowsOf>[0] = {}): Lists =>
  new Lists(new Proxy(rowsOf(given), { get: (rows, name) => rows[name as keyof Given] ?? [] }) as never);

type Family = Schemas["FamilyModule"];

export const person = (PatNum: number, FName: string, more: Partial<Schemas["Patient"]> = {}): Schemas["Patient"] => ({
  PatNum,
  LName: "Sample",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Gender: "Unknown",
  Position: "Single",
  PreferContactMethod: "None",
  HmPhone: "(503)555-0100",
  ...more,
});

/** Anna, born 1980 and the guarantor; her children Ben, born 2012, and Carla, born 2015. Anna is shown. */
export function familyOf(more: Partial<Family> = {}, members?: readonly Schemas["Patient"][]): Family {
  const all = members ?? [
    person(912, "Anna", { Birthdate: "1980-05-02" }),
    person(913, "Ben", { Birthdate: "2012-02-01" }),
    person(914, "Carla", { Birthdate: "2015-07-09" }),
  ];
  return {
    PatNum: 912,
    Family: { Guarantor: 912, SuperFamily: null, Members: [...all] },
    MemberFacts: all.map(({ PatNum = 0 }) => ({ PatNum, AgeYears: 46, AgeMonths: 10, IsMerged: false })),
    OtherPatients: [],
    ETags: [],
    Covers: all.map(({ PatNum = 0 }) => PatNum),
    ...more,
  };
}
