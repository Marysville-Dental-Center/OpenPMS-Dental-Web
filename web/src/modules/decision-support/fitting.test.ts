// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { askedOf, fits, isBeyond, linkOf, type Patients, type Resource } from "./fitting";

const none: Patients = {
  problems: [],
  medications: [],
  allergies: [],
  tobacco: new Set(),
  labs: [],
  loincs: new Set(),
  rxOf: (number) => (number === 5 ? 777 : undefined),
  today: "2027-01-12",
};
const link = (more: Resource): Resource => ({ SmokingSnoMed: "", LabResultID: "", ResourceUrl: "x", ...more });

test("a link fits by the problem, the medication, tobacco or a lab result", () => {
  expect(fits(link({ DiseaseDefNum: 3 }), { ...none, problems: [{ DiseaseDefNum: 3 }] })).toBe(true);
  expect(fits(link({ DiseaseDefNum: 3 }), { ...none, problems: [{ DiseaseDefNum: 4 }] })).toBe(false);
  const taking = (more: object) => ({ ...none, medications: [{ ...more }] });
  expect(fits(link({ MedicationNum: 5 }), taking({ MedicationNum: 5 }))).toBe(true);
  // One that is known by its code alone.
  expect(fits(link({ MedicationNum: 5 }), taking({ MedicationNum: null, RxCui: 777 }))).toBe(true);
  expect(fits(link({ MedicationNum: 6 }), taking({ MedicationNum: null, RxCui: 0 }))).toBe(false);
  // Stopped yesterday; today still counts.
  expect(fits(link({ MedicationNum: 5 }), taking({ MedicationNum: 5, DateStop: "2027-01-11" }))).toBe(false);
  expect(fits(link({ MedicationNum: 5 }), taking({ MedicationNum: 5, DateStop: "2027-01-12" }))).toBe(true);
  expect(fits(link({ SmokingSnoMed: "8517006" }), { ...none, tobacco: new Set(["8517006"]) })).toBe(true);
  const lab = link({ LabResultID: "INR", LabResultCompare: ">3" });
  expect(fits(lab, { ...none, labs: [{ TestID: "INR", ObsValue: "4" }] })).toBe(true);
  expect(fits(lab, { ...none, labs: [{ TestID: "INR", ObsValue: "3" }] })).toBe(false);
  expect(fits(lab, { ...none, loincs: new Set(["INR"]) })).toBe(true);
  expect([isBeyond("4.5", ">3"), isBeyond("2", "<3"), isBeyond("2", "3")]).toEqual([false, true, false]);
});

test("the rules are asked about what the patient has now", () => {
  const asked = askedOf({
    ...none,
    problems: [
      { DiseaseDefNum: 3, ProbStatus: "Active" },
      { DiseaseDefNum: 4, ProbStatus: "Resolved" },
    ],
    medications: [{ MedicationNum: 5 }, { RxCui: 9 }, { MedicationNum: 6, DateStop: "2026-01-01" }, {}],
    allergies: [
      { AllergyDefNum: 8, StatusIsActive: true },
      { AllergyDefNum: 9, StatusIsActive: false },
    ],
  });
  expect(asked).toEqual([
    { Kind: "Problem", DiseaseDefNum: 3 },
    { Kind: "Medication", MedicationNum: 5 },
    { Kind: "RxNorm", RxCui: 9 },
    { Kind: "Allergy", AllergyDefNum: 8 },
  ]);
});

test("only an address of the web is a link", () => {
  expect(linkOf("example.com/a")).toBe("https://example.com/a");
  expect(linkOf("http://example.com")).toBe("http://example.com");
  expect([linkOf("javascript:alert(1)"), linkOf("data:text/html,x"), linkOf(""), linkOf(undefined)]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});
