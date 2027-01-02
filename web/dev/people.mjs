// SPDX-License-Identifier: AGPL-3.0-or-later
// The invented people, practice and codes of every made-up answer, so that all pages tell the same. Nobody here exists: phone numbers are
// 555-01xx, mail goes to example.com, streets and the zip code belong to nobody. Days are fixed; "today" of the designs is December 31, 2026.
//
// The one whom most pages show is Ines Demo, 912, with her family: 911 is her husband, who gets the bill, 913 their son.

const city = { City: "Sampletown", State: "OR", Zip: "97000" };
const home = { Address: "12 Example Street", Address2: "Apt. 4", ...city };

export const practice = {
  PracticeTitle: "Example Dental Practice",
  Address: "1 Example Street",
  ...city,
  Phone: "(503)555-0100",
  Clinics: ["Main Street", "North Side", "West End"],
};

/** Who works there. FD on the pages is Fran Dummy. */
export const staff = [
  { UserName: "fdummy", FName: "Fran", LName: "Dummy", Abbr: "FD", Is: "Front desk" },
  { UserName: "example", FName: "", LName: "Example", Abbr: "EXAM", Is: "Dentist", Title: "Dr." },
  { UserName: "sample", FName: "", LName: "Sample", Abbr: "SAMP", Is: "Dentist", Title: "Dr." },
  { UserName: "rmuster", FName: "R.", LName: "Muster", Abbr: "MUST", Is: "Hygienist" },
  { UserName: "kpattern", FName: "K.", LName: "Pattern", Abbr: "PATT", Is: "Hygienist" },
];

/** What a code means, the same everywhere. */
export const codes = [
  ["EX001", "Sample filling"],
  ["EX002", "Sample crown"],
  ["EX003", "Sample build-up"],
  ["EX004", "Sample cleaning"],
  ["EX005", "Desensitizing"],
  ["EX006", "Repair of filling"],
  ["EX007", "Whitening"],
  ["EX008", "Sample splint"],
  ["EX009", "Deep cleaning"],
  ["EX010", "Large filling"],
  ["EX011", "Sample filling, back tooth"],
  ["EX012", "Sample exam"],
].map(([ProcCode, Descript]) => ({ ProcCode, Descript }));

const person = (PatNum, FName, LName, Birthdate, phone, more) => ({
  PatNum,
  LName,
  FName,
  Birthdate,
  Guarantor: PatNum,
  WirelessPhone: phone && `(503)${phone}`,
  Email: `${FName.toLowerCase()}@example.com`,
  ...city,
  ...more,
});

export const people = [
  person(911, "Jay", "Demo", "1977-08-22", "", { ...home, HmPhone: "(503)555-0140" }),
  person(912, "Ines", "Demo", "1979-03-14", "555-0142", { ...home, HmPhone: "(503)555-0140", Guarantor: 911 }),
  person(913, "Leo", "Demo", "2014-05-09", "", { ...home, HmPhone: "(503)555-0140", Guarantor: 911, Email: "" }),
  person(105, "Dan", "Pattern", "1953-05-20", "555-0137"),
  person(287, "Ines", "Sample", "1971-04-21", "555-0183"),
  person(440, "Carla", "Model", "1974-07-19", "555-0164"),
  person(533, "Gina", "Test", "1981-01-30", "555-0167"),
  person(655, "Ben", "Test", "1968-10-11", "555-0131"),
  person(702, "Finn", "Specimen", "1985-09-17", "555-0144"),
  person(821, "Eva", "Example", "1990-06-15", "555-0121"),
  person(871, "Gina", "Specimen", "1992-05-02", "555-0118"),
  person(1201, "Jay", "Trial", "1965-02-08", "555-0155"),
  person(1204, "Eva", "Model", "1997-06-02", "555-0112"),
];

/** What is known of somebody's allergies, the same on every page: the urgent note names nothing that the list doesn't have. */
export const urgentNoteOf = (PatNum) => (PatNum % 13 === 0 ? "Allergic to made-up pills" : "");
export const allergiesOf = (PatNum) =>
  PatNum === 912 || urgentNoteOf(PatNum)
    ? [{ AllergyNum: 1, AllergyDefNum: 1, Description: "Made-up pills", Reaction: PatNum === 912 ? "Rash" : "" }]
    : [];

/** Ines Demo's account, insurance and visits, on December 31, 2026. */
export const inesDemo = {
  PatNum: 912,
  DateFirstVisit: "2019-06-03",
  Account: {
    BalTotal: 212.4,
    InsEst: 127.4,
    PatientPart: 85,
    PaymentPlan: { Amount: 70, DayOfMonth: 10 },
  },
  Insurance: [
    {
      PlanName: "Sample PPO",
      CarrierName: "Sample Insurance",
      Subscriber: 911,
      SubscriberID: "SI-004417",
      GroupNum: "1001",
      Employer: "Example Works",
      AnnualMax: 1500,
      Used: 322.6,
      Pending: 127.4,
      Left: 1050,
      IsDeductibleMet: true,
    },
    { PlanName: "Test Dental Plan", AnnualMax: 1000, Used: 0, Pending: 0, Left: 1000, IsDeductibleMet: false },
  ],
  Visits: [
    { At: "2026-05-14T09:00", Was: "Exam, cleaning, pictures", Is: "Complete" },
    { At: "2026-09-15", Was: "Large filling", ToothNum: "19", Surf: "MOD", Is: "Complete" },
    { At: "2026-11-12T10:30", Was: "Exam, cleaning", Is: "Complete" },
    { At: "2026-12-16", Was: "Desensitizing 30, repair of filling 31", Claim: 159.25, Is: "Complete" },
    {
      At: "2026-12-31T09:00",
      Op: "Op 2",
      Minutes: 50,
      Was: "Crown, build-up",
      ToothNum: "14",
      ArrivedAt: "08:52",
      Is: "Scheduled",
    },
    { At: "2027-01-14T10:00", Minutes: 60, Was: "Fillings 3 and 19", Is: "Scheduled" },
  ],
  LabCase: { Laboratory: "Example Lab", Sent: "2026-12-18", Due: "2026-12-30", Received: "2026-12-30" },
  PreAuthorizations: [
    { ToothNum: "14", Was: "Crown", Sent: "2026-12-06", Answered: "2026-12-10", Estimate: 660 },
    { ToothNum: "19", Was: "Filling", Sent: null, Answered: null },
  ],
  Recall: { Due: "2027-05-12", IsScheduled: false },
};

/** How old somebody is on a day, both as YYYY-MM-DD. */
export const ageOn = (day, born) =>
  Number(day.slice(0, 4)) - Number(born.slice(0, 4)) - (day.slice(5) < born.slice(5) ? 1 : 0);

/** Puts the people above into a list of made-up patients: in the place of whoever has the number, else at the end. */
export function withPeople(patients, today) {
  const known = people.map((one) => ({
    MiddleI: "",
    Preferred: "",
    PatStatus: "Patient",
    HmPhone: "",
    WkPhone: "",
    Address: `${one.PatNum} Example Street`,
    ChartNumber: "",
    MayOpen: true,
    ...one,
    Age: ageOn(today, one.Birthdate),
  }));
  const byNumber = new Map(known.map((one) => [one.PatNum, one]));
  const kept = patients.map((one) => byNumber.get(one.PatNum) ?? one);
  const there = new Set(patients.map((one) => one.PatNum));
  return [...kept, ...known.filter((one) => !there.has(one.PatNum))];
}
