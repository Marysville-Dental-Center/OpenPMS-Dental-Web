// SPDX-License-Identifier: AGPL-3.0-or-later
// What the program has for each kind of sheet, as lists of the page's own. Only until the API says it (`getSheetKind`): then this file goes. A list here
// gets old when the program adds a kind or a layout.
import type { Def } from "./editor/draft";
import type { Kind } from "./sheets";

/** What every practice has with the program, by the names that they have there. Its texts for a dashboard are set up elsewhere. */
export const builtIn: readonly { kind: Kind; name: string }[] = (
  [
    ["ChartModule", "Chart Standard Layout"],
    ["Check", "Check"],
    ["Consent", "Extraction Consent"],
    ["DepositSlip", "Deposit Slip"],
    ["ERA", "ERA"],
    ["ERAGridHeader", "ERA Grid Header"],
    ["ExamSheet", "Exam"],
    ["LabelAppointment", "Label Appointment"],
    ["LabelCarrier", "Label Carrier"],
    ["LabelPatient", "Label Patient LF Address"],
    ["LabelPatient", "Label Patient LF Chart Number"],
    ["LabelPatient", "Label Patient LF PatNum"],
    ["LabelPatient", "Label Patient Mail"],
    ["LabelPatient", "Label Patient Radiograph"],
    ["LabelReferral", "Label Referral"],
    ["LabSlip", "Lab Slip"],
    ["MedicalHistory", "Medical History"],
    ["PatientForm", "Dental Patient Screening Form"],
    ["PatientForm", "Financial Agreement"],
    ["PatientForm", "HIPAA"],
    ["PatientForm", "Registration Form"],
    ["PatientLetter", "Patient Letter"],
    ["PatientLetter", "Patient Letter Tx Finder"],
    ["PaymentPlan", "Payment Plan"],
    ["ReferralLetter", "Referral Letter"],
    ["ReferralSlip", "Referral Slip"],
    ["RoutingSlip", "Routing Slip"],
    ["Rx", "Rx"],
    ["RxInstruction", "Rx Instructions for a Patient"],
    ["RxMulti", "Rx Multi"],
    ["Screening", "Screening"],
    ["Statement", "Statement"],
    ["TreatmentPlan", "Treatment Plan"],
  ] as const
).map(([kind, name]) => ({ kind, name }));

/** One makes layouts of these. A laboratory's results come with the program only, and the Chart's arranges a window of the Windows app. */
export const kindsToMake: readonly Kind[] = [
  "Check",
  "Consent",
  "DepositSlip",
  "ERA",
  "ERAGridHeader",
  "ExamSheet",
  "LabelAppointment",
  "LabelCarrier",
  "LabelPatient",
  "LabelReferral",
  "LabSlip",
  "MedicalHistory",
  "PatientForm",
  "PatientLetter",
  "PaymentPlan",
  "ReferralLetter",
  "ReferralSlip",
  "RoutingSlip",
  "Rx",
  "RxInstruction",
  "RxMulti",
  "Screening",
  "Statement",
  "TreatmentPlan",
];

const onPhones: readonly (Kind | undefined)[] = ["PatientForm", "MedicalHistory", "Consent", "ExamSheet"];
export const mayBeOnPhones = ({ SheetType }: Def): boolean => onPhones.includes(SheetType);

const kept: readonly (Kind | undefined)[] = [
  "ReferralSlip",
  "Rx",
  "Consent",
  "PatientLetter",
  "ReferralLetter",
  "PatientForm",
  "MedicalHistory",
  "LabSlip",
  "ExamSheet",
  "Screening",
  "PaymentPlan",
];
/** A sheet of this kind can be saved to Images by itself. */
export const maySaveToImages = ({ SheetType }: Def): boolean => kept.includes(SheetType);

/** Lists of public health, which a practice can hide as a feature. */
export const ofPublicHealth: readonly string[] = ["Gender Identity", "Sexual Orientation"];
