// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of Patient Information: one for each display field of the practice, in its order.
import type { Schemas } from "../../api/types";
import type { RowLook } from "../../ui/grid/Grid";
import type { DisplayField } from "./display-fields";
import type { Lists } from "./lists";
import { ground, ink } from "./looks";
import * as words from "./words";

type Answer = Schemas["FamilyModule"];
type Patient = Schemas["Patient"];

/** What a row opens, and what its menu has besides. */
export type RowKind = "plain" | "ssn" | "birthdate" | "phone" | "referral" | "payorTypes" | "field";

export interface InfoRow {
  key: string;
  label: string;
  value: string;
  kind: RowKind;
  /** As the menu names the call: "Call Home (503)555-0101". */
  call?: { whom: string; number: string };
  look?: RowLook | undefined;
}

const labels: Partial<Record<string, Partial<Record<string, string>>>> = {
  CA: { "SS#": "SIN", State: "Province", Zip: "Postal Code" },
  GB: { "SS#": "", State: "", Zip: "Postcode" },
};

const bold = (isBold: boolean): RowLook | undefined => (isBold ? { isBold } : undefined);

/** The fields that are stored as they are shown. */
const stored: Partial<Record<string, keyof Patient>> = {
  Last: "LName",
  First: "FName",
  Middle: "MiddleI",
  Preferred: "Preferred",
  Title: "Title",
  Salutation: "Salutation",
  Address: "Address",
  Address2: "Address2",
  City: "City",
  State: "State",
  Zip: "Zip",
  Country: "Country",
  Ward: "Ward",
  Status: "PatStatus",
  Position: "Position",
  "Contact Method": "PreferContactMethod",
  ABC0: "CreditType",
  "Addr/Ph Note": "AddrNote",
  "E-mail": "Email",
};

const phones: Partial<
  Record<string, { field: "HmPhone" | "WkPhone" | "WirelessPhone"; whom: string; by: Schemas["ContactMethod"][] }>
> = {
  "Hm Phone": { field: "HmPhone", whom: "Home", by: ["HmPhone", "None"] },
  "Wk Phone": { field: "WkPhone", whom: "Work", by: ["WkPhone"] },
  "Wireless Ph": { field: "WirelessPhone", whom: "Wireless", by: ["WirelessPh"] },
};

/** Custom ones, then who referred the patient, then to whom the patient was referred; each source once in each of these. */
export function referralRows({ RefAttaches = [] }: Answer, lists: Lists, label = ""): readonly InfoRow[] {
  const look = ground(lists.color("referral"));
  const kinds = [
    ["RefCustom", label || "Referral"],
    ["RefFrom", "Referred From"],
    ["RefTo", "Referred To"],
  ] as const;
  const rows = kinds.flatMap(([kind, name]) => {
    const seen = new Set<unknown>();
    return RefAttaches.filter(
      (one) => one.RefType === kind && !seen.has(one.ReferralNum) && seen.add(one.ReferralNum),
    ).map((one): InfoRow => {
      const source = lists.find("Referrals", "ReferralNum", one.ReferralNum);
      const number = words.phone(source?.Telephone ?? "");
      const row: InfoRow = { key: `referral ${one.RefAttachNum}`, label: name, value: "", kind: "referral", look };
      if (!source) return row;
      const isOther = source.LName === "Other" && !source.FName;
      const rest = [
        source.FName && `, ${source.FName}`,
        source.MName && ` ${source.MName}`,
        source.Title && `, ${source.Title}`,
      ];
      const lines = [
        `${source.LName}${rest.filter(Boolean).join("")}${isOther ? `: ${one.Note ?? ""}` : ""}`,
        number,
        source.DisplayNote?.trim() && `Ref Note: ${source.DisplayNote}`,
        !isOther && one.Note?.trim() && `Note: ${one.Note}`,
      ];
      return {
        ...row,
        value: lines.filter(Boolean).join("\n"),
        ...(number && { call: { whom: "referral", number } }),
      };
    });
  });
  return rows.length > 0
    ? rows
    : [{ key: "referral", label: label || "Referrals", value: "None", kind: "referral", look }];
}

/** X only for what is ticked; an amount with its sign. */
export function fieldValue(type: string | undefined, value: string): string {
  if (type === "Checkbox") return value === "1" ? "X" : "";
  return type === "Currency" ? words.typedAmount(value) : value;
}

/** One row for each custom field that the practice shows here. */
function fieldRows({ PatFields = [] }: Answer, lists: Lists): readonly InfoRow[] {
  const all = lists.all("PatFieldDefs").toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const hiddenHere = new Set(
    lists
      .all("FieldDefLinks")
      .filter((link) => link.FieldDefType === "Patient" && link.FieldLocation === "Family")
      .map((link) => link.FieldDefNum),
  );
  const rows = all
    .filter((def) => !def.IsHidden && def.FieldType !== "InCaseOfEmergency" && !hiddenHere.has(def.PatFieldDefNum))
    .map((def): InfoRow => {
      const value = PatFields.find((one) => one.FieldName === def.FieldName)?.FieldValue ?? "";
      return {
        key: `field ${def.PatFieldDefNum}`,
        label: def.FieldName,
        value: fieldValue(def.FieldType, value),
        kind: "field",
      };
    });
  if (!lists.isOn("DisplayRenamedPatFields")) return rows;
  // Of a field that was renamed or hidden, or is gone. Not what is hidden only at this place.
  const known = new Set(all.filter((def) => !def.IsHidden).map((def) => def.FieldName));
  const left = PatFields.filter((one) => one.FieldValue && !known.has(one.FieldName ?? ""));
  return [
    ...rows,
    ...left.map(
      (one): InfoRow => ({
        key: `value ${one.PatFieldNum}`,
        label: one.FieldName ?? "",
        value: one.FieldValue ?? "",
        kind: "field",
        look: { ink: ink("DarkSlateGray") },
      }),
    ),
  ];
}

const restrictions: Record<Schemas["PatRestrict"], string> = { None: "", ApptSchedule: "Appointment Scheduling" };

/** The rows of one field: one, or as many as it has. */
function rowsOf(
  field: DisplayField,
  label: string,
  answer: Answer,
  patient: Patient,
  lists: Lists,
): readonly InfoRow[] {
  const name = field.InternalName;
  const row = (value: string, more: Partial<InfoRow> = {}): readonly InfoRow[] => [
    { key: name, label, value, kind: "plain", ...more },
  ];
  const { PatientNote: note } = answer;
  const method = patient.PreferContactMethod ?? "None";
  const phone = phones[name];
  if (phone) {
    const number = patient[phone.field] ?? "";
    return row(number, {
      kind: "phone",
      look: bold(phone.by.includes(method)),
      ...(number && { call: { whom: phone.whom, number } }),
    });
  }
  const column = stored[name];
  if (column) {
    const value = String(patient[column] ?? "");
    const looks: Partial<Record<string, RowLook | undefined>> = {
      Address: { isBold: true },
      "Addr/Ph Note": value ? { ink: ink("Red"), isBold: true } : undefined,
      Status: value === "Deceased" ? { ink: ink("Red") } : undefined,
      "Contact Method": bold(method === "DoNotCall" || method === "SeeNotes"),
      "E-mail": bold(method === "Email"),
    };
    return row(value, { look: looks[name] });
  }
  const facts = answer.MemberFacts.find((one) => one.PatNum === patient.PatNum);
  switch (name) {
    case "Preferred Pronoun":
      return row(words.pronoun(note?.Pronoun));
    case "Gender":
      return row(words.gender(patient.Gender));
    case "Birthdate": {
      // Left out, but there is an age: it is masked.
      const isMasked = !patient.Birthdate && typeof facts?.AgeYears === "number";
      return row(isMasked ? "xx/xx/xxxx" : words.date(patient.Birthdate), { kind: isMasked ? "birthdate" : "plain" });
    }
    case "Age":
      return row(facts ? words.age(facts) : "");
    case "SS#": {
      const value = words.ssn(patient.SSN ?? "");
      return row(value, { kind: value.startsWith("x") ? "ssn" : "plain" });
    }
    case "Billing Type":
      return row(words.billingType(lists, patient.BillingType));
    case "Primary Provider":
      return row(words.provider(lists, patient.PriProv));
    case "Sec. Provider":
      return row(words.provider(lists, patient.SecProv));
    case "Payor Types": {
      const code = answer.PayorType?.SopCode;
      const sop = code ? lists.find("Sops", "SopCode", code) : undefined;
      return row([code, sop?.Description].filter(Boolean).join(" - "), { kind: "payorTypes" });
    }
    case "Language":
      return row(words.language(patient.Language ?? ""));
    case "Referrals":
      return referralRows(answer, lists, field.Description);
    case "PatFields":
      return fieldRows(answer, lists);
    case "Pat Restrictions": {
      const all = answer.PatRestrictions ?? [];
      if (all.length === 0) return row("None");
      const look = ground(lists.color("restriction"));
      return all.map((one) => ({
        key: `restriction ${one.PatRestrictionNum}`,
        label,
        value: restrictions[one.PatRestrictType ?? "None"],
        kind: "plain",
        look,
      }));
    }
    case "ICE Name":
      return row(note?.ICEName ?? "", { look: ground(lists.color("emergency")) });
    case "ICE Phone": {
      const number = note?.ICEPhone ?? "";
      return row(number, {
        kind: "phone",
        look: ground(lists.color("emergency")),
        ...(number && { call: { whom: "Emergency contact", number } }),
      });
    }
    case "AdmitDate":
      return row(words.date(patient.AdmitDate));
    case "DischargeDate":
      return row(words.date(answer.DischargeDate));
    case "Clinic":
      return row(words.clinic(lists, patient.ClinicNum));
    case "ResponsParty": {
      const person = words.personOf(answer, patient.ResponsParty);
      return row(person ? words.nameLF(person) : "", { look: ground(lists.color("referral")) });
    }
    case "Guardians": {
      const all = (answer.Guardians ?? []).filter((one) => one.IsGuardian);
      return row(
        all
          .map((one) => {
            const person = words.personOf(answer, one.PatNumGuardian);
            return `${person?.Preferred || person?.FName || ""}${words.guardian(one.Relationship)}`;
          })
          .join(","),
      );
    }
    case "Arrive Early":
      return row(patient.AskToArriveEarly ? String(patient.AskToArriveEarly) : "");
    case "Super Head": {
      const head = words.personOf(answer, patient.SuperFamily);
      return row(head ? `${words.nameLF(head)} (${patient.SuperFamily})` : "");
    }
    default:
      // A field that this page doesn't know: its label alone.
      return row("");
  }
}

export function patientRows(answer: Answer, patient: Patient, lists: Lists): readonly InfoRow[] {
  return [
    { key: "PatNum", label: "Patient Num", value: String(answer.PatNum), kind: "plain", look: { isBold: true } },
    ...lists
      .fields("PatientInformation")
      // The first row has shown the number already.
      .filter((field) => field.InternalName !== "Chart Num")
      .flatMap((field) => {
        const name = field.InternalName;
        return rowsOf(field, field.Description || (labels[lists.region]?.[name] ?? name), answer, patient, lists);
      }),
  ];
}
