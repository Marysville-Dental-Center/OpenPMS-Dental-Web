// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the setup of the EHR: lists that are saved row by row.
const none = {
  ProblemSnomedList: "",
  ProblemIcd9List: "",
  ProblemIcd10List: "",
  ProblemDefNumList: "",
  MedicationNumList: "",
  RxCuiList: "",
  CvxList: "",
  AllergyDefNumList: "",
  DemographicsList: "",
  LabLoincList: "",
  VitalLoincList: "",
};
const rights = {
  SetupCDS: false,
  ShowCDS: true,
  ShowInfobutton: true,
  EditBibliography: false,
  ProblemCDS: true,
  MedicationCDS: true,
  AllergyCDS: true,
  DemographicCDS: true,
  LabTestCDS: false,
  VitalCDS: false,
};

export const lists = {
  VaccineDefs: [{ VaccineDefNum: 7801, CVXCode: "999", VaccineName: "Sample vaccine", DrugManufacturerNum: 7811 }],
  DrugManufacturers: [{ DrugManufacturerNum: 7811, ManufacturerName: "Example Works", ManufacturerCode: "EXW" }],
  DrugUnits: [{ DrugUnitNum: 7821, UnitIdentifier: "ml", UnitText: "milliliter" }],
  DiseaseDefs: [
    {
      DiseaseDefNum: 7831,
      DiseaseName: "Sample problem",
      ICD9Code: "999.1",
      Icd10Code: "Z99.1",
      SnomedCode: "",
      ItemOrder: 90,
      IsHidden: false,
    },
  ],
  Medications: [{ MedicationNum: 7841, MedName: "Sample medicine", GenericNum: 7841, RxCui: 555001, Notes: "" }],
};

/** `isMine`: whether the user's own line lets them change rules. */
export function makeEhr({ isMine = true } = {}) {
  let next = 8000;
  const tables = {
    ehrtriggers: {
      key: "EhrTriggerNum",
      rows: [
        {
          ...none,
          EhrTriggerNum: 7701,
          Description: "Sample medicine and a raised age",
          MedicationNumList: " 7841 ",
          DemographicsList: " age,>65 ",
          Cardinality: "All",
          Instructions: "Ask before it is prescribed.",
          Bibliography: "Example Journal, 2026",
        },
        {
          ...none,
          EhrTriggerNum: 7702,
          Description: "Sample problem",
          ProblemDefNumList: " 7831 ",
          ProblemIcd10List: " Z99.1 ",
          Cardinality: "One",
          Instructions: "",
          Bibliography: "",
        },
      ],
    },
    reminderrules: {
      key: "ReminderRuleNum",
      rows: [
        {
          ReminderRuleNum: 7711,
          ReminderCriterion: "Age",
          CriterionFK: 0,
          CriterionValue: "<18",
          Message: "Sealants?",
        },
        {
          ReminderRuleNum: 7712,
          ReminderCriterion: "Problem",
          CriterionFK: 7831,
          CriterionValue: "",
          Message: "Ask how it goes.",
        },
      ],
    },
    eduresources: {
      key: "EduResourceNum",
      rows: [
        {
          EduResourceNum: 7721,
          DiseaseDefNum: null,
          MedicationNum: 7841,
          SmokingSnoMed: "",
          LabResultID: "",
          LabResultName: "",
          LabResultCompare: "",
          ResourceUrl: "https://example.com/medicine",
        },
      ],
    },
    ehrprovkeys: {
      key: "EhrProvKeyNum",
      rows: [{ EhrProvKeyNum: 7731, LName: "Example", FName: "Dr.", ProvKey: "", YearValue: 27 }],
    },
  };
  const permissions = [1, 2].map((UserNum) => ({ CDSPermissionNum: 7740 + UserNum, UserNum, ...rights }));
  Object.assign(permissions[0], { SetupCDS: isMine, EditBibliography: isMine });
  let ids = [{ OIDInternalNum: 1, IDType: "Root", IDRoot: "" }];
  const all = (Items) => ({ Items, Next: null, ServerDateTime: "2027-01-12T09:00:00-08:00" });
  const routes = {
    "GET /cdspermissions": () => all(permissions),
    "POST /cdspermissions/Save": (body) => {
      for (const one of body.Items)
        Object.assign(permissions.find(({ UserNum }) => UserNum === one.UserNum) ?? {}, one);
      return { Items: permissions };
    },
    "GET /oidinternals": () => all(ids),
    "POST /oidinternals/Save": (body) => {
      const sent = new Set(body.Items.map(({ IDType }) => IDType));
      ids = [...ids.filter(({ IDType }) => !sent.has(IDType)), ...body.Items];
      return { Items: ids };
    },
    "GET /allergydefs": () => all([{ AllergyDefNum: 7851, Description: "Sample allergy", IsHidden: false }]),
    "GET /loincs": () => all([{ LoincCode: "9999-1", NameShort: "Sample test" }]),
    "POST /ehrmeasureevents": (body) => body,
    "POST /encounters/CreateFromProcedures": () => ({ Count: 12 }),
  };
  for (const [path, table] of Object.entries(tables)) {
    routes[`GET /${path}`] = () => all(table.rows);
    routes[`POST /${path}`] = (body) => {
      next += 1;
      const made = { ...body, [table.key]: next };
      table.rows = [...table.rows, made];
      return made;
    };
    routes[`GET /${path}/{}`] = (_, number) => table.rows.find((one) => one[table.key] === number);
    routes[`PUT /${path}/{}`] = (body, number) => {
      table.rows = table.rows.map((one) => (one[table.key] === number ? { ...one, ...body } : one));
      return table.rows.find((one) => one[table.key] === number);
    };
    routes[`DELETE /${path}/{}`] = (_, number) => {
      table.rows = table.rows.filter((one) => one[table.key] !== number);
      return undefined;
    };
  }
  return { routes, tables, permissions };
}
