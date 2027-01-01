// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the Family module: getReferenceData, getFamilyModule and getDocumentFile. Everybody and everything in it is invented,
// the codes too.
//
//   912  a family of three and one who was merged; three plans, referrals, patient fields, a super family, clones, a picture
//   913  the child: a recall that is off, pending insurance and no coverage, a restriction
//   914  a discount plan that has ended, no referral
//   911  archived (Front Desk may not see them), 929 deleted, 930 no answer; the user "No Rights" may not open the module
import { deflateSync } from "node:zlib";

const today = new Date();
/** So many days, months and years from now. */
const day = (days = 0, months = 0, years = 0) =>
  new Date(Date.UTC(today.getFullYear() + years, today.getMonth() + months, today.getDate() + days))
    .toISOString()
    .slice(0, 10);

const plain = {
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Position: "Single",
  Gender: "Unknown",
  Address: "100 Invented St",
  Address2: "",
  City: "Nowhere",
  State: "OR",
  Zip: "00000",
  HmPhone: "(503)555-0100",
  WkPhone: "",
  WirelessPhone: "",
  Email: "",
  PreferContactMethod: "None",
  BillingType: 941,
  PriProv: 91,
  SecProv: null,
  Language: "",
  SuperFamily: null,
};
const sample = { ...plain, LName: "Sample", Guarantor: 912, SuperFamily: 912 };

/** What these patients have beyond the made-up row of the search. */
const special = new Map(
  Object.entries({
    912: {
      ...sample,
      FName: "Anna",
      MiddleI: "B",
      Preferred: "Annie",
      Title: "Dr.",
      Salutation: "Annie",
      Gender: "Female",
      Position: "Married",
      Birthdate: day(-40, 0, -41),
      SSN: "xxxxx0001",
      WkPhone: "(503)555-0102",
      WirelessPhone: "(503)555-0101",
      Email: "anna@example.com",
      PreferContactMethod: "WirelessPh",
      AddrNote: "Gate code at the front desk",
      CreditType: "A",
      SecProv: 92,
      Language: "spa",
    },
    913: {
      ...sample,
      FName: "Ben",
      Gender: "Male",
      Position: "Child",
      Birthdate: day(-5, -3, -7),
      PreferContactMethod: "SeeNotes",
    },
    914: {
      ...sample,
      FName: "Carla",
      Gender: "Female",
      Position: "Child",
      Birthdate: day(-5, 0, -18),
      WirelessPhone: "(503)555-0104",
    },
    915: { ...sample, FName: "Anna", Birthdate: day(-40, 0, -41), isMerged: true },
    916: { ...sample, LName: "Example", FName: "Otto", Guarantor: 916, Birthdate: day(0, -2, -66) },
    917: { ...sample, LName: "Example", FName: "Paula", Guarantor: 916, Birthdate: day(0, -8, -64) },
    918: {
      ...sample,
      LName: "Draft",
      FName: "Rita",
      Guarantor: 918,
      PatStatus: "Inactive",
      Birthdate: day(0, -1, -70),
    },
    919: {
      ...sample,
      LName: "Muster",
      FName: "Sam",
      Guarantor: 919,
      PatStatus: "Deceased",
      Birthdate: day(0, -1, -90),
    },
  }).map(([PatNum, more]) => [Number(PatNum), { ...more, PatNum: Number(PatNum) }]),
);

const ageOf = (Birthdate) => {
  const [year, month, date] = Birthdate.split("-").map(Number);
  const months = (today.getFullYear() - year) * 12 + today.getMonth() + 1 - month - (today.getDate() < date ? 1 : 0);
  return { AgeYears: Math.floor(months / 12), AgeMonths: months % 12 };
};

/** Makes families of some of the people whom the search finds. */
export function makeFamilies(patients) {
  for (const [PatNum, { isMerged, ...one }] of special) {
    const row = patients.find((patient) => patient.PatNum === PatNum);
    Object.assign(row, one, { Age: ageOf(one.Birthdate).AgeYears });
  }
}

// ---- Lists ----

const argb = (color) => 0xff000000 + color;
const defs = (Category, first, names) =>
  names.map((name, at) => ({
    DefNum: first + at,
    Category,
    ItemOrder: at,
    ItemName: name,
    ItemColor: 0,
    IsHidden: false,
  }));
const colors = { 0: 0xe6f0e6, 8: 0xfff3d6, 9: 0xfadcdc, 10: 0xf2e1f5 };
const lists = {
  Prefs: Object.entries({
    AtoZfolderUsed: "1",
    EasyHideDentalSchools: "1",
    EasyNoClinics: "1",
    EasyHideInsurance: "0",
    LanguageAndRegion: "en-US",
    RecallTypeSpecialProphy: "1",
    RecallTypeSpecialPerio: "3",
    ShowFeaturePatientClone: "1",
    ShowFeatureSuperfamilies: "1",
    SuperFamSortStrategy: "0",
    DisplayRenamedPatFields: "1",
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Defs: [
    ...defs("MiscColors", 901, Array(12).fill("Color")).map((row) => ({
      ...row,
      ItemColor: colors[row.ItemOrder] ? argb(colors[row.ItemOrder]) : 0,
    })),
    ...defs("BillingTypes", 941, ["Standard Account"]),
    ...defs("RecallUnschedStatus", 951, ["Left Message", "Mailed Postcard"]),
    ...defs("AdjTypes", 961, ["Plan Discount"]),
    ...defs("ClinicSpecialty", 971, ["General", "Orthodontics"]),
  ],
  DisplayFields: [
    { InternalName: "Name", ColumnWidth: 280 },
    { InternalName: "Stmt", ColumnWidth: 50 },
    { InternalName: "", Description: "Newsletter", ColumnWidth: 90 },
  ].map((row, ItemOrder) => ({ Description: "", ...row, ItemOrder, Category: "SuperFamilyGridCols" })),
  Providers: [
    { ProvNum: 91, Abbr: "GRAY", LName: "Gray", FName: "Gus", IsHidden: false },
    { ProvNum: 92, Abbr: "HYG", LName: "Teal", FName: "Tina", IsHidden: true },
  ],
  FeeScheds: [
    { FeeSchedNum: 1, Description: "Invented PPO", FeeSchedType: "Normal", IsHidden: false },
    { FeeSchedNum: 2, Description: "Invented Copay", FeeSchedType: "FixedBenefit", IsHidden: false },
  ],
  Referrals: [
    {
      ReferralNum: 1,
      LName: "Model",
      FName: "Mona",
      MName: "M",
      Title: "DMD",
      Telephone: "5035550110",
      DisplayNote: "Closed on Fridays",
    },
    { ReferralNum: 2, LName: "Other", FName: "", MName: "", Title: "", Telephone: "", DisplayNote: "" },
  ],
  PatFieldDefs: [
    { PatFieldDefNum: 91, FieldName: "Newsletter", FieldType: "Checkbox", ItemOrder: 0, IsHidden: false },
    { PatFieldDefNum: 92, FieldName: "Shoe Deposit", FieldType: "Currency", ItemOrder: 1, IsHidden: false },
    { PatFieldDefNum: 93, FieldName: "Favorite Music", FieldType: "PickList", ItemOrder: 2, IsHidden: false },
  ],
  PatFieldPickItems: [{ PatFieldDefNum: 93, Name: "Waltz", Abbreviation: "W" }],
  FieldDefLinks: [],
  RecallTypes: [
    { RecallTypeNum: 1, Description: "Prophy" },
    { RecallTypeNum: 2, Description: "4BW" },
    { RecallTypeNum: 3, Description: "Perio" },
  ],
  CovCats: [
    { CovCatNum: 1, Description: "General", CovOrder: 0, EbenefitCat: "General" },
    { CovCatNum: 2, Description: "Diagnostic", CovOrder: 1, EbenefitCat: "Diagnostic" },
    { CovCatNum: 3, Description: "Restorative", CovOrder: 2, EbenefitCat: "Restorative" },
    { CovCatNum: 4, Description: "Ortho", CovOrder: 3, EbenefitCat: "Orthodontics" },
  ],
  CodeGroups: [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0, ShowInHistory: true, IsPerioFourQuads: false },
    { CodeGroupNum: 2, GroupName: "Scaling", ItemOrder: 1, ShowInHistory: true, IsPerioFourQuads: true },
    { CodeGroupNum: 3, GroupName: "Sealant", ItemOrder: 2, ShowInHistory: false, IsPerioFourQuads: false },
  ],
  Sops: [{ SopCode: "EX001", Description: "Invented payor" }],
  Programs: [{ ProgramNum: 1, ProgDesc: "Made-Up Viewer", Enabled: true }],
  ToolButItems: [{ ToolButItemNum: 1, ProgramNum: 1, ToolBar: "FamilyModule", ButtonText: "Made-Up Viewer" }],
};
/** Lists that no page here needs yet are empty. */
const listsNow = (query) => ({
  Items: (query.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
  ServerDateTime: new Date().toISOString(),
});

// ---- Insurance ----

const none = {
  PlanNum: null,
  PatPlanNum: null,
  CovCatNum: null,
  CodeNum: null,
  CodeGroupNum: null,
  Percent: -1,
  MonetaryAmt: -1,
  Quantity: 0,
  QuantityQualifier: "None",
  TimePeriod: "CalendarYear",
  CoverageLevel: "Individual",
  YearlyMaximum: "AsPlan",
};
const limit = { ...none, BenefitType: "Limitations" };
const benefits = [
  { ...limit, PlanNum: 1, MonetaryAmt: 1500 },
  { ...limit, PlanNum: 1, CovCatNum: 2, MonetaryAmt: 500 },
  { ...limit, PlanNum: 2, MonetaryAmt: 1000 },
  { ...limit, PlanNum: 1, CovCatNum: 4, MonetaryAmt: 2000, TimePeriod: "Lifetime" },
  { ...none, PlanNum: 1, BenefitType: "Deductible", MonetaryAmt: 50 },
  { ...none, PlanNum: 1, BenefitType: "Deductible", MonetaryAmt: 150, CoverageLevel: "Family" },
  { ...none, PlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 2, Percent: 100, CoverageLevel: "None" },
  { ...none, PlanNum: 2, BenefitType: "CoInsurance", CovCatNum: 2, Percent: 80, CoverageLevel: "None" },
  { ...none, PlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 3, Percent: 80, CoverageLevel: "None" },
  { ...none, PatPlanNum: 1, BenefitType: "CoInsurance", CovCatNum: 3, Percent: 70, CoverageLevel: "None" },
  {
    ...limit,
    PlanNum: 1,
    CodeGroupNum: 1,
    Quantity: 2,
    QuantityQualifier: "NumberOfServices",
    CoverageLevel: "None",
  },
  {
    ...limit,
    PlanNum: 2,
    CodeGroupNum: 3,
    Quantity: 18,
    QuantityQualifier: "AgeLimit",
    TimePeriod: "None",
    CoverageLevel: "None",
  },
  {
    ...none,
    PlanNum: 1,
    BenefitType: "WaitingPeriod",
    CovCatNum: 3,
    Quantity: 6,
    QuantityQualifier: "Months",
    TimePeriod: "None",
  },
].map((one, at) => ({ BenefitNum: at + 1, ...one }));

const planOf = (number, more, sub, carrier) => ({
  PatPlan: { PatPlanNum: number, PatNum: 912, Ordinal: number, IsPending: false, Relationship: "Self", PatID: "" },
  InsSub: {
    InsSubNum: number,
    PlanNum: number,
    Subscriber: 912,
    SubscriberID: `MADEUP${number}`,
    SubscNote: "",
    ...sub,
  },
  InsPlan: {
    PlanNum: number,
    GroupName: "Invented Group",
    GroupNum: `G-${number}`,
    PlanType: "p",
    FeeSched: 1,
    CopayFeeSched: null,
    IsMedical: false,
    MonthRenew: 0,
    PlanNote: "",
    ...more,
  },
  Carrier: { CarrierNum: number, CarrierName: carrier },
  Employer: { EmployerNum: 1, EmpName: "Example Works" },
});
const plans = [
  planOf(1, { PlanNote: "Ask for a letter first" }, { SubscNote: "Card is in the images" }, "Example Dental"),
  planOf(2, { PlanType: "", MonthRenew: 7 }, {}, "Sample Mutual"),
  planOf(3, { IsMedical: true, PlanType: "f" }, {}, "Model Medical"),
];

// ---- One patient ----

const recallOf = (RecallNum, PatNum, RecallTypeNum, DateDue, more) => ({
  RecallNum,
  PatNum,
  RecallTypeNum,
  DateDue,
  DatePrevious: day(0, -7),
  DateScheduled: null,
  RecallInterval: { Years: 0, Months: 6, Weeks: 0, Days: 1 },
  RecallStatus: null,
  Note: "",
  IsDisabled: false,
  DisableUntilBalance: 0,
  DisableUntilDate: null,
  TimePatternOverride: "",
  ...more,
});
const recalls = [
  recallOf(1, 912, 1, day(-30), { RecallStatus: 951, Note: "Prefers mornings" }),
  recallOf(2, 912, 2, day(200), { DateScheduled: day(12) }),
  recallOf(3, 913, 1, day(0), { IsDisabled: true, RecallStatus: 952, Note: "Ask the parents" }),
  recallOf(4, 914, 3, day(45)),
];

const clone = { FName: "Anna", MiddleI: "B", Preferred: "Annie", PatStatus: "Patient" };
const own = {
  912: {
    PatientNote: { Pronoun: "SheHer", ICEName: "Dan Sample", ICEPhone: "(503)555-0103" },
    PayorType: { SopCode: "EX001" },
    Insurance: [{ PatNum: 912, Items: plans }],
    Benefits: benefits,
    InsHistory: [
      { PatPlanNum: 1, CodeGroupNum: 1, Quadrant: "", Dates: [day(0, -7), day(0, -14)] },
      { PatPlanNum: 1, CodeGroupNum: 2, Quadrant: "UR", Dates: [day(0, -7)] },
    ],
    RefAttaches: [
      { RefAttachNum: 1, ReferralNum: 1, RefType: "RefFrom", Note: "Since the spring" },
      { RefAttachNum: 2, ReferralNum: 1, RefType: "RefTo", Note: "" },
      { RefAttachNum: 3, ReferralNum: 2, RefType: "RefFrom", Note: "Saw the sign" },
    ],
    PatFields: [
      { PatFieldNum: 1, FieldName: "Newsletter", FieldValue: "1" },
      { PatFieldNum: 2, FieldName: "Shoe Deposit", FieldValue: "12.5" },
      { PatFieldNum: 3, FieldName: "Favorite Music", FieldValue: "Waltz" },
      { PatFieldNum: 4, FieldName: "Old Field", FieldValue: "See www.example.com" },
    ],
    Clones: [
      { PatNum: 912, LName: "Sample", ...clone, ClinicNum: 1, Specialty: 971 },
      { PatNum: 940, LName: "Sample", ...clone, ClinicNum: 2, Specialty: 972 },
    ],
    Picture: { DocNum: 1, CropX: 0, CropY: 30, CropW: 180, CropH: 180, DegreesRotated: 0, IsFlipped: false },
  },
  913: {
    PatRestrictions: [{ PatRestrictionNum: 1, PatRestrictType: "ApptSchedule" }],
    InsPendings: [
      {
        InsPendingNum: 1,
        PatNumSubscriber: 912,
        Ordinal: 1,
        Relationship: "Child",
        SubscriberID: "MADEUP9",
        Employer: "Example Works",
        CarrierName: "Trial Dental",
        Phone: "(503)555-0120",
        GroupName: "Invented Group",
        GroupNum: "G-9",
      },
    ],
  },
  914: {
    DiscountPlanSub: {
      DiscountSubNum: 1,
      DateEffective: day(0, 0, -1),
      DateTerm: day(-1),
      SubNote: "Paid in cash",
    },
    DiscountPlan: {
      DiscountPlanNum: 1,
      Description: "Invented Savings",
      FeeSchedNum: 1,
      DefNum: 961,
      PlanNote: "Ends after a year",
      AnnualMax: 1500,
      ExamFreqLimit: 2,
      ProphyFreqLimit: 2,
      FluorideFreqLimit: -1,
      PerioFreqLimit: -1,
      LimitedExamFreqLimit: 0,
      XrayFreqLimit: 1,
      PAFreqLimit: -1,
    },
  },
};

function familyOf(PatNum, patients, has, refuse) {
  const needs = (permission, code = "permission_denied") => {
    if (!has.includes(permission)) throw refuse(403, code, "Not authorized", { Permissions: [permission] });
  };
  needs("FamilyModule");
  if (PatNum === 930) throw refuse(503, "api_unreachable", "No answer");
  const shown = patients.find((one) => one.PatNum === PatNum);
  if (!shown || PatNum === 929) throw refuse(404, "not_found", "No such patient");
  if (shown.PatStatus === "Archived") needs("ArchivedPatientSelect", "patient_archived");
  const whole = (one) => ({ ...plain, ...one, ...special.get(one.PatNum) });
  const Members = patients
    .filter((one) => one.Guarantor === shown.Guarantor)
    .map(whole)
    .sort(
      (one, other) =>
        Number(other.PatNum === shown.Guarantor) - Number(one.PatNum === shown.Guarantor) ||
        one.Birthdate.localeCompare(other.Birthdate),
    );
  const { SuperFamily } = whole(shown);
  return {
    PatNum,
    Family: { Guarantor: shown.Guarantor, SuperFamily, Members },
    MemberFacts: Members.map((one) => ({
      PatNum: one.PatNum,
      ...ageOf(one.Birthdate),
      IsMerged: one.isMerged ?? false,
    })),
    OtherPatients: [],
    Recalls: recalls.filter((one) => Members.some((member) => member.PatNum === one.PatNum)),
    ETags: [],
    Covers: Members.map((one) => one.PatNum),
    ...(SuperFamily && {
      SuperFamilyMembers: [...special.values()].map((one) => ({
        ...one,
        HasSuperBilling: one.Guarantor !== 918,
        IsMerged: one.isMerged ?? false,
        PatFields: one.PatNum === 912 ? [{ FieldName: "Newsletter", FieldValue: "1" }] : [],
      })),
    }),
    ...own[PatNum],
  };
}

// ---- The picture ----

const crcOf = (bytes) => {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
};
const chunk = (type, data) => {
  const named = Buffer.concat([Buffer.from(type), data]);
  const around = Buffer.alloc(named.length + 8);
  around.writeUInt32BE(data.length, 0);
  named.copy(around, 4);
  around.writeUInt32BE(crcOf(named), named.length + 4);
  return around;
};

/** A head and shoulders in two colors: nobody. */
function picture() {
  const [width, height] = [200, 240];
  const lines = [];
  for (let y = 0; y < height; y++) {
    const line = [0];
    for (let x = 0; x < width; x++) {
      const isHead = Math.hypot(x - 100, y - 85) < 42;
      const isBody = Math.hypot((x - 100) / 1.1, y - 215) < 75;
      line.push(...(isHead ? [240, 205, 175] : isBody ? [60, 90, 150] : [214, 226, 238]));
    }
    lines.push(Buffer.from(line));
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.concat(lines))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** What is asked, as `METHOD address`, and what answers it. `refuse` makes what is thrown for a refusal. */
export function familyAnswers(patients, refuse) {
  return [
    [/^GET \/api\/v1\/referencedata$/, (_, query) => listsNow(query)],
    [
      /^GET \/api\/v1\/familymodules\/(\d+)$/,
      ({ user }, _, number) => familyOf(Number(number), patients, user.has, refuse),
    ],
    [/^GET \/api\/v1\/documents\/\d+\/File$/, picture],
  ];
}
