// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented answers for the reports that become files: the two for Arizona, and UDS+.

export const fileDefinitions = ({ definition, option, table }) => [
  definition(
    "EligibilityFile",
    "DateFrom:Today-1M DateTo:Today",
    [],
    [
      table(
        "Patients",
        "PatNum:Patient ProgramId:Text ClinicNum:Clinic SiteId:Text PatientBirthdate:Date Position:Text Race:Text Address:Text Address2:Text City:Text State:Text Zip:Text HouseholdIncome:Text PercentOfPoverty:Text Copay:Money DateEffective:Date EligibilityStatus:Text",
      ),
    ],
  ),
  definition(
    "EncounterFile",
    "DateFrom:Today DateTo:Today",
    [],
    [
      table(
        "Visits",
        "AptNum:Appointment Date:Date PatNum:Patient ProgramId:Text PatientBirthdate:Date Gender:Text Address:Text Address2:Text City:Text State:Text Zip:Text IsSubscriber:YesNo Position:Text Employment:Text StudentStatus:Text ProcCode:Text Fee:Money TotalFee:Money AmountPaid:Money ClinicNum:Clinic SiteId:Text ProvNum:Provider StateLicense:Text ProvFName:Text ProvMI:Text ProvLName:Text",
      ),
    ],
  ),
  definition(
    "UdsPlus",
    "DateFrom:LastYearFirst DateTo:LastYearLast ClinicNums ProvNums",
    [option("IncludeVisits", "YesNo")],
    [
      table("Lines", "LineOrder:Number Line:Text Service:Text Visits:Count Patients:Count"),
      table("Total", "Visits:Count Patients:Count"),
      table(
        "Visits",
        "PatNum:Patient PatientBirthdate:Date Gender:Text Zip:Text Races:Text[] RaceCodes:Text[] Ethnicities:Text[] EthnicityCodes:Text[] Language:Text InsuranceType:Text InsuranceFilingCode:Text Date:Date ProcCodes:Text[] LineOrder:Number Line:Text Service:Text",
      ),
    ],
  ),
];

/** The setup of the lines, as the practice's setting has it. */
export const udsSetup = JSON.stringify({
  Lines: [
    ["28", "Oral exams", "EX001-EX009"],
    ["29", "Cleanings", "EX110, EX111"],
    ["30", "Sealants", ""],
    ["32", "Restorative services", "EX2*"],
  ].map(([Line, Description, Codes]) => ({ Line, Description, Codes })),
});

/** Nothing for a report that isn't one of these. */
export function fileTables(report, { from }) {
  const place = ["66 Sample Street", "", "Sampletown", "AZ", "85000"];
  if (report === "EligibilityFile")
    return {
      Patients: [
        [
          912,
          "123456789",
          1,
          "12345",
          "1984-05-02",
          "Married",
          "White",
          ...place,
          "25000",
          "150",
          20,
          "2026-01-01",
          "a",
        ],
        [913, "1234", 1, "12345", "1990-11-30", "Single", "Other", ...place, "$18,400.50", "95%", null, null, "B"],
        [914, "987654321", 2, null, "1971-07-09", "Widowed", "Asian", ...place, "", "", 140, "2026-02-01", ""],
      ],
    };
  if (report === "EncounterFile")
    return {
      Visits: [
        [501, 912, "Female", true, "12345", "Example"],
        [502, 913, "Male", false, "12345", "Example-Specimen-Sampleson"],
      ].map(([AptNum, PatNum, gender, isSelf, site, name]) => [
        AptNum,
        from,
        PatNum,
        "123456789",
        "1984-05-02",
        gender,
        ...place,
        isSelf,
        "Married",
        "Employed",
        "",
        "EX001",
        62.5,
        180,
        20,
        1,
        site,
        1,
        "L0001",
        "Dana",
        "Q",
        name,
      ]),
    };
  if (report !== "UdsPlus") return undefined;
  const person = (PatNum, lines) =>
    lines.map(([order, line, service, codes]) => [
      PatNum,
      "1984-05-02",
      "Female",
      "97000",
      ["White"],
      ["2106-3"],
      ["Not Hispanic or Latino"],
      ["2186-5"],
      "",
      "Medicaid",
      "MC",
      from,
      codes,
      order,
      line,
      service,
    ]);
  return {
    Lines: [
      [1, "28", "Oral exams", 1412, 1018],
      [2, "29", "Cleanings", 1236, 942],
      [3, "30", "Sealants", 0, 0],
      [4, "32", "Restorative services", 1105, 684],
    ],
    Total: [[2894, 1206]],
    Visits: [
      ...person(912, [
        [1, "28", "Oral exams", ["EX001"]],
        [2, "29", "Cleanings", ["EX110", "EX111"]],
      ]),
      ...person(913, [[4, "32", "Restorative services", ["EX201"]]]),
    ],
  };
}
