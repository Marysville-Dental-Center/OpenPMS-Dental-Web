// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up records of the EHR page. What is saved stays until the server ends.

const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

export const ehrLists = {
  VaccineDefs: [
    { VaccineDefNum: 1, CVXCode: "EX001", VaccineName: "Sample flu vaccine", DrugManufacturerNum: 1 },
    { VaccineDefNum: 2, CVXCode: "EX002", VaccineName: "Sample tetanus vaccine", DrugManufacturerNum: 2 },
  ],
  DrugManufacturers: [
    { DrugManufacturerNum: 1, ManufacturerName: "Example Vaccines", ManufacturerCode: "EXV" },
    { DrugManufacturerNum: 2, ManufacturerName: "Sample Biologics", ManufacturerCode: "SAB" },
  ],
  DrugUnits: [
    { DrugUnitNum: 1, UnitIdentifier: "mL", UnitText: "Milliliter" },
    { DrugUnitNum: 2, UnitIdentifier: "mg", UnitText: "Milligram" },
  ],
};

const snomeds = [
  ["EX101", "Made-up goal: a healthy weight"],
  ["EX102", "Made-up goal: brushing twice a day"],
  ["EX103", "Made-up finding: patient declined"],
].map(([SnomedCode, Description], index) => ({ SnomedNum: index + 1, SnomedCode, Description }));
const cpts = [{ CptNum: 1, CptCode: "EX201", Description: "Made-up office visit" }];
const hcpcses = [{ HcpcsNum: 1, HcpcsCode: "EX301", DescriptionShort: "Made-up service" }];
const loincs = [
  { LoincNum: 1, LoincCode: "EX401", NameShort: "Made-up cough", NameLongCommon: "Made-up finding: a cough" },
];
const icd9s = [{ ICD9Num: 1, ICD9Code: "EX501", Description: "Made-up old diagnosis" }];
const icd10s = [{ Icd10Num: 1, Icd10Code: "EX601", Description: "Made-up diagnosis" }];
const ucums = ["mL", "mg", "{score}"].map((UcumCode, index) => ({ UcumNum: index + 1, UcumCode, IsInUse: true }));

/** `refuse(status, code, title)` makes a refusal, `change` tells an event. */
export function makeEhr({ today, refuse, change }) {
  let last = 900;
  let version = 1;
  const at = (days, time = "10:30:00") => `${plus(today, days)}T${time}-08:00`;
  const PatNum = 912;
  const patients = { 912: { PatNum, VacShareOk: "Unknown" } };
  const tables = {
    vaccinepats: {
      key: "VaccinePatNum",
      rows: [
        {
          VaccinePatNum: 1,
          PatNum,
          VaccineDefNum: 1,
          DateTimeStart: at(-84),
          DateTimeEnd: at(-84),
          AdministeredAmt: 0.5,
          DrugUnitNum: 1,
          LotNumber: "EX-77",
          Note: "",
          FilledCity: "Sampletown",
          FilledST: "OR",
          CompletionStatus: "Complete",
          AdministrationNoteCode: "NewRecord",
          UserNum: 1,
          ProvNumOrdering: 1,
          ProvNumAdminister: 1,
          DateExpire: plus(today, 200),
          RefusalReason: "None",
          ActionCode: "Add",
          AdministrationRoute: "Intramuscular",
          AdministrationSite: "LeftDeltoid",
          Observations: [
            {
              VaccineObsNum: 11,
              VaccinePatNum: 1,
              ValType: "Coded",
              IdentifyingCode: "TypeOf",
              ValReported: "EX001",
              ValCodeSystem: "CVX",
              VaccineObsNumGroup: 11,
              UcumCode: "",
              DateObs: plus(today, -84),
              MethodCode: "",
            },
            {
              VaccineObsNum: 12,
              VaccinePatNum: 1,
              ValType: "Dated",
              IdentifyingCode: "DatePublished",
              ValReported: "7/1/2026",
              ValCodeSystem: "CVX",
              VaccineObsNumGroup: 11,
              UcumCode: "",
              DateObs: plus(today, -84),
              MethodCode: "",
            },
            {
              VaccineObsNum: 13,
              VaccinePatNum: 1,
              ValType: "Numeric",
              IdentifyingCode: "DoseNumber",
              ValReported: "1",
              ValCodeSystem: "CVX",
              VaccineObsNumGroup: 13,
              UcumCode: "{score}",
              DateObs: null,
              MethodCode: "",
            },
          ],
        },
        {
          VaccinePatNum: 2,
          PatNum,
          VaccineDefNum: null,
          DateTimeStart: at(-40),
          DateTimeEnd: at(-40),
          AdministeredAmt: 0,
          DrugUnitNum: null,
          LotNumber: "",
          Note: "Made-up reason: had it elsewhere",
          CompletionStatus: "NotAdministered",
          UserNum: 1,
          Observations: [],
        },
      ],
    },
    ehramendments: {
      key: "EhrAmendmentNum",
      rows: [
        {
          EhrAmendmentNum: 1,
          PatNum,
          IsAccepted: "Yes",
          Description: "Made-up correction of an address in a letter",
          Source: "Patient",
          SourceName: "Ines Demo",
          FileName: "made-up.pdf",
          DateTRequest: at(-60),
          DateTAcceptDeny: at(-58),
          DateTAppend: at(-58),
        },
        {
          EhrAmendmentNum: 2,
          PatNum,
          IsAccepted: "Unknown",
          Description: "Made-up addition to a medical history",
          Source: "Provider",
          SourceName: "Dr. Sample",
          FileName: "",
          DateTRequest: at(-3),
          DateTAcceptDeny: null,
          DateTAppend: null,
        },
      ],
    },
    encounters: {
      key: "EncounterNum",
      rows: [
        {
          EncounterNum: 1,
          PatNum,
          ProvNum: 1,
          CodeValue: "EX201",
          CodeSystem: "CPT",
          CodeDescription: "Made-up office visit",
          Note: "First visit",
          DateEncounter: plus(today, -120),
        },
        {
          EncounterNum: 2,
          PatNum,
          ProvNum: 1,
          CodeValue: "EX102",
          CodeSystem: "SNOMEDCT",
          CodeDescription: "Made-up goal: brushing twice a day",
          Note: "",
          DateEncounter: plus(today, -20),
        },
      ],
    },
    ehrcareplans: {
      key: "EhrCarePlanNum",
      rows: [
        {
          EhrCarePlanNum: 1,
          PatNum,
          SnomedEducation: "EX102",
          Instructions: "Soft brush, two minutes, mornings and evenings. Come again in 3 months.",
          DatePlanned: plus(today, -20),
        },
      ],
    },
    ehraptobses: {
      key: "EhrAptObsNum",
      rows: [
        { IdentifyingCode: "BodyTemp", ValType: "Numeric", ValReported: "101.5", UcumCode: "mL" },
        { IdentifyingCode: "CheifComplaint", ValType: "Coded", ValReported: "EX401", ValCodeSystem: "LOINC" },
        { IdentifyingCode: "PrelimDiag", ValType: "Coded", ValReported: "EX501", ValCodeSystem: "ICD9" },
        { IdentifyingCode: "TreatFacilityLocation", ValType: "Address" },
      ].map((one, index) => ({
        EhrAptObsNum: index + 1,
        AptNum: 71,
        ValReported: "",
        UcumCode: "",
        ValCodeSystem: "",
        ...one,
      })),
    },
    ehrmeasureevents: {
      key: "EhrMeasureEventNum",
      rows: [
        { EventType: "ElectronicCopyRequested", DateTEvent: at(-31) },
        { EventType: "ElectronicCopyProvidedToPt", DateTEvent: at(-30) },
        { EventType: "ReminderSent", DateTEvent: at(-15), MoreInfo: "Time for a made-up checkup" },
        {
          EventType: "TobaccoUseAssessed",
          DateTEvent: at(-20),
          CodeValueEvent: "EX401",
          CodeSystemEvent: "LOINC",
          CodeValueResult: "EX103",
          CodeSystemResult: "SNOMEDCT",
          DateStartTobacco: "2014-09-30",
          TobaccoCessationDesire: 6,
        },
        { PatNum: 871, EventType: "OnlineAccessProvided", DateTEvent: at(-10) },
      ].map((one, index) => ({ EhrMeasureEventNum: index + 1, PatNum, MoreInfo: "", ...one })),
    },
    ehrsummaryccds: {
      key: "EhrSummaryCcdNum",
      rows: [{ EhrSummaryCcdNum: 1, PatNum, DateSummary: plus(today, -40), ContentSummary: "", EmailAttachNum: 7 }],
    },
    interventions: {
      key: "InterventionNum",
      rows: [
        {
          InterventionNum: 1,
          PatNum,
          ProvNum: 1,
          CodeValue: "EX201",
          CodeSystem: "CPT",
          CodeDescription: "Made-up advice about nutrition",
          CodeSet: "Nutrition",
          IsPatDeclined: false,
          Note: "Leaflet given",
          DateEntry: plus(today, -20),
        },
      ],
    },
    ehrnotperformeds: {
      key: "EhrNotPerformedNum",
      rows: [
        {
          EhrNotPerformedNum: 1,
          PatNum,
          ProvNum: 1,
          CodeValue: "EX101",
          CodeSystem: "SNOMEDCT",
          CodeValueReason: "EX103",
          CodeSystemReason: "SNOMEDCT",
          Note: "Asks again next time",
          DateEntry: plus(today, -20),
        },
      ],
    },
    medicalorders: {
      key: "MedicalOrderNum",
      rows: [
        {
          MedicalOrderNum: 1,
          PatNum,
          ProvNum: 1,
          MedOrderType: "Laboratory",
          Description: "Made-up fats, fasting",
          DateTimeOrder: "2012-04-10T09:00:00-07:00",
          IsDiscontinued: false,
        },
        {
          MedicalOrderNum: 2,
          PatNum,
          ProvNum: 1,
          MedOrderType: "Radiology",
          Description: "Made-up chest picture",
          DateTimeOrder: "2012-03-05T09:00:00-08:00",
          IsDiscontinued: true,
        },
      ],
    },
  };
  const versions = new Map();
  const tagOf = (name, number) => versions.get(`${name} ${number}`) ?? `"${name} ${number} v1"`;
  const moved = (name, number, Type) => {
    versions.set(`${name} ${number}`, `"${name} ${number} v${++version}"`);
    change({ Type: `${name.slice(0, -1)}.${Type}`, Resource: name, Key: number, PatNum });
  };
  const page = (Items) => ({ body: { Items, Next: null, ServerDateTime: new Date().toISOString() } });
  const find = (name, number) => {
    const one = tables[name].rows.find((row) => row[tables[name].key] === number);
    if (!one) throw refuse(404, "not_found", "Not found");
    return one;
  };
  const checked = (name, number, request) => {
    if (request.headers["if-match"] !== tagOf(name, number))
      throw refuse(412, "precondition_failed", "Changed meanwhile");
  };
  const say = (name, number) => ({ body: find(name, number), etag: tagOf(name, number) });
  const create = (name, row) => {
    const made = { ...row, [tables[name].key]: ++last };
    tables[name].rows.push(made);
    moved(name, last, "created");
    return say(name, last);
  };
  const noMore = (name, number) => {
    find(name, number);
    tables[name].rows = tables[name].rows.filter((row) => row[tables[name].key] !== number);
    moved(name, number, "deleted");
    return { body: undefined };
  };
  const described = (row) => {
    const all = [...snomeds, ...cpts, ...hcpcses];
    const one = all.find((each) => [each.SnomedCode, each.CptCode, each.HcpcsCode].includes(row.CodeValue));
    return { ...row, CodeDescription: one?.Description ?? one?.DescriptionShort ?? null };
  };
  const shape = { encounters: described };

  const routes = {};
  for (const [name, { key }] of Object.entries(tables)) {
    routes[`GET /${name}`] = ({ query }) => {
      const own = tables[name].rows.filter((row) => {
        const day = (row.DateTEvent ?? "").slice(0, 10);
        return (
          (!query.get("AptNum") || row.AptNum === Number(query.get("AptNum"))) &&
          (!query.get("PatNum") || row.PatNum === Number(query.get("PatNum"))) &&
          (!query.get("EventType") || row.EventType === query.get("EventType")) &&
          (!query.get("DateStart") || day >= query.get("DateStart")) &&
          (!query.get("DateEnd") || day <= query.get("DateEnd"))
        );
      });
      return page(own);
    };
    routes[`GET /${name}/{}`] = ({ number }) => say(name, number);
    routes[`POST /${name}`] = ({ body }) => create(name, (shape[name] ?? ((row) => row))(body));
    routes[`PUT /${name}/{}`] = ({ number, body, request }) => {
      checked(name, number, request);
      const one = find(name, number);
      Object.assign(one, (shape[name] ?? ((row) => row))({ ...one, ...body }), { [key]: number });
      moved(name, number, "updated");
      return say(name, number);
    };
    routes[`DELETE /${name}/{}`] = ({ number, request }) => {
      checked(name, number, request);
      return noMore(name, number);
    };
  }
  /** By their codes or by words. Where nothing of this page is meant, the next module answers. */
  const coded = (rows, key, query) => {
    const codes = (query.get(`${key}s`) ?? query.get(key) ?? "").split(",");
    const found = search(rows, query) ?? rows.filter((one) => codes.includes(one[key]));
    return found.length ? page(found) : undefined;
  };
  const grouped = (rows) => {
    const made = rows.map(({ Group, ...row }) => ({
      Group,
      row: { ...row, VaccineObsNum: row.VaccineObsNum || ++last },
    }));
    return made.map(({ Group, row }) => ({
      ...row,
      VaccineObsNumGroup: made.find((one) => one.Group === Group).row.VaccineObsNum,
    }));
  };
  return {
    ...routes,
    "GET /vaccinepats/{}/Whole": ({ number }) => say("vaccinepats", number),
    "POST /vaccinepats/Save": ({ body: { VaccinePatNum, Observations, ...fields }, request }) => {
      if (!VaccinePatNum) return create("vaccinepats", { UserNum: 1, ...fields, Observations: grouped(Observations) });
      checked("vaccinepats", VaccinePatNum, request);
      const one = find("vaccinepats", VaccinePatNum);
      const whole = Observations.map((row) => ({
        ...one.Observations.find((each) => each.VaccineObsNum === row.VaccineObsNum),
        ...row,
      }));
      Object.assign(one, fields, { Observations: grouped(whole) });
      moved("vaccinepats", VaccinePatNum, "updated");
      return say("vaccinepats", VaccinePatNum);
    },
    "GET /ehrpatients/{}": ({ number }) => ({
      body: patients[number] ?? { PatNum: number, VacShareOk: "Unknown" },
      etag: tagOf("ehrpatients", number),
    }),
    "PUT /ehrpatients/{}": ({ number, body, request }) => {
      checked("ehrpatients", number, request);
      patients[number] = { PatNum: number, ...patients[number], ...body };
      moved("ehrpatients", number, "updated");
      return { body: patients[number], etag: tagOf("ehrpatients", number) };
    },
    "GET /ehramendments/{}/File": ({ number }) => {
      if (!find("ehramendments", number).FileName) throw refuse(404, "not_found", "No file");
      return { body: undefined, file: pdf };
    },
    "POST /ehramendments/{}/File": ({ number, request }) => {
      checked("ehramendments", number, request);
      Object.assign(find("ehramendments", number), { FileName: "made-up.pdf", DateTAppend: at(0) });
      moved("ehramendments", number, "updated");
      return say("ehramendments", number);
    },
    "DELETE /ehramendments/{}/File": ({ number, request }) => {
      checked("ehramendments", number, request);
      Object.assign(find("ehramendments", number), { FileName: "", DateTAppend: null });
      moved("ehramendments", number, "updated");
      return { body: undefined };
    },
    "GET /reminderrules/ForPatient": ({ query }) =>
      page(
        query.get("PatNum") === "912"
          ? [
              [1, "Problem", 52, "", "Ask how the made-up condition is"],
              [2, "Medication", 52, "", "Ask whether Sample tablets are still taken"],
              [3, "Age", 0, ">40", "Time for a made-up checkup"],
            ].map(([ReminderRuleNum, ReminderCriterion, CriterionFK, CriterionValue, Message]) => ({
              ReminderRuleNum,
              ReminderCriterion,
              CriterionFK,
              CriterionValue,
              Message,
            }))
          : [],
      ),
    "GET /snomeds": ({ query }) => {
      if (query.get("SnomedCodes")) {
        const codes = query.get("SnomedCodes").split(",");
        return page(snomeds.filter((one) => codes.includes(one.SnomedCode)));
      }
      if (query.get("Limit") === "1") return page(snomeds.slice(0, 1));
      const found = search(snomeds, query);
      // Where nothing of this page is meant, the next module answers.
      return found?.length ? page(found) : undefined;
    },
    "GET /cpts": ({ query }) => page(search(cpts, query) ?? cpts),
    "GET /hcpcses": ({ query }) => page(search(hcpcses, query) ?? hcpcses),
    "GET /loincs": ({ query }) => coded(loincs, "LoincCode", query),
    "GET /icd9s": ({ query }) => coded(icd9s, "ICD9Code", query),
    "GET /icd10s": ({ query }) => coded(icd10s, "Icd10Code", query),
    "GET /ucums": ({ query }) => (query.get("Search") ? undefined : page(ucums)),
  };
}

const search = (rows, query) => {
  const text = query.get("Search")?.toLowerCase();
  return text && rows.filter((one) => Object.values(one).join(" ").toLowerCase().includes(text));
};

const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 60>>stream
BT /F1 14 Tf 20 150 Td (Made-up request to amend) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

/** The route of a request, with the number in its address. */
export function routeOf(routes, method, path) {
  const number = /\/(\d+)(?=\/|$)/.exec(path)?.[1];
  const route = routes[`${method} ${number ? path.replace(`/${number}`, "/{}") : path}`];
  return route && { route, number: Number(number) };
}
