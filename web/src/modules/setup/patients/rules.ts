// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of patients: the practice's own fields, where they show, and which fields have to be filled in (FormPatFieldDefEdit.cs,
// FormFieldDefLink.cs, FormRequiredFields.cs, FormReqFieldCondEdit.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

// ---- The practice's own fields ------------------------------------------------------------------------------------------------------

export type Field = ListRows["PatFieldDefs"];
type FieldType = Field["FieldType"];
export const typeWords: Readonly<Record<FieldType, string>> = {
  Text: "Text",
  PickList: "Pick List",
  Date: "Date",
  Checkbox: "Checkbox",
  Currency: "Currency",
  InCaseOfEmergency: "In Case Of Emergency",
  CareCreditStatus: "CareCredit Pre-Approval Status",
  CareCreditPreApprovalAmt: "CareCredit Pre-Approval Amount",
  CareCreditAvailableCredit: "CareCredit Available Credit",
};
/** CareCredit needs one field of each of these. */
export const isOfCareCredit = (type: FieldType): boolean => type.startsWith("CareCredit");

/** `key` is the number of the row; a new one has a number below zero until it is saved. */
export interface Item {
  key: number;
  Name: string;
  Abbreviation: string;
  IsHidden: boolean;
}
export interface FieldDraft {
  FieldName: string;
  FieldType: FieldType;
  IsHidden: boolean;
  items: readonly Item[];
}

const twice = (words: readonly string[]): boolean => new Set(words).size < words.length;
export function fieldFault(draft: FieldDraft, others: readonly Pick<Field, "FieldName">[]): string | null {
  const name = draft.FieldName.trim().toLowerCase();
  if (!name) return "Please enter a field name.";
  if (others.some(({ FieldName }) => FieldName.toLowerCase() === name)) return "Field name currently being used.";
  if (draft.FieldType !== "PickList") return null;
  if (draft.items.length === 0) return "List cannot be blank.";
  if (draft.items.some(({ Name }) => !Name.trim())) return "An item needs a name.";
  if (twice(draft.items.map(({ Name }) => Name)))
    return "That name already exists in this picklist, please choose a different name.";
  return twice(draft.items.map(({ Abbreviation }) => Abbreviation).filter(Boolean))
    ? "That abbreviation already exists in this picklist, please choose a different abbreviation."
    : null;
}

/** An item as it is saved: its place is where it stands in the list. */
export const ofItem = ({ key, ...row }: Item): Schemas["PatFieldPickItemSave"] => ({
  ...(key > 0 && { PatFieldPickItemNum: key }),
  ...row,
});

/** The items in their order, each with its number where it has one. */
export const fieldBody = ({ items, ...rest }: FieldDraft, key: number | null): Schemas["PatFieldDefSave"] => ({
  ...(key !== null && { PatFieldDefNum: key }),
  ...rest,
  FieldName: rest.FieldName.trim(),
  PickItems: rest.FieldType === "PickList" ? items.map(ofItem) : [],
});

/** Two that are stored as they stand here can be merged. */
export const mergeFault = (chosen: readonly Item[], stored: readonly Item[]): string | null => {
  if (chosen.length !== 2) return "Please select exactly 2 items to merge together.";
  const isStored = chosen.every((one) => stored.some(({ key, Name }) => key === one.key && Name === one.Name));
  return isStored ? null : "Please save this field first: an item to merge is new or has a new name.";
};

// ---- Where they show ----------------------------------------------------------------------------------------------------------------

export type Link = ListRows["FieldDefLinks"];
export type Location = Link["FieldLocation"];
export const locations: readonly { value: Location; text: string }[] = [
  { value: "Family", text: "Family" },
  { value: "Account", text: "Account" },
  { value: "Chart", text: "Chart" },
  { value: "OrthoChart", text: "Ortho Chart" },
  { value: "GroupNote", text: "Group Note" },
  { value: "AppointmentEdit", text: "Appointment Edit" },
];
/** Only an appointment has fields of appointments. */
export const typeAt = (location: Location): Link["FieldDefType"] =>
  location === "AppointmentEdit" ? "Appointment" : "Patient";

type Saving = Omit<Link, "FieldDefLinkNum"> & { FieldDefLinkNum?: number };
/** A link hides its field at a place. Without one it shows. */
export function linksWith(links: readonly Link[], field: number, location: Location, shows: boolean): Saving[] {
  const type = typeAt(location);
  const others = links.filter(
    (one) => !(one.FieldDefNum === field && one.FieldLocation === location && one.FieldDefType === type),
  );
  return shows ? [...others] : [...others, { FieldDefNum: field, FieldLocation: location, FieldDefType: type }];
}

// ---- Required fields ----------------------------------------------------------------------------------------------------------------

export type Required = ListRows["RequiredFields"];
export type Name = Required["FieldName"];
export type Kind = Required["FieldType"];
type Condition = ListRows["RequiredFieldConditions"];
export type Operator = Condition["Operator"];

const ofPatient =
  "Address Address2 AddressPhoneNotes AdmitDate AskArriveEarly BillingType Birthdate Carrier ChartNumber City Clinic CollegeName County CreditType DateFirstVisit DateTimeDeceased DischargeDate EligibilityExceptCode EmailAddress EmergencyName EmergencyPhone Employer Ethnicity FeeSchedule FirstName Gender GenderIdentity GradeLevel GroupName GroupNum HomePhone InsurancePhone InsuranceSubscriber InsuranceSubscriberID Language LastName MedicaidID MedicaidState MiddleInitial MothersMaidenFirstName MothersMaidenLastName PreferConfirmMethod PreferContactMethod PreferRecallMethod PreferredName PrimaryProvider Race ReferredFrom ResponsibleParty Salutation SecondaryProvider SexualOrientation Site SocialSecurityNumber State StudentStatus TextOK Title TreatmentUrgency TrophyFolder Ward WirelessPhone WorkPhone Zip";
const ofPayment =
  "BatchNumber CheckDate CheckNumber DepositAccountNumber DepositDate InsPayEditClinic PaymentAmount PaymentType";

/** What the practice uses, by its features. */
export interface Uses {
  hospitals: boolean;
  trophy: boolean;
  clinics: boolean;
  ehr: boolean;
  medicaid: boolean;
  publicHealth: boolean;
  isCanada: boolean;
  languages: readonly string[];
}
const needs: Partial<Record<Name, (uses: Uses) => boolean>> = {
  AdmitDate: ({ hospitals }) => hospitals,
  DischargeDate: ({ hospitals }) => hospitals,
  Ward: ({ hospitals }) => hospitals,
  TrophyFolder: ({ trophy }) => trophy,
  Clinic: ({ clinics }) => clinics,
  MothersMaidenFirstName: ({ ehr }) => ehr,
  MothersMaidenLastName: ({ ehr }) => ehr,
  DateTimeDeceased: ({ ehr }) => ehr,
  StudentStatus: ({ isCanada }) => !isCanada,
  EligibilityExceptCode: ({ isCanada }) => isCanada,
  MedicaidID: ({ medicaid }) => medicaid,
  MedicaidState: ({ medicaid }) => medicaid,
  Race: ({ publicHealth }) => publicHealth,
  County: ({ publicHealth }) => publicHealth,
  Site: ({ publicHealth }) => publicHealth,
  GradeLevel: ({ publicHealth }) => publicHealth,
  TreatmentUrgency: ({ publicHealth }) => publicHealth,
  ResponsibleParty: ({ publicHealth }) => publicHealth,
  Ethnicity: ({ publicHealth, ehr }) => publicHealth && ehr,
  Language: ({ languages }) => languages.length > 0,
};
const isUsed = (name: Name, uses: Uses): boolean => needs[name]?.(uses) ?? true;

/** Those of a window that the practice uses and that aren't required yet. */
export const availableFields = (kind: Kind, uses: Uses, required: readonly Required[]): readonly Name[] =>
  ((kind === "PatientInfo" ? ofPatient : ofPayment).split(" ") as Name[]).filter(
    (name) =>
      // Without languages nobody has one, but the field is there.
      (name === "Language" || isUsed(name, uses)) && !required.some(({ FieldName }) => FieldName === name),
  );

/** "MedicaidID" is "Medicaid ID". */
export const wordsOf = (name: string): string =>
  name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2");

const notNone = [
  "PreferContactMethod",
  "PreferConfirmMethod",
  "PreferRecallMethod",
  "Language",
  "SecondaryProvider",
  "FeeSchedule",
  "Race",
  "Ethnicity",
  "InsuranceSubscriber",
];
/** What counts as filled in. */
export function meaningOf(name: Name): string {
  if (notNone.includes(name)) return "cannot be 'None'.";
  if (name === "Clinic") return "cannot be 'Unassigned'.";
  if (name === "TextOK" || name === "StudentStatus") return "must be chosen.";
  if (name === "EligibilityExceptCode") return "cannot be '0 - Please Choose'.";
  if (["GradeLevel", "TreatmentUrgency", "Gender"].includes(name)) return "cannot be 'Unknown'.";
  if (name === "PrimaryProvider") return "cannot be 'Select Provider'.";
  if (name === "MedicaidState" || name === "State") return "cannot be blank and must be a valid state abbreviation.";
  return "cannot be blank.";
}

// ---- Their conditions ---------------------------------------------------------------------------------------------------------------

const conditionNames: readonly Name[] = [
  "AdmitDate",
  "Birthdate",
  "BillingType",
  "Clinic",
  "DateTimeDeceased",
  "DischargeDate",
  "Gender",
  "Language",
  "MedicaidID",
  "MedicaidState",
  "Position",
  "PatientStatus",
  "PrimaryProvider",
  "StudentStatus",
];
/** One of each kind: those that stand there already aren't offered again. */
export const conditionsFor = (uses: Uses, there: readonly Name[]): readonly Name[] =>
  conditionNames.filter((name) => isUsed(name, uses) && !there.includes(name));

/** An age or a date, which is compared. */
export const isCompared = (name: Name): boolean =>
  ["Birthdate", "AdmitDate", "DischargeDate", "DateTimeDeceased"].includes(name);
export const conditionWords = (name: Name): string => (name === "Birthdate" ? "Age" : wordsOf(name));

const comparing: Partial<Record<Operator, string>> = {
  GreaterThan: "greater than",
  LessThan: "less than",
  GreaterThanOrEqual: "greater than or equal to",
  LessThanOrEqual: "less than or equal to",
};
export const operators = Object.entries(comparing).map(([value, text]) => ({ value: value as Operator, text }));

export interface ConditionGroup {
  name: Name;
  relation: "Is" | "Is not";
  value: string;
  rows: readonly Condition[];
}
/** All of one kind in one line: "Greater than 18 and less than 26". */
export function groupsOf(
  rows: readonly Condition[],
  nameOfValue: (name: Name, value: string) => string,
): readonly ConditionGroup[] {
  const names = [...new Set(rows.map(({ ConditionType }) => ConditionType))];
  return names.map((name) => {
    const own = rows.filter(({ ConditionType }) => ConditionType === name);
    const words = own.map(({ Operator, ConditionValue }) =>
      [comparing[Operator], nameOfValue(name, ConditionValue)].filter(Boolean).join(" "),
    );
    const isAnd = isCompared(name) && own[0]?.ConditionRelationship === "And";
    const text = words.join(isAnd ? " and " : " or ");
    return {
      name,
      relation: own[0]?.Operator === "NotEquals" ? "Is not" : "Is",
      value: isCompared(name) ? text.charAt(0).toUpperCase() + text.slice(1) : text,
      rows: own,
    };
  });
}

export interface ConditionDraft {
  name: Name | null;
  relation: "Equals" | "NotEquals" | null;
  values: readonly string[];
  operator1: Operator | null;
  value1: string;
  operator2: Operator | null;
  value2: string;
  join: "And" | "Or" | null;
}
export const conditionDraft = (group: ConditionGroup | null): ConditionDraft => {
  const compared = group && isCompared(group.name) ? group.rows : [];
  const [first, second] = compared;
  const join = second?.ConditionRelationship;
  return {
    name: group?.name ?? null,
    relation: group && !isCompared(group.name) ? (group.relation === "Is" ? "Equals" : "NotEquals") : null,
    values: group && !isCompared(group.name) ? group.rows.map(({ ConditionValue }) => ConditionValue) : [],
    operator1: first?.Operator ?? null,
    value1: first?.ConditionValue ?? "",
    operator2: second?.Operator ?? null,
    value2: second?.ConditionValue ?? "",
    join: join === "And" || join === "Or" ? join : null,
  };
};

function compareFault(name: Name, value: string, operator: Operator | null): string | null {
  if (operator === null) return "Please select an operator from the drop down list.";
  if (name === "Birthdate") return /^-?\d{1,9}$/.test(value.trim()) ? null : "Please enter a valid integer.";
  const [, month = 0, day = 0, year = 0] = (/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim()) ?? []).map(Number);
  const read = new Date(Date.UTC(year, month - 1, day));
  return year > 0 && read.getUTCMonth() === month - 1 && read.getUTCDate() === day
    ? null
    : "Please enter a valid date.";
}

export function conditionFault(draft: ConditionDraft): string | null {
  if (draft.name === null) return "Please select a condition type.";
  if (!isCompared(draft.name)) {
    if (draft.relation === null) return "Please select 'Is' or 'Is not'.";
    return draft.values.length === 0 ? "Please select a condition value." : null;
  }
  if (!draft.value1.trim()) return "Please enter a condition value.";
  const first = compareFault(draft.name, draft.value1, draft.operator1);
  if (first || !draft.value2.trim()) return first;
  if (draft.operator2 !== null && draft.join === null) return "Please select 'And' or 'Or'.";
  return compareFault(draft.name, draft.value2, draft.operator2);
}

/** One row for each value, or one or two comparisons. Only after `conditionFault` found nothing. */
export function conditionsTo(draft: ConditionDraft) {
  if (draft.name !== null && isCompared(draft.name)) {
    const isTwo = draft.value2.trim() !== "";
    const ConditionRelationship = isTwo ? (draft.join ?? "And") : ("None" as const);
    return [
      { Operator: draft.operator1 ?? "GreaterThan", ConditionValue: draft.value1.trim(), ConditionRelationship },
      ...(isTwo
        ? [{ Operator: draft.operator2 ?? "LessThan", ConditionValue: draft.value2.trim(), ConditionRelationship }]
        : []),
    ];
  }
  return draft.values.map((ConditionValue) => ({ Operator: draft.relation ?? ("Equals" as const), ConditionValue }));
}
