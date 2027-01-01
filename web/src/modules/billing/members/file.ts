// SPDX-License-Identifier: AGPL-3.0-or-later
// The members of an enrollment file of an employer or a payer (X12 834): who they are, and what coverage begins or ends.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { readX12, type Segment } from "./x12";

type Body = Operations["importInsPlanMember"]["Body"];
export type Person = Pick<
  Schemas["PatientUpdate"],
  | "LName"
  | "FName"
  | "MiddleI"
  | "SSN"
  | "Birthdate"
  | "Gender"
  | "Position"
  | "StudentStatus"
  | "DateTimeDeceased"
  | "WirelessPhone"
  | "Email"
  | "HmPhone"
  | "WkPhone"
  | "AddrNote"
  | "Address"
  | "Address2"
  | "City"
  | "State"
  | "Zip"
  | "SchoolName"
  | "Language"
>;
export interface Coverage {
  from: Day | null;
  to: Day | null;
  /** The file cancels it. */
  isDropped: boolean;
}
export interface Employer {
  EmpName: string;
  Phone: string;
  Address: string;
  City: string;
  State: string;
  Zip: string;
}
export interface Member {
  /** Its place in the file. */
  num: number;
  payer: string;
  tin: string;
  /** What the file doesn't say isn't there, so that it changes nothing. */
  person: Person & { LName: string; FName: string };
  hasDemographics: boolean;
  /** Codes of race and ethnicity; null where the file says nothing. */
  races: readonly string[] | null;
  relation: Schemas["Relat"];
  subscriberId: string;
  groupNum: string;
  medicarePart: Body["MedicarePart"];
  isReleaseInfo: boolean;
  employer: Employer | null;
  coverages: Coverage[];
}
export type Read = { members: Member[]; plans: number } | { fault: string };

/** "20270101" */
export function dayOf(text: string): Day | null {
  const found = /^(\d{4})(\d\d)(\d\d)/.exec(text);
  if (!found || Number(found[1]) < 1880) return null;
  const day = `${found[1]}-${found[2]}-${found[3]}`;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}

const relations: Readonly<Record<string, Schemas["Relat"]>> = {
  "01": "Spouse",
  "09": "Child",
  "10": "Child",
  "15": "HandicapDep",
  "17": "Child",
  "18": "Self",
  "19": "Child",
  "25": "SignifOther",
  "53": "LifePartner",
};
/** The nearest that there is: a registered partner and somebody who is separated count as married. */
const positions: Readonly<Record<string, Schemas["PatientPosition"]>> = {
  B: "Married",
  D: "Divorced",
  I: "Single",
  M: "Married",
  R: "Single",
  S: "Married",
  U: "Single",
  W: "Widowed",
  X: "Married",
};
const declined = "ASKU-RACE";
const races: Readonly<Record<string, string>> = {
  "7": declined,
  A: "2028-9",
  B: "2054-5",
  C: "2106-3",
  E: "2131-1",
  F: "2028-9",
  G: "1002-5",
  H: "2135-2",
  I: "1002-5",
  J: "2076-8",
  N: "2054-5",
  O: "2106-3",
  P: "2076-8",
  Z: "2131-1",
};
const medicareOf = (code: string): Body["MedicarePart"] =>
  // A plan has one filing code, so both parts together count as the medical one.
  code.startsWith("A") ? "A" : /^[BCD]/.test(code) ? "B" : null;

/** A masked number is none. */
const ssnOf = (text: string): string => {
  const plain = text.replace(/[-.\s]/g, "");
  return /^[x*X•]{2,}/.test(plain) ? "" : plain.replace(/\D/g, "");
};
/** As long as the plan's group number may be. */
const groupLength = 25;

const phones = { CP: "WirelessPhone", EM: "Email", HP: "HmPhone", WP: "WkPhone" } as const;
/** No field of their own: they stand in the note beside the address. */
const noted: Readonly<Record<string, string>> = {
  AP: "Alternate Phone",
  BN: "Beeper",
  EX: "Extension",
  FX: "Fax",
  TE: "Phone",
};
function readContacts(segment: Segment, person: Person): void {
  const notes: string[] = [];
  for (const at of [3, 5, 7]) {
    const [kind, value] = [segment.get(at), segment.get(at + 1)];
    if (kind in phones) person[phones[kind as keyof typeof phones]] = value;
    else if (noted[kind]) notes.push(`${noted[kind]}: ${value}`);
  }
  if (notes.length > 0) person.AddrNote = notes.join("\r\n");
}

/** Which one counts where the file names several: first the one without a use, then the native one, what is spoken, read, and written. */
const uses = ["", "8", "7", "5", "6"];

function readMember(segments: readonly Segment[], num: number, payer: Pick<Member, "payer" | "tin">): Member {
  const ins = segments[0];
  const person: Member["person"] = { LName: "", FName: "", StudentStatus: ins?.get(9) ?? "" };
  const died = dayOf(ins?.get(12) ?? "");
  if (died) person.DateTimeDeceased = died;
  const member: Member = {
    num,
    ...payer,
    person,
    hasDemographics: false,
    races: null,
    relation: relations[ins?.get(2) ?? ""] ?? "Dependent",
    subscriberId: "",
    groupNum: "",
    medicarePart: medicareOf(ins?.get(6) ?? ""),
    isReleaseInfo: ins?.get(13) !== "R",
    employer: null,
    coverages: [],
  };
  const languages: { use: string; code: string }[] = [];
  /** Whom the lines are about now: the member, where mail goes, the employer, a school, or somebody of no matter here. */
  let about: "member" | "mail" | "employer" | "other" = "other";
  for (const segment of segments.slice(1)) {
    const kind = segment.get(1);
    const coverage = member.coverages.at(-1);
    if (segment.id === "HD") {
      member.coverages.push({ from: null, to: null, isDropped: kind === "002" });
      about = "other";
    } else if (segment.id === "LS") break;
    else if (coverage) {
      if (segment.id === "DTP" && kind === "348") coverage.from = dayOf(segment.get(3));
      if (segment.id === "DTP" && kind === "349") coverage.to = dayOf(segment.get(3));
    } else if (segment.id === "REF" && kind === "0F") member.subscriberId = segment.get(2);
    else if (segment.id === "REF" && kind === "1L") member.groupNum = segment.get(2).slice(0, groupLength);
    else if (segment.id === "NM1") {
      about = ["74", "IL"].includes(kind) ? "member" : kind === "31" ? "mail" : "other";
      if (about === "member") {
        person.LName = segment.get(3);
        person.FName = segment.get(4);
        person.MiddleI = segment.get(5);
        const ssn = segment.get(8) === "34" ? ssnOf(segment.get(9)) : "";
        if (ssn) person.SSN = ssn;
      }
      if (kind === "M8") person.SchoolName ??= segment.get(3);
      if (kind === "36") {
        about = member.employer ? "other" : "employer";
        const [last, first, middle] = [segment.get(3), segment.get(4), segment.get(5)];
        const rest = [first, middle].filter(Boolean).join(" ");
        member.employer ??= {
          EmpName: rest ? `${last}, ${rest}` : last,
          Phone: "",
          Address: "",
          City: "",
          State: "",
          Zip: "",
        };
      }
    } else if (segment.id === "PER") {
      if (about === "member") readContacts(segment, person);
      if (about === "employer" && member.employer) member.employer.Phone = segment.get(4);
    } else if (segment.id === "N3") {
      if (about === "member" || about === "mail") {
        person.Address = segment.get(1);
        person.Address2 = segment.get(2);
      }
      if (about === "employer" && member.employer) member.employer.Address = segment.get(1);
    } else if (segment.id === "N4") {
      const place = { City: segment.get(1), State: segment.get(2), Zip: segment.get(3) };
      if (about === "member" || about === "mail") Object.assign(person, place);
      if (about === "employer" && member.employer) Object.assign(member.employer, place);
    } else if (segment.id === "DMG" && about === "member") {
      member.hasDemographics = true;
      person.Birthdate = dayOf(segment.get(2));
      person.Gender = { F: "Female" as const, M: "Male" as const }[segment.get(3)] ?? "Unknown";
      const married = segment.get(4);
      if (married) person.Position = positions[married] ?? "Single";
      const race = segment.get(5);
      if (race) member.races = [races[race[0] ?? ""]].filter((one) => one !== undefined);
    } else if (segment.id === "LUI" && about === "member") {
      const isCode = ["LD", "LE"].includes(kind) && segment.get(2) !== "";
      const use = segment.get(4);
      languages.push({ use: uses.includes(use) ? use : "", code: isCode ? segment.get(2) : segment.get(3) });
    }
  }
  if (languages.length > 0)
    person.Language = uses.flatMap((use) => languages.find((one) => one.use === use)?.code ?? [])[0] ?? "";
  return member;
}

export function readMembers(text: string): Read {
  const file = readX12(text);
  if (!file) return { fault: "This file is not in X12 format." };
  if (file.groups[0]?.kind !== "BE") return { fault: "This file is in X12 format, but it is not an 834 document." };
  const members: Member[] = [];
  for (const segments of file.groups.flatMap(({ transactions }) => transactions)) {
    const n1 = segments.find(({ id, get }) => id === "N1" && get(1) === "IN");
    const payer = { payer: n1?.get(2).trim() ?? "", tin: n1?.get(4).trim() ?? "" };
    const starts = segments.flatMap(({ id }, at) => (id === "INS" ? [at] : []));
    starts.forEach((start, index) => {
      members.push(readMember(segments.slice(start, starts[index + 1]), members.length + 1, payer));
    });
  }
  if (members.length === 0) return { fault: "This file has no members." };
  return { members, plans: members.reduce((sum, { coverages }) => sum + coverages.length, 0) };
}
