// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for Edit patient and Add family, in the shapes of the API. Nobody in them exists, and nothing outlives the program.
// To see what the page does with a refusal: the chart number 9000 is taken, a Ben Test is there already, and "9 Sample Road" is an address
// that the postal service writes differently.

/** What these windows need beside the lists of Family. */
export const editLists = {
  Prefs: Object.entries({
    AddressVerifyWithUSPS: "1",
    LanguagesUsedByPatients: "eng,spa",
    PracticeDefaultBillType: "941",
    PracticeDefaultProv: "91",
    ShowFeatureGoogleMaps: "1",
    ShowPreferredPronounsForPats: "1",
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Programs: [{ ProgramNum: 11, ProgName: "USPSAddresses", ProgDesc: "USPS address validation", Enabled: true }],
  RequiredFields: ["LastName", "FirstName", "Address", "WirelessPhone", "BillingType", "PrimaryProvider"].map(
    (FieldName, at) => ({ RequiredFieldNum: at + 1, FieldType: "PatientInfo", FieldName }),
  ),
  StateAbbrs: [
    { StateAbbrNum: 1, Description: "Oregon", Abbr: "OR" },
    { StateAbbrNum: 2, Description: "Washington", Abbr: "WA" },
  ],
  Counties: [
    { CountyNum: 1, CountyName: "Example County", CountyCode: "" },
    { CountyNum: 2, CountyName: "Sample County", CountyCode: "" },
  ],
  Sites: [{ SiteNum: 1, Description: "Sample School" }],
  ZipCodes: [
    { ZipCodeNum: 1, ZipCodeDigits: "97000", City: "Sampletown", State: "OR", IsFrequent: true },
    { ZipCodeNum: 2, ZipCodeDigits: "97001", City: "Exampleville", State: "OR", IsFrequent: true },
    { ZipCodeNum: 3, ZipCodeDigits: "97002", City: "Demo Falls", State: "OR", IsFrequent: false },
    { ZipCodeNum: 4, ZipCodeDigits: "97002", City: "Muster Creek", State: "OR", IsFrequent: false },
  ],
  Employers: [
    { EmployerNum: 1, EmpName: "Example Works" },
    { EmployerNum: 2, EmpName: "Test Works" },
  ],
  Carriers: [
    {
      CarrierNum: 1,
      CarrierName: "Sample Insurance",
      Phone: "(503)555-0119",
      Address: "100 Sample Plaza",
      City: "Exampleville",
      State: "OR",
      Zip: "97001",
      ElectID: "EX001",
      NoSendElect: "SendElect",
      IsHidden: false,
    },
    { CarrierNum: 2, CarrierName: "Test Insurance", Phone: "(503)555-0120", ElectID: "EX002", IsHidden: false },
  ],
  ElectIDs: [
    { ElectIDNum: 1, PayorID: "EX001", CarrierName: "Sample Insurance", CommBridge: "None" },
    { ElectIDNum: 2, PayorID: "EX002", CarrierName: "Test Insurance", CommBridge: "None" },
  ],
  ClaimForms: [{ ClaimFormNum: 1, Description: "Sample claim form", IsHidden: false }],
  InsFilingCodes: [{ InsFilingCodeNum: 7, Descript: "Sample filing code", ItemOrder: 0 }],
  InsFilingCodeSubtypes: [{ InsFilingCodeSubtypeNum: 1, InsFilingCodeNum: 7, Descript: "Sample subtype" }],
};

/** Somebody's columns; all else of a save belongs to other tables. */
const nobody = {
  EmployerName: "",
  Note: { ICEName: "", ICEPhone: "", Pronoun: "None", Consent: [] },
  EhrPatient: {},
  Races: [],
  IsApptScheduleRestricted: false,
  SpecialtyDefNum: null,
  CommOptOuts: { Text: [], Email: [] },
};
const ines = {
  EmployerName: "Example Works",
  Note: { ICEName: "Jon Demo", ICEPhone: "(503)555-0140", Pronoun: "SheHer", Consent: [] },
  EhrPatient: {},
  Races: ["2106-3", "2186-5"],
  SpecialtyDefNum: 971,
};
/** Each box copies these to the other members. */
const groups = {
  Address: ["Address", "Address2", "City", "State", "Zip", "Country"],
  Phones: ["HmPhone"],
  Notes: ["AddrNote"],
  BillingAndProviders: ["BillingType", "PriProv", "SecProv", "FeeSched", "CreditType"],
  ArriveEarly: ["AskToArriveEarly"],
};
const boxes = { ArriveEarly: false, Address: true, BillingAndProviders: false, Notes: false, Phones: true };
const guardian = (GuardianNum, PatNumChild, PatNumGuardian, Relationship, IsGuardian) => ({
  GuardianNum,
  PatNumChild,
  PatNumGuardian,
  Relationship,
  IsGuardian,
});

/**
 * `people`: every patient's row, which a save changes. `familyOf(PatNum)`: the members with everything that is known of them, and their ages.
 * `put(PatNum, fields)`: changes the patient for all pages. `may(from, permission)` refuses who lacks it. `withScreen(from, body)`: the page
 * beside the answer, when the save asked for it.
 */
export function editAnswers({ people, familyOf, put, may, refuse, withScreen, referrals }) {
  const own = new Map([[912, ines]]);
  const versions = new Map();
  let guardians = [
    guardian(1, 912, 911, "Spouse", false),
    guardian(2, 913, 912, "Mother", true),
    guardian(3, 913, 911, "Father", true),
  ];
  const started = new Set();
  const nextNumber = () => Math.max(...people.map((one) => one.PatNum)) + 1;
  const etagOf = (PatNum) => `"edit-${PatNum}-${versions.get(PatNum) ?? 1}"`;
  const restOf = (PatNum) => ({ ...nobody, ...own.get(PatNum) });

  const windowOf = (from, PatNum) => {
    may(from, "PatientEdit");
    if (!people.some((one) => one.PatNum === PatNum)) throw refuse(404, "not_found", "No such patient");
    const { Guarantor, SuperFamily, Members, MemberFacts } = familyOf(PatNum);
    const isSeen = (permission) => from.user.has.includes(permission);
    const shown = Members.map((one) => ({
      ...one,
      ...(!isSeen("PatientDOBView") && { Birthdate: null }),
    }));
    const numbers = Members.map((one) => one.PatNum);
    return {
      Patient: shown.find((one) => one.PatNum === PatNum),
      ...restOf(PatNum),
      Guardians: guardians.filter((one) => numbers.includes(one.PatNumChild)),
      SameForFamily: { ...boxes, ...(SuperFamily && { AddressSuperFamily: false }) },
      RaceNames: [
        { CdcrecCode: "2106-3", HeirarchicalCode: "R5", Description: "WHITE" },
        { CdcrecCode: "2186-5", HeirarchicalCode: "E2", Description: "NOT HISPANIC OR LATINO" },
      ],
      Family: { Guarantor, SuperFamily, Members: shown },
      MemberFacts,
      OtherPatients: [],
      RefAttaches: referrals(PatNum),
      Covers: { PatNums: numbers },
    };
  };
  const ofWindow = (from, PatNum) => {
    const { RaceNames, Family, MemberFacts, OtherPatients, RefAttaches, Covers, ...answer } = windowOf(from, PatNum);
    from.answer.setHeader("ETag", etagOf(PatNum));
    return answer;
  };

  /** What the API looks at before it saves. */
  const check = (PatNum, given) => {
    const row = people.find((one) => one.PatNum === PatNum);
    const now = { ...row, ...given.Patient };
    if (given.Patient?.ChartNumber === "9000")
      throw refuse(409, "chart_number_taken", "The chart number is taken", {
        references: [{ resource: "patients", key: 440, name: "Carla Model" }],
      });
    const twin = people.find(
      (one) =>
        one.PatNum !== PatNum &&
        one.PatStatus !== "Deleted" &&
        ["LName", "FName", "Birthdate"].every((field) => one[field] === now[field]),
    );
    if (given.IsNew && twin && !given.DuplicateOk)
      throw refuse(409, "duplicate_patient", "This patient might already exist");
    if (given.Patient?.PatStatus === "Deceased" && PatNum === 912 && !given.DeleteFutureAppointments)
      throw refuse(409, "future_appointments", "This patient has appointments", {
        AptNums: [1],
        Appointments: [{ AptNum: 1, AptDateTime: "2027-01-14T10:00:00" }],
      });
  };
  const save = (from, given, number) => {
    const PatNum = Number(number);
    may(from, "PatientEdit");
    const isStarted = started.has(PatNum);
    if (from.request.headers["if-match"] !== etagOf(PatNum))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
    check(PatNum, given);
    const { Patient = {}, Guardians, SameForFamily = {}, Note, EhrPatient, CommOptOuts } = given;
    const old = restOf(PatNum);
    const rest = ["EmployerName", "Races", "IsApptScheduleRestricted", "SpecialtyDefNum"]
      .filter((name) => name in given)
      .map((name) => [name, given[name]]);
    own.set(PatNum, {
      ...old,
      ...Object.fromEntries(rest),
      Note: { ...old.Note, ...Note },
      EhrPatient: { ...old.EhrPatient, ...EhrPatient },
      CommOptOuts: { ...old.CommOptOuts, ...CommOptOuts },
    });
    const masked = Patient.SSN ? { SSN: `xxxxx${Patient.SSN.slice(-4)}` } : {};
    put(PatNum, { ...(isStarted && { PatStatus: "Patient" }), ...Patient, ...masked });
    started.delete(PatNum);
    const { Members } = familyOf(PatNum);
    const now = Members.find((one) => one.PatNum === PatNum);
    const MembersChanged = Members.map((one) => one.PatNum).filter((one) => one !== PatNum);
    for (const [box, fields] of Object.entries(groups))
      if (SameForFamily[box])
        for (const one of MembersChanged) put(one, Object.fromEntries(fields.map((name) => [name, now[name]])));
    if (Guardians) {
      const numbers = Members.map((one) => one.PatNum);
      const first = Math.max(0, ...guardians.map((one) => one.GuardianNum)) + 1;
      guardians = [
        ...guardians.filter((one) => !numbers.includes(one.PatNumChild)),
        ...Guardians.map((one, at) => ({ GuardianNum: first + at, ...one })),
      ];
    }
    versions.set(PatNum, (versions.get(PatNum) ?? 1) + 1);
    return withScreen(from, { ...ofWindow(from, PatNum), MembersChanged });
  };

  /** Like the API it takes over from the family what a new member has in common with it. */
  const begin = ({ From, JoinPatNum, LName = "", FName = "", Birthdate = null, ClinicNum = null }) => {
    const PatNum = nextNumber();
    const joined = From === "FamilyModule" && familyOf(JoinPatNum).Members.find((one) => one.PatNum === JoinPatNum);
    const common = [...Object.values(groups).flat(), "LName", "Guarantor", "SuperFamily"].filter(
      (name) => name !== "AskToArriveEarly",
    );
    const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1);
    people.push({
      PatNum,
      LName: capital(LName),
      FName: capital(FName),
      MiddleI: "",
      Preferred: "",
      PatStatus: "Deleted",
      Birthdate,
      Guarantor: PatNum,
      HmPhone: "",
      WkPhone: "",
      WirelessPhone: "",
      Email: "",
      Address: "",
      Address2: "",
      City: "",
      State: "",
      Zip: "",
      ChartNumber: "",
      ClinicNum,
      MayOpen: true,
      Age: null,
    });
    if (joined) put(PatNum, Object.fromEntries(common.map((name) => [name, joined[name]])));
    return PatNum;
  };
  const rowOf = (PatNum) => familyOf(PatNum).Members.find((one) => one.PatNum === PatNum);

  return [
    [
      /^GET \/api\/v1\/patients\/(\d+)\/Edit$/,
      (from, _, number) => {
        const window = windowOf(from, Number(number));
        from.answer.setHeader("ETag", etagOf(Number(number)));
        return window;
      },
    ],
    [/^POST \/api\/v1\/patients\/(\d+)\/Save$/, save],
    [
      /^POST \/api\/v1\/patients\/Start$/,
      (from, given) => {
        may(from, "PatientEdit");
        const PatNum = begin(given);
        started.add(PatNum);
        return rowOf(PatNum);
      },
    ],
    [
      /^POST \/api\/v1\/patients\/(\d+)\/CancelNew$/,
      (from, _, number) => {
        const PatNum = Number(number);
        if (!started.delete(PatNum)) throw refuse(409, "not_new", "This patient was saved already");
        people.splice(
          people.findIndex((one) => one.PatNum === PatNum),
          1,
        );
        return withScreen(from);
      },
    ],
    [
      /^POST \/api\/v1\/patients\/AddFamily$/,
      (from, { Shared = {}, Members, DuplicateOk }) => {
        may(from, "PatientEdit");
        const isTwin = (given) =>
          people.some((one) => ["LName", "FName"].every((name) => one[name] === given[name]) && one.PatNum < 1210);
        if (!DuplicateOk && Members.some(isTwin))
          throw refuse(409, "duplicate_patient", "One of them might already exist");
        const numbers = Members.map((given, at) => {
          const PatNum = begin(given);
          put(PatNum, { Position: at < 2 ? "Married" : "Child", ...Shared, ...given, PatStatus: "Patient" });
          return PatNum;
        });
        for (const PatNum of numbers) put(PatNum, { Guarantor: numbers[0] });
        return { Guarantor: numbers[0], SuperFamily: null, Members: numbers.map(rowOf) };
      },
    ],
    [/^POST \/api\/v1\/patplans\/Cover$/, () => ({ PlanNum: 1, InsSubNum: 1, PatPlans: [] })],
    [
      /^POST \/api\/v1\/programs\/AddressCheck$/,
      (_, { Address, Address2 = "", City, State, Zip }) => {
        const isOther = Address.startsWith("9 Sample R");
        const found = { Address: isOther ? "9 SAMPLE RD" : Address, Address2, City, State, Zip };
        return { Result: "Found", Address: found, Confirmation: "Confirmed", Message: null };
      },
    ],
    [
      /^POST \/api\/v1\/zipcodes$/,
      (_, given) => {
        const row = { ZipCodeNum: editLists.ZipCodes.length + 1, IsFrequent: false, ...given };
        editLists.ZipCodes.push(row);
        return row;
      },
    ],
    [/^GET \/api\/v1\/patients\/NextChartNumber$/, () => ({ ChartNumber: "9001" })],
    [/^POST \/api\/v1\/appointments\/Remove$/, (_, { AptNums }) => ({ Deleted: AptNums })],
  ];
}
