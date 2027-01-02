// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up medical history of Ines Demo, 912, with everything that the page can show, and for everybody else only the allergy that other
// pages know of. Nothing here is a real substance, code of a practice or finding: names say that they are made up. What is saved stays until
// the server ends.

import { allergiesOf, urgentNoteOf } from "../../../../dev/people.mjs";

/** What the practice's lists have for it. */
export const medicalLists = {
  Prefs: [{ PrefName: "ShowFeatureEhr", ValueString: "1" }],
  DiseaseDefs: [
    [51, "High blood pressure", "38341003", "I10"],
    [52, "Diabetes", "73211009", "E11.9"],
    [53, "Made-up asthma", "", ""],
    [54, "Made-up fainting", "", ""],
    [55, "Made-up knee trouble", "", ""],
    [56, "Made-up hay fever", "", ""],
    [57, "Pregnancy", "77386006", "Z33.1"],
    [58, "Other", "", ""],
    [59, "Made-up old name", "", "", true],
    [60, "Made-up heart murmur", "", ""],
  ].map(([DiseaseDefNum, DiseaseName, SnomedCode, Icd10Code, IsHidden = false], ItemOrder) => ({
    DiseaseDefNum,
    DiseaseName,
    SnomedCode,
    Icd10Code,
    ICD9Code: "",
    ItemOrder,
    IsHidden,
  })),
  Medications: [
    [51, "Samplium", 51, "For blood pressure", 900001],
    [52, "Sample tablets 10 mg", 51, "", 900002],
    [53, "Sample drops", 53, "", 0],
    [54, "Made-up cough syrup", 54, "Not for long", 0],
    [55, "Made-up painkiller", 55, "", 900005],
    [56, "Made-up patches", 56, "Against smoking", 900006],
    [57, "Made-up vitamin", 57, "", 0],
    [58, "Made-up old pills", 58, "", 0, true],
    [59, "Made-up ointment", 59, "", 0],
  ].map(([MedicationNum, MedName, GenericNum, Notes, RxCui, IsHidden = false]) => ({
    MedicationNum,
    MedName,
    GenericNum,
    Notes,
    RxCui,
    IsHidden,
    DateTStamp: "2026-05-14T10:00:00",
  })),
};

const allergyDefs = [
  [1, "Made-up pills"],
  [2, "Made-up latex"],
  [3, "Other"],
  [4, "Made-up nuts"],
  [5, "Made-up old allergy", true],
  [6, "Made-up pollen"],
].map(([AllergyDefNum, Description, IsHidden = false]) => ({
  AllergyDefNum,
  Description,
  IsHidden,
  SnomedType: "None",
  MedicationNum: null,
  UniiCode: "",
}));

const snomeds = [
  ["271807003", "Made-up rash"],
  ["266919005", "Never smoked"],
  ["8517006", "Former smoker"],
  ["449868002", "Smokes every day"],
  ["428041000124106", "Smokes some days"],
  ["900000000000001", "Made-up finding about tobacco"],
  ["900000000000002", "Made-up swelling"],
].map(([SnomedCode, Description], at) => ({ SnomedNum: at + 1, SnomedCode, Description }));
const rxNorms = [
  ["900001", "Samplium"],
  ["900002", "Samplium 10 MG Oral Tablet [Sample tablets]"],
  ["900005", "Made-up painkiller 400 MG"],
  ["900006", "Made-up patches 21 MG"],
  ["900007", "Made-up painkiller 600 MG"],
].map(([RxCui, Description], at) => ({ RxNormNum: at + 1, RxCui, Description, MmslCode: "" }));
const loincs = [
  ["8302-2", "Body height"],
  ["3137-7", "Body height Measured"],
  ["3138-5", "Body height Stated"],
  ["29463-7", "Body weight"],
  ["3141-9", "Body weight Measured"],
  ["3142-7", "Body weight Stated"],
].map(([LoincCode, NameLongCommon], at) => ({ LoincNum: at + 1, LoincCode, NameLongCommon, NameShort: "" }));

const snomed = (code) => snomeds.find((one) => one.SnomedCode === code)?.Description ?? null;
const code = (CodeValue, CodeSystem, Description) => ({ CodeValue, CodeSystem, Description });
const userCodes = [
  code("449868002", "SNOMEDCT", "Smokes every day"),
  code("428041000124106", "SNOMEDCT", "Smokes some days"),
];
const nonUserCodes = [code("266919005", "SNOMEDCT", "Never smoked"), code("8517006", "SNOMEDCT", "Former smoker")];
const assessmentCodes = [
  code("72166-2", "LOINC", "Tobacco smoking status"),
  code("39240-7", "LOINC", "Tobacco use status"),
];
const counselingCodes = [
  code("225323000", "SNOMEDCT", "Made-up advice to stop smoking"),
  code("99406", "CPT", "Made-up counseling, 3 to 10 minutes"),
];
const medicationCodes = [code("900006", "RXNORM", "Made-up patches 21 MG")];
const smokingStatuses = ["266919005", "8517006", "428041000124106", "449868002"];

/** The lists of a patient, the field with the number of each, and what a new row has beside what is sent. */
const kinds = {
  Allergies: { Resource: "allergies", key: "AllergyNum", needs: "PatAllergyListEdit" },
  Medications: { Resource: "medicationpats", key: "MedicationPatNum", needs: "PatMedicationListEdit" },
  Problems: { Resource: "diseases", key: "DiseaseNum", needs: "PatProblemListEdit" },
  FamilyHealths: { Resource: "familyhealths", key: "FamilyHealthNum", needs: "ChartModule" },
  Vitalsigns: { Resource: "vitalsigns", key: "VitalsignNum", needs: "ChartModule" },
  Assessments: { Resource: "ehrmeasureevents", key: "EhrMeasureEventNum", needs: "ChartModule" },
  Interventions: { Resource: "interventions", key: "InterventionNum", needs: "ChartModule" },
};

const beginning = (PatNum, today) => {
  const empty = {
    Patient: { Premed: false, MedUrgNote: urgentNoteOf(PatNum), SmokingSnoMed: "" },
    PatientNote: { PatNum, Medical: "", MedicalComp: "", Service: "" },
    DocumentedToday: { EhrMeasureEventNum: null, EhrNotPerformedNum: null },
    ...Object.fromEntries(Object.keys(kinds).map((name) => [name, []])),
    Allergies: allergiesOf(PatNum).map(({ AllergyDefNum, Reaction }) => ({
      AllergyDefNum,
      Reaction,
      DateAdverseReaction: null,
      StatusIsActive: true,
      SnomedReaction: "",
    })),
  };
  if (PatNum !== 912) return empty;
  const medication = (MedicationNum, PatNote, DateStart, DateStop = null, more = {}) => ({
    MedicationNum,
    PatNote,
    DateStart,
    DateStop,
    ProvNum: null,
    MedDescript: "",
    RxCui: medicalLists.Medications.find((one) => one.MedicationNum === MedicationNum)?.RxCui ?? 0,
    ErxGuid: "",
    IsCpoe: false,
    DateTStamp: "2026-05-14T09:12:00",
    ...more,
  });
  const problem = (DiseaseDefNum, PatNote, ProbStatus, DateStart, DateStop = null) => ({
    DiseaseDefNum,
    PatNote,
    ProbStatus,
    DateStart,
    DateStop,
    SnomedProblemType: "",
    FunctionStatus: "Problem",
  });
  const vitals = (DateTaken, BpSystolic, BpDiastolic, Pulse, Weight, Documentation = "") => ({
    DateTaken,
    BpSystolic,
    BpDiastolic,
    Pulse,
    Height: 66,
    Weight,
    Documentation,
    HeightExamCode: "8302-2",
    WeightExamCode: "29463-7",
    WeightCode: "",
    BMIPercentile: -1,
    PregDiseaseNum: null,
    EhrNotPerformedNum: null,
  });
  return {
    ...empty,
    Patient: { Premed: true, MedUrgNote: "Made-up alert: sits up slowly", SmokingSnoMed: "266919005" },
    PatientNote: {
      PatNum,
      Medical: "Made-up summary: blood pressure treated since 2021, otherwise well.",
      MedicalComp: "Made-up history: a knee operation in 2015, no trouble with numbing.",
      Service: "Likes the morning.",
    },
    Allergies: [
      {
        AllergyDefNum: 1,
        Reaction: "Rash on the arms",
        DateAdverseReaction: "2018-04-02",
        StatusIsActive: true,
        SnomedReaction: "271807003",
      },
      { AllergyDefNum: 6, Reaction: "", DateAdverseReaction: null, StatusIsActive: false, SnomedReaction: "" },
      {
        AllergyDefNum: 3,
        Reaction: "made-up nuts",
        DateAdverseReaction: null,
        StatusIsActive: true,
        SnomedReaction: "",
      },
    ],
    Medications: [
      medication(52, "One each morning", "2021-03-01"),
      medication(53, "Since 9/2026, from the eye doctor", "2026-09-10"),
      medication(54, "Three times a day", "2025-02-03", "2025-02-17"),
      medication(55, "When needed", "2024-06-01", "2024-06-20"),
      medication(57, "", null, "2023-01-31"),
    ],
    Problems: [
      problem(51, "Measured at home, steady", "Active", "2021-03-01"),
      problem(55, "Operation in 2015", "Inactive", "2014-11-01", "2016-01-31"),
      problem(56, "", "Inactive", null),
    ],
    FamilyHealths: [{ Relationship: "Parent", PersonName: "Made-up name", DiseaseDefNum: 52 }],
    Vitalsigns: [
      vitals("2026-05-14", 134, 86, 74, 152),
      vitals("2026-11-12", 128, 82, 70, 150, "Taken after ten minutes of rest"),
    ],
    Assessments: [
      {
        DateTEvent: "2026-05-14T09:20:00-07:00",
        EventType: "TobaccoUseAssessed",
        CodeValueEvent: "72166-2",
        CodeSystemEvent: "LOINC",
        CodeValueResult: "266919005",
        CodeSystemResult: "SNOMEDCT",
        MoreInfo: "",
        DateStartTobacco: null,
        TobaccoCessationDesire: 0,
        FKey: 0,
      },
    ],
    today,
  };
};

/**
 * For pretend.mjs: the routes by method and address. `problem(status, code, title)` makes a refusal, `tell` says to everybody that something has
 * changed, `beside` puts the whole page's answer beside a save.
 */
export function medicalRoutes({ today, needs, problem, tell, beside }) {
  const histories = new Map();
  let number = 1000;
  let version = 0;
  const marked = (row, PatNum, key) => ({ ...row, PatNum, [key]: ++number, ETag: `"m${++version}"` });
  const of = (PatNum) => {
    if (!histories.has(PatNum)) {
      const history = beginning(PatNum, today);
      for (const [name, { key }] of Object.entries(kinds))
        history[name] = history[name].map((row) => marked(row, PatNum, key));
      histories.set(PatNum, history);
    }
    return histories.get(PatNum);
  };
  const plain = ({ ETag: _, ...row }) => row;
  const allergyName = (num) => allergyDefs.find((one) => one.AllergyDefNum === num)?.Description ?? null;
  const screen = (PatNum) => {
    const history = of(PatNum);
    const { Patient, PatientNote, DocumentedToday, Assessments, Interventions, Medications } = history;
    const patches = new Set(medicationCodes.map((one) => Number(one.CodeValue)));
    const all = [...counselingCodes, ...medicationCodes];
    return {
      PatNum,
      Patient,
      PatientNote,
      DocumentedToday,
      Medications: Medications.map(plain),
      Problems: history.Problems.map(plain),
      Allergies: history.Allergies.map((row) => ({ ...plain(row), Description: allergyName(row.AllergyDefNum) })),
      Vitalsigns: history.Vitalsigns.toSorted((a, b) => a.DateTaken.localeCompare(b.DateTaken)).map(plain),
      FamilyHealths: history.FamilyHealths.map(plain),
      Tobacco: {
        SmokingStatuses: smokingStatuses.map((SnomedCode) => ({ SnomedCode, Description: snomed(SnomedCode) })),
        Assessments: Assessments.toSorted((a, b) => a.DateTEvent.localeCompare(b.DateTEvent)).map((row) => ({
          ...plain(row),
          EventDescription: assessmentCodes.find((one) => one.CodeValue === row.CodeValueEvent)?.Description ?? null,
          ResultDescription: snomed(row.CodeValueResult),
        })),
        Interventions: Interventions.map((row) => ({
          ...plain(row),
          CodeDescription: all.find((one) => one.CodeValue === row.CodeValue)?.Description ?? null,
        })),
        CessationMedications: Medications.filter((row) => patches.has(row.RxCui)).map(
          ({ MedicationPatNum, RxCui }) => ({
            MedicationPatNum,
            CodeDescription: rxNorms.find((one) => one.RxCui === String(RxCui))?.Description ?? null,
          }),
        ),
        AssessmentCodes: assessmentCodes,
        UserCodes: userCodes,
        NonUserCodes: nonUserCodes,
        UsedStatusCodes: [nonUserCodes[0], userCodes[0]],
        CounselingCodes: counselingCodes,
        MedicationCodes: medicationCodes,
        UsedInterventionCodes: [counselingCodes[0], medicationCodes[0]],
      },
      ETags: Object.entries(kinds).flatMap(([name, { Resource, key }]) =>
        history[name].map((row) => ({ Resource, Key: row[key], ETag: row.ETag })),
      ),
      Covers: { PatNums: [PatNum] },
    };
  };
  const done = (PatNum, body, answer, request, event) => {
    tell({ PatNum, ...event });
    if (body?.ETag) answer.setHeader("ETag", body.ETag);
    return { ...(body && plain(body)), ...beside(request, "getMedicalHistory", () => screen(PatNum)) };
  };
  const found = (name, num, request) => {
    for (const [PatNum, history] of histories) {
      const row = history[name].find((one) => one[kinds[name].key] === num);
      if (!row) continue;
      if (request.headers["if-match"] !== row.ETag)
        throw problem(412, "precondition_failed", "Changed by somebody else");
      return { PatNum, history, row };
    }
    throw problem(404, "not_found", "No such entry");
  };
  const routes = {
    "GET /api/v1/chartmodules/{}/MedicalHistory": (session, _query, _answer, _request, PatNum) => {
      needs(session, "ChartModule");
      return screen(PatNum);
    },
    "POST /api/v1/chartmodules/{}/MedicalHistory": (session, body, answer, request, PatNum) => {
      needs(session, "ChartModule");
      const { Patient, PatientNote, DocumentedToday } = of(PatNum);
      const stored = { ...PatientNote, ...Patient };
      for (const [name, was] of Object.entries(body))
        if (name.endsWith("Old")) {
          const field = name.slice(0, -3);
          if ((stored[field] || null) !== (was || null) && stored[field] !== body[field])
            throw problem(409, "changed_elsewhere", "Changed by somebody else");
        }
      for (const field of ["Premed", "MedUrgNote", "SmokingSnoMed"]) if (field in body) Patient[field] = body[field];
      for (const field of ["Medical", "MedicalComp", "Service"]) if (field in body) PatientNote[field] = body[field];
      if (body.MedsDocumented) DocumentedToday.EhrMeasureEventNum ??= ++number;
      const made = { EhrMeasureEventNum: DocumentedToday.EhrMeasureEventNum, MedsNotRecorded: false };
      return {
        ...made,
        ...done(PatNum, null, answer, request, { Type: "patientnote.updated", Resource: "patientnotes" }),
      };
    },
    "GET /api/v1/allergydefs": () => ({ Items: allergyDefs, Next: null, ServerDateTime: new Date().toISOString() }),
    "POST /api/v1/allergydefs": (session, { Description }) => {
      needs(session, "AllergyDefEdit");
      const made = {
        AllergyDefNum: ++number,
        Description,
        IsHidden: false,
        SnomedType: "None",
        MedicationNum: null,
        UniiCode: "",
      };
      allergyDefs.push(made);
      tell({ Type: "allergydef.created", Resource: "allergydefs", Key: made.AllergyDefNum });
      return made;
    },
    "POST /api/v1/diseasedefs": (session, { DiseaseName }) => {
      needs(session, "ProblemDefEdit");
      const isThere = medicalLists.DiseaseDefs.some(
        (one) => one.DiseaseName.toLowerCase() === DiseaseName.toLowerCase(),
      );
      if (isThere) throw problem(409, "duplicate", "The list has this problem already");
      const made = { ...medicalLists.DiseaseDefs[2], DiseaseDefNum: ++number, DiseaseName };
      medicalLists.DiseaseDefs.push(made);
      tell({ Type: "diseasedef.created", Resource: "diseasedefs", Key: made.DiseaseDefNum });
      return made;
    },
    "POST /api/v1/medications": (session, { MedName }) => {
      needs(session, "MedicationDefEdit");
      const MedicationNum = ++number;
      const made = { ...medicalLists.Medications[2], MedicationNum, GenericNum: MedicationNum, MedName };
      medicalLists.Medications.push(made);
      tell({ Type: "medication.created", Resource: "medications", Key: MedicationNum });
      return made;
    },
    "POST /api/v1/medications/FindOrCreate": (session, { RxCui }) => {
      needs(session, "ChartModule");
      return medicalLists.Medications.find((one) => one.RxCui === RxCui);
    },
    "GET /api/v1/medications/{}": (_session, _query, answer, _request, num) => {
      answer.setHeader("ETag", `"medication ${num}"`);
      return medicalLists.Medications.find((one) => one.MedicationNum === num);
    },
    "PUT /api/v1/medications/{}": (session, body, _answer, _request, num) => {
      needs(session, "MedicationDefEdit");
      const made = medicalLists.Medications.find((one) => one.MedicationNum === num);
      Object.assign(made, body);
      tell({ Type: "medication.updated", Resource: "medications", Key: num });
      return made;
    },
    "GET /api/v1/snomeds": (_session, { Search, SnomedCode }) => ({
      Items: snomeds.filter((one) =>
        Search
          ? `${one.SnomedCode} ${one.Description}`.toLowerCase().includes(Search.toLowerCase())
          : one.SnomedCode === SnomedCode,
      ),
      Next: null,
      ServerDateTime: new Date().toISOString(),
    }),
    "GET /api/v1/rxnorms": (_session, { Search, RxCui }) => ({
      Items: rxNorms.filter((one) =>
        Search ? one.Description.toLowerCase().includes(Search.toLowerCase()) : one.RxCui === RxCui,
      ),
      Next: null,
      ServerDateTime: new Date().toISOString(),
    }),
    "GET /api/v1/loincs": () => ({ Items: loincs, Next: null, ServerDateTime: new Date().toISOString() }),
    "GET /api/v1/cdspermissions": (_session, { UserNum }) => ({
      // Who signs in as Dr. Example sees the rules.
      Items:
        Number(UserNum) === 2
          ? [{ UserNum: 2, ShowCDS: true, MedicationCDS: true, ProblemCDS: true, AllergyCDS: true, VitalCDS: true }]
          : [],
      Next: null,
      ServerDateTime: new Date().toISOString(),
    }),
    "POST /api/v1/ehrtriggers/Match": (_session, { Items }) => ({
      Items: Items.map(({ Kind, MedicationNum, IsNew }) => ({
        Rules:
          Kind === "Medication" && MedicationNum === 55 && IsNew
            ? [
                {
                  EhrTrigger: {
                    EhrTriggerNum: 1,
                    Instructions: "Made-up instruction: measure the blood pressure before the visit.",
                    Bibliography: "Made-up reference, 2020",
                  },
                  InterventionMessage:
                    "Painkiller with high blood pressure:\r\nMade-up painkiller\r\nHigh blood pressure",
                  References: [],
                },
              ]
            : [],
      })),
    }),
    "POST /api/v1/vitalsigns/Save": (
      session,
      { VitalsignNum, PatNum, IsPregnant, DiseaseDefNum, ...fields },
      answer,
      request,
    ) => {
      needs(session, "ChartModule");
      const history = of(PatNum);
      const own = VitalsignNum ? found("Vitalsigns", VitalsignNum, request).row : null;
      const pregnancy = history.Problems.find((one) => one.DiseaseDefNum === (DiseaseDefNum ?? 57));
      if (IsPregnant && !pregnancy && !DiseaseDefNum)
        throw problem(422, "no_pregnancy_def", "Choose the diagnosis of pregnancy");
      const row = {
        ...(own ?? marked({ WeightCode: "", BMIPercentile: -1, EhrNotPerformedNum: null }, PatNum, "VitalsignNum")),
        ...fields,
        PregDiseaseNum: IsPregnant ? (pregnancy?.DiseaseNum ?? 1) : null,
        ETag: `"m${++version}"`,
      };
      history.Vitalsigns = own
        ? history.Vitalsigns.map((one) => (one === own ? row : one))
        : [...history.Vitalsigns, row];
      return done(PatNum, row, answer, request, {
        Type: "vitalsign.updated",
        Resource: "vitalsigns",
        Key: row.VitalsignNum,
      });
    },
  };
  for (const [name, { Resource, key, needs: right }] of Object.entries(kinds)) {
    const event = (what, Key) => ({
      Type: `${Resource.replace(/ies$/, "y").replace(/s$/, "")}.${what}`,
      Resource,
      Key,
    });
    routes[`POST /api/v1/${Resource}`] = (session, { PatNum, ...fields }, answer, request) => {
      needs(session, right);
      const base =
        name === "Allergies"
          ? { Reaction: "", StatusIsActive: true }
          : name === "Problems"
            ? { ProbStatus: "Active", PatNote: "" }
            : {};
      const row = marked({ ...base, ...fields }, PatNum, key);
      of(PatNum)[name].push(row);
      return done(PatNum, row, answer, request, event("created", row[key]));
    };
    routes[`PUT /api/v1/${Resource}/{}`] = (session, body, answer, request, num) => {
      needs(session, right);
      const { PatNum, row } = found(name, num, request);
      Object.assign(row, body, { ETag: `"m${++version}"` });
      return done(PatNum, row, answer, request, event("updated", num));
    };
    routes[`DELETE /api/v1/${Resource}/{}`] = (session, _body, answer, request, num) => {
      needs(session, right);
      const { PatNum, history, row } = found(name, num, request);
      history[name] = history[name].filter((one) => one !== row);
      return done(PatNum, null, answer, request, event("deleted", num));
    };
  }
  const converts = (name, field, text, off) => (session, body, answer, request, num) => {
    needs(session, kinds[name].needs);
    const { PatNum, row } = found(name, num, request);
    const { KeepText, Merge, ...fields } = body;
    Object.assign(row, fields, { ETag: `"m${++version}"` }, !KeepText && { [text]: "" }, Merge && off);
    return done(PatNum, row, answer, request, { Type: `${field}.updated`, Resource: kinds[name].Resource, Key: num });
  };
  routes["POST /api/v1/allergies/{}/Convert"] = converts("Allergies", "allergy", "Reaction", { StatusIsActive: false });
  routes["POST /api/v1/diseases/{}/Convert"] = converts("Problems", "disease", "PatNote", { ProbStatus: "Inactive" });
  return routes;
}
