// SPDX-License-Identifier: AGPL-3.0-or-later
// The two files of Arizona's primary care program, each line with its fixed places (FormRpArizonaPrimaryCareEligibility and ...Encounter of
// the Windows app). What is wrong keeps a line out of the file; what only had to be shortened or changed is said.
import type { Schemas } from "../../api/types";
import { recordsOf, textAt } from "./uds";

type Table = Schemas["ReportTable"];
type Row = Readonly<Record<string, unknown>>;

export interface Said {
  patNum: number;
  text: string;
  /** For this its line isn't in the file. Else something in the line was changed. */
  isLeftOut: boolean;
}
export interface Made {
  lines: readonly string[];
  said: readonly Said[];
  /** How many lines aren't in the file. */
  leftOut: number;
}

/** To whole dollars, a half to the even one, as the Windows app rounds. */
export function whole(amount: number): string {
  const down = Math.floor(amount);
  const rest = amount - down;
  const rounded = rest > 0.5 || (rest === 0.5 && down % 2 !== 0) ? down + 1 : down;
  return String(rounded === 0 ? 0 : rounded);
}

/** "01312027"; a day that nobody entered is the first one that the Windows app knows. */
const day = (row: Row, key: string): string => {
  const [year = "", month = "", date = ""] = (textAt(row, key) || "0001-01-01").split("-");
  return `${month}${date}${year}`;
};
const marital = (row: Row): string => ({ Single: "1", Married: "2" })[textAt(row, "Position")] ?? "3";
const site = /^\d{5}$/;

/** The parts of a line as they come, and what is said of them. */
class Writer {
  text = "";
  readonly faults: string[] = [];
  readonly changes: string[] = [];

  put(...texts: readonly string[]) {
    this.text += texts.join("");
  }
  /** At the left of its places, and cut where it is longer. */
  cut(name: string, text: string, length: number, where: "left" | "right" = "left", fill = " ") {
    const cut = text.slice(0, length);
    if (cut !== text) this.changes.push(`${name} is longer than ${length} characters. In the file it is "${cut}".`);
    this.put(where === "left" ? cut.padEnd(length, fill) : cut.padStart(length, fill));
  }
  programId(row: Row) {
    const text = textAt(row, "ProgramId").trim();
    if (text.length < 9)
      this.faults.push(
        text
          ? `The patient field SPID# is "${text}". It needs at least 9 characters.`
          : "The patient field SPID# is empty. It needs at least 9 characters.",
      );
    this.put(text.padStart(15, "0"));
  }
  site(row: Row) {
    const text = textAt(row, "SiteId");
    if (!site.test(text))
      this.faults.push(
        "The description of the clinic must end with _ and the 5 digits of its Site ID, as in ClinicName_12345.",
      );
    this.put(text);
  }
}

const races: Readonly<Record<string, string>> = {
  Asian: "A",
  HispanicLatino: "H",
  HawaiiOrPacIsland: "P",
  AfricanAmerican: "B",
  AmericanIndian: "I",
  White: "W",
};

function eligibilityLine(row: Row, to: Writer) {
  to.programId(row);
  to.site(row);
  to.put(day(row, "PatientBirthdate"), marital(row), races[textAt(row, "Race")] ?? "O");
  to.cut("The address", `${textAt(row, "Address").trim()} ${textAt(row, "Address2").trim()}`, 29);
  to.cut("The city", textAt(row, "City"), 15);
  to.cut("The state", textAt(row, "State"), 2);
  to.cut("The zip code", textAt(row, "Zip"), 5);

  const income = textAt(row, "HouseholdIncome").trim() || "0";
  const digits = income.replace(/[^0-9.]/g, "");
  const dollars = digits === "" || Number.isNaN(Number(digits)) ? null : whole(Number(digits));
  if (dollars === null) to.faults.push(`The Household Gross Income "${income}" is no amount.`);
  else {
    if (dollars !== income)
      to.changes.push(`The Household Gross Income is written "${income}". In the file it is ${dollars}.`);
    if (dollars.length > 7) to.faults.push(`The Household Gross Income of ${dollars} is too large.`);
    to.put(dollars.padStart(7, "0"));
  }

  const poverty = textAt(row, "PercentOfPoverty").trim() || "0";
  const percent = poverty.replace(/[^0-9]/g, "");
  if (percent !== poverty)
    to.changes.push(`The Household % of Poverty is written "${poverty}". In the file it is ${percent || "0"}.`);
  if (percent.length > 3 || Number(percent) > 200)
    to.faults.push(`The Household % of Poverty must be between 0 and 200, and is ${percent}.`);
  to.put(percent.padStart(3, "0"));

  const paid = whole(Number(row.Copay ?? 0));
  const copay = paid.replace("-", "");
  if (copay !== paid) to.changes.push(`The last copay of the type NOAH is ${paid}. In the file it is ${copay}.`);
  if (Number(copay) > 100) to.changes.push(`The last copay of the type NOAH is ${copay}. In the file it is 100.`);
  to.put((Number(copay) > 100 ? "100" : copay).padStart(3, "0"), day(row, "DateEffective"));

  const status = textAt(row, "EligibilityStatus").trim().toUpperCase();
  if (!/^[ABCD]$/.test(status))
    to.faults.push(`The Eligibility Status must be A, B, C or D, and is ${status ? `"${status}"` : "empty"}.`);
  to.put(status);
}

/** One procedure: its code, two modifiers, a diagnosis and the fee. */
const procedure = (code: string, fee: number): string =>
  `${code.padEnd(5, "0")}${"0".repeat(8)}${whole(fee).padStart(6, "0")}`;

function encounterLine(row: Row, to: Writer) {
  to.programId(row);
  to.put(day(row, "PatientBirthdate"), { Male: "M", Female: "F" }[textAt(row, "Gender")] ?? "");
  to.cut("The address", `${textAt(row, "Address")} ${textAt(row, "Address2")}`, 29);
  to.cut("The city", textAt(row, "City"), 15);
  if (textAt(row, "State").toUpperCase() !== "AZ") to.faults.push("The state of the address must be AZ.");
  to.put("AZ");
  const zip = textAt(row, "Zip");
  if (zip.length < 5) to.changes.push(`The zip code "${zip}" is shorter than 5 characters.`);
  to.cut("The zip code", zip, 5, "right", "0");
  const isSelf = row.IsSubscriber === true;
  if (!isSelf) to.changes.push("The patient isn't the subscriber of the program's plan.");
  to.put(isSelf ? "1" : "0", marital(row));
  to.put({ Employed: "1", UnderAge: "3" }[textAt(row, "Employment")] ?? "2");
  to.put({ f: "1", p: "2" }[textAt(row, "StudentStatus").toLowerCase()] ?? "3");
  // The plan's name; no referring doctor; one diagnosis that always holds, and none of the other three.
  to.put("ADHS PCP".padEnd(25), " ".repeat(26), " ".repeat(6), "V722".padEnd(6, "0"), "0".repeat(18));
  to.put(day(row, "Date"), procedure(textAt(row, "ProcCode"), Number(row.Fee ?? 0)), procedure("", 0).repeat(5));
  to.put(whole(Number(row.TotalFee ?? 0)).padStart(7, "0"), whole(Number(row.AmountPaid ?? 0)).padStart(7, "0"));
  to.put("0".repeat(7));
  to.site(row);
  to.cut("The state license of the provider", textAt(row, "StateLicense"), 12, "right", "0");
  to.cut("The first name of the provider", `${textAt(row, "ProvFName")} ${textAt(row, "ProvMI")}`, 12);
  to.cut("The last name of the provider", textAt(row, "ProvLName"), 20);
}

export interface ArizonaFile {
  report: "EligibilityFile" | "EncounterFile";
  title: string;
  /** Of the table in the answer. */
  table: string;
  /** Of the file, to begin with. */
  name: string;
  about: string;
  make: (row: Row, to: Writer) => void;
}

export const files = {
  "eligibility-file": {
    report: "EligibilityFile",
    title: "Eligibility File",
    table: "Patients",
    name: "ApcEligibility.txt",
    about: "A line for each patient of the program whose last completed appointment is in the period.",
    make: eligibilityLine,
  },
  "encounter-file": {
    report: "EncounterFile",
    title: "Encounter File",
    table: "Visits",
    name: "ApcEncounter.txt",
    about: "A line for each completed appointment in the period with a procedure that the program pays for.",
    make: encounterLine,
  },
} as const satisfies Record<string, ArizonaFile>;

export function makeFile({ make }: Pick<ArizonaFile, "make">, table: Table): Made {
  const made = recordsOf(table).map((row) => {
    const to = new Writer();
    make(row, to);
    const patNum = Number(row.PatNum);
    return {
      line: to.faults.length > 0 ? null : to.text,
      said: [
        ...to.faults.map((text) => ({ patNum, text, isLeftOut: true })),
        ...to.changes.map((text) => ({ patNum, text, isLeftOut: false })),
      ],
    };
  });
  const lines = made.flatMap(({ line }) => (line === null ? [] : [line]));
  return { lines, said: made.flatMap(({ said }) => said), leftOut: made.length - lines.length };
}
