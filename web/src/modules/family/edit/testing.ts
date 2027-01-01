// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: made-up answers for Edit patient. Everybody in them is invented.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { person, rowsOf } from "../testing";
import { type Draft, draftOf } from "./draft";
import type { EditLists } from "./lists";
import { aboutOf } from "./required";
import { labelsOf } from "./sections";
import type { Editing } from "./steps";

export const today = "2027-03-10";

/** What most practices have: no public health, no hospitals, no clinics. */
const usual = {
  EasyHidePublicHealth: "1",
  EasyHideHospitals: "1",
  EasyNoClinics: "1",
  LanguageAndRegion: "en-US",
  PracticeDefaultProv: "3",
  PracticeDefaultBillType: "40",
};

type Given = Parameters<typeof rowsOf>[0];
/** Every list that isn't given is empty. */
export const editLists = ({ prefs = {}, ...given }: NonNullable<Given> = {}): EditLists =>
  new Proxy(rowsOf({ ...given, prefs: { ...usual, ...prefs } }), {
    get: (rows, name) => rows[name as keyof typeof rows] ?? [],
  }) as never;

type Window = Schemas["PatientEditWindow"];

/** Anna Sample with her child Ben. */
export function windowOf(more: Partial<Window> = {}, patient: Partial<Schemas["Patient"]> = {}): Window {
  const anna = person(912, "Anna", {
    Birthdate: "1980-05-02",
    Gender: "Female",
    Position: "Married",
    Guarantor: 912,
    SSN: "900000001",
    PriProv: 3,
    BillingType: 40,
    Address: "100 Sample St",
    City: "Salem",
    State: "OR",
    Zip: "97301",
    ...patient,
  });
  const ben = person(913, "Ben", {
    Birthdate: "2017-02-01",
    Gender: "Male",
    Position: "Child",
    Guarantor: 912,
    PriProv: 3,
  });
  return {
    Patient: anna,
    EmployerName: "",
    Note: {},
    EhrPatient: {},
    Races: [],
    Guardians: [],
    IsApptScheduleRestricted: false,
    SpecialtyDefNum: null,
    CommOptOuts: {},
    SameForFamily: {},
    RaceNames: [],
    Family: { Guarantor: 912, SuperFamily: null, Members: [anna, ben] },
    MemberFacts: [
      { PatNum: 912, AgeYears: 46, AgeMonths: 10, IsMerged: false },
      { PatNum: 913, AgeYears: 10, AgeMonths: 1, IsMerged: false },
    ],
    OtherPatients: [],
    RefAttaches: [],
    Covers: { PatNums: [912, 913] },
    ...more,
  };
}

/** The window with something typed in it. */
export function editingOf(
  changes: Partial<Draft> = {},
  {
    lists = editLists(),
    answer = windowOf(),
    isNew = false,
  }: { lists?: EditLists; answer?: Window; isNew?: boolean } = {},
): Editing {
  const before = draftOf(answer, lists, { isNew });
  return {
    before,
    now: { ...before, ...changes },
    isNew,
    about: aboutOf(answer, before, today),
    labels: labelsOf(answer, lists),
    lists,
  };
}

export const refused = (code: string, more: object = {}, status = 409) =>
  ({ ok: false, error: new ApiError({ status, code, title: "No", ...more } as never, null) }) as const;
