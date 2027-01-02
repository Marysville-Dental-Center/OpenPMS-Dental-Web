// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up problems, medications and allergies of the practice's lists, and a few codes of code systems.

const icd10 = [
  ["I10", "Example high blood pressure"],
  ["E11.9", "Example diabetes"],
  ["E11.65", "Example diabetes with more words"],
];
const snomed = [["999001", "Example visit"]];
const rxnorm = [
  ["900001", "Samplium 10 MG Example Tablet"],
  ["900007", "Testamol 5 MG Example Capsule"],
];
const found = (all, { Search, Limit: _, ...one }, names) => {
  const [code, text] = names;
  const wanted = one[code];
  const words = (Search ?? "").toLowerCase().split(" ");
  const Items = all
    .filter(([key, words_]) =>
      wanted ? key === wanted : words.every((word) => `${key} ${words_}`.toLowerCase().includes(word)),
    )
    .map(([key, words_]) => ({ [code]: key, [text]: words_ }));
  return { Items, Next: null };
};

export function makeClinical({ lists, refuse, check, touch, table }) {
  Object.assign(lists, {
    DiseaseDefs: [
      ["Made-up fainting", "", ""],
      ["Made-up diabetes", "E11.9", "73211009"],
      ["Made-up high blood pressure", "I10", "38341003"],
      ["Made-up old name", "", "", true],
    ].map(([DiseaseName, Icd10Code, SnomedCode, IsHidden = false], ItemOrder) => ({
      DiseaseDefNum: 5101 + ItemOrder,
      DiseaseName,
      ICD9Code: "",
      Icd10Code,
      SnomedCode,
      ItemOrder,
      IsHidden,
    })),
    Medications: [
      ["Samplium", 5201, "For blood pressure", 900001],
      ["Sample Tabs", 5201, "", 900002],
      ["Mockazine", 5203, "", null],
      ["Made-up old pills", 5204, "", null, true],
    ].map(([MedName, GenericNum, Notes, RxCui, IsHidden = false], at) => ({
      MedicationNum: 5201 + at,
      MedName,
      GenericNum,
      Notes,
      RxCui,
      IsHidden,
    })),
    AllergyDefs: [
      ["No known allergies", "None", null, ""],
      ["Samplium", "DrugAllergy", 5201, ""],
      ["Made-up dust", "AllergyToSubstance", null, "ABCDE12345"],
    ].map(([Description, SnomedType, MedicationNum, UniiCode], at) => ({
      AllergyDefNum: 5301 + at,
      Description,
      SnomedType,
      MedicationNum,
      UniiCode,
      IsHidden: false,
    })),
  });
  const drugs = table("medications", "Medications", "MedicationNum", { Notes: "", RxCui: null, IsHidden: false });
  const problems = table("diseasedefs", "DiseaseDefs", "DiseaseDefNum", { IsHidden: false });
  return {
    ...problems,
    "DELETE /api/v1/diseasedefs/{}": (...asked) => {
      if (asked[2] === 5103) throw refuse(409, "in_use", "This problem is in use");
      return problems["DELETE /api/v1/diseasedefs/{}"](...asked);
    },
    "GET /api/v1/diseasedefs/All": () => ({
      Items: lists.DiseaseDefs.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => ({ ...one })),
    }),
    "POST /api/v1/diseasedefs/FillSnomedCodes": () => ({ Count: 2 }),
    "PUT /api/v1/diseasedefs": (_user, { Items }, _number, ifMatch) => {
      check("diseasedefs all", ifMatch);
      lists.DiseaseDefs.splice(0, Infinity, ...Items.map((one, ItemOrder) => ({ ...one, ItemOrder })));
      touch("diseasedefs all");
      return { Items: lists.DiseaseDefs };
    },
    ...drugs,
    "POST /api/v1/medications": (...asked) => {
      const row = drugs["POST /api/v1/medications"](...asked);
      const own = lists.Medications.find(({ MedicationNum }) => MedicationNum === row.MedicationNum);
      own.GenericNum ??= own.MedicationNum;
      return { ...own };
    },
    "GET /api/v1/medications/InUse": () => ({ MedicationNums: [5201] }),
    "POST /api/v1/medications/Import": (_user, { Rows }) => ({ Added: Rows.length - 1, Skipped: 1 }),
    ...table("allergydefs", "AllergyDefs", "AllergyDefNum", { IsHidden: false }),
    "GET /api/v1/allergydefs": () => ({ Items: lists.AllergyDefs.map((one) => ({ ...one })), Next: null }),
    "GET /api/v1/codesystems": () => ({
      Items: ["ICD10CM", "RXNORM", "CPT"].map((CodeSystemName, at) => ({
        CodeSystemNum: at + 1,
        CodeSystemName,
        VersionCur: at === 2 ? "2025" : "2026",
      })),
      Next: null,
    }),
    "GET /api/v1/codesystems/Counts": () => ({
      Items: [
        { CodeSystemName: "ICD10CM", Count: icd10.length },
        { CodeSystemName: "RXNORM", Count: rxnorm.length },
        { CodeSystemName: "SNOMEDCT", Count: 0 },
      ],
    }),
    "POST /api/v1/cpts/Import": (_user, { Rows, Version }) => ({
      Added: Rows.length,
      Updated: 0,
      Skipped: 0,
      VersionCur: Version,
    }),
    "GET /api/v1/icd9s": () => ({ Items: [], Next: null }),
    "GET /api/v1/snomeds": (_user, _given, _number, _ifMatch, query) =>
      found(snomed, query, ["SnomedCode", "Description"]),
    "GET /api/v1/icd10s": (_user, _given, _number, _ifMatch, query) =>
      found(icd10, query, ["Icd10Code", "Description"]),
    "GET /api/v1/rxnorms": (_user, _given, _number, _ifMatch, query) => found(rxnorm, query, ["RxCui", "Description"]),
  };
}
