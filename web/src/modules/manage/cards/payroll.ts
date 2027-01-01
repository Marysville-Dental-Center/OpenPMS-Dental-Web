// SPDX-License-Identifier: AGPL-3.0-or-later
// The three files for the payroll (FormTimeCardManage: Export Grid, Export ADP, Export ADP Run). The hours are the API's; here they are only
// written down in the form that the payroll service reads, rounded to two decimals.
import type { Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, shortDate } from "../../../ui/dates";
import { type HoursLook, hoursText, twoPlaces } from "../card/hours";

export type Managed = Schemas["TimeCardManaged"];

export interface PayrollFile {
  name: string;
  text: string;
  type: string;
  /** What keeps the payroll service from reading it. It is written all the same. */
  errors: readonly string[];
  warnings: readonly string[];
}

const end = "\r\n";
export const secondsIn = (hours: number | null): number => Math.round((hours ?? 0) * 3600);

/** Why an employee has no hours, in place of the note. */
export const faultText = (one: Managed): string =>
  one.Errors.map(({ Date: day, Kind }) =>
    Kind === "NoClockOut"
      ? `${shortDate(day)} : the employee did not clock out.`
      : `${shortDate(day)} : entry spans multiple days.`,
  ).join("\n");

const columns = [
  ["totalHours", "Total"],
  ["rate1Hours", "Rate1"],
  ["rate1OTHours", "Rate1Overtime"],
  ["rate2Hours", "Rate2"],
  ["rate2OTHours", "Rate2Overtime"],
  ["rate3Hours", "Rate3"],
  ["rate3OTHours", "Rate3Overtime"],
  ["PTOHours", "Pto"],
  ["protectedLeaveHours", "ProtectedLeave"],
] as const;

/** All columns with tabs between them. `stamp`: "20270112_091204", by the practice's clock. */
export function gridFile(rows: readonly Managed[], look: HoursLook, stamp: string): PayrollFile {
  const plain = (text: string) => text.replaceAll("\t", "").replace(/\r\n|\n/g, ";  ");
  const head = ["PayrollID", "EmployeeNum", "firstName", "lastName", ...columns.map(([name]) => name), "Note"];
  const lines = rows.map((one) => [
    plain(one.PayrollID),
    String(one.EmployeeNum),
    plain(one.FName),
    plain(one.LName),
    ...columns.map(([, field]) => hoursText(secondsIn(one[field]), look, look.isDecimal)),
    plain(one.Errors.length > 0 ? faultText(one) : one.Note),
  ]);
  return {
    name: `ODPayroll${stamp}.TXT`,
    text: [head, ...lines].map((cells) => cells.join("\t") + end).join(""),
    type: "text/plain",
    errors: [],
    warnings: [],
  };
}

const fullName = (one: Managed) => [one.FName, one.LName].filter(Boolean).join(" ");
/** Blank where it would be 0.00: no line is made for no hours. */
const amount = (hours: number | null): string => twoPlaces(hours ?? 0).replace(/^0\.00$/, "");

/** ADP takes these letters only. */
function strangeIn(text: string): string[] {
  const found = new Set([...text].filter((letter) => !/[ -[\]-z\r\n]/.test(letter)));
  return [...found].map((letter) => `Invalid character found (ASCII=${letter.codePointAt(0)}): ${letter}.`);
}

export function adpFile(
  rows: readonly Managed[],
  {
    company,
    withNames,
    hasPto,
    dateStop,
    nameOf,
    count,
  }: {
    /** Preference ADPCompanyCode. */
    company: string;
    /** Preference TimeCardADPExportIncludesName. */
    withNames: boolean;
    /** Whether a kind of paid time off is in use. */
    hasPto: boolean;
    dateStop: Day;
    /** With the middle initial, as the file has always had it. */
    nameOf: (EmployeeNum: number) => string;
    /** The how manieth of this name: the service wants each file to have a name of its own. */
    count: number;
  },
): PayrollFile {
  const errors: string[] = [];
  const warnings: string[] = [];
  const batch = dateStop.replaceAll("-", "");
  if (company.length < 2 || company.length > 3)
    errors.push(
      "Company code must be two to three alpha numeric characters long. Go to Setup > Manage > Time Cards to edit.",
    );
  const code = company.padEnd(3, "_");
  const head = ["Co Code", "Batch ID", "File #", ...(withNames ? ["Employee Name"] : []), "Rate Code", "Reg Hours"];
  let text = [...head, "O/T Hours", ...(hasPto ? ["Hours 3 Code", "Hours 3 Amount"] : [])].join(",") + end;
  for (const one of rows) {
    const faults: string[] = [];
    const number = /^\d+$/.test(one.PayrollID) ? Number(one.PayrollID) : 0;
    let file = one.PayrollID;
    if (number < 51 || number > 999_999) faults.push("Payroll ID must be between 51 and 999999.");
    else if (file.length > 6) faults.push("Payroll ID must be less than 6 digits long.");
    else file = file.padStart(6, "0");
    // A comma in a name would move the hours behind it to another column.
    const begin = [code, batch, file, ...(withNames ? [nameOf(one.EmployeeNum).replaceAll(",", " ")] : [])];
    const pto = amount(one.Pto);
    const lines = (
      [
        ["", amount(one.Rate1), amount(one.Rate1Overtime), hasPto ? (pto ? ["PTO", pto] : ["", ""]) : [], pto],
        ["2", amount(one.Rate2), amount(one.Rate2Overtime), [], ""],
        ["3", amount(one.Rate3), amount(one.Rate3Overtime), [], ""],
      ] as const
    )
      .filter(([, regular, overtime, , other]) => regular || overtime || other)
      .map(([rate, regular, overtime, more]) => [...begin, rate, regular, overtime, ...more].join(",") + end)
      .join("");
    if (!lines) warnings.push(`${fullName(one)}: No clocked hours.`);
    text += lines;
    faults.push(...strangeIn(lines));
    errors.push(...faults.map((fault) => `${fullName(one)}: ${fault}`));
  }
  return { name: `EPI${code}${suffixOf(count)}.CSV`, text, type: "text/csv", errors, warnings };
}

/** 00 to 0Z, 10 to ZZ: the two letters at the end of a file's name. */
export const suffixOf = (count: number): string => (count % 1296).toString(36).padStart(2, "0").toUpperCase();

/** Preference PayPeriodIntervalSetting, by its number. */
const intervals = ["Weekly", "BiWeekly", "Monthly", "SemiMonthly"] as const;

export function fitsInterval(interval: string, from: Day, to: Day): boolean {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (interval === "Weekly") return days === 6;
  if (interval === "BiWeekly") return days === 13;
  if (interval === "Monthly") return addDays(addMonths(from, 1), -1) === to;
  return days >= 5 && days <= 26;
}

export function adpRunFile(
  rows: readonly Managed[],
  { iid, interval, from, to, count }: { iid: string; interval: number; from: Day; to: Day; count: number },
): PayrollFile {
  const frequency = intervals[interval] ?? "Weekly";
  const [begin, stop] = [shortDate(from), shortDate(to)];
  const lines = rows.flatMap((one) =>
    (
      [
        ["REG", one.Rate1, "BASE"],
        ["OVT", one.Rate1Overtime, "BASE"],
        ["REG", one.Rate2, "RATE_2"],
        ["OVT", one.Rate2Overtime, "RATE_2"],
        ["REG", one.Rate3, "RATE_3"],
        ["OVT", one.Rate3Overtime, "RATE_3"],
        ["VAC", one.Pto, "BASE"],
      ] as const
    ).flatMap(([code, hours, rate]) =>
      amount(hours)
        ? [[iid, frequency[0], begin, stop, one.PayrollID, code, amount(hours), "", "0", "", rate].join(",")]
        : [],
    ),
  );
  const head =
    "IID,Pay Frequency,Pay Period Start Date,Pay Period End Date,Employee ID,Earnings Code,Pay Hours,Dollars,Separate Check,Worked In Dept,Rate Code";
  const errors = [
    ...(iid ? [] : ["An IID is required for ADP Run. Go to Setup > Manage > Time Cards to edit ADPRunIID."]),
    ...(fitsInterval(frequency, from, to)
      ? []
      : [`The pay frequency '${frequency}' does not match the pay period date range.`]),
  ];
  const day = (text: string) => text.replaceAll("/", "");
  return {
    name: `${frequency}-${day(begin)}-${day(stop)}-${suffixOf(count)}.CSV`,
    text: ["##GENERIC## V1.0", head, ...lines].map((line) => line + end).join(""),
    type: "text/csv",
    errors,
    warnings: [],
  };
}

/** Gives the browser the file, without a mark at its beginning: the payroll service reads the first line by its letters. */
export function keepFile({ name, text, type }: PayrollFile): void {
  const address = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
