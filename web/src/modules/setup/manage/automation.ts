// SPDX-License-Identifier: AGPL-3.0-or-later
// Rules of Automation (FormAutomationEdit.cs, FormAutomationConditionEdit.cs): which actions go with a trigger, and what a condition needs.
// Triggers and actions have their old names, which the practice knows.
import type { Schemas } from "../../../api/types";
import { type Code, codeOf, codesIn } from "../codes";

export type Trigger = Schemas["EnumAutomationTrigger"];
export type Action = Schemas["AutomationAction"];
export type Field = Schemas["AutoCondField"];
export type Comparison = Schemas["AutoCondComparison"];

export const triggers: readonly Trigger[] = [
  "ProcedureComplete",
  "ApptBreak",
  "ApptNewPatCreate",
  "PatientOpen",
  "ApptCreate",
  "ProcSchedule",
  "BillingTypeSet",
  "RxCreate",
  "ClaimCreate",
  "ClaimOpen",
  "ApptComplete",
  "DoNotBillInsuranceCheck",
];
const actions: readonly Action[] = [
  "PrintPatientLetter",
  "CreateCommlog",
  "PrintReferralLetter",
  "ShowExamSheet",
  "PopUp",
  "SetApptASAP",
  "ShowConsentForm",
  "SetApptType",
  "PopUpThenDisable10Min",
  "PatRestrictApptSchedTrue",
  "PatRestrictApptSchedFalse",
  "PrintRxInstruction",
  "ChangePatStatus",
];
export const actionText = (action: Action): string => (action === "ChangePatStatus" ? "Change Pat Status" : action);

const only: Partial<Record<Action, readonly Trigger[]>> = {
  SetApptASAP: ["ApptCreate", "ApptNewPatCreate"],
  SetApptType: ["ApptCreate", "ApptNewPatCreate"],
  PrintRxInstruction: ["RxCreate"],
};
export const actionsFor = (trigger: Trigger): readonly Action[] =>
  actions.filter((one) => only[one]?.includes(trigger) ?? true);
export const hasCodes = (trigger: Trigger): boolean => trigger === "ProcedureComplete" || trigger === "ProcSchedule";

/** The sheets that an action can take. */
export const sheetOf: Partial<Record<Action, Schemas["SheetTypeEnum"]>> = {
  PrintPatientLetter: "PatientLetter",
  PrintReferralLetter: "ReferralLetter",
  ShowConsentForm: "Consent",
  ShowExamSheet: "ExamSheet",
  PrintRxInstruction: "RxInstruction",
};
export const hasMessage = (action: Action): boolean =>
  action === "CreateCommlog" || action === "PopUp" || action === "PopUpThenDisable10Min";

/** What a condition compares with: nothing, a number, one of a few, a record, or words. */
type Needs = "nothing" | "age" | "gender" | "billingType" | "code" | "carrier" | "words";
const onlyRx = "It works only with the trigger RxCreate.";
export const conditionFields: Readonly<
  Record<Field, { text: string; needs: Needs; about?: string; trigger?: Trigger }>
> = {
  NeedsSheet: { text: "Needs Sheet", needs: "words", about: "The exact name of the sheet." },
  Problem: { text: "Problem", needs: "words" },
  Medication: { text: "Medication", needs: "words" },
  Allergy: { text: "Allergy", needs: "words" },
  Age: { text: "Age", needs: "age" },
  Gender: { text: "Gender", needs: "gender" },
  Labresult: { text: "Lab Result", needs: "words" },
  InsuranceNotEffective: {
    text: "Insurance Not Effective",
    needs: "nothing",
    about: "The day isn't within the dates of the patient's primary insurance.",
  },
  BillingType: { text: "Billing Type", needs: "billingType" },
  IsProcRequired: { text: "Is Proc Required", needs: "nothing", about: onlyRx },
  IsControlled: { text: "Is Controlled", needs: "nothing", about: onlyRx },
  IsPatientInstructionPresent: { text: "Is Patient Instruction Present", needs: "nothing", about: onlyRx },
  PlanNum: { text: "Insurance Plan ID", needs: "words" },
  ClaimContainsProcCode: {
    text: "Claim Contains Procedure Code",
    needs: "code",
    about: "It works only with the triggers ClaimCreate and ClaimOpen.",
  },
  PatientProcedureClinicMismatch: {
    text: "Procedure Clinic Differs From Patient Clinic",
    needs: "nothing",
    about: "A completed procedure's clinic isn't the patient's. Never true when clinics are turned off.",
    trigger: "ProcedureComplete",
  },
  CarriersMatch: {
    text: "Carriers Match",
    needs: "carrier",
    about: "One of the patient's plans is with this carrier. Of several such conditions one is enough.",
    trigger: "DoNotBillInsuranceCheck",
  },
};
/** Those that the trigger can have, and the one that is there already. */
export const fieldsFor = (trigger: Trigger, now?: Field): readonly Field[] =>
  (Object.keys(conditionFields) as Field[]).filter((one) => {
    const needed = conditionFields[one].trigger;
    return one === now || !needed || needed === trigger;
  });

export const comparisons: readonly { value: Comparison; text: string }[] = [
  { value: "Equals", text: "Equals" },
  { value: "GreaterThan", text: "GreaterThan" },
  { value: "LessThan", text: "LessThan" },
  { value: "Contains", text: "Contains" },
];
const compares = (field: Field): boolean => !["nothing", "code", "carrier"].includes(conditionFields[field].needs);
export const comparisonsFor = (field: Field): typeof comparisons =>
  compares(field)
    ? comparisons.filter(({ value }) => field === "Age" || (value !== "GreaterThan" && value !== "LessThan"))
    : [];

export interface Condition {
  /** Nothing for a new one. */
  key: number | null;
  CompareField: Field;
  Comparison: Comparison;
  CompareString: string;
}
/** Another field begins anew: what was typed for the old one means nothing there. */
export const conditionWith = (key: number | null, CompareField: Field): Condition => ({
  key,
  CompareField,
  Comparison: compares(CompareField) ? "Equals" : "None",
  CompareString: "",
});

export function conditionFault(one: Condition, codes: readonly Code[]): string | null {
  const { text, needs } = conditionFields[one.CompareField];
  const typed = one.CompareString.trim();
  const wrong = (fault: string) => `${text}: ${fault}`;
  if (needs === "nothing") return null;
  if (needs === "carrier") return Number(typed) > 0 ? null : wrong("Please pick a carrier first.");
  if (needs === "code") {
    if (!typed) return wrong("Please enter a valid procedure code first.");
    return codeOf(codes, typed) ? null : wrong("Procedure code is not valid.");
  }
  if (!typed) return wrong("Text not allowed to be blank.");
  if (needs === "age")
    return /^\d{1,3}$/.test(typed) ? null : wrong("Comparison does not make sense with chosen field.");
  if (one.Comparison === "GreaterThan" || one.Comparison === "LessThan")
    return wrong("Comparison does not make sense with chosen field.");
  if (needs === "gender" && !/^[mf]$/i.test(typed)) return wrong("Allowed gender values are M or F.");
  return null;
}

export interface Draft {
  Description: string;
  Autotrigger: Trigger;
  ProcCodes: string;
  AutoAction: Action;
  SheetDefNum: number | null;
  CommType: number | null;
  MessageContent: string;
  AppointmentTypeNum: number | null;
  PatStatus: Schemas["PatientStatus"];
  conditions: readonly Condition[];
}

export function automationFault(draft: Draft, codes: readonly Code[]): string | null {
  const { Autotrigger, AutoAction } = draft;
  if (!draft.Description.trim()) return "Description not allowed to be blank.";
  if (!actionsFor(Autotrigger).includes(AutoAction)) return "Action not allowed to be blank.";
  for (const { CompareField } of draft.conditions) {
    const { text, trigger } = conditionFields[CompareField];
    if (trigger && trigger !== Autotrigger)
      return `The condition "${text}" only works with the ${trigger} trigger. Change the trigger or delete the condition.`;
  }
  if (hasCodes(Autotrigger)) {
    const given = codesIn(draft.ProcCodes);
    if (given.length === 0) return "Please enter valid procedure code(s) first.";
    const wrong = given.filter((one) => !codeOf(codes, one));
    if (wrong.length > 0) return `The following procedure code(s) are not valid: ${wrong.join(", ")}`;
  }
  if (AutoAction === "CreateCommlog" && !draft.CommType) return "A commlog type must be selected.";
  if (AutoAction.startsWith("PopUp") && !draft.MessageContent.trim()) return "The message cannot be blank.";
  if (sheetOf[AutoAction] && !draft.SheetDefNum) return "A sheet definition must be selected.";
  for (const one of draft.conditions) {
    const fault = conditionFault(one, codes);
    if (fault) return fault;
  }
  return null;
}
