// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented reports of the accounts, of a day's routing slips, and of lists whose columns and conditions somebody chooses.

export function ownDefinitions({ definition, option, table }) {
  const condition = (text) => {
    const [Field, Kind, more = ""] = text.split(":");
    const isList = Kind === "Choice";
    return {
      Field,
      Kind,
      Values: isList ? more.split(",") : null,
      Category: Kind === "Definition" ? more : null,
      TakesDates: more.startsWith("dates"),
      ValueKinds: more === "dates+" ? ["CE", "DT", "NM", "SN", "TM"] : null,
      Description: null,
    };
  };
  const where = (...fields) => option("Where", "Conditions", { Conditions: fields.map(condition) });
  const choices = (name, text) => option(name, "Choices", { Values: text.split(" "), Default: [] });
  const genders = "Male,Female,Unknown,Other";
  return [
    definition(
      "BalanceSheet",
      "AsOf:AccountingYearLast",
      [],
      [
        table("Assets", "AccountNum:Account Description:Text Amount:Money+"),
        table("Liabilities", "AccountNum:Account Description:Text Amount:Money+"),
        table("Equity", "AccountNum:Account Description:Text Amount:Money+ IsNetIncome:YesNo"),
      ],
      ["LiabilitiesAndEquity"],
    ),
    definition(
      "GeneralLedger",
      "DateFrom:AccountingYearFirst DateTo:AccountingYearLast",
      [],
      [
        table(
          "Entries",
          "AccountNum:Account Description:Text AcctType:Text Date:Date Memo:Text Splits:Text CheckNumber:Text Debit:Money Credit:Money Balance:Money IsOpening:YesNo TransactionNum:Transaction JournalEntryNum:Number",
          "AccountNum",
        ),
      ],
    ),
    definition(
      "ProfitLoss",
      "DateFrom:AccountingYearFirst DateTo:AccountingYearLast",
      [],
      [
        table("Income", "AccountNum:Account Description:Text Amount:Money+"),
        table("Expenses", "AccountNum:Account Description:Text Amount:Money+"),
      ],
      ["NetIncome"],
    ),
    definition(
      "RoutingSlips",
      "AsOf:Today ClinicNums ProvNums",
      [],
      [
        table(
          "Appointments",
          "AptNum:Appointment AptDateTime:DateTime PatNum:Patient ProvNum:Provider ProvHyg:Provider",
        ),
      ],
    ),
    ...[
      ["RecallsRaw", "RecallNums", "Recalls", "RecallNum:Recall", "RecallStatus:Definition DateDue:Date"],
      ["ConfirmationsRaw", "AptNums", "Appointments", "AptNum:Appointment", "AptDateTime:DateTime"],
    ].map(([report, numbers, name, key, own]) => {
      const words = (columns) => columns.replace(/:\w+/g, "");
      const usual = `LName FName HmPhone ${words(own)}`;
      return definition(
        report,
        "",
        [
          option(numbers, "Numbers", { Default: [] }),
          option("Fields", "Choices", { Values: `${usual} City SSN Email`.split(" "), Default: usual.split(" ") }),
        ],
        [table(name, `${key} PatNum:Patient LName:Text FName:Text HmPhone:Text ${own} City:Text SSN:Text Email:Text`)],
      );
    }),
    definition(
      "PatientsRaw",
      "",
      [
        choices("Fields", "LName FName City State SSN PatStatus Guarantor EstBalance LastVisit Email PatientBirthdate"),
        choices("ReferralFields", "ReferralLName ReferralPatNum"),
        option("ReferralTypes", "Choices", { Values: ["RefTo", "RefFrom", "RefCustom"] }),
        where(
          "Age:Number",
          "City:Text",
          "LName:Text",
          "LastVisit:Date",
          "PatStatus:Choice:Patient,NonPatient,Inactive,Archived,Deleted,Deceased,Prospective",
          "BillingType:Definition:BillingTypes",
          "Birthday:Text",
          "SSN:Text",
        ),
      ],
      [
        table(
          "Patients",
          "PatNum:Patient LName:Text FName:Text City:Text State:Text SSN:Text PatStatus:Text Guarantor:Patient EstBalance:Money LastVisit:Date Email:Text PatientBirthdate:Date GuarantorFullName:Text",
        ),
      ],
    ),
    definition(
      "ReferralsRaw",
      "",
      [
        choices("Fields", "LName FName Telephone IsHidden"),
        where("LName:Text", "IsHidden:YesNo", "Specialty:Definition:ProviderSpecialties"),
      ],
      [table("Referrals", "ReferralNum:Referral LName:Text FName:Text Telephone:Text IsHidden:YesNo")],
    ),
    definition(
      "EhrPatientList",
      "",
      [
        where(
          "Birthdate:Number",
          `Gender:Choice:${genders}`,
          "CommPref:Choice:None,DoNotCall,HmPhone,WkPhone,WirelessPh,Email,SeeNotes,Mail,TextMessage",
          "Problem:Text:dates",
          "Medication:Text:dates",
          "Allergy:Text:dates",
          "LabResult:Text:dates+",
        ),
      ],
      [table("Patients", "PatNum:Patient LName:Text FName:Text")],
    ),
  ];
}

const ofCondition = {
  Birthdate: [
    ["Birthdate", "Date", "1968-03-04"],
    ["Age", "Age", 58],
  ],
  Gender: [["Gender", "Text", "Female"]],
  CommPref: [["CommPref", "Text", "WirelessPh"]],
  Problem: [["ProblemDate", "Date", "2026-05-11"]],
  Medication: [["MedicationDate", "Date", null]],
  Allergy: [["AllergyDate", "Date", "2025-02-03"]],
  LabResult: [
    ["LabValue", "Text", "212"],
    ["LabDate", "Text", "20261104093000-0800"],
  ],
};

/** The tables of these reports for what is asked; nothing for another one. */
export function ownTables(report, { from, asOf, options, person, addDays }) {
  const account = (number, name, amount, ...more) => [number, name, amount, ...more];
  const entry = (number, name, type, day, memo, splits, check, debit, credit, balance, isOpening = false) => [
    number,
    name,
    type,
    day,
    memo,
    splits,
    check,
    debit,
    credit,
    balance,
    isOpening,
    isOpening ? null : 88,
    isOpening ? null : 89,
  ];
  switch (report) {
    case "BalanceSheet":
      return {
        Assets: [account(1, "Checking", 18_240.5), account(2, "Equipment", 42_000)],
        Liabilities: [account(3, "Loan for the building", 31_500)],
        Equity: [account(4, "Owner's equity", 20_000, false), account(null, null, 8_740.5, true)],
      };
    case "ProfitLoss":
      return {
        Income: [account(5, "Patient fees", 30_120)],
        Expenses: [account(6, "Rent", 18_000), account(7, "Supplies", 3_379.5)],
      };
    case "GeneralLedger":
      return {
        Entries: [
          entry(1, "Checking", "Asset", addDays(from, -1), "", "", "", 9_500, 0, 9_500, true),
          entry(1, "Checking", "Asset", addDays(from, 3), "Deposit", "Patient fees", "", 1_240, 0, 10_740),
          entry(1, "Checking", "Asset", addDays(from, 5), "Rent for the month", "Rent", "1021", 0, 1_500, 9_240),
          entry(8, "Checking", "Asset", null, null, null, null, null, null, 0),
          entry(6, "Rent", "Expense", addDays(from, 5), "Rent for the month", "Checking", "1021", 1_500, 0, 1_500),
        ],
      };
    case "RoutingSlips":
      return {
        Appointments: [8, 9, 11].map((hour, at) => [
          840 + at,
          `${asOf}T${String(hour).padStart(2, "0")}:30:00-08:00`,
          person(at)[0],
          1,
          at === 1 ? 2 : null,
        ]),
      };
    case "ReferralsRaw":
      return {
        Referrals: [
          [31, "Specimen", "Alex", "(503) 555-0161", false],
          [32, "Example Endodontics", "", "(503) 555-0162", false],
        ],
      };
    case "RecallsRaw":
    case "ConfirmationsRaw": {
      const isRecall = report === "RecallsRaw";
      const rows = (options[isRecall ? "RecallNums" : "AptNums"] ?? []).map((number, at) => {
        const [PatNum, name] = person(at % 4);
        const own = isRecall ? [null, "2027-02-01"] : ["2027-01-13T09:00:00-08:00"];
        return [number, PatNum, ...name.split(", "), "(503) 555-0142", ...own, "Sampletown", null, "pat@example.com"];
      });
      return { [isRecall ? "Recalls" : "Appointments"]: rows };
    }
    case "PatientsRaw":
      return {
        Patients: [0, 1, 3].map((at) => {
          const [PatNum, name] = person(at);
          const [LName, FName] = name.split(", ");
          const own = ["Sampletown", "OR", null, "Patient", person(3)[0], 40.25 * at, `2026-11-0${at + 1}`];
          return [PatNum, LName, FName, ...own, "pat@example.com", "1980-02-03", person(3)[1]];
        }),
      };
    case "EhrPatientList": {
      const more = (options.Where ?? []).flatMap(({ Field }) => (ofCondition[Field] ?? []).map(([, , value]) => value));
      return { Patients: [0, 3].map((at) => [person(at)[0], ...person(at)[1].split(", "), ...more]) };
    }
    default:
      return undefined;
  }
}

/** Only the columns that were asked for, or those of each condition. */
export function ownColumns(report, columns, options) {
  if (report === "EhrPatientList")
    return [
      ...columns,
      ...(options.Where ?? []).flatMap(({ Field }, at) =>
        (ofCondition[Field] ?? []).map(([Key, Kind]) => ({ Key: `${Key}_${at}`, Kind, IsList: false, IsSum: false })),
      ),
    ];
  if (!report.endsWith("sRaw") || !options.Fields) return columns;
  const wanted = new Set([columns[0].Key, ...options.Fields]);
  return columns.filter(({ Key }) => wanted.has(Key));
}

/** What was used of each supply, or for each procedure code. */
export function supplyUsage(GroupBy) {
  const row = (SupplyNum, CatalogNumber, Descript, QtyUsed, Cost, code = [null, null, null, null]) => {
    const [CodeNum, ProcCode, CodeDescript, CountProcs] = code;
    return { SupplyNum, CatalogNumber, Descript, QtyUsed, Cost, CodeNum, ProcCode, CodeDescript, CountProcs };
  };
  const Items =
    GroupBy === "ProcCode"
      ? [
          row(1, "EX-10", "Example composite, A2", 14, 117.6, [1, "EX001", "Example filling", 9]),
          row(2, "EX-22", "Bonding agent", 2.5, 61.25, [1, "EX001", "Example filling", 9]),
        ]
      : [
          row(2, "EX-22", "Bonding agent", 3.25, 79.63),
          row(1, "EX-10", "Example composite, A2", 14, 117.6),
          row(3, "EX-31", "Gloves, medium", 1200, 96),
        ];
  const CostTotal = Math.round(Items.reduce((sum, { Cost }) => sum + Cost * 100, 0)) / 100;
  return { Items, Count: Items.length, Next: null, CostTotal };
}

/** A slip for each appointment: a few words and a line. */
export const slips = (AptNums) => ({
  Sheets: AptNums.map((RecordNum) => ({
    RecordNum,
    Sheet: { SheetType: "RoutingSlip", FontSize: 10, FontName: "Arial", Width: 850, Height: 1100 },
    Fields: [
      { FieldType: "OutputText", FieldValue: `Visit ${RecordNum}`, XPos: 75, YPos: 85, Width: 500, Height: 19 },
      { FieldType: "Line", XPos: 75, YPos: 120, Width: 700, Height: 0 },
    ],
    Grids: [],
  })),
  LeftOut: [],
});

/** Who gets a label. */
export const labelPeople = [
  ["Mockup", "Ada", "66 Sample Street", ""],
  ["Demo", "Jon", "12 Example Street", "Apt. 4"],
  ["Stencil", "Dan", "25 Sample Street", ""],
].map(([LName, FName, Address, Address2], at) => ({
  PatNum: 912 + at,
  LName,
  FName,
  MiddleI: "",
  Address,
  Address2,
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
}));
