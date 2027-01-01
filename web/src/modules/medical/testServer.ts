// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a server that knows the invented medical history of Ines Demo, 912, and keeps what is saved.
import type { Schemas } from "../../api/types";
import type { Allergy, History } from "./history";

export interface Asked {
  method: string;
  address: string;
  headers: Headers;
  body: Record<string, unknown>;
}
export const asked: Asked[] = [];

const assessment = {
  EhrMeasureEventNum: 71,
  DateTEvent: "2026-05-14T09:20:00-07:00",
  EventType: "TobaccoUseAssessed" as const,
  CodeValueEvent: "72166-2",
  CodeValueResult: "266919005",
  MoreInfo: "",
  EventDescription: "Tobacco smoking status",
  ResultDescription: "Never smoked",
};
const code = (CodeValue: string, CodeSystem: string, Description: string) => ({ CodeValue, CodeSystem, Description });
/** As the API answers it. Each row's `ETag` counts up when it is saved. */
export const invented = (): History => ({
  PatNum: 912,
  Patient: { Premed: true, MedUrgNote: "Made-up alert", SmokingSnoMed: "266919005" },
  PatientNote: { PatNum: 912, Medical: "Made-up summary", MedicalComp: "", Service: "Likes the morning." },
  Medications: [
    {
      MedicationPatNum: 11,
      MedicationNum: 2,
      PatNote: "One each morning",
      DateStart: "2021-03-01",
      DateStop: null,
      RxCui: 900002,
    },
    { MedicationPatNum: 12, MedicationNum: 3, PatNote: "", DateStart: null, DateStop: "2025-02-17", RxCui: 0 },
  ],
  Problems: [
    {
      DiseaseNum: 21,
      DiseaseDefNum: 1,
      PatNote: "Steady",
      ProbStatus: "Active",
      DateStart: "2021-03-01",
      DateStop: null,
    },
    { DiseaseNum: 22, DiseaseDefNum: 2, PatNote: "", ProbStatus: "Resolved", DateStart: null, DateStop: null },
    { DiseaseNum: 23, DiseaseDefNum: 2, PatNote: "", ProbStatus: "Inactive", DateStart: null, DateStop: null },
  ],
  Allergies: [
    {
      AllergyNum: 31,
      AllergyDefNum: 1,
      Description: "Made-up pills",
      Reaction: "Rash",
      DateAdverseReaction: "2018-04-02",
      StatusIsActive: true,
    },
    {
      AllergyNum: 32,
      AllergyDefNum: 3,
      Description: "Other",
      Reaction: "nuts",
      DateAdverseReaction: null,
      StatusIsActive: true,
    },
    {
      AllergyNum: 33,
      AllergyDefNum: 9,
      Description: null,
      Reaction: "",
      DateAdverseReaction: null,
      StatusIsActive: false,
    },
  ],
  Vitalsigns: [
    {
      VitalsignNum: 41,
      DateTaken: "2026-05-14",
      BpSystolic: 134,
      BpDiastolic: 86,
      Pulse: 74,
      Height: 66,
      Weight: 152,
      PregDiseaseNum: 5,
    },
    { VitalsignNum: 42, DateTaken: "2026-11-12", BpSystolic: 128, BpDiastolic: 82, Pulse: 70, Height: 66, Weight: 150 },
  ],
  FamilyHealths: [{ FamilyHealthNum: 51, Relationship: "Parent", PersonName: "Made-up name", DiseaseDefNum: 2 }],
  DocumentedToday: { EhrMeasureEventNum: null, EhrNotPerformedNum: null },
  Tobacco: {
    SmokingStatuses: [
      { SnomedCode: "266919005", Description: null },
      { SnomedCode: "449868002", Description: "Smokes every day" },
    ],
    Assessments: [assessment],
    Interventions: [],
    CessationMedications: [],
    AssessmentCodes: [code("72166-2", "LOINC", "Tobacco smoking status")],
    UserCodes: [code("449868002", "SNOMEDCT", "Smokes every day")],
    NonUserCodes: [code("266919005", "SNOMEDCT", "Never smoked")],
    UsedStatusCodes: [],
    CounselingCodes: [code("225323000", "SNOMEDCT", "Made-up advice")],
    MedicationCodes: [code("900006", "RXNORM", "Made-up patches")],
    UsedInterventionCodes: [],
  },
  ETags: [
    { Resource: "medicationpats", Key: 11, ETag: '"11.1"' },
    { Resource: "medicationpats", Key: 12, ETag: '"12.1"' },
    { Resource: "diseases", Key: 21, ETag: '"21.1"' },
    { Resource: "allergies", Key: 31, ETag: '"31.1"' },
    { Resource: "allergies", Key: 32, ETag: '"32.1"' },
    { Resource: "vitalsigns", Key: 41, ETag: '"41.1"' },
    { Resource: "familyhealths", Key: 51, ETag: '"51.1"' },
    { Resource: "ehrmeasureevents", Key: 71, ETag: '"71.1"' },
  ],
  Covers: { PatNums: [912] },
});

const rights = [
  "ChartModule",
  "PatAllergyListEdit",
  "PatMedicationListEdit",
  "PatProblemListEdit",
  "EhrMeasureEventEdit",
];
/** What the server knows. A test changes it. */
export const known = {
  history: invented(),
  granted: rights,
  prefs: {} as Record<string, string>,
  rules: [] as Partial<Schemas["EhrTrigger"]>[],
  /** What the draft says of a dictated history. Null: the server takes no recordings. */
  dictated: null as Schemas["SpeechDraftMedHistory"] | null,
  /** An answer that comes instead, once, by the beginning of its address. */
  instead: [] as [method: string, begins: string, answer: () => Response | Promise<Response>][],
  /** The server after 1.0.0 compares `…Old` with what is stored; 1.0.0 refuses these members. */
  comparesOld: false,
  /** What the patient said about recording visits. Null: the practice records none. */
  consents: null as Partial<Schemas["SpeechConsent"]>[] | null,
  images: [] as Partial<Schemas["ImagesModuleRow"]>[],
  /** When the medications were reconciled. */
  reconciled: [] as Partial<Schemas["EhrMeasureEvent"]>[],
  /** What the patient's own read has of it, for who may see it. */
  birthdate: null as string | null,
};
export function begin(): void {
  asked.length = 0;
  Object.assign(known, {
    history: invented(),
    granted: rights,
    prefs: { ShowFeatureEhr: "1" },
    rules: [],
    dictated: null,
    instead: [],
    comparesOld: false,
    consents: null,
    birthdate: null,
    images: [],
    reconciled: [],
  });
}

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
export const problem = (status: number, name: string, more = {}) =>
  json({ type: "", title: name, status, code: name, ...more }, status);

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "R. Muster" },
  EndsAt: "2027-01-01T06:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-2", IsShared: false, HasHelper: false },
  Version: "0",
};
const ines = {
  PatNum: 912,
  LName: "Demo",
  FName: "Ines",
  PatStatus: "Patient",
  Guarantor: 912,
  Birthdate: "1979-03-14",
  PriProv: 7,
};
const definition = (DiseaseDefNum: number, DiseaseName: string) => ({
  DiseaseDefNum,
  DiseaseName,
  SnomedCode: "",
  ICD9Code: "",
  Icd10Code: "",
  IsHidden: false,
});
const medication = (MedicationNum: number, MedName: string, GenericNum: number, Notes = "", RxCui = 0) => ({
  MedicationNum,
  MedName,
  GenericNum,
  Notes,
  RxCui,
  IsHidden: false,
});
const lists = (): Record<string, unknown[]> => ({
  Prefs: Object.entries(known.prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Providers: [{ ProvNum: 7, Abbr: "MUST", FName: "R.", LName: "Muster", IsHidden: false }],
  DiseaseDefs: [
    definition(1, "High blood pressure"),
    definition(2, "Diabetes"),
    definition(4, "Made-up asthma"),
    definition(5, "Made-up fainting"),
  ],
  Medications: [
    medication(1, "Samplium", 1, "For blood pressure"),
    medication(2, "Sample tablets", 1, "", 900002),
    medication(3, "Sample drops", 3),
    medication(5, "Made-up painkiller", 5),
    medication(6, "Made-up patches", 6, "", 900006),
  ],
});
const allergyDefs = [
  { AllergyDefNum: 1, Description: "Made-up pills", IsHidden: false },
  { AllergyDefNum: 3, Description: "Other", IsHidden: false },
  { AllergyDefNum: 4, Description: "Made-up nuts", IsHidden: false },
];

const page = (Items: unknown[]) => json({ Items, Next: null, ServerDateTime: "2026-12-31T18:00:00Z" });
const withScreen = (body: object, etag = "") => {
  const Screen = { Operation: "getMedicalHistory", Result: "There", ETag: '"history"', Body: known.history };
  return json({ ...body, Screen }, 200, etag ? { ETag: etag } : {});
};

/** The saves of a row: refused when it was changed since it was read, as by the real server. */
function save({ method, address, headers, body }: Asked): Response {
  const [, Resource = "", num] = /v1\/(\w+)(?:\/(\d+))?/.exec(address) ?? [];
  const own = known.history.ETags.find((one) => one.Resource === Resource && one.Key === Number(num));
  if (num && headers.get("If-Match") !== own?.ETag) return problem(412, "precondition_failed");
  if (own) own.ETag = `"${num}.${asked.length}"`;
  known.history = structuredClone(known.history);
  const made = 1000 + asked.length;
  if (Resource === "allergies" && method === "POST") {
    const Description = allergyDefs.find((one) => one.AllergyDefNum === body.AllergyDefNum)?.Description ?? null;
    known.history.Allergies.push({ ...body, AllergyNum: made, Description } as Allergy);
  }
  if (Resource === "medicationpats" && method === "POST")
    known.history.Medications.push({ ...body, MedicationPatNum: made } as (typeof known.history.Medications)[number]);
  if (Resource === "allergies" && method === "PUT")
    known.history.Allergies = known.history.Allergies.map((one) =>
      one.AllergyNum === Number(num) ? ({ ...one, ...body } as Allergy) : one,
    );
  return withScreen({ ...body }, own?.ETag);
}

function answer(one: Asked): Response | Promise<Response> {
  const { method, address, body } = one;
  const at = known.instead.findIndex(([of, begins]) => of === method && address.startsWith(`/api/v1${begins}`));
  const [found] = at < 0 ? [] : known.instead.splice(at, 1);
  if (found) return found[2]();
  const is = (begins: string) => address.startsWith(`/api/v1${begins}`);
  if (address === "/app/session") return json(session);
  if (is("/auth/me")) return json({ User: session.User, Permissions: known.granted.map((PermType) => ({ PermType })) });
  if (is("/capabilities")) {
    const Resources = [{ Path: "/speech/recordings", Since: "1.0", Features: ["TakesRecordings"] }];
    const Parts = known.dictated ? [{ Name: "speech", Resources }] : [];
    return json({ TimeZone: "America/Los_Angeles", Parts });
  }
  if (is("/settings/values"))
    return json({
      Part: "Speech",
      Values: {
        "Speech.Enabled": true,
        "Speech.DraftsEnabled": true,
        "Speech.Ambient.Enabled": known.consents !== null,
      },
    });
  if (is("/settings/catalog")) return page([{ Key: "Speech.Ambient.ConsentVersion", Value: 2 }]);
  if (is("/speech/consents")) return page(known.consents ?? []);
  if (is("/speech/jobs/77/Drafts"))
    return json({ Kind: "MedHistory", Content: known.dictated, Model: "made up", Redactions: 0, DateTimeCreated: "" });
  if (is("/speech/jobs/77")) return json({ JobNum: 77, State: "Accepted" });
  // The birth date is whole for the paper alone.
  if (is("/patients/912?ForPrint=true")) return json(ines);
  if (address === "/api/v1/patients/912") return json({ ...ines, Birthdate: known.birthdate });
  if (is("/audit/trail/Printing")) return new Response(null, { status: 204 });
  if (is("/patients/Search")) return json({ Items: [ines], HasMore: false, ServerDateTime: "" });
  if (is("/referencedata")) {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    const Items = names.map((Name) => ({ Name, Version: "1", Rows: lists()[Name] ?? [] }));
    return json({ Items, ServerDateTime: "2026-12-31T18:00:00Z" });
  }
  if (is("/chartmodules/912/MedicalHistory")) {
    if (method === "GET") return json(known.history, 200, { ETag: '"history"' });
    const old = Object.keys(body).filter((field) => field.endsWith("Old"));
    if (old.length > 0 && !known.comparesOld) {
      // Nothing came of it, so for the tests it was no save.
      asked.splice(asked.indexOf(one), 1);
      const errors = old.map((field) => ({ field, code: "not_allowed", message: "not a field of this request" }));
      return problem(400, "validation_failed", { errors });
    }
    const stored = { ...known.history.PatientNote, ...known.history.Patient } as Record<string, unknown>;
    const changed = old
      .map((field) => field.slice(0, -3))
      .filter((field) => (stored[field] || null) !== (body[`${field}Old`] || null) && stored[field] !== body[field]);
    if (changed.length > 0)
      return problem(409, "changed_elsewhere", {
        errors: changed.map((field) => ({ field, code: "changed_elsewhere" })),
      });
    Object.assign(known.history.Patient, "Premed" in body && { Premed: body.Premed });
    return withScreen({ MedsNotRecorded: body.MedsDocumented === true });
  }
  if (is("/chartmodules/912")) return json({ PatNum: 912, Covers: { PatNums: [912] } });
  if (is("/patients/912/ImagesToChoose"))
    return json({ PatNum: 912, Images: known.images, Covers: { PatNums: [912] } });
  if (is("/documents/")) return new Response("made up", { headers: { "Content-Type": "image/png" } });
  if (is("/ehrmeasureevents/") && method === "GET")
    return json(known.reconciled[0], 200, { ETag: `"${known.reconciled[0]?.EhrMeasureEventNum}.1"` });
  if (is("/ehrmeasureevents?")) return page(known.reconciled);
  if (is("/allergydefs")) return method === "GET" ? page(allergyDefs) : json({ AllergyDefNum: 6, ...body });
  if (is("/cdspermissions"))
    return page(known.rules.length ? [{ UserNum: 1, ShowCDS: true, MedicationCDS: true, ProblemCDS: true }] : []);
  if (is("/ehrtriggers/Match"))
    return json({
      Items: [
        {
          Rules: known.rules.map((EhrTrigger) => ({
            EhrTrigger,
            InterventionMessage: "Made-up rule:",
            References: [],
          })),
        },
      ],
    });
  if (method === "GET" && is("/medications/1"))
    return json(medication(1, "Samplium", 1, "For blood pressure", 900002), 200, { ETag: '"m1"' });
  if (is("/medications/FindOrCreate")) return json(medication(6, "Made-up patches", 6, "", 900006));
  if (is("/rxnorms") || is("/snomeds") || is("/loincs")) return page([]);
  return method === "GET" ? problem(404, "not_found") : save(one);
}

export async function serve(address: string, { method = "GET", headers, body }: RequestInit): Promise<Response> {
  const one = {
    method,
    address,
    headers: headers as Headers,
    body: typeof body === "string" ? JSON.parse(body) : {},
  };
  asked.push(one);
  return await answer(one);
}
/** What was saved, without the questions of the frame and those that save nothing. */
export const saves = (): Asked[] =>
  asked.filter(({ method, address }) => method !== "GET" && !/Search|\/Match|\/app\//.test(address));
