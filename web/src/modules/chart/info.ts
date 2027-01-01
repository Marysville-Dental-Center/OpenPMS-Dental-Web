// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Info: the fields that the practice has chosen for the Chart, each as one or more lines (ControlChart.FillPtInfo in the Windows app).
import type { Schemas } from "../../api/types";
import { fromArgb } from "../../ui/colors";
import { type Day, shortDate } from "../../ui/dates";
import { showMoney, toCents } from "../../ui/money";
import { isTrue, type Lists } from "./lists";
import { type Chart, dayOf } from "./rows";

export interface Fact {
  /** Of the line, never of a patient. */
  key: string;
  /** Which field it belongs to, by its old name. A list has a heading and a line for each entry. */
  field: string;
  name: string;
  value: string;
  /** Red and bold: what one must not overlook. */
  isAlert?: boolean;
  /** The same for the name: an allergy stands at the left and its reaction at the right. */
  isAlertName?: boolean;
  isBold?: boolean;
  /** Who may can have it shown. */
  isMasked?: boolean;
  ground?: string | undefined;
}

/** What is shown as long as the practice has chosen nothing. */
const usual = [
  "Age",
  "Preferred Pronoun",
  "ABC0",
  "Billing Type",
  "Referred From",
  "Date First Visit",
  "Admit Date",
  "Discharge Date",
  "Prov. (Pri, Sec)",
  "Pri Ins",
  "Sec Ins",
  "Payor Types",
  "Premedicate",
  "Problems",
  "Med Urgent",
  "Medical Summary",
  "Service Notes",
  "Medications",
  "Allergies",
  "Pat Restrictions",
];

export function fieldsOf(lists: Lists): readonly { InternalName: string; Description: string }[] {
  const own = lists.fields.filter((field) => field.Category === "ChartPatientInformation");
  return own.length > 0 ? own : usual.map((InternalName) => ({ InternalName, Description: "" }));
}

type Part = Schemas["ChartModulePart"];
const partOfField: Readonly<Record<string, Part>> = {
  Allergies: "Allergies",
  "Broken Appts": "BrokenAppts",
  "Discharge Date": "Discharge",
  Medications: "Medications",
  "Med Urgent": "PatientNote",
  "Medical Summary": "PatientNote",
  "Service Notes": "PatientNote",
  "Preferred Pronoun": "PatientNote",
  PatFields: "PatFields",
  "Pat Restrictions": "PatRestrictions",
  "Payor Types": "PayorType",
  "Pri Ins": "Insurance",
  "Sec Ins": "Insurance",
  Problems: "Problems",
  "Referred From": "Referrals",
  Specialty: "Specialty",
  "Tobacco Use": "Tobacco",
};

/** What the API is asked for, so that nothing is read that nobody sees. */
export function partsOf(lists: Lists): readonly Part[] {
  const needed = new Set<Part>([
    "ProgressNotes",
    "ToothChart",
    "PlannedAppts",
    "Appointments",
    "Ortho",
    "PatientNote",
    "Buttons",
  ]);
  if (!lists.isOn("EasyHideClinical"))
    for (const { InternalName } of fieldsOf(lists)) {
      const part = partOfField[InternalName];
      if (part && !(part === "Tobacco" && !lists.isOn("ShowFeatureEhr"))) needed.add(part);
    }
  return [...needed];
}

const pronouns = { None: "None", HeHim: "He/Him", SheHer: "She/Her", TheyThem: "They/Them" };

export const showAge = (years: number | null | undefined, months: number | null | undefined): string =>
  years === null || years === undefined ? "" : years < 18 ? `${years}y ${months ?? 0}m` : String(years);

/** First and second of the dental plans; a medical one doesn't count. */
function carrierOf(chart: Chart, place: 0 | 1): string {
  const plans = chart.Insurance?.find((one) => one.PatNum === chart.PatNum)?.Items ?? [];
  const plan = plans
    .toSorted((one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0))
    .filter((one) => !one.InsPlan.IsMedical)[place];
  return plan ? `${plan.Carrier.CarrierName ?? ""}${plan.PatPlan.IsPending ? " (pending)" : ""}` : "";
}

export function factsOf(chart: Chart, lists: Lists, today: Day): readonly Fact[] {
  const patient = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  if (!patient) return [];
  const facts = chart.MemberFacts.find((one) => one.PatNum === chart.PatNum);
  const note = chart.PatientNote;
  const colors = lists.defsOf("MiscColors");
  const medical = fromArgb(colors[3]?.ItemColor ?? 0);

  const lines = (field: string, name: string): readonly Omit<Fact, "key" | "field">[] => {
    const one = (value: string | undefined): readonly Omit<Fact, "key" | "field">[] => [{ name, value: value ?? "" }];
    const ofMedical = (value: string | undefined, more: Partial<Fact> = {}) => [
      { name, value: value ?? "", ground: medical, isBold: true, ...more },
    ];
    /** A heading, and below it each entry; "none" beside the heading when there are none. */
    const list = (entries: readonly Omit<Fact, "key" | "field">[]) =>
      entries.length === 0
        ? ofMedical("none")
        : [...ofMedical(""), ...entries.map((entry) => ({ ground: medical, ...entry }))];
    switch (field) {
      case "Age":
        return one(showAge(facts?.AgeYears, facts?.AgeMonths));
      case "ABC0":
        return one(patient.CreditType);
      case "Billing Type":
        return one(lists.def(patient.BillingType)?.ItemName);
      case "City":
        return one(patient.City);
      case "Gender":
        return one(patient.Gender);
      case "Preferred Pronoun":
        return one(pronouns[note?.Pronoun ?? "None"]);
      case "AskToArriveEarly":
        return one(patient.AskToArriveEarly ? `${patient.AskToArriveEarly} minute(s)` : "");
      case "Birthdate":
        // Left out of the answer: it is masked for this user, or for everybody.
        return patient.Birthdate === undefined
          ? [{ name, value: "xx/xx/xxxx", isMasked: true }]
          : one(shortDate(patient.Birthdate));
      case "Broken Appts":
        return one(String(chart.BrokenAppts ?? 0));
      case "Date First Visit": {
        const day = dayOf(patient.DateFirstVisit);
        return one(!day ? "??" : day === today ? "NEW PAT" : shortDate(day));
      }
      case "Admit Date":
        return lists.isOn("EasyHideHospitals") ? [] : one(shortDate(dayOf(patient.AdmitDate)));
      case "Discharge Date":
        return lists.isOn("EasyHideHospitals") ? [] : one(shortDate(dayOf(chart.DischargeDate)));
      case "Prov. (Pri, Sec)": {
        const names = [patient.PriProv, patient.SecProv].map((number) => lists.provider(number)?.Abbr ?? "None");
        return one(names.join(", "));
      }
      case "Pri Ins":
        return one(carrierOf(chart, 0));
      case "Sec Ins":
        return one(carrierOf(chart, 1));
      case "Payor Types": {
        const code = chart.PayorType?.SopCode;
        return one(code ? `${code} - ${lists.payorType(code) ?? ""}` : "");
      }
      case "Referred From": {
        const from = lists.referral(chart.RefAttaches?.find((each) => each.RefType === "RefFrom")?.ReferralNum);
        return one(from ? [from.LName, from.FName].filter(Boolean).join(", ") : "??");
      }
      case "Specialty":
        return one(lists.def(chart.Specialty ?? facts?.Specialty)?.ItemName);
      case "Super Head": {
        if (!patient.SuperFamily) return [];
        const head = [
          ...chart.Family.Members,
          ...(chart.Family.SuperFamilyGuarantors ?? []),
          ...chart.OtherPatients,
        ].find((each) => each.PatNum === patient.SuperFamily);
        return one(`${head ? `${head.LName}, ${head.FName}` : "Not found"} (${patient.SuperFamily})`);
      }
      case "Premedicate":
        return patient.Premed ? [{ name: "", value: name, isAlert: true, ground: medical }] : [];
      case "Med Urgent":
        return ofMedical(patient.MedUrgNote, { isAlert: true });
      case "Medical Summary":
        return ofMedical(note?.Medical);
      case "Service Notes":
        return ofMedical(note?.Service, { isBold: false });
      case "Allergies":
        return list(
          (chart.Allergies ?? []).map(({ Description, Reaction }) => ({
            name: Description ?? "MISSING ALLERGY",
            value: Reaction,
            isAlertName: true,
          })),
        );
      case "Problems":
        return list(
          (chart.Problems ?? []).map(({ DiseaseDefNum, PatNote }) => ({
            name: lists.problem(DiseaseDefNum)?.DiseaseName ?? "INVALID PROBLEM",
            value: PatNote,
            isAlertName: true,
          })),
        );
      case "Medications":
        return list(
          (chart.Medications ?? [])
            .filter(({ DateStop }) => !dayOf(DateStop) || (dayOf(DateStop) ?? "") >= today)
            .map((each) => medicationOf(each, lists)),
        );
      case "Tobacco Use": {
        if (!lists.isOn("ShowFeatureEhr")) return [];
        const last = (chart.TobaccoUses ?? [])
          .toSorted((each, other) => (other.DateTEvent ?? "").localeCompare(each.DateTEvent ?? ""))
          .slice(0, 3);
        return list(
          last.map(({ Description, DateTEvent, MoreInfo }) => ({
            name: Description,
            value: [shortDate(dayOf(DateTEvent)), MoreInfo].filter(Boolean).join(" - "),
          })),
        );
      }
      case "Pat Restrictions": {
        const all = chart.PatRestrictions ?? [];
        // By its place among those that aren't hidden, as the Windows app finds it.
        const ground = fromArgb(colors.filter((each) => !each.IsHidden)[10]?.ItemColor ?? 0);
        if (all.length === 0) return one("None");
        return all.map(({ PatRestrictType }) => ({
          name,
          value: PatRestrictType === "ApptSchedule" ? "Appointment Scheduling" : "",
          ground,
        }));
      }
      case "PatFields":
        return ownFieldsOf(chart, lists);
      default:
        // Patient Portal and what else is no longer there
        return [];
    }
  };
  return fieldsOf(lists).flatMap(({ InternalName, Description }) =>
    lines(InternalName, Description || InternalName).map((line, index) => ({
      ...line,
      field: InternalName,
      key: `${InternalName} ${index}`,
    })),
  );
}

/** Where a field is changed, as a double click on it opens in the Windows app. Nothing for what only counts. */
export type InfoPlace = "medical" | "referrals" | "family" | "patient";
const ofMedical = new Set([
  "Premedicate",
  "Med Urgent",
  "Medical Summary",
  "Service Notes",
  "Problems",
  "Medications",
  "Allergies",
  "Tobacco Use",
]);
export function placeOfField(field: string): InfoPlace | null {
  if (ofMedical.has(field)) return "medical";
  if (field === "Referred From") return "referrals";
  // The practice's own fields and the payor types are on the page Family.
  if (field === "Payor Types" || field === "PatFields") return "family";
  return field === "Broken Appts" ? null : "patient";
}

/** What stands in the Chart without asking: what one must not overlook, and in a few words what else there is. */
export interface Summary {
  /** In red. */
  alerts: readonly { name: string; text: string }[];
  rest: readonly string[];
}

const lists = new Set(["Problems", "Medications", "Tobacco Use"]);
const nothing = new Set(["", "none", "None"]);

export function summaryOf(facts: readonly Fact[]): Summary {
  const fields = [...new Set(facts.map(({ field }) => field))].map(
    (field) => [field, facts.filter((fact) => fact.field === field)] as const,
  );
  const alerts = fields.flatMap(([field, all]) => {
    if (field === "Allergies") {
      // As in the patient's header: what was typed stands with it, and is all there is to read of one that is called "Other".
      const names = all.slice(1).map(({ name, value }) => (value.trim() ? `${name} (${value.trim()})` : name));
      return names.length > 0 ? [{ name: "", text: `${all[0]?.name ?? field}: ${names.join(", ")}` }] : [];
    }
    return all.filter(({ isAlert, value }) => isAlert && value).map(({ name, value }) => ({ name, text: value }));
  });
  const rest = fields.flatMap(([field, all]) => {
    const [{ name, value } = { name: "", value: "" }] = all;
    if (lists.has(field)) return all.length > 1 ? [`${name} ${all.length - 1}`] : [];
    if (nothing.has(value)) return [];
    if (field === "Pri Ins") return [`Insurance ${value}`];
    // Long texts: that they are there.
    return ["Medical Summary", "Service Notes", "Pat Restrictions"].includes(field) ? [name] : [];
  });
  return { alerts, rest };
}

function medicationOf(
  { MedicationNum, MedDescript, PatNote }: NonNullable<Chart["Medications"]>[number],
  lists: Lists,
): Omit<Fact, "key" | "field"> {
  if (!MedicationNum) return { name: MedDescript, value: PatNote };
  const medication = lists.medication(MedicationNum);
  const generic = lists.medication(medication?.GenericNum);
  const isBrand = medication && generic && generic.MedicationNum !== medication.MedicationNum;
  return {
    name: medication ? `${medication.MedName}${isBrand ? `(${generic.MedName})` : ""}` : "UNKNOWN",
    value: `${PatNote}${generic?.Notes ? `(${generic.Notes})` : ""}`,
  };
}

/** The practice's own fields, unless they are hidden in the Chart. */
function ownFieldsOf(chart: Chart, lists: Lists): readonly Omit<Fact, "key" | "field">[] {
  const isHiddenHere = (number: number) =>
    lists.patFieldLinks.some(
      (link) => link.FieldDefNum === number && link.FieldDefType === "Patient" && link.FieldLocation === "Chart",
    );
  return lists.patFields
    .filter((field) => !field.IsHidden && !isHiddenHere(field.PatFieldDefNum))
    .map(({ FieldName, FieldType }) => {
      const value = chart.PatFields?.find((one) => one.FieldName === FieldName)?.FieldValue;
      if (value === undefined) return { name: FieldName, value: "" };
      if (FieldType === "Checkbox") return { name: FieldName, value: isTrue(value) || value ? "X" : "" };
      const amount = Number(value);
      const isAmount = FieldType === "Currency" && Number.isFinite(amount);
      return { name: FieldName, value: isAmount ? `$${showMoney(toCents(amount))}` : value };
    });
}
