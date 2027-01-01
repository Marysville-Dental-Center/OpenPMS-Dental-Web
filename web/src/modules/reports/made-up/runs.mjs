// SPDX-License-Identifier: AGPL-3.0-or-later
// Four reports with invented rows, in the forms of the API, for the made-up web server and the tests: one with views and sums, one that is
// cut into groups, one as of a day, and one that needs a word first.

import { claimColumns, claimOptions, makeClaims } from "./claims.mjs";
import { fileDefinitions, fileTables } from "./files.mjs";
import { ownColumns, ownDefinitions, ownTables } from "./own-lists.mjs";

const field = (text) => {
  const [Name, Default = null] = text.split(":");
  return { Name, Default, Description: "" };
};
const option = (Name, Kind, more = {}) => ({
  Name,
  Kind,
  Values: null,
  Category: null,
  Conditions: null,
  Default: Kind === "YesNo" ? false : null,
  DefaultPreference: null,
  MayBeEmpty: false,
  Description: "",
  ...more,
});
/** "Amount:Money+" has a sum, "ProvNums:Provider[]" is a list. */
const column = (text) => {
  const [Key, kind] = text.split(":");
  return { Key, Kind: kind.replace(/\[\]|\+/g, ""), IsList: kind.includes("[]"), IsSum: kind.endsWith("+") };
};
const table = (Key, columns, GroupBy = null) => ({
  Key,
  When: null,
  Description: "",
  Columns: columns.split(" ").map((one) => ({ ...column(one), When: null, Description: "" })),
  GroupBy,
  Order: [],
});
const definition = (Report, fields, Options, Tables, Totals = []) => ({
  Report,
  Description: "",
  Permissions: ["Reports"],
  Entries: [],
  IsLogged: true,
  AllProviders: null,
  Fields: fields.split(" ").filter(Boolean).map(field),
  Options,
  Tables,
  Totals: Totals.map((Key) => ({ Key, Kind: "Money", When: null, Description: "", Of: [], Less: [] })),
  Notes: [],
  Cut: "Day",
});

const income = (first) =>
  `${first} Production:Money+ Adjustment:Money+ WriteOff:Money+ TotalProduction:Money+ PatientIncome:Money+ UnearnedIncome:Money+ InsuranceIncome:Money+ TotalIncome:Money+`;
const definitions = [
  definition(
    "ProductionIncome",
    "DateFrom DateTo ClinicNums ProvNums",
    [
      option("View", "Choice", { Values: ["Daily", "Monthly", "Annual", "Provider"], Default: "Daily" }),
      option("WriteOffsBy", "Choice", {
        Values: ["InsPayDate", "ProcDate", "ClaimPayDate"],
        Default: "ClaimPayDate",
        DefaultPreference: "ReportsPPOwriteoffDefaultToProcDate",
      }),
      option("IncludeUnearned", "YesNo", { Default: true }),
      option("ClinicInfo", "YesNo"),
      option("ByClinic", "YesNo"),
    ],
    [
      table(
        "Transactions",
        "Date:Date PatNum:Patient Patient:Text Type:Text Description:Text ProvNum:Provider Production:Money+ Adjustment:Money+ WriteOff:Money+ PatientIncome:Money+ InsuranceIncome:Money+",
      ),
      table("Days", income("Date:Date")),
      table("Months", income("Month:Date")),
      table("Providers", income("ProvNum:Provider")),
    ],
    ["TotalProduction", "TotalIncome"],
  ),
  definition(
    "Payments",
    "DateFrom:Today DateTo:Today ClinicNums ProvNums",
    [
      option("InsurancePaymentTypes", "Definitions", { Category: "InsurancePaymentType", MayBeEmpty: true }),
      option("PatientPaymentTypes", "Definitions", { Category: "PaymentTypes", MayBeEmpty: true }),
      option("ByPatient", "YesNo"),
      option("ByProvider", "YesNo", { Default: true }),
    ],
    [
      table(
        "InsurancePayments",
        "Date:Date Carrier:Text PatNum:Patient Patient:Text ProvNums:Provider[] CheckNum:Text Amount:Money+ PayType:Definition ClaimPaymentNum:ClaimPayment",
        "PayType",
      ),
      table(
        "PatientPayments",
        "Date:Date PatNum:Patient Patient:Text ProvNums:Provider[] CheckNum:Text Amount:Money+ PayType:Definition PayNum:Payment",
        "PayType",
      ),
    ],
  ),
  definition(
    "AgingAR",
    "AsOf:Today ClinicNums ProvNums",
    [
      option("ByFamily", "YesNo", { Default: true }),
      option("Age", "Choice", { Values: ["Any", "Over30", "Over60", "Over90"], Default: "Any" }),
      option("BillingTypes", "Definitions", { Category: "BillingTypes" }),
    ],
    [
      table(
        "Balances",
        "PatNum:Patient Patient:Text Bal0To30:Money+ Bal31To60:Money+ Bal61To90:Money+ BalOver90:Money+ BalTotal:Money+ InsPayEst:Money+ PatientPortion:Money+ DateLastPay:Date",
      ),
    ],
  ),
  definition(
    "PatientNotes",
    "Text",
    [],
    [table("Patients", "PatNum:Patient Patient:Text AddrNote:Text MedUrgNote:Text")],
  ),
  definition(
    "ClaimsNotSent",
    "DateFrom:Today-7 DateTo:Today ClinicNums PatNums",
    [option("Claims", "Choice", { Values: ["All", "Primary", "Secondary", "Holding"], Default: "All" })],
    [
      table(
        "Claims",
        "ClaimNum:Claim PatNum:Patient Patient:Text Date:Date ClaimType:Text ClaimStatus:Text Carrier:Text ProcCodes:Text[] Amount:Money+",
      ),
    ],
  ),
  definition(
    "InsPendingSupplementals",
    "DateFrom DateTo ClinicNums PatNums",
    [option("Supplementals", "Choice", { Values: ["All", "Overpaid", "Underpaid"], Default: "All" })],
    [
      table(
        "ClaimProcs",
        "ClaimProcNum:Number ClaimNum:Claim PatNum:Patient Patient:Text ProcNum:Procedure Date:Date Carrier:Text DateSent:Date Amount:Money+",
      ),
    ],
  ),
  definition(
    "UnfinalizedInsPay",
    "ClinicNums PatNums Text",
    [option("Payments", "Choice", { Values: ["All", "PartialPayment", "UnfinalizedPayment"], Default: "All" })],
    [
      table(
        "Payments",
        "Type:Text ClaimPaymentNum:ClaimPayment ClaimNum:Claim PatCount:Count PatNum:Patient Patient:Text Carrier:Text Date:Date DateService:Date Amount:Money",
      ),
    ],
  ),
  definition(
    "IncompleteProcNotes",
    "DateFrom:Today DateTo:Today ClinicNums ProvNums PatNums",
    [
      option("RowFor", "Choice", { Values: ["Procedure", "Patient", "PatientAndDay"], Default: "Procedure" }),
      option("IncludeUnsigned", "YesNo"),
    ],
    [
      table(
        "Procedures",
        "Date:Date PatNum:Patient Patient:Text ProcCount:Count ProcCode:Text Descript:Text ToothNum:Text Surf:Text IsIncomplete:YesNo ProcNum:Procedure",
      ),
    ],
  ),
  definition(
    "Birthdays",
    "DateFrom:NextMonthFirst DateTo:NextMonthLast",
    [],
    [
      table(
        "Patients",
        "PatNum:Patient LName:Text FName:Text Preferred:Text Address:Text Address2:Text City:Text State:Text Zip:Text PatientBirthdate:Date Age:Age",
      ),
    ],
  ),
  definition(
    "TreatmentFinder",
    "DateFrom:Today-1Y DateTo:Today ClinicNums ProvNums PatNums",
    [option("IncludeAllCoverages", "YesNo"), option("RemainingOver", "Number", { Default: 0 })],
    [
      table(
        "Patients",
        "PatNum:Patient Patient:Text LName:Text FName:Text PreferRecallMethod:Text HmPhone:Text WkPhone:Text WirelessPhone:Text Email:Text Address:Text Address2:Text City:Text State:Text Zip:Text AnnualMax:Money AnnualMaxFamily:Money AmountUsed:Money AmountUsedFamily:Money AmountPending:Money AmountPendingFamily:Money AmountRemaining:Money AmountRemainingFamily:Money TreatmentPlanned:Money CarrierNum:Carrier Carrier:Text PatPlanNum:Number",
      ),
    ],
  ),
  definition(
    "DynamicPayPlanOvercharged",
    "DateFrom:Today-1M DateTo:Today ClinicNums ProvNums PatNums",
    [],
    [
      table(
        "Items",
        "PayPlanNum:PayPlan LinkType:Text FKey:Number PatNum:Patient Patient:Text Guarantor:Patient GuarantorName:Text Date:Date ProvNum:Provider ProcCode:Text IsOverridden:YesNo PatPortion:Money+ PatPaidOutsidePlan:Money+ PatPortionOnPlan:Money+ PlanDebits:Money+ Overcharged:Money+ PatPaidOnPlan:Money+ Overpaid:Money+",
      ),
    ],
  ),
  definition(
    "ProcsNotBilled",
    "DateFrom:Today DateTo:Today ClinicNums PatNums",
    [
      option("IncludeMedical", "YesNo"),
      option("BeforeInsurance", "Choice", {
        Values: ["Exclude", "Include", "WithinEffectiveDates"],
        Default: "Exclude",
      }),
      option("IncludeInProcess", "YesNo"),
      option("ProcCodes", "Text"),
      option("ProcCodesAre", "Choice", { Values: ["Only", "Excluded"], Default: "Only" }),
    ],
    [
      table(
        "Procedures",
        "ProcNum:Procedure PatNum:Patient Patient:Text IsInProcess:YesNo Date:Date ProcCode:Text Descript:Text ProvNum:Provider PlaceService:Text Fee:Money+ DiagnosticCodes:Text[] Coverages:Text[] ClaimsMade:Text[]",
      ),
    ],
  ),
  ...ownDefinitions({ definition, option, table }),
  ...fileDefinitions({ definition, option, table }),
  definition("OutstandingInsClaims", "DateFrom DateTo:Today-30 ClinicNums ProvNums PatNums Text", claimOptions, [
    table("Claims", claimColumns),
  ]),
];

/** What the payments of the made-up reports are paid with. */
export const payTypes = [
  {
    DefNum: 9301,
    Category: "InsurancePaymentType",
    ItemName: "Example EFT",
    ItemValue: "",
    ItemOrder: 0,
    IsHidden: false,
  },
  { DefNum: 9302, Category: "PaymentTypes", ItemName: "Check", ItemValue: "", ItemOrder: 0, IsHidden: false },
  { DefNum: 9303, Category: "PaymentTypes", ItemName: "Cash", ItemValue: "", ItemOrder: 1, IsHidden: false },
];

export const definitionList = () => ({ Items: definitions, ServerDateTime: new Date().toISOString() });

const names = [
  "Mockup, Ada",
  "Blank, Finn",
  "Testcase, Kim",
  "Stencil, Dan",
  "Mock, Ivo",
  "Filler, Ben",
  "Sketch, Leo",
];
const person = (at) => [912 + (at % names.length), names[at % names.length]];
const addDays = (day, count) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
/** Invented cents that look like chance and are always the same. */
const some = (at, most) => ((((at + 3) * 7919) % most) * 5) / 100;

function incomes(at) {
  const [production, adjustment, writeOff, paid, unearned, insurance] = [
    9_000 + some(at, 40_000),
    -some(at + 1, 9_000),
    -900 - some(at + 2, 9_000),
    1_200 + some(at + 3, 30_000),
    some(at + 4, 4_000),
    2_400 + some(at + 5, 30_000),
  ];
  return [
    production,
    adjustment,
    writeOff,
    production + adjustment + writeOff,
    paid,
    unearned,
    insurance,
    paid + unearned + insurance,
  ];
}

const rows = {
  Transactions: ({ from }) => {
    const kinds = [
      ["Procedure", "EX001 Example procedure", 180, 0, 0, 0, 0],
      ["Adjustment", "Courtesy", 0, -18, 0, 0, 0],
      ["WriteOff", "Example Dental Plan", 0, 0, -42.5, 0, 0],
      ["PatientPayment", "Check", 0, 0, 0, 65.25, 0],
      ["InsurancePayment", "Example Dental Plan", 0, 0, 0, 0, 112],
    ];
    return Array.from({ length: 35 }, (_, at) => {
      const [type, words, ...amounts] = kinds[at % kinds.length];
      return [from, ...person(at), type, words, 1 + (at % 2), ...amounts];
    });
  },
  Days: ({ from, to }) => {
    const all = [];
    for (let day = from; day <= to && all.length < 400; day = addDays(day, 1)) all.push([day, ...incomes(all.length)]);
    return all;
  },
  Months: ({ from, to }) => {
    const all = [];
    for (let day = `${from.slice(0, 7)}-01`; day <= to; day = `${addDays(day, 32).slice(0, 7)}-01`)
      all.push([day, ...incomes(all.length)]);
    return all;
  },
  Providers: () => [1, 2].map((ProvNum) => [ProvNum, ...incomes(ProvNum)]),
  InsurancePayments: ({ from }) =>
    Array.from({ length: 4 }, (_, at) => [
      from,
      "Example Dental Plan",
      ...person(at),
      [1, 2],
      `10${at}`,
      112.5 + at,
      9301,
      5_000 + at,
    ]),
  PatientPayments: ({ from }) =>
    Array.from({ length: 9 }, (_, at) => [
      from,
      ...person(at),
      [1 + (at % 2)],
      at < 5 ? `20${at}` : "",
      40 + at * 7.25,
      at < 5 ? 9302 : 9303,
      7_000 + at,
    ]),
  Balances: ({ asOf }) =>
    Array.from({ length: 24 }, (_, at) => {
      const parts = [0, 1, 2, 3].map((age) => (at % 4 >= age ? 20 + some(at + age, 9_000) : 0));
      const sum = parts.reduce((total, part) => total + part, 0);
      const estimate = at % 3 === 0 ? sum / 2 : 0;
      return [...person(at), ...parts, sum, estimate, sum - estimate, at % 5 === 4 ? null : addDays(asOf, -at * 9)];
    }),
  Claims: ({ claims, body, report, to }) =>
    report === "OutstandingInsClaims"
      ? claims.rows(body).map((row) => Object.values(row))
      : ["W", "U", "H", "I", "W"].map((status, at) => [
          9_450 + at,
          ...person(at),
          addDays(to, -at),
          status === "H" ? "S" : "P",
          status,
          "Example Dental Plan",
          at % 2 ? ["EX001"] : ["EX001", "EX002"],
          112.5 + at * 20,
        ]),
  ClaimProcs: () =>
    [45, -12.5].map((amount, at) => [
      9_500 + at,
      9_460 + at,
      ...person(at),
      9_510 + at,
      "2026-12-04",
      "Example Dental Plan",
      "2026-12-07",
      amount,
    ]),
  Payments: () => [
    ["PartialPayment", 88, null, 3, ...person(0), "Example Dental Plan", "2026-12-21", "2026-12-04", 350],
    ["UnfinalizedPayment", null, 9_470, 1, ...person(3), "Sample Insurance", "2026-12-22", "2026-12-08", 112.4],
  ],
  Items: ({ claims }) => claims.overcharged(),
  Procedures: ({ claims, to, report }) =>
    report === "IncompleteProcNotes"
      ? [0, 3].map((at) => [to, ...person(at), 1, "EX001", "Example procedure", "14", "MO", true, 9_620 + at])
      : claims
          .notBilled()
          .map(([ProcNum, at, code, place, diagnoses, coverages, made, fee]) => [
            ProcNum,
            ...person(at),
            false,
            to,
            code,
            "Example procedure",
            1 + (at % 2),
            place,
            fee,
            diagnoses,
            coverages,
            made,
          ]),
  Patients: ({ text, report }) =>
    report === "Birthdays"
      ? [
          [912, "Mockup", "Ada", "Addie", "66 Sample Street", "", "Sampletown", "OR", "97000", "1984-02-02", 43],
          [915, "Stencil", "Dan", "", "25 Sample Street", "Apt. 2", "Sampletown", "OR", "97000", "2016-02-11", 11],
          [913, "Blank", "Finn", "", "", "", "", "", "", "1990-02-20", 37],
        ]
      : report === "TreatmentFinder"
        ? [0, 1, 4].map((at) => {
            const [number, name] = person(at);
            const own = [
              ...name.split(", "),
              ["HmPhone", "Email", "DoNotCall"][at % 3],
              `555-01${40 + at}`,
              "",
              "",
              "pat@example.com",
            ];
            const place = ["1 Example Street", "", "Sampletown", "OR", "97000"];
            const sums =
              at === 1 ? [null, null, 0, 0, 0, 0, null, null] : [1500, 3000, 410, 690.5, 120, 120, 970, 2189.5];
            return [number, name, ...own, ...place, ...sums, 1240 + at * 85, 1, "Example Dental Plan", 9_640 + at];
          })
        : [[...person(0), `Gate code 0000 (${text})`, null]],
};
const shownIn = { Daily: "Transactions", Monthly: "Days", Annual: "Months", Provider: "Providers" };

/** What `runReport` answers, at once and with all rows. `claims`: those of the server, when they can be worked on. */
export function run(report, body, today, claims = makeClaims(today)) {
  const found = definitions.find(({ Report }) => Report === report);
  if (!found) return undefined;
  const Options = Object.fromEntries(
    found.Options.map(({ Name, Default, DefaultPreference }) => [
      Name,
      body.Options?.[Name] ?? (DefaultPreference ? "InsPayDate" : Default),
    ]),
  );
  const has = (name) => found.Fields.some(({ Name }) => Name === name);
  const asked = {
    body,
    claims,
    report,
    from: body.DateFrom ?? today,
    to: body.DateTo ?? body.DateFrom ?? today,
    asOf: body.AsOf ?? today,
    text: body.Text ?? "",
  };
  const isIn = (Key) =>
    report === "ProductionIncome"
      ? Key === shownIn[Options.View]
      : report !== "UdsPlus" || Key !== "Visits" || Options.IncludeVisits;
  const Tables = found.Tables.filter(({ Key }) => isIn(Key)).map(({ Key, Columns, GroupBy }) => {
    const own =
      ownTables(report, { ...asked, options: Options, person, addDays })?.[Key] ?? fileTables(report, asked)?.[Key];
    const given = own ? ownColumns(report, Columns, Options) : Columns;
    const columns = given.map(({ Key, Kind, IsList, IsSum }) => ({ Key, Kind, IsList, IsSum, IsMasked: false }));
    // Of a list of one's own only some columns are asked for.
    const places = given.map((one) => Columns.indexOf(one));
    const all = own ? own.map((row) => places.map((at, index) => row[at < 0 ? index : at])) : rows[Key](asked);
    const sums = (some) =>
      Object.fromEntries(
        columns.flatMap(({ Key, IsSum }, at) =>
          IsSum ? [[Key, Math.round(some.reduce((sum, row) => sum + row[at] * 100, 0)) / 100]] : [],
        ),
      );
    const at = columns.findIndex(({ Key }) => Key === GroupBy);
    const Groups =
      at < 0
        ? []
        : [...new Set(all.map((row) => row[at]))].map((Value) => {
            const own = all.filter((row) => row[at] === Value);
            return { Value, Count: own.length, Sums: sums(own) };
          });
    return { Key, Columns: columns, Rows: all, RowsNext: null, Count: all.length, Sums: sums(all), GroupBy, Groups };
  });
  const amounts = (...keys) =>
    Tables.filter(({ Key }) => keys.includes(Key)).reduce((total, { Sums }) => total + Sums.Amount, 0);
  const sum = (...keys) => keys.reduce((total, key) => total + (Tables[0].Sums[key] ?? 0), 0);
  return {
    RunId: "made-up",
    Report: report,
    State: "Succeeded",
    Ahead: null,
    Done: null,
    Total: null,
    DateTimeAsOf: `${today}T17:12:00Z`,
    Error: null,
    Used: {
      DateFrom: !has("DateFrom") ? null : report === "OutstandingInsClaims" ? (body.DateFrom ?? null) : asked.from,
      DateTo: !has("DateTo") ? null : report === "OutstandingInsClaims" ? (body.DateTo ?? claims.usualTo) : asked.to,
      AsOf: has("AsOf") ? asked.asOf : null,
      ClinicNums: null,
      IsAllClinics: true,
      ProvNums: body.ProvNums ?? null,
      IsAllProviders: !body.ProvNums,
      PatNums: body.PatNums ?? null,
      Text: body.Text ?? null,
      Options,
      IsCopy: false,
    },
    Tables,
    Totals:
      Options.View === "Daily"
        ? [
            { Key: "TotalProduction", Kind: "Money", Value: sum("Production", "Adjustment", "WriteOff") },
            { Key: "TotalIncome", Kind: "Money", Value: sum("PatientIncome", "InsuranceIncome") },
          ]
        : report === "BalanceSheet"
          ? [{ Key: "LiabilitiesAndEquity", Kind: "Money", Value: amounts("Liabilities", "Equity") }]
          : report === "ProfitLoss"
            ? [{ Key: "NetIncome", Kind: "Money", Value: amounts("Income") - amounts("Expenses") }]
            : [],
    Notes: [],
  };
}
