// SPDX-License-Identifier: AGPL-3.0-or-later
// The lines of the audit trail in words, and the filters as they stand in the address (FormAudit, AuditTrailGrid, GroupPermissions.HasAuditTrail).
import type { Operations, Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { permissions } from "../../../app/permissions.data";
import { type Permission, permissionName } from "../../../app/rights";
import { addDays, type Day } from "../../../ui/dates";

export type Line = Schemas["AuditTrailLine"];
export type Query = NonNullable<Operations["getAuditTrail"]["Query"]>;
export type Kind = Operations["getRecordAuditTrail"]["Query"]["Kind"];

// ---- Words --------------------------------------------------------------------------------------------------------------------------

/** That somebody opened one of these is entered under the right to open it. */
const views: readonly string[] = ["ChartModule", "FamilyModule", "AccountModule", "ImagingModule", "TPModule"];

export const permissionText = (PermType: string): string =>
  `${permissionName(PermType)}${views.includes(PermType) ? " Viewed" : ""}`;

/** Nothing is ever entered under these, so nobody has to choose among them. One that is new is offered, as in the Windows app. */
const never: ReadonlySet<string> = new Set<Permission>([
  "AppointmentsModule",
  "ManageModule",
  "TimecardsEditAll",
  "AnesthesiaIntakeMeds",
  "AnesthesiaControlMeds",
  "EquipmentDelete",
  "ProcEditShowFee",
  "AdjustmentEditZero",
  "EhrEmergencyAccess",
  "EcwAppointmentRevise",
  "ProcedureNoteFull",
  "ProcedureNoteUser",
  "GraphicalReports",
  "EquipmentSetup",
  "WikiListSetup",
  "Copy",
  "PatFamilyHealthEdit",
  "PatientPortal",
  "AdminDentalStudents",
  "AdminDentalInstructors",
  "OrthoChartEditUser",
  "AdminDentalEvaluations",
  "UserQueryAdmin",
  "ProviderFeeEdit",
  "ClaimHistoryEdit",
  "PreAuthSentEdit",
  "InsPlanVerifyList",
  "ProviderAlphabetize",
  "ClaimProcReceivedEdit",
  "ReportProdIncAllProviders",
  "ReportDailyAllProviders",
  "SheetDelete",
  "UpdateCustomTracking",
  "InsPlanOrthoEdit",
  "PopupEdit",
  "InsPlanPickListExisting",
  "GroupNoteEditSigned",
  "WikiAdmin",
  "ClaimView",
  "TreatPlanSign",
  "UnrestrictedSearch",
  "ArchivedPatientEdit",
  "InsuranceVerification",
  "NewClaimsProcNotBilled",
  "WebFormAccess",
  "Zoom",
  "CertificationEmployee",
  "CertificationSetup",
  "MedicationDefEdit",
  "AllergyDefEdit",
  "TextMessageSend",
  "TextMessageView",
  "AdjustmentTypeDeny",
  "SetupWizard",
  "ApiAccountEdit",
  "SupplierEdit",
  "AppointmentResize",
  "ViewAppointmentAuditTrail",
  "ArchivedPatientSelect",
  "ChildDaycareEdit",
  "PerioEditCopy",
  "EFormDelete",
]);

const choices = Object.keys(permissions)
  .filter((one) => !never.has(one))
  .map((value) => ({ value, text: permissionText(value) }));
/** Two have the same words in the security window: these are told apart by their names. */
export const permissionChoices: readonly { value: string; text: string }[] = choices
  .map(({ value, text }) => ({
    value,
    text: choices.some((one) => one.text === text && one.value !== value) ? `${text} (${value})` : text,
  }))
  .sort((one, other) => one.text.localeCompare(other.text, "en"));

/** Those that the Windows app names otherwise than the API. */
const sourceNames: Readonly<Record<string, string>> = {
  ODMobile: "Mobile App",
  Era835Import: "ERA 835 Import",
  ToldByClient: "Told by a workstation",
};
export const sourceText = (LogSource: string): string => sourceNames[LogSource] ?? LogSource;

const sources = [
  "WebSched",
  "InsPlanImport834",
  "HL7",
  "DBM",
  "FHIR",
  "PatientPortal",
  "WebSchedNewPatAppt",
  "AutoConfirmations",
  "Diagnostic",
  "MobileWeb",
  "CanadaEobAutoImport",
  "WebSchedASAP",
  "OpenDentalService",
  "BroadcastMonitor",
  "AutoLogOff",
  "ODMobile",
  "CareCredit",
  "WebSchedExistingPatient",
  "eRx",
  "SignupPortal",
  "EmployerImport834",
  "API",
  "ClaimReceiveAutomatic",
  "PaymentPortal",
  "Era835Import",
  "ODTouch",
  "eClipboard",
  "ToldByClient",
];
export const sourceChoices: readonly { value: string; text: string }[] = [
  { value: "None", text: "None" },
  ...sources
    .map((value) => ({ value, text: sourceText(value) }))
    .sort((one, other) => one.text.localeCompare(other.text, "en")),
];

/** Empty where nobody did it: the server by itself, a patient. One who is no longer there has a number. */
export const userText = ({ UserNum, UserName }: Line): string => UserName ?? (UserNum ? `Unknown (${UserNum})` : "");

export const patientText = ({ PatNum, PatientName }: Line): string =>
  PatNum ? [PatientName, `#${PatNum}`].filter(Boolean).join(" ") : "";

const most = 200;
/** Of a query only its beginning stands in the list; the entry has all of it. */
export const textInList = ({ PermType, LogText }: Line): string =>
  PermType === "UserQuery" && LogText.length > most ? `${LogText.slice(0, most - 3)}...` : LogText;

// ---- One record -------------------------------------------------------------------------------------------------------------------------

/** A record whose lines can be read by themselves. */
export type Recorded =
  | { Kind: "Appointment" | "Prescription" | "ChartLetter"; PatNum: number; Key: number }
  | { Kind: "Document" | "ProcedureCode"; Key: number }
  | { Kind: "EhrMeasureEvent" };

export const ofRecord: Readonly<
  Record<Recorded["Kind"], { title: string; thing: string; rights: readonly Permission[]; before: string }>
> = {
  Appointment: {
    title: "Audit Trail for Appointment",
    thing: "appointment",
    rights: ["ViewAppointmentAuditTrail"],
    before:
      "Changes made to this appointment before the update to 12.3 will not be reflected here, but can be found in the regular audit trail.",
  },
  Prescription: {
    title: "Audit Trail for Rx",
    thing: "Rx",
    rights: ["ChartModule"],
    before: "Changes made to this Rx before the update to 14.2 were not tracked in the audit trail.",
  },
  ChartLetter: {
    title: "Audit Trail for Chart Letter",
    thing: "chart letter",
    rights: ["ChartModule"],
    before:
      "Edits and deletes before 15.1 and creates and exports before 21.1 for this document will not be reflected here.",
  },
  Document: {
    title: "Audit Trail for Document",
    thing: "document",
    rights: ["ImagingModule", "ChartModule"],
    before:
      "Edits and deletes before 15.1 and creates and exports before 21.1 for this document will not be reflected here.",
  },
  ProcedureCode: {
    title: "All changes of this code's fees",
    thing: "procedure code",
    rights: ["ProcCodeEdit"],
    before: "Changes made to this procedure fee before the update to 13.2 were not tracked in the audit trail.",
  },
  EhrMeasureEvent: {
    title: "EHR Measure Event Edits",
    thing: "measure event",
    rights: ["EhrMeasureEventEdit"],
    before: "Changes made to this measure event before the update to 15.2 will not be reflected here.",
  },
};

const ofAppointment = [
  "AppointmentCreate",
  "AppointmentEdit",
  "AppointmentMove",
  "AppointmentCompleteEdit",
  "ApptConfirmStatusEdit",
];

/** The record that a line is about, where its own lines can be read by themselves and the line's number surely is that record's. */
export function recordOf({ PermType, PatNum, FKey }: Line): Recorded | null {
  if (!FKey) return null;
  if (PatNum && ofAppointment.includes(PermType)) return { Kind: "Appointment", PatNum, Key: FKey };
  if (PatNum && (PermType === "RxCreate" || PermType === "RxEdit")) return { Kind: "Prescription", PatNum, Key: FKey };
  return PermType === "ProcFeeEdit" ? { Kind: "ProcedureCode", Key: FKey } : null;
}

// ---- Filters -----------------------------------------------------------------------------------------------------------------------------

/** The window begins with so many days. */
const daysBefore = 10;
export const mostRows = 99_999;

export interface Filter {
  from: Day;
  to: Day;
  editedFrom: Day | null;
  editedTo: Day | null;
  PermType: string | null;
  /** 0: the lines without one. */
  UserNum: number | null;
  PatNum: number | null;
  LogSource: string | null;
  rows: number;
}

/** A day that doesn't exist, such as February 30, would be read as another one. */
const dayIn = (text: string | undefined): Day | null => {
  const day = /^\d{4}-\d\d-\d\d$/.test(text ?? "") ? new Date(`${text}T00:00:00Z`) : null;
  return day && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text ? text : null;
};
const numberIn = (text: string | undefined): number | null => (text && /^\d{1,15}$/.test(text) ? Number(text) : null);
const wordIn = (text: string | undefined, choices: readonly { value: string }[]): string | null =>
  choices.some(({ value }) => value === text) ? (text as string) : null;

/** What the address says; where it says nothing, or nothing that holds, it is as the window begins. */
export function filterIn(address: InAddress, today: Day, usualRows: number): Filter {
  const rows = numberIn(address.rows);
  return {
    from: dayIn(address.from) ?? addDays(today, -daysBefore),
    to: dayIn(address.to) ?? today,
    editedFrom: dayIn(address.editedFrom),
    editedTo: dayIn(address.editedTo),
    PermType: wordIn(address.permission, permissionChoices),
    UserNum: numberIn(address.user),
    PatNum: numberIn(address.patient) || null,
    LogSource: wordIn(address.source, sourceChoices),
    rows: rows && rows <= mostRows ? rows : usualRows,
  };
}

/** What is wrong with what was chosen, in words for the field To Date. */
export const filterFault = ({ from, to }: Filter): string | null =>
  from > to ? "This is before the From Date." : null;

export const queryOf = ({ from, to, editedFrom, editedTo, PermType, UserNum, PatNum, LogSource }: Filter): Query => ({
  DateFrom: from,
  DateTo: to,
  ...(editedFrom && { DatePreviousFrom: editedFrom }),
  ...(editedTo && { DatePreviousTo: editedTo }),
  ...(PatNum && { PatNum }),
  ...(PermType && { PermType }),
  ...(UserNum !== null && { UserNum }),
  ...(LogSource && { LogSource }),
});
