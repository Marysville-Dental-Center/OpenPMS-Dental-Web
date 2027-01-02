// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/api_types.py from operations.txt and the API's specification. Not changed by hand.

/** What the API's specification calls its schemas. */
export interface Schemas {
  AbnormalFlag: "None" | "_gt" | "_lt" | "A" | "AA" | "H" | "HH" | "I" | "L" | "LL" | "NEG" | "POS" | "R" | "S";
  Account: { AccountNum?: number; Description?: string; AcctType?: Schemas["AccountType"]; BankNumber?: string; Inactive?: boolean; AccountColor?: number; IsRetainedEarnings?: boolean };
  AccountCharge: { Type: "Procedure" | "Adjustment" | "PayPlanCharge" | "PaySplit"; ProcNum?: number; AdjNum?: number; PayPlanNum?: number; PayPlanChargeNum?: number; SplitNum?: number; PayNum?: number; PayPlanDebitType?: Schemas["PayPlanDebitTypes"]; UnearnedType?: number; Guarantor?: number; IsPlanned?: boolean; Date: string | null; PatNum: number; ProvNum: number | null; ClinicNum: number | null; AmountOriginal: number; AmountAvailable: number; LeftAttached: number; Left: number | null; Splits: Array<Schemas["AccountChargeSplit"]>; OnPlans: Array<{ PayPlanNum: number; Principal: number; IsDynamic?: boolean }>; Procedure?: { ProcStatus: Schemas["ProcStatOfRow"]; CodeNum: number; ToothNum: string; Surf: string; Descript: string; Fee: number; Tax: number; WriteOff: number; WriteOffEst: number; InsPaid: number; InsEst: number; Adjusted: number; PatientPaid: number; IsOrthoLinked: boolean }; AdjType?: number; PlanPart?: "Principal" | "Interest"; IsDynamic?: boolean; IsOffset?: boolean };
  AccountChargeSplit: { SplitNum: number; PayNum: number; DatePay: string | null; ProvNum: number | null; Amount: number };
  AccountCharges: { PatNum: number; Scope: "Patient" | "Family" | "SuperFamily"; IsTransfer: boolean; Charges: Array<Schemas["AccountCharge"]>; SettledLeftOut: number; Credits: Array<Schemas["AccountCredit"]>; ClaimPaysAsTotal: Array<{ ClaimProcNum: number; ClaimNum: number; Date: string | null; PatNum: number; ProvNum: number | null; ClinicNum: number | null; Amount: number }>; Unearned: Array<{ UnearnedType: number; IsHidden: boolean; Amount: number }>; Problems: Array<{ Code: string; Detail: string; References: Array<Schemas["RecordReference"]> }>; CanTransfer: boolean | null; Invoices?: Array<{ StatementNum: number; PatNum: number; DateSent: string | null; Total: number; ProcNums: Array<number>; AdjNums: Array<number>; PayPlanChargeNums: Array<number> }>; CanTransferFifo: boolean | null; Patients: Array<Schemas["AccountPerson"]>; Covers: Schemas["Covers"] };
  AccountChoice: (Schemas["Account"]) & ({ ETag: string; Balance: number | null });
  AccountChoices: { Items: Array<Schemas["AccountChoice"]> };
  AccountCommRow: { Type: "Commlog" | "Email" | "Questionnaire" | "Sheet"; Number: number; PatNum: number; DateTime: string | null; Note?: string; CommType?: number; CommSource?: Schemas["CommItemSource"]; Mode_?: Schemas["CommItemMode"]; IsUnsent?: boolean; HideIn?: Array<Schemas["HideInFlags"]> };
  AccountCreate: { Description: string; AcctType: Schemas["AccountType"]; BankNumber?: string; Inactive?: boolean; AccountColor?: number; IsRetainedEarnings?: boolean };
  AccountCredit: { Type: "PaySplit" | "ClaimPayAsTotal"; SplitNum?: number; PayNum?: number; ClaimProcNum?: number; ClaimNum?: number; ProcNum?: number; AdjNum?: number; PayPlanNum?: number; PayPlanChargeNum?: number; PayPlanDebitType?: Schemas["PayPlanDebitTypes"]; UnearnedType?: number; Date: string | null; PatNum: number; ProvNum: number | null; ClinicNum: number | null; Amount: number; LeftAttached: number; Left: number };
  AccountEntry: { Type: Schemas["AccountEntryType"]; PatNum: number; Date: string | null; ProvNum?: number; ClinicNum?: number; Charge?: number; Credit?: number; Balance: number; ProcNums?: Array<number>; AdjNums?: Array<number>; Procedure?: { ProcNum: number; CodeNum: number; ToothNum?: string; ToothRange?: string; Surf?: string; IsLingualClassV?: boolean; ProcNumLab?: number; IsMedical?: boolean; NoBillIns?: boolean; IsUnsent?: boolean; IsInProcess?: boolean; IsSigned?: boolean; StatementNum?: number; BillingNote?: string; Breakdown?: { PatPaid: number; Adjustments: number; InsPaid: number; WriteOff: number; InsEst: number; PatPortion: number; IsCapitation: boolean } }; Adjustment?: { AdjNum: number; AdjType: number; AdjNote?: string; PatPaid?: number; StatementNum?: number; IsSalesTax?: boolean }; Payment?: { PayNum: number; PatNum: number; PayAmt: number; PayType?: number; CheckNum?: string; PayNote?: string; UnearnedType?: number; PayPlanNum?: number; IsToOtherFamily?: boolean }; Claim?: { ClaimNum: number; ClaimType: string; ClaimStatus: string; CarrierNum?: number; ClaimIdentifier?: string; DateSent?: string; DateReceived?: string; ClaimFee: number; InsPayEst?: number; InsPayAmt?: number; WriteOff?: number; DedApplied?: number; PatPortion?: number; LabFees?: number; ReasonUnderPaid?: string; Delivery?: { DeliveryNum: number; State: string; ConfirmationNumber?: string; MayBeWithPayer?: boolean; IsLookedFor?: boolean; IsRetried?: boolean } }; InsPayment?: { ClaimNum: number; ProcDate?: string; InsPayAmt?: number; WriteOff?: number; PayPlanNum?: number; PayPlanInsPayAmt?: number; Overpaid?: number; IsNotFinalized?: boolean; IsTransfer?: boolean }; PayPlan?: { PayPlanNum: number; PayPlanChargeNum?: number; PatNum?: number; CarrierNum?: number; Principal?: number; Interest?: number; Note?: string; StatementNum?: number }; Statement?: { StatementNum: number; IsInvoice?: boolean; IsSent?: boolean; Mode_: Schemas["StatementMode"]; Note?: string; NoteBold?: string; SuperFamily?: number; DocNum?: number } };
  AccountEntryType: "Procedure" | "Adjustment" | "Payment" | "Claim" | "InsPayment" | "PayPlan" | "PayPlanCharge" | "PayPlanCredit" | "Statement";
  AccountModule: { PatNum: number; IsFamily: boolean; Family?: Schemas["PatientFamily"]; MemberFacts?: Array<Schemas["PatientMemberFacts"]>; OtherPatients?: Array<Schemas["PatientNames"]>; PatientNote?: Schemas["PatientNote"]; Aging?: Schemas["AccountModuleAging"]; InsEstimates?: Array<{ ClaimProcNum: number; ClaimNum: number | null; PatNum: number; ProcNum: number | null; CodeNum: number | null; DateService: string | null; InsPayEst: number; WriteOff: number; IsClaimSent: boolean }>; Unearned?: Array<{ PatNum: number; UnearnedType: number; SplitAmt: number }>; Balances?: Array<{ PatNum: number; Balance: number }>; BalanceForward?: number | null; Entries?: Array<Schemas["AccountEntry"]>; EntriesNext?: string | null; ProblemProcs?: Array<{ ClaimNum: number; ProcNum: number; ProcDate: string | null; CodeNum: number; ToothNum: string; Surf: string; ProcStatus: Schemas["ProcStatOfRow"] }>; PayPlans?: Array<Schemas["AccountPayPlan"]>; RepeatCharges?: Array<Schemas["RepeatCharge"]>; CommLog?: Array<Schemas["AccountCommRow"]>; CommLogNext?: string | null; IsCommLogCut?: boolean; Insurance?: Array<Schemas["FamilyModuleInsurance"]>; HasInvalidPatPlans?: boolean; InvalidPatPlans?: Array<Schemas["PatPlanInvalid"]>; BenefitsLeft?: Array<Schemas["PatPlanBenefitsLeft"]>; DiscountPlanSub?: Schemas["DiscountPlanSub"] | null; DiscountPlan?: Schemas["DiscountPlan"] | null; DiscountPlanUsed?: number | null; HiddenSplits?: Array<{ SplitNum: number; PayNum: number; PatNum: number; DatePay: string | null; SplitAmt: number; UnearnedType: number; ProvNum: number | null; ClinicNum: number | null; ProcNum: number | null; CodeNum: number | null; PayPlanNum: number | null; PayType: number | null }>; Ortho?: { DateFirstProc: string | null; MonthsTotal: number; MonthsInTreatment: number | null; LastClaims: Array<{ PatPlanNum: number; DateLastClaim: string | null }>; OrthoCases: Array<(Schemas["OrthoCase"]) & ({ ProcNums: Array<number>; Procedures: Array<{ ProcNum: number; ProcLinkType: Schemas["OrthoProcType"]; ProcDate: string | null; ProcStatus: Schemas["ProcStatOfRow"]; AptNum: number | null }> })> }; SuperFamilyMembers?: Array<{ PatNum: number; Guarantor: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"]; HasSuperBilling: boolean; IsMerged: boolean; BalTotal?: number; InsEst?: number; PatFields?: Array<{ FieldName: string; FieldValue: string }> }>; PatFields?: Array<Schemas["PatField"]>; ServiceDateView?: Schemas["AccountModuleServiceDateView"]; PopUps?: Array<Schemas["Popup"]>; ETags: Array<{ Resource: "patients" | "patientnotes" | "patfields"; Key: number; ETag: string }>; Covers: Schemas["Covers"] };
  AccountModuleAging: { PatNum: number; Guarantor: number; DateAsOf: string; Bal0To30: number; Bal31To60: number; Bal61To90: number; BalOver90: number; BalTotal: number; InsEst: number; InsWriteOffEst: number; EstBal: number; PatEstBal: number; Unearned: number; PayPlanDue?: number };
  AccountModuleAgingRun: { JobNum?: number | null; RunNum?: number | null; State: "None" | "Queued" | "Running" | "Succeeded" | "PartlySucceeded" | "Failed" | "Cancelled"; DateTimeStart?: string | null; DateTimeEnd?: string | null; FamiliesTotal: number; FamiliesDone: number; AlreadyToday: boolean; DateLastAging?: string | null; Waiting?: string | null };
  AccountModuleAgingUpdate: { Guarantors: Array<number>; Failed: Array<number> };
  AccountModuleEntryType: "Procedure" | "PaySplit" | "Adjustment" | "InsPayment" | "WriteOff" | "PayPlanCharge" | "PayPlanCredit" | "Statement";
  AccountModulePart: "CommLog" | "Insurance" | "HiddenSplits" | "Ortho" | "SuperFamily" | "PatFields" | "Breakdown" | "Signatures" | "ServiceDateView" | "PopUps";
  AccountModuleServiceDateView: { Items: Array<{ RowType: "Procedure" | "Attached" | "Unattached" | "DayTotal" | "OverallTotal" | "BalanceForward"; Type?: Schemas["AccountModuleEntryType"]; PrimaryKey?: number | null; PatNum?: number | null; ServiceDate?: string | null; TransDate?: string | null; Description?: string; Charge?: number | null; Credit?: number | null; ProvNum?: number | null; ClinicNum?: number | null; ProcNum?: number | null; ParentNum?: number | null; PayPlanNum?: number | null; CodeNum?: number | null; ToothNum?: string | null; ToothRange?: string | null; Surf?: string | null; IsLingualClassV?: boolean; InsBal?: number | null; AcctBal?: number | null }> };
  AccountPayPlan: { Type: "Patient" | "Dynamic" | "Insurance" | "Installment"; PayPlanNum?: number; InstallmentPlanNum?: number; PatNum: number; Guarantor?: number; CarrierNum?: number; PlanCategory?: number; Date: string | null; IsClosed: boolean; Principal?: number; TotalCost?: number; Paid?: number; PrincipalPaid?: number; Balance?: number; Due?: number; AccumulatedDue?: number; IsOvercharged?: boolean };
  AccountPerson: (Schemas["PatientNames"]) & ({ Guarantor: number; PriProv: number | null; ClinicNum: number | null; PatStatus: Schemas["PatientStatus"]; IsInFamily: boolean; IsInSuperFamily: boolean; IsMerged: boolean });
  AccountRegister: { Account: Schemas["Account"]; Items: Array<Schemas["AccountRegisterRow"]>; Count: number; Offset: number; Next: Schemas["NextLink"] };
  AccountRegisterRow: { Kind: "Starting" | "Entry" | "Auto"; DateDisplayed: string | null; DebitAmt: number; CreditAmt: number; Balance: number; Entry: Schemas["JournalEntry"] | null };
  AccountType: "Asset" | "Liability" | "Equity" | "Income" | "Expense";
  AccountUpdate: { Description?: string; AcctType?: Schemas["AccountType"]; BankNumber?: string; Inactive?: boolean; AccountColor?: number; IsRetainedEarnings?: boolean };
  AccountingMaintenanceCheckName: "DatesNoZeros" | "JournalEntryInvalidAccountNum" | "JournalEntryInvalidTransactionNum" | "TransactionsNotBalanced";
  AccountingMaintenanceCheckResult: { Check: Schemas["AccountingMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  AccountingSetup: { DepositAccountNums: Array<number>; IncomeAccountNum: number | null; PayTypes: Array<{ PayType: number; AccountNums: Array<number> }>; CashIncomeAccountNum: number | null };
  ActionType: "None" | "MarkAsRead" | "OpenForm" | "Delete" | "ShowItemValue";
  AdjustedProcedure: { ProcNum: number; ProcDate: string | null; ProcStatus: Schemas["ProcStatOfRow"]; ProvNum: number | null; ClinicNum: number | null; CodeNum: number; ToothNum: string; Surf: string; Fee: number; WriteOff: number; InsPaid: number; InsEst: number; Adjusted: number; PatientPaid: number; PatientPortion: number };
  Adjustment: { AdjNum?: number; AdjDate?: string | null; AdjAmt?: number; PatNum?: number | null; AdjType?: number | null; ProvNum?: number | null; AdjNote?: string; ProcDate?: string | null; ProcNum?: number | null; DateEntry?: string | null; ClinicNum?: number | null; StatementNum?: number | null; SecUserNumEntry?: number | null; SecDateTEdit?: string | null; TaxTransID?: number };
  AdjustmentCreate: { AdjDate: string | null; AdjAmt: number; PatNum: number | null; AdjType: number | null; ProvNum?: number | null; AdjNote?: string; ProcDate?: string | null; ProcNum?: number | null; ClinicNum?: number | null; StatementNum?: number | null; TaxTransID?: number };
  AdjustmentEditWindow: { PatNum: number; Adjustment: Schemas["Adjustment"] | null; RowETag: string | null; Procedure: Schemas["AdjustedProcedure"] | null; Splits: Array<Schemas["AccountChargeSplit"]>; PayPlanNums: Array<number>; IsGuarantorInCollections: boolean; Patients: Array<Schemas["AccountPerson"]>; Covers: Schemas["Covers"] };
  AdjustmentList: { Items: Array<Schemas["Adjustment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AdjustmentToCreate: (Schemas["AdjustmentCreate"]) & ({ PercentOfFee?: number | null; IsFromCollections?: boolean; Answers?: Record<string, "Yes" | "No"> });
  AdjustmentToUpdate: (Schemas["AdjustmentUpdate"]) & ({ PercentOfFee?: number | null; Answers?: Record<string, "Yes" | "No"> });
  AdjustmentUpdate: { AdjDate?: string | null; AdjAmt?: number; PatNum?: number | null; AdjType?: number | null; ProvNum?: number | null; AdjNote?: string; ProcDate?: string | null; ProcNum?: number | null; ClinicNum?: number | null; StatementNum?: number | null; TaxTransID?: number };
  AdjustmentsMade: { Items: Array<Schemas["Adjustment"]>; Skipped: Array<{ ProcNum: number; Reason: "AlreadyTaxed" | "IsSalesTax" }> };
  AlertCategory: { AlertCategoryNum?: number; IsHQCategory?: boolean; InternalName?: string; Description?: string };
  AlertItem: { AlertItemNum?: number; ClinicNum?: number | null; Description?: string; Type?: Schemas["AlertType"]; Severity?: Schemas["SeverityType"]; Actions?: Array<Schemas["ActionType"]>; FormToOpen?: Schemas["FormType"]; FKey?: number | null; ItemValue?: string; UserNum?: number | null; SecDateTEntry?: string | null };
  AlertItemNumList: { AlertItemNums: Array<number> };
  AlertSub: { AlertSubNum?: number; UserNum?: number | null; ClinicNum?: number | null; Type?: Schemas["AlertType"]; AlertCategoryNum?: number | null };
  AlertSubList: { Items: Array<Schemas["AlertSub"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AlertType: "Generic" | "OnlinePaymentsPending" | "VoiceMailMonitor" | "RadiologyProcedures" | "CallbackRequested" | "WebSchedNewPat" | "WebSchedNewPatApptCreated" | "NumberBarredFromTexting" | "MaxConnectionsMonitor" | "WebSchedASAPApptCreated" | "AsteriskServerMonitor" | "MultipleEConnectors" | "EConnectorDown" | "EConnectorError" | "DoseSpotProviderRegistered" | "DoseSpotClinicRegistered" | "WebSchedRecallApptCreated" | "ClinicsChanged" | "ClinicsChangedInternal" | "MultipleOpenDentalServices" | "OpenDentalServiceDown" | "WebMailReceived" | "EconnectorEmailTooManySendFails" | "SupplementalBackups" | "EConnectorMySqlTime" | "CareCreditBatchError" | "PatientArrival" | "EmailSecure" | "WebSchedExistingPatApptCreated" | "CloudAlertWithinLimit" | "WebFormsReady" | "PushHubDown" | "Update" | "ReplicationMonitor" | "WebSchedRecallsNotSending" | "TenDlc" | "AddToCalendar" | "EConnectorRedistributableMissing" | "SMSThread" | "SignatureCleared" | "Pearl" | "BetterDiagnostics" | "MessageToPayTag" | "MassEmailUpload" | "MassEmailReceipt" | "HQNotification" | "TreatmentPlanImagesFolderInaccesible" | "PaymentPlanImagesFolderInaccesible" | "CannotCreateOrAccessPatientFolder" | "DefaultEmailNotSet" | "PaySuite" | "EServiceListenerError" | "MariaDbFullBackupError" | "MariaDbIncrementalBackupError" | "EConnectorCritical" | "MaintenanceDueSoon" | "MaintenanceOverdue" | "InventoryLowStock" | "InventoryExpiring" | "PredeterminationNotSent";
  Allergy: { AllergyNum?: number; AllergyDefNum?: number | null; PatNum?: number | null; Reaction?: string; StatusIsActive?: boolean; DateTStamp?: string | null; DateAdverseReaction?: string | null; SnomedReaction?: string };
  AllergyCreate: { AllergyDefNum: number | null; PatNum: number | null; Reaction?: string; StatusIsActive?: boolean; DateAdverseReaction?: string | null; SnomedReaction?: string };
  AllergyDef: { AllergyDefNum?: number; Description?: string; IsHidden?: boolean; DateTStamp?: string | null; SnomedType?: Schemas["SnomedAllergy"]; MedicationNum?: number | null; UniiCode?: string };
  AllergyDefCreate: { Description: string; IsHidden?: boolean; SnomedType?: Schemas["SnomedAllergy"]; MedicationNum?: number | null; UniiCode?: string };
  AllergyDefList: { Items: Array<Schemas["AllergyDef"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AllergyDefUpdate: { Description?: string; IsHidden?: boolean; SnomedType?: Schemas["SnomedAllergy"]; MedicationNum?: number | null; UniiCode?: string };
  AllergyUpdate: { AllergyDefNum?: number | null; Reaction?: string; StatusIsActive?: boolean; DateAdverseReaction?: string | null; SnomedReaction?: string };
  AmendmentSource: "Patient" | "Provider" | "Organization" | "Other";
  Appointment: { AptNum?: number; PatNum?: number | null; AptStatus?: Schemas["ApptStatus"]; Pattern?: string; Confirmed?: number | null; TimeLocked?: boolean; Op?: number | null; Note?: string; ProvNum?: number | null; ProvHyg?: number | null; AptDateTime?: string | null; NextAptNum?: number | null; UnschedStatus?: number | null; IsNewPatient?: boolean; ProcDescript?: string; Assistant?: number | null; ClinicNum?: number | null; IsHygiene?: boolean; DateTStamp?: string | null; DateTimeArrived?: string | null; DateTimeSeated?: string | null; DateTimeDismissed?: string | null; InsPlan1?: number | null; InsPlan2?: number | null; DateTimeAskedToArrive?: string | null; ProcsColored?: string; ColorOverride?: number; AppointmentTypeNum?: number | null; SecUserNumEntry?: number | null; SecDateTEntry?: string | null; Priority?: Schemas["ApptPriority"]; ProvBarText?: string; PatternSecondary?: string; ItemOrderPlanned?: number; IsMirrored?: boolean };
  AppointmentAnswers: Record<string, "Yes" | "No">;
  AppointmentBroken: { BreakType?: "Missed" | "Cancelled" | null; IsProcedureCharted?: boolean; ProcDate?: string; ProcFee?: number; ProvNum?: number | null; ClinicNum?: number | null; Note?: string; BillingNote?: string };
  AppointmentCompleted: { Appointment: Schemas["Appointment"]; Procedures: Array<Schemas["Procedure"]>; ProcNumsCompleted: Array<number>; GroupNoteProcNums: Array<number>; Warnings: Array<string> };
  AppointmentEditComm: { CommlogNum: number | null; EmailMessageNum: number | null; DateTime: string | null; CommType: number | null; CommSource: Schemas["CommItemSource"] | null; Text: string };
  AppointmentEditPatient: { PatNum: number; Guarantor: number | null; LName: string; FName: string; MiddleI: string; Preferred: string; Birthdate?: string | null; AgeYears: number | null; HmPhone: string; WkPhone: string; WirelessPhone: string; TxtMsgOk: Schemas["YN"]; Email: string; CreditType: string; BillingType: number | null; AddrNote: string; SiteNum: number | null; PriProv: number | null; SecProv: number | null; ClinicNum: number | null; PatStatus: Schemas["PatientStatus"]; AskToArriveEarly: number; Position: Schemas["PatientPosition"]; Gender: Schemas["PatientGender"]; IsNewPatient?: boolean };
  AppointmentEditPlan: { PlanNum: number; CarrierName: string };
  AppointmentEditProcedure: (Schemas["Procedure"]) & ({ ETag: string; Note: string; NoteUserNum: number | null; IsNoteSigned: boolean; PatientPortion?: number });
  AppointmentEditWindow: { Appointment?: (Schemas["Appointment"]) & ({ ETag: string; IsRecallAppointment: boolean | null }); ApptInsPlan1?: Schemas["AppointmentEditPlan"] | null; ApptInsPlan2?: Schemas["AppointmentEditPlan"] | null; PatInsPlan1: Schemas["AppointmentEditPlan"] | null; PatInsPlan2: Schemas["AppointmentEditPlan"] | null; HasInvalidPatPlans: boolean; InvalidPatPlans: Array<{ PatPlanNum: number; PatNum: number; InsSubNum: number; IsSubscriptionGone: boolean }>; IsHL7MessageSent?: boolean; Patient: Schemas["AppointmentEditPatient"]; Balances?: { EstBalance: number; FamilyBalance: number }; PatientPortion?: number; PrepaidAmount?: number; Procedures: Array<Schemas["AppointmentEditProcedure"]>; OtherAppointments: Array<{ AptNum: number; AptStatus: Schemas["ApptStatus"]; AptDateTime: string | null; NextAptNum: number | null; ProcDescript: string; ProcedureCount: number }>; ApptFields: Array<{ FieldName: string; ApptFieldNum: number | null; FieldValue: string }>; Comms?: Array<Schemas["AppointmentEditComm"]>; HasMoreComms?: boolean; LabCases?: Array<{ LabCaseNum: number; LaboratoryNum: number | null; Laboratory: string; ProvNum: number | null; Instructions: string; DateTimeDue: string | null; DateTimeSent: string | null; DateTimeRecd: string | null; DateTimeChecked: string | null }>; Requirements?: Array<{ ReqStudentNum: number; ProvNum: number | null; Descript: string; DateCompleted: string | null }>; Covers: Schemas["Covers"] };
  AppointmentInPeriod: (Schemas["Appointment"]) & ({ ETag: string; CodeNums: Array<number>; CarrierNum1: number | null; CarrierNum2: number | null; Production: number; NetProduction: number; PatientPortion: number; LabCases: Array<{ LabCaseNum: number; LaboratoryNum: number | null; Laboratory: string; DateTimeDue: string | null; DateTimeSent: string | null; DateTimeRecd: string | null; DateTimeChecked: string | null }>; ApptFields: Array<Schemas["AppointmentPeriodField"]>; IsProphyOrPerioPastDue: boolean; IsRecallPastDue: boolean; IsRecallAppointment: boolean | null; IsInsuranceToVerify?: boolean; PreAuths: Array<{ ProcNum: number; ProcCode: string; PlanNum: number; CarrierNum: number; Ordinal: number; IsPracticeListOnly: boolean }> });
  AppointmentList: { Items: Array<Schemas["Appointment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AppointmentOpening: { DateTimeAvail: string; ProvNum: number | null; OperatoryNum: number | null; BlockoutType: number | null };
  AppointmentOpeningSearch: { AptNum: number; DateFrom: string; DateTo: string; ProvNums?: Array<number>; BlockoutTypes?: Array<number>; ByAppointmentType?: boolean; ForRecall?: boolean; ClinicNums?: Array<number>; ApptViewNum?: number | null; StartsBefore?: string | null; StartsAfter?: string | null; MaxResults?: number };
  AppointmentOpenings: { Items: Array<Schemas["AppointmentOpening"]>; DateSearchedTo: string; HasMore: boolean };
  AppointmentPeriod: { DateFrom: string; DateTo: string; Appointments?: Array<Schemas["AppointmentInPeriod"]>; Patients?: Array<Schemas["AppointmentPeriodPatient"]>; Schedules?: Array<(Schemas["ScheduleBlock"]) & ({ ETag: string })>; Employees?: Array<Schemas["AppointmentPeriodHours"]>; Providers?: Array<Schemas["AppointmentPeriodHours"]>; LabCases?: Array<{ OperatoryNum: number | null; NotReceived: number }>; OperatoriesNotShown?: Array<number>; WaitingRoom?: Array<Schemas["WaitingPatient"]>; MedicalAlertsShown?: boolean; MedicalAlerts?: Array<Schemas["AppointmentPeriodMedicalAlerts"]>; ProductionGoal?: number; Covers: Schemas["Covers"] };
  AppointmentPeriodField: { FieldName: string; FieldValue: string };
  AppointmentPeriodHours: { ScheduleNum: number; SchedDate: string; ProvNum: number | null; EmployeeNum: number | null; StartTime: string; StopTime: string; Note: string };
  AppointmentPeriodMedicalAlerts: { PatNum: number; AllergiesState: Schemas["MedicalListState"]; Allergies: Array<{ Description: string; Reaction: string; IsUnknown: boolean }>; ProblemsState: Schemas["MedicalListState"]; Problems: Array<{ DiseaseName: string; IsUnknown: boolean }> };
  AppointmentPeriodPatient: { PatNum: number; PictureDocNum?: number | null; Guarantor: number | null; LName: string; FName: string; MiddleI: string; Preferred: string; Birthdate?: string | null; AgeYears: number | null; AgeMonths: number | null; Address: string; Address2: string; City: string; State: string; Zip: string; AddrNote: string; HmPhone: string; WkPhone: string; WirelessPhone: string; Email: string; PreferConfirmMethod: Schemas["ContactMethod"]; PreferContactMethod: Schemas["ContactMethod"]; PreferRecallMethod: Schemas["ContactMethod"]; AskToArriveEarly: number; IsSchedulingRestricted: boolean; Language: string; Ward: string; BillingType: number | null; CreditType: string; ImageFolder: string; ApptModNote: string; MedUrgNote: string; Premed: boolean; HasMedicalAlert: boolean; FamFinUrgNote: string; HasFamilyBalance: boolean; HasInsurance: boolean; HasUnsentInsurance: boolean | null; DiscountPlanNum: number | null; DiscountPlan: string; Guardians: Array<{ PatNumGuardian: number; FName: string; Preferred: string; Relationship: Schemas["GuardianRelationship"] }>; Referrals: Array<{ ReferralNum: number; RefType: Schemas["ReferralType"] }>; PatFields: Array<Schemas["AppointmentPeriodField"]> };
  AppointmentPlaced: { Appointment: Schemas["Appointment"] | null; Placement: "Kept" | "Shortened" | "Unscheduled" | "Deleted"; PlacementReason: "Blockout" | "StartTaken" | "TooLong" | null; DeletedAptNums: Array<number>; ProcNumsCompleted: Array<number>; ProcNumsScheduled: Array<number>; ProcNumsElsewhere: Array<number>; Warnings: Array<string> };
  AppointmentRule: { AppointmentRuleNum?: number; RuleDesc?: string; CodeStart?: string; CodeEnd?: string; IsEnabled?: boolean };
  AppointmentRuleCreate: { RuleDesc: string; CodeStart: string; CodeEnd: string; IsEnabled?: boolean };
  AppointmentRuleList: { Items: Array<Schemas["AppointmentRule"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AppointmentRuleUpdate: { RuleDesc?: string; CodeStart?: string; CodeEnd?: string; IsEnabled?: boolean };
  AppointmentType: { AppointmentTypeNum?: number; AppointmentTypeName?: string; AppointmentTypeColor?: number; ItemOrder?: number; IsHidden?: boolean; Pattern?: string; CodeStr?: string; CodeStrRequired?: string; RequiredProcCodesNeeded?: Schemas["EnumRequiredProcCodesNeeded"]; BlockoutTypes?: string };
  AppointmentTypeCreate: { AppointmentTypeName: string; AppointmentTypeColor?: number; ItemOrder?: number; IsHidden?: boolean; Pattern?: string; CodeStr?: string; CodeStrRequired?: string; RequiredProcCodesNeeded?: Schemas["EnumRequiredProcCodesNeeded"]; BlockoutTypes?: string };
  AppointmentTypeListItem: { AppointmentTypeNum?: number | null; AppointmentTypeName: string; AppointmentTypeColor: number; IsHidden: boolean; Pattern: string; CodeStr: string; CodeStrRequired: string; RequiredProcCodesNeeded: Schemas["EnumRequiredProcCodesNeeded"]; BlockoutTypes: string; UpdateFutureAppointmentColor?: boolean };
  AppointmentTypeUpdate: { AppointmentTypeName?: string; AppointmentTypeColor?: number; ItemOrder?: number; IsHidden?: boolean; Pattern?: string; CodeStr?: string; CodeStrRequired?: string; RequiredProcCodesNeeded?: Schemas["EnumRequiredProcCodesNeeded"]; BlockoutTypes?: string };
  AppointmentTypeWholeList: { Items: Array<Schemas["AppointmentType"]>; AppointmentTypeShowPrompt: boolean; AppointmentTypeShowWarning: boolean };
  AppointmentTypeWholeListUpdate: { Items: Array<Schemas["AppointmentTypeListItem"]>; AppointmentTypeShowPrompt?: boolean; AppointmentTypeShowWarning?: boolean };
  AppointmentUpdate: { PatNum?: number | null; AptStatus?: Schemas["ApptStatus"]; Pattern?: string; Confirmed?: number | null; TimeLocked?: boolean; Op?: number | null; Note?: string; ProvNum?: number | null; ProvHyg?: number | null; AptDateTime?: string | null; NextAptNum?: number | null; UnschedStatus?: number | null; IsNewPatient?: boolean; Assistant?: number | null; ClinicNum?: number | null; IsHygiene?: boolean; DateTimeArrived?: string | null; DateTimeSeated?: string | null; DateTimeDismissed?: string | null; DateTimeAskedToArrive?: string | null; ColorOverride?: number; AppointmentTypeNum?: number | null; Priority?: Schemas["ApptPriority"]; ProvBarText?: string; PatternSecondary?: string; IsMirrored?: boolean };
  AppointmentWorklist: { Items: Array<Schemas["AppointmentWorklistRow"]>; Patients: Array<Schemas["AppointmentWorklistPatient"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  AppointmentWorklistPatient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"]; IsScheduleRestricted: boolean };
  AppointmentWorklistRow: { AptNum: number; ETag: string; PatNum: number; AptDateTime: string | null; AptStatus: Schemas["ApptStatus"]; UnschedStatus: number | null; Priority: Schemas["ApptPriority"]; Pattern: string; ProcDescript: string; Note: string; ProvNum: number | null; ProvHyg: number | null; IsHygiene: boolean; ClinicNum: number | null; HasCompletedProcedures: boolean; Release?: { ReleaseNum: number; Mode: "SelfSchedule" | "StaffSchedule"; State: "Waiting" | "Open" | "Exhausted"; WaitingFor: Array<"Signature" | "PriorVisit" | "SavedPlan">; DateLatest: string; RuleName: string | null; NoteStaff: string | null; Preferences: { Urgency?: "Routine" | "Soon" | "Asap" | "ByDate"; PartsOfDay?: Array<"Morning" | "Afternoon" | "Evening">; WithNextRecall?: boolean; NeedsAssistant?: boolean } | null } };
  AppointmentsCounted: { Count: number };
  AppointmentsMaintenanceCheckName: "AppointmentPlannedDuplicateItemOrderPlanned" | "AppointmentsEndingOnDifferentDay" | "AppointmentsNoDateOrProcs" | "AppointmentsNoPattern" | "DatesNoZeros" | "LabCaseWithInvalidLaboratory" | "LaboratoryWithInvalidSlip" | "OperatoryInvalidReference" | "ProviderHiddenOnAppointmentView" | "ScheduleOpsInvalidScheduleNum" | "SchedulesBlockoutStopBeforeStart" | "SchedulesDeleteDuplicateBlockouts" | "SchedulesDeleteHiddenProviders" | "SchedulesDeleteProvClosed" | "SchedulesDeleteShort" | "SpecialCharactersInNotes" | "TablesWithClinicNumNegative" | "UnscheduledApptsWithInvalidOpNum" | "AppointmentCompleteWithTpAttached" | "AppointmentScheduledWithCompletedProcs" | "AuditTrailDeleteDuplicateApptCreate";
  AppointmentsMaintenanceCheckResult: { Check: Schemas["AppointmentsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  ApptFieldDef: { ApptFieldDefNum?: number; FieldName?: string; FieldType?: Schemas["ApptFieldType"]; PickList?: string; ItemOrder?: number };
  ApptFieldDefCreate: { FieldName: string; FieldType?: Schemas["ApptFieldType"]; PickList?: string; ItemOrder?: number };
  ApptFieldDefUpdate: { FieldName?: string; FieldType?: Schemas["ApptFieldType"]; PickList?: string; ItemOrder?: number };
  ApptFieldType: "Text" | "PickList";
  ApptPriority: "Normal" | "ASAP";
  ApptStatus: "None" | "Scheduled" | "Complete" | "UnschedList" | "ASAP" | "Broken" | "Planned" | "PtNote" | "PtNoteCompleted";
  ApptView: { ApptViewNum?: number; Description?: string; ItemOrder?: number; RowsPerIncr?: number; OnlyScheduledProvs?: boolean; OnlySchedBeforeTime?: string; OnlySchedAfterTime?: string; StackBehavUR?: Schemas["ApptViewStackBehavior"]; StackBehavLR?: Schemas["ApptViewStackBehavior"]; ClinicNum?: number | null; ApptTimeScrollStart?: string; IsScrollStartDynamic?: boolean; IsApptBubblesDisabled?: boolean; WidthOpMinimum?: number; WaitingRmName?: Schemas["EnumWaitingRmName"]; OnlyScheduledProvDays?: boolean; ShowMirroredAppts?: boolean };
  ApptViewAlignment: "Main" | "UR" | "LR";
  ApptViewItem: { ApptViewItemNum?: number; ApptViewNum?: number | null; OpNum?: number | null; ProvNum?: number | null; ElementDesc?: string; ElementOrder?: number; ElementColor?: number; ElementAlignment?: Schemas["ApptViewAlignment"]; ApptFieldDefNum?: number | null; PatFieldDefNum?: number | null; IsMobile?: boolean };
  ApptViewItemSave: { ApptViewItemNum?: number | null; OpNum?: number | null; ProvNum?: number | null; ElementDesc?: string; ElementColor?: number; ElementAlignment?: Schemas["ApptViewAlignment"]; ApptFieldDefNum?: number | null; PatFieldDefNum?: number | null };
  ApptViewSave: { ApptViewNum?: number | null; Description?: string; ItemOrder?: number; RowsPerIncr?: number; OnlyScheduledProvs?: boolean; OnlySchedBeforeTime?: string; OnlySchedAfterTime?: string; StackBehavUR?: Schemas["ApptViewStackBehavior"]; StackBehavLR?: Schemas["ApptViewStackBehavior"]; ClinicNum?: number | null; ApptTimeScrollStart?: string; IsScrollStartDynamic?: boolean; IsApptBubblesDisabled?: boolean; WidthOpMinimum?: number; WaitingRmName?: Schemas["EnumWaitingRmName"]; OnlyScheduledProvDays?: boolean; ShowMirroredAppts?: boolean; Items: Array<Schemas["ApptViewItemSave"]> };
  ApptViewStackBehavior: "Vertical" | "Horizontal";
  ApptViewWhole: (Schemas["ApptView"]) & ({ Items?: Array<Schemas["ApptViewItem"]> });
  AuditLeftOut: { Reason: "EmailOnOtherChart" | "PatientRefused" | "AllergiesNotStopped" | "ProblemsNotStopped" | "AllergiesUnmatched" | "ProblemsUnmatched" | "HealthRefused" | "AllergyNames" | "ProblemNames" | "AllergiesNoneAndNamed" | "ProblemsNoneAndNamed" | "AllergiesTakenOff" | "ProblemsTakenOff" | "MedicationsTakenOff" | "MedicationsNotShown"; Count: number };
  AuditLine: { Kind: "WindowOpened" | "ModuleOpened" | "PatientSelected" | "PayPlanChargeOpened" | "ComputerGraphicsOpened" | "ImageCopied" | "ImageExported" | "CcdCreated" | "AutoNotesExported" | "MedicationsExported" | "SheetCopied" | "EmailsSent" | "ScheduleCopied" | "SubscriberMoveCanceled" | "PatientSchedulingBlocked" | "ProgramLinkFailed" | "MaintenanceStep" | "CameraButtonLearned" | "CameraSettingsChanged" | "ImageFolderCreated" | "ScannerChoiceChanged" | "SoftphoneSettingsChanged" | "ClockSet" | "CardResultRemoved" | "CardVoidUnclear" | "CardOutcomeUnknown" | "ImagePathChanged" | "EFormImported"; Window?: "AppointmentFieldDefs" | "AppointmentRules" | "AppointmentTypes" | "AppointmentViews" | "AutoCodes" | "AutoNotes" | "Automation" | "Backup" | "Billing" | "BillingFinanceCharges" | "ClaimForms" | "Clearinghouses" | "CodeGroups" | "Computers" | "ConfirmationSetup" | "Counties" | "DatabaseMaintenance" | "DefaultCreditCardProcedures" | "Definitions" | "DentalSchoolClasses" | "DentalSchoolCourses" | "DentalSchools" | "DiscountPlans" | "DisplayFields" | "EForms" | "Ehr" | "Email" | "Employees" | "FeeScheduleGroups" | "FeeScheduleTools" | "FileMonitor" | "GraphicalReportSetup" | "Hie" | "Hl7" | "Imaging" | "ImagingDevices" | "InsuranceBlueBook" | "InsuranceCategories" | "InsuranceFilingCodes" | "InsuranceVerification" | "Laboratories" | "LateCharges" | "Messaging" | "Mounts" | "OnlineScheduling" | "Operatories" | "PatientFieldDefs" | "PayerIds" | "PayPlanTemplates" | "PracticeInfo" | "PracticeWeb" | "Predeterminations" | "Printers" | "ProcedureButtons" | "ProcedureCodeCategories" | "ProgramLinks" | "Providers" | "Questionnaire" | "Reactivation" | "Recall" | "RecallTypes" | "RequiredFields" | "RequirementsNeeded" | "Rx" | "Security" | "Sheets" | "SheetOptions" | "ShowFeatures" | "Sites" | "StateAbbreviations" | "Tasks" | "TimeCards" | "Translations" | "Update" | "UpdateSetup"; Module?: "Account" | "TreatPlan" | "Chart"; PatNum?: number; PayPlanChargeNum?: number; ComputerPrefNum?: number; DocNum?: number; MountNum?: number; EhrAmendmentNum?: number; EobAttachNum?: number; SheetNum?: number; EFormNum?: number; LeftOut?: Array<Schemas["AuditLeftOut"]>; ProgramNum?: number; CardTransactionNum?: number; PayNum?: number; Unclear?: "Note" | "MoreThanOne"; Transaction?: "Void" | "Refund"; IsWithoutDrawings?: boolean; IsPreFill?: boolean; List?: "Confirmation" | "Recall" | "Reactivation"; Count?: number; DateFrom?: string; DateTo?: string; Change?: "Allow" | "Restrict"; Reason?: "NotInstalled" | "NotAnswering" | "Refused" | "Other"; Step?: "RedundantIndexesDropped" | "SpecialCharactersRemoved" | "ReplicationUnsafeFixesAllowed"; Changed?: Array<"Camera" | "PictureSize" | "PhotoSource" | "MainWindowSpace" | "PhotoSession">; IsOn?: boolean; DateTimeFrom?: string; DateTimeTo?: string; Reference?: string; Amount?: number };
  AuditLines: { Lines: Array<Schemas["AuditLine"]> };
  AuditPrinting: { Kind: "Claim" | "MultipleClaims" | "CdaClaimForm" | "CcdDefaultForm" | "CcdEob" | "CcdDentaideForm" | "CcdClaimAcknowledgement" | "CcdEmployerCertifiedForm" | "CcdPredeterminationAcknowledgement" | "CcdPredeterminationEob" | "CcdEligibility" | "BenefitRequest" | "EtransMessage" | "EraProcedure" | "Image" | "ImagePdf" | "Mount" | "AmendmentFile" | "TreatPlan" | "SignedTreatPlan" | "Statement" | "PerioChart" | "Sheet" | "ProgressNotes" | "OrthoChart" | "GraphicalPerioChart" | "MedicationList" | "MedicalInformation" | "HospitalDayReport" | "AppointmentCard" | "LetterMerge" | "PayPlanCredits" | "PayPlanProduction" | "Receipt" | "GlobalPaymentsV1Receipt" | "GlobalPaymentsV2Receipt" | "XChargeReceipt" | "PayConnectReceipt" | "PaySimpleReceipt" | "TimeCard" | "AccountHistory" | "Check" | "SupplyOrder" | "ClaimForm" | "SheetBatch" | "DayView" | "Report" | "CustomReport" | "AppointmentConflicts" | "AsapList" | "AuditTrail" | "BillingList" | "BirthdayPostcards" | "BlankClaim" | "Certifications" | "ClaimHistory" | "CollectionsExcluded" | "CollectionsSent" | "CollectionsUnsent" | "ConfirmationLabels" | "ConfirmationList" | "ConfirmationPostcards" | "DatabaseMaintenance" | "EhrMeasures" | "EhrPatientList" | "EhrPatientList2014" | "Eob" | "Equipment" | "IncompleteProcNotes" | "InsPayPlansPastDue" | "InsPlanFees" | "LabCases" | "LaserLabels" | "MaintenanceBoard" | "MaintenanceHistory" | "OutstandingInsClaims" | "PatientsSharingEmail" | "PlannedTracker" | "PrintScreen" | "ReactivationLabels" | "ReactivationList" | "ReactivationPostcards" | "RecallLabels" | "RecallList" | "RecallPostcards" | "Reconcile" | "RecurringCharges" | "ReferredProcedures" | "ServiceDateView" | "StaffSchedule" | "SuppliesNeeded" | "SupplyList" | "SupplyUsage" | "TimeCardGrid" | "TimeCards" | "TreatmentFinderLabels" | "TreatmentFinderList" | "UnfinalizedInsPayments" | "UnscheduledList"; Action: "Printed" | "Previewed"; PatNum?: number; ClaimNum?: number; EtransNum?: number; ProcNum?: number; DocNum?: number; MountNum?: number; EhrAmendmentNum?: number; TreatPlanNum?: number; StatementNum?: number; PerioExamNum?: number; SheetNum?: number; SheetDefNum?: number; LetterMergeNum?: number; EmployeeNum?: number; AccountNum?: number; JournalEntryNum?: number; SupplyOrderNum?: number; ClaimFormNum?: number; Report?: string; Date?: string; Name?: string };
  AuditTrailLine: { SecurityLogNum: number; LogDateTime: string | null; PermType: string; LogText: string; UserNum: number | null; UserName: string | null; PatNum: number | null; PatientName: string | null; CompName: string; FKey: number; LogSource: string; DateTPrevious: string | null; DateService: string | null };
  AuditTrailLines: { Items: Array<Schemas["AuditTrailLine"]>; Next: string | null; ServerDateTime: Schemas["ServerDateTime"] };
  AuthClientKind: "Workstation" | "Service" | "Integration" | "PatientApplication" | "Device";
  AuthMe: { Kind: Schemas["AuthSessionKind"]; User?: { UserNum?: number; UserName?: string; EmployeeNum?: number | null; ProvNum?: number | null; UserGroupNums?: Array<number>; IsSecurityAdmin?: boolean; DateTLastLogin?: string | null } | null; Employee?: { EmployeeNum?: number; FName?: string; LName?: string } | null; Patient?: { PatNum?: number | null; PatNums?: Array<number>; Scopes?: Array<Schemas["AuthPatientScope"]> } | null; Client: { ClientNum: number; Name: string; Kind: Schemas["AuthClientKind"]; CertificateNotAfter?: string | null }; Device?: { DeviceNum?: number; Name?: string; ClinicNum?: number | null } | null; Session: { SessionNum: number | null; ExpiresAt: string | null; IdleTimeout?: string | null }; Permissions: Array<Schemas["AuthPermission"]>; Locks?: { SecurityLockDate?: string | null; SecurityLockDays?: number | null; SecurityLockIncludesAdmin?: boolean; AccountingLockDate?: string | null }; Clinics: { Enabled: boolean; IsRestricted?: boolean; ClinicNums: Array<number>; DefaultClinicNum?: number | null } };
  AuthPatientScope: "read" | "write" | "book" | "forms" | "pay" | "intake";
  AuthPermission: { PermType: string; FKey?: number; NewerDate?: string | null; NewerDays?: number | null; DateLimit?: string | null };
  AuthSession: { SessionNum: number; Kind: Schemas["AuthSessionKind"]; UserNum?: number | null; EmployeeNum?: number | null; PatNum?: number | null; ClientNum: number; DeviceNum?: number | null; ClinicNum?: number | null; SessionName?: string | null; DateTimeStart: string; DateTimeLastUsed?: string | null; ExpiresAt: string; IdleTimeout?: string | null; State: "Active" | "Ended"; EndedReason?: "SignedOut" | "Revoked" | "Expired" | "Idle" | "RefreshReused" | "ClientRevoked" | null; DateTimeEnd?: string | null; IsCurrent?: boolean };
  AuthSessionKind: "Staff" | "Service" | "Patient" | "DeviceStaff" | "DevicePatient" | "DeviceEmployee";
  AuthSessionList: { Items: Array<Schemas["AuthSession"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  AutoCode: { AutoCodeNum?: number; Description?: string; IsHidden?: boolean; LessIntrusive?: boolean };
  AutoCodeItem: { AutoCodeItemNum?: number; AutoCodeNum?: number | null; CodeNum?: number | null };
  AutoCodeItemSave: { AutoCodeItemNum?: number | null; CodeNum?: number | null; Conditions?: Array<Schemas["AutoCondition"]> };
  AutoCodeItemWhole: (Schemas["AutoCodeItem"]) & ({ Conditions?: Array<Schemas["AutoCondition"]> });
  AutoCodeSave: { AutoCodeNum?: number | null; Description?: string; IsHidden?: boolean; LessIntrusive?: boolean; Items: Array<Schemas["AutoCodeItemSave"]> };
  AutoCodeWhole: (Schemas["AutoCode"]) & ({ Items?: Array<Schemas["AutoCodeItemWhole"]> });
  AutoCommStatus: "Undefined" | "DoNotSend" | "SendNotAttempted" | "SendSuccessful" | "SendFailed" | "SentAwaitingReceipt";
  AutoCondComparison: "Equals" | "GreaterThan" | "LessThan" | "Contains" | "None";
  AutoCondField: "NeedsSheet" | "Problem" | "Medication" | "Allergy" | "Age" | "Gender" | "Labresult" | "InsuranceNotEffective" | "BillingType" | "IsProcRequired" | "IsControlled" | "IsPatientInstructionPresent" | "PlanNum" | "ClaimContainsProcCode" | "PatientProcedureClinicMismatch" | "CarriersMatch";
  AutoCondition: "Anterior" | "Posterior" | "Premolar" | "Molar" | "One_Surf" | "Two_Surf" | "Three_Surf" | "Four_Surf" | "Five_Surf" | "First" | "EachAdditional" | "Maxillary" | "Mandibular" | "Primary" | "Permanent" | "Pontic" | "Retainer" | "AgeOver18";
  AutoNote: { AutoNoteNum?: number; AutoNoteName?: string; MainText?: string; Category?: number | null; ProcCodes?: string };
  AutoNoteControl: { AutoNoteControlNum?: number; Descript?: string; ControlType?: string; ControlLabel?: string; ControlOptions?: string };
  AutoNoteControlCreate: { Descript: string; ControlType: string; ControlLabel?: string; ControlOptions?: string };
  AutoNoteControlUpdate: { Descript?: string; ControlType?: string; ControlLabel?: string; ControlOptions?: string };
  AutoNoteCreate: { AutoNoteName: string; MainText: string; Category?: number | null; ProcCodes?: string };
  AutoNoteUpdate: { AutoNoteName?: string; MainText?: string; Category?: number | null; ProcCodes?: string };
  Automation: { AutomationNum?: number; Description?: string; Autotrigger?: Schemas["EnumAutomationTrigger"]; ProcCodes?: string; AutoAction?: Schemas["AutomationAction"]; SheetDefNum?: number | null; CommType?: number | null; MessageContent?: string; AptStatus?: Schemas["ApptStatus"]; AppointmentTypeNum?: number | null; PatStatus?: Schemas["PatientStatus"] };
  AutomationAction: "PrintPatientLetter" | "CreateCommlog" | "PrintReferralLetter" | "ShowExamSheet" | "PopUp" | "SetApptASAP" | "ShowConsentForm" | "SetApptType" | "PopUpThenDisable10Min" | "PatRestrictApptSchedTrue" | "PatRestrictApptSchedFalse" | "PrintRxInstruction" | "ChangePatStatus";
  AutomationCondition: { AutomationConditionNum?: number; AutomationNum?: number | null; CompareField?: Schemas["AutoCondField"]; Comparison?: Schemas["AutoCondComparison"]; CompareString?: string };
  AutomationConditionSave: { AutomationConditionNum?: number | null; CompareField?: Schemas["AutoCondField"]; Comparison?: Schemas["AutoCondComparison"]; CompareString?: string };
  AutomationSave: { AutomationNum?: number | null; Description?: string; Autotrigger?: Schemas["EnumAutomationTrigger"]; ProcCodes?: string; AutoAction?: Schemas["AutomationAction"]; SheetDefNum?: number | null; CommType?: number | null; MessageContent?: string; AppointmentTypeNum?: number | null; PatStatus?: Schemas["PatientStatus"]; Conditions: Array<Schemas["AutomationConditionSave"]> };
  AutomationWhole: (Schemas["Automation"]) & ({ Conditions?: Array<Schemas["AutomationCondition"]> });
  AutomationsToRun: { Items: Array<{ AutomationNum: number; ReferralNum: number | null }> };
  Benefit: { BenefitNum?: number; PlanNum?: number | null; PatPlanNum?: number | null; CovCatNum?: number | null; BenefitType?: Schemas["InsBenefitType"]; Percent?: number; MonetaryAmt?: number; TimePeriod?: Schemas["BenefitTimePeriod"]; QuantityQualifier?: Schemas["BenefitQuantity"]; Quantity?: number; CodeNum?: number | null; CoverageLevel?: Schemas["BenefitCoverageLevel"]; SecDateTEntry?: string | null; SecDateTEdit?: string | null; CodeGroupNum?: number | null; TreatArea?: Schemas["TreatmentArea"]; ToothRange?: string; YearlyMaximum?: Schemas["BenefitYearlyMaximum"] };
  BenefitCoverageLevel: "None" | "Individual" | "Family";
  BenefitList: { Items: Array<Schemas["Benefit"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  BenefitQuantity: "None" | "NumberOfServices" | "AgeLimit" | "Visits" | "Years" | "Months";
  BenefitTimePeriod: "None" | "ServiceYear" | "CalendarYear" | "Lifetime" | "Years" | "NumberInLast12Months";
  BenefitYearlyMaximum: "Undecided" | "Counts" | "Separate";
  BillingList: { Items: Array<Schemas["BillingListRow"]>; Next: Schemas["NextLink"]; Count: number; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  BillingListOptions: { HidePayment: boolean; SinglePatient: boolean; Intermingled: boolean; IsReceipt: boolean; ShowTransSinceBalZero: boolean; IsServiceDateView: boolean; DateRangeFrom: string | null; DateRangeTo: string | null; Note: string; NoteBold: string };
  BillingListRow: { StatementNum: number; ETag: string; PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; ClinicNum: number | null; BillingType: number | null; IsSent: boolean; DateSent: string | null; Mode_: Schemas["StatementMode"]; StatementType: Schemas["StmtType"]; LimitedCustomFamily: Schemas["EnumLimitedCustomFamily"]; SuperFamily: number | null; DateLastStatement: string | null; BalTotal: number; InsEst: number; PayPlanDue: number; Options?: Schemas["BillingListOptions"] };
  BypassLockStatus: "NeverBypass" | "BypassIfZero" | "BypassAlways";
  CDSPermission: { CDSPermissionNum?: number; UserNum?: number | null; SetupCDS?: boolean; ShowCDS?: boolean; ShowInfobutton?: boolean; EditBibliography?: boolean; ProblemCDS?: boolean; MedicationCDS?: boolean; AllergyCDS?: boolean; DemographicCDS?: boolean; LabTestCDS?: boolean; VitalCDS?: boolean };
  CDSPermissionList: { Items: Array<Schemas["CDSPermission"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CanSupTransTypes: "None" | "EligibilityTransaction_08" | "EligibilityResponse_18" | "CobClaimTransaction_07" | "ClaimAckEmbedded_11e" | "ClaimEobEmbedded_21e" | "ClaimReversal_02" | "ClaimReversalResponse_12" | "PredeterminationSinglePage_03" | "PredeterminationMultiPage_03" | "PredeterminationAck_13" | "PredeterminationAckEmbedded_13e" | "RequestForOutstandingTrans_04" | "OutstandingTransAck_14" | "EmailTransaction_24" | "RequestForSummaryReconciliation_05" | "SummaryReconciliation_15" | "RequestForPaymentReconciliation_06" | "PaymentReconciliation_16" | "Attachment_09";
  CardTerminalList: { Items: Array<{ TerminalID: string; Name: string; Type?: string }> };
  CardTransaction: { CardTransactionNum: number; Reference: string; ProcessorReference?: string; Kind: Schemas["CardTransactionKind"]; Source: Schemas["CardTransactionSource"]; State: Schemas["CardTransactionState"]; AccountState: Schemas["CardTransactionAccountState"]; ActionReasons?: Array<Schemas["CardTransactionActionReason"]>; RunBy?: "Workstation" | "Server"; IsTest?: boolean; ResultCode?: "Declined" | "KeyRefused" | "NothingSent" | "NoAnswer" | "OriginalUnknown" | "VoidTooLate" | "Duplicate" | "Cancelled" | "TerminalRefused" | "NotFound"; ResultText?: string; Progress?: "Sending" | "AtTerminal" | "PageOpen" | "LookingUp"; DateTimeWaitEnds?: string | null; DateTimeLeft?: string; IfApproved?: "Keep" | "Void"; Page?: { Url: string; ReturnUrl?: string; DateTimeEnds: string; IsTestGateway: boolean }; PatNum?: number | null; ClinicNum: number; AccountClinicNum?: number; Amount?: number | null; AmountApproved?: number | null; IsPartial?: boolean; MerchantFee?: number | null; TransactionID?: string; AuthCode?: string; CardBrand?: string; CardLast4?: string; TerminalID?: string; ComputerName: string; ClaimPaymentCarrier?: string; UserNum: number | null; DateTimeStarted: string; DateTimeSent?: string | null; DateTimeResult?: string | null; ReportedByUserNum?: number | null; SettledByUserNum?: number | null; PayNum?: number | null; PossiblePayNum?: number | null; CreditCardNum?: number | null; IsSigned?: boolean; IsCardSaved?: boolean; OriginalTransactionNum?: number | null; VoidedByTransactionNum?: number | null; IsSecondCharge?: boolean; AccountingTransactionSkipped?: boolean; AccountingSkipReason?: "Locked" | "EntriesDiffer" | "AccountInactive" | null; DepositAmountKept?: boolean; DeletedAdjNums?: Array<number>; KeptAdjNums?: Array<number>; UnallocatedSplits?: Array<Schemas["UnallocatedSplit"]>; NoteText?: string; ReceiptText?: string; PaymentETag?: string; LedgerSaveNum?: number | null; DateNextDue?: string | null };
  CardTransactionAccountState: "Nothing" | "Unfinished" | "Written" | "NeedsPerson" | "PaymentDeleted";
  CardTransactionActionReason: "InDoubt" | "NeedsPerson" | "LateApproval" | "SecondCharge" | "ResultDiffers" | "AccountingEntry" | "DepositAmount" | "NotesMissing" | "RefundAdjustments" | "Unfinished";
  CardTransactionKind: "Sale" | "Authorize" | "Force" | "DebitSale" | "Refund" | "Void" | "SaveCard" | "Adjust";
  CardTransactionList: { Items: Array<Schemas["CardTransaction"]>; ActionCount?: number; RecurringChargesInDoubt?: Array<Schemas["RecurringChargeInDoubt"]>; Patients?: Array<Schemas["PatientNames"]>; Payments?: Array<{ PayNum: number; PayDate: string | null; PayAmt: number }>; Adjustments?: Array<{ AdjNum: number; AdjDate: string | null; AdjType: number | null; AdjAmt: number }>; Covers?: Schemas["Covers"]; UnfinishedSaveCount?: number | null };
  CardTransactionSource: "XServer" | "XWeb" | "PayConnect" | "PaySimple" | "PaySimpleACH" | "EdgeExpressRCM" | "EdgeExpressCNP" | "MeetInTheCloudTerminal" | "CareCredit";
  CardTransactionStart: { Kind: Schemas["CardTransactionKind"]; Source: Schemas["CardTransactionSource"]; ClinicNum: number; PatNum?: number | null; Amount?: number; TerminalID?: string; ComputerName: string; CreditCardNum?: number | null; Payment?: Schemas["PaymentDraft"]; OriginalTransactionNum?: number | null; OriginalPayNum?: number | null; OriginalTransactionID?: string; SaveCardChosen?: boolean; CanRun?: boolean; CanWait?: boolean; PayNote?: string; Adjustments?: Array<Schemas["AdjustmentCreate"]>; ClaimPaymentCarrier?: string; PayDate?: string; Answers?: Record<string, "Yes" | "No"> };
  CardTransactionStarted: { CardTransaction: Schemas["CardTransaction"]; Card?: { Token?: string; TokenExpiration?: string | null; Expiration?: string | null; Zip?: string }; OriginalTransactionID?: string };
  CardTransactionState: "Prepared" | "Sent" | "Approved" | "Declined" | "NotSent" | "InDoubt" | "NotCharged";
  Carrier: { CarrierNum?: number; CarrierName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; ElectID?: string; NoSendElect?: Schemas["NoSendElectType"]; IsCDA?: boolean; CDAnetVersion?: string; CanadianNetworkNum?: number | null; IsHidden?: boolean; CanadianEncryptionMethod?: number; CanadianSupportedTypes?: Array<Schemas["CanSupTransTypes"]>; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; TIN?: string; CarrierGroupName?: number | null; ApptTextBackColor?: number; IsCoinsuranceInverted?: boolean; TrustedEtransFlags?: Array<Schemas["TrustedEtransTypes"]>; CobInsPaidBehaviorOverride?: Schemas["EclaimCobInsPaidBehavior"]; EraAutomationOverride?: Schemas["EraAutomationMode"]; OrthoInsPayConsolidate?: Schemas["EnumOrthoInsPayConsolidate"]; PaySuiteTransSup?: Schemas["EnumPaySuiteTransTypes"]; PreAuthCodes?: string };
  CarrierCombineResult: { CarrierNum: number; DeletedCarrierNums: Array<number>; PlansMoved: number; Refused: Array<{ CarrierNum: number; Reason: string }> };
  CarrierCreate: { CarrierName: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; ElectID?: string; NoSendElect?: Schemas["NoSendElectType"]; IsCDA?: boolean; CDAnetVersion?: string; CanadianNetworkNum?: number | null; IsHidden?: boolean; CanadianEncryptionMethod?: number; CanadianSupportedTypes?: Array<Schemas["CanSupTransTypes"]>; TIN?: string; CarrierGroupName?: number | null; ApptTextBackColor?: number; IsCoinsuranceInverted?: boolean; TrustedEtransFlags?: Array<Schemas["TrustedEtransTypes"]>; CobInsPaidBehaviorOverride?: Schemas["EclaimCobInsPaidBehavior"]; EraAutomationOverride?: Schemas["EraAutomationMode"]; OrthoInsPayConsolidate?: Schemas["EnumOrthoInsPayConsolidate"]; PaySuiteTransSup?: Schemas["EnumPaySuiteTransTypes"]; PreAuthCodes?: string };
  CarrierShown: { CarrierNum: number; ETag: string; CarrierName: string; Phone: string; Address: string; Address2: string; City: string; State: string; Zip: string; ElectID: string; IsHidden: boolean; IsCDA: boolean; PlanCount: number };
  CarrierUpdate: { CarrierName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; ElectID?: string; NoSendElect?: Schemas["NoSendElectType"]; IsCDA?: boolean; CDAnetVersion?: string; CanadianNetworkNum?: number | null; IsHidden?: boolean; CanadianEncryptionMethod?: number; CanadianSupportedTypes?: Array<Schemas["CanSupTransTypes"]>; TIN?: string; CarrierGroupName?: number | null; ApptTextBackColor?: number; IsCoinsuranceInverted?: boolean; TrustedEtransFlags?: Array<Schemas["TrustedEtransTypes"]>; CobInsPaidBehaviorOverride?: Schemas["EclaimCobInsPaidBehavior"]; EraAutomationOverride?: Schemas["EraAutomationMode"]; OrthoInsPayConsolidate?: Schemas["EnumOrthoInsPayConsolidate"]; PaySuiteTransSup?: Schemas["EnumPaySuiteTransTypes"]; PreAuthCodes?: string };
  CarriersShown: { Items: Array<Schemas["CarrierShown"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  Cdcrec: { CdcrecNum?: number; CdcrecCode?: string; HeirarchicalCode?: string; Description?: string };
  CdcrecList: { Items: Array<Schemas["Cdcrec"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CdsPermissionRows: { Items: Array<Schemas["CDSPermission"]> };
  Cert: { CertNum?: number; Description?: string; WikiPageLink?: string; ItemOrder?: number; IsHidden?: boolean; CertCategoryNum?: number | null };
  CertCreate: { Description: string; WikiPageLink?: string; ItemOrder?: number; IsHidden?: boolean; CertCategoryNum?: number | null };
  CertEmployee: { CertEmployeeNum?: number; CertNum?: number | null; EmployeeNum?: number | null; DateCompleted?: string | null; Note?: string; UserNum?: number | null };
  CertEmployeeCreate: { CertNum: number | null; EmployeeNum: number | null; DateCompleted: string | null; Note?: string };
  CertEmployeeList: { Items: Array<Schemas["CertEmployee"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CertEmployeeUpdate: { CertNum?: number | null; EmployeeNum?: number | null; DateCompleted?: string | null; Note?: string };
  CertList: { Items: Array<Schemas["Cert"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CertUpdate: { Description?: string; WikiPageLink?: string; ItemOrder?: number; IsHidden?: boolean; CertCategoryNum?: number | null };
  ChartLetter: { DocNum: number; PatNum: number; DateCreated: string; Description: string; ProvNum: number | null; UserNum: number | null; FileName: string; Status: Schemas["ChartLetterStatus"]; ChartLetterHash: string; IsSigned: boolean; ETag: string };
  ChartLetterChange: { DateCreated?: string; Description?: string; ProvNum?: number | null; Strokes?: Schemas["TreatPlanStrokes"]; BoxWidth?: number; BoxHeight?: number; Digital?: boolean; Device?: { Signature: string; KeyText: string }; Clear?: boolean };
  ChartLetterState: (Schemas["ChartLetter"]) & ({ File: "Match" | "Changed" | "Missing"; FileHash: string | null; Valid: boolean | null; Signature: string; SigIsTopaz: boolean; Note: string });
  ChartLetterStatus: "Current" | "Superseded" | "Deleted";
  ChartModule: { PatNum: number; Family: Schemas["PatientFamily"]; MemberFacts: Array<Schemas["PatientMemberFacts"]>; OtherPatients: Array<Schemas["PatientNames"]>; ProgressNotes?: Array<Schemas["ChartModuleRow"]>; NotesNext?: string | null; ProcNotes?: Array<{ ProcNum: number; Notes: Array<Schemas["ChartModuleProcNote"]> }>; ToothInitials?: Array<Schemas["ToothInitial"]>; PlannedAppts?: Array<Schemas["ChartModulePlanned"]>; Appointments?: Array<Schemas["Appointment"]>; OrthoHardwares?: Array<Schemas["OrthoHardware"]>; OrthoChartRows?: Array<(Schemas["OrthoChartRow"]) & ({ Cells: Array<Schemas["OrthoChart"]> })>; PatientNote?: Schemas["PatientNote"]; Insurance?: Array<Schemas["FamilyModuleInsurance"]>; HasInvalidPatPlans?: boolean; InvalidPatPlans?: Array<Schemas["PatPlanInvalid"]>; Benefits?: Array<Schemas["Benefit"]>; PatFields?: Array<Schemas["PatField"]>; PatRestrictions?: Array<Schemas["PatRestriction"]>; RefAttaches?: Array<Schemas["RefAttach"]>; PayorType?: Schemas["PayorType"] | null; DischargeDate?: string | null; PopUps?: Array<Schemas["Popup"]>; Specialty?: number | null; TobaccoUses?: Array<{ EhrMeasureEventNum: number; DateTEvent: string | null; Description: string; MoreInfo: string }>; BrokenAppts?: number; Allergies?: Array<{ AllergyNum: number; AllergyDefNum: number | null; Description: string | null; Reaction: string }>; Problems?: Array<{ DiseaseNum: number; DiseaseDefNum: number | null; PatNote: string }>; Medications?: Array<{ MedicationPatNum: number; MedicationNum: number | null; PatNote: string; MedDescript: string; DateStop: string | null }>; TreatPlans?: Array<(Schemas["TreatPlanBrief"]) & ({ Rows: Array<Schemas["TreatPlanRowBrief"]> })>; Images?: Array<{ DocNum?: number; MountNum?: number; MountItemNum?: number; DocCategory: number | null; Description: string; DateCreated: string | null; ImgType?: Schemas["ImageType"]; FileName?: string; IsFlipped?: boolean; DegreesRotated?: number; HasSmallPicture?: boolean; SmallPictureVersion?: string }>; ProcButtonQuicks?: Array<Schemas["ProcButtonQuick"]>; ETags: Array<{ Resource: "patients" | "patientnotes" | "patfields"; Key: number; ETag: string }>; Covers: Schemas["Covers"] };
  ChartModuleHealthHistory: { PatNum: number; Allergies: Array<{ Allergy: Schemas["Allergy"]; AllergyDef: Schemas["AllergyDef"] | null }>; Problems: Array<{ Disease: Schemas["Disease"]; DiseaseDef: Schemas["DiseaseDef"] | null }>; Medications: Array<{ MedicationPat: Schemas["MedicationPat"]; Medication?: Schemas["Medication"] | null }>; Premed?: boolean; MedUrgNote?: string; Medical?: string; LastReviewed?: string | null };
  ChartModulePart: "ProgressNotes" | "ToothChart" | "PlannedAppts" | "Appointments" | "Ortho" | "OrthoChart" | "PatientNote" | "Insurance" | "Benefits" | "PatFields" | "PatRestrictions" | "Referrals" | "PayorType" | "Discharge" | "PopUps" | "Specialty" | "Tobacco" | "BrokenAppts" | "Allergies" | "Problems" | "Medications" | "TreatPlans" | "Images" | "Buttons";
  ChartModulePlanned: { AptNum: number; ItemOrder: number; Pattern: string; Note: string; ProcDescript: string; Procs: Array<{ ProcNum: number; ProcStatus: Schemas["ProcStatOfRow"] }>; Scheduled?: { AptNum: number; AptStatus: Schemas["ApptStatus"]; AptDateTime: string | null }; Release?: { ReleaseNum: number; State: "Waiting" | "Open" | "Exhausted" | "Booked" | "Expired"; Mode: "SelfSchedule" | "StaffSchedule"; WaitingFor: Array<string>; Urgency?: "Routine" | "Soon" | "Asap" | "ByDate"; DateLatest: string; BookedAptDateTime?: string; RuleName?: string } };
  ChartModuleProcNote: { ProcNoteNum: number; EntryDateTime: string | null; UserNum?: number; Note?: string; IsSigned?: boolean; UserNum2?: number; IsSigned2?: boolean };
  ChartModuleProcedure: { CodeNum: number; ProcStatus: Schemas["ProcStatOfRow"]; ProcTimeEnd?: string; DateTP?: string; DateEntryC?: string; ToothNum?: string; ToothRange?: string; Surf?: string; IsLingualClassV?: boolean; Dx?: number; Priority?: number; Prognosis?: number; ProcFee?: number; UnitQty?: number; BaseUnits?: number; ProcNumLab?: number; IsLocked?: boolean; HideGraphics?: boolean; IsHL7Sent?: boolean; AptNum?: number; AptDateTime?: string; PlannedAptNum?: number; Notes?: Array<Schemas["ChartModuleProcNote"]>; IsNoteLeftOut?: boolean; GroupProcNums?: Array<number>; MultiVisit?: Schemas["ProcedureMultiVisit"]; HasAdjustments?: boolean; HasPaySplits?: boolean; IsOnClaim?: boolean; PreauthClaimNums?: Array<number>; IsOnOrthoCase?: boolean; ETag?: string };
  ChartModuleRow: { ObjectType: Schemas["ChartModuleRowType"]; ObjectNum: number; PatNum?: number; Date: string | null; Time?: string; ProvNum?: number; ClinicNum?: number; UserNum?: number; Note?: string; IsNoteCut?: boolean; Signed?: "Partly" | "Yes"; Procedure?: Schemas["ChartModuleProcedure"]; Appointment?: { AptStatus: Schemas["ApptStatus"]; ProcDescript?: string; Pattern?: string; NextAptNum?: number }; Commlog?: { CommType?: number; CommSource?: Schemas["CommItemSource"]; DateTimeEnd?: string }; Task?: { TaskStatus: Schemas["TaskStatusEnum"]; TaskListNum?: number; TaskListPath?: string; AttachmentCount?: number; Notes?: Array<{ TaskNoteNum: number; UserNum?: number; DateTimeNote: string | null; Note: string }> }; Email?: { Subject?: string; SentOrReceived: Schemas["EmailSentOrReceived"]; HideIn?: Array<Schemas["HideInFlags"]>; HtmlType?: Schemas["EmailType"] }; LabCase?: { LaboratoryNum: number; LaboratoryName: string; IsLaboratoryGone?: boolean; LaboratoryPhone?: string; DateTimeDue?: string; DateTimeSent?: string; DateTimeRecd?: string; DateTimeChecked?: string }; Rx?: { RxType: Schemas["RxTypes"]; Drug?: string; Disp?: string; PharmacyNum?: number; DateTStamp?: string }; Sheet?: { SheetType: Schemas["SheetTypeEnum"]; SheetDefNum?: number; Description?: string; DocNum?: number; IsDeleted?: boolean }; EForm?: { Status: Schemas["EnumEFormStatus"]; Description?: string }; ChartLetter?: { ChartLetterStatus: Schemas["ChartLetterStatus"]; Description?: string } };
  ChartModuleRowType: "Appointment" | "EForm" | "Questionnaire" | "Procedure" | "Commlog" | "Task" | "Email" | "LabCase" | "Rx" | "Sheet" | "ChartLetter";
  ChartView: { ChartViewNum?: number; Description?: string; ItemOrder?: number; ProcStatuses?: Array<Schemas["ChartViewProcStat"]>; ObjectTypes?: Array<Schemas["ChartViewObjs"]>; ShowProcNotes?: boolean; IsAudit?: boolean; SelectedTeethOnly?: boolean; DatesShowing?: Schemas["ChartViewDates"]; IsTpCharting?: boolean };
  ChartViewDates: "All" | "Today" | "Yesterday" | "ThisYear" | "LastYear";
  ChartViewObjs: "None" | "Appointments" | "CommLog" | "CommLogFamily" | "Tasks" | "Email" | "LabCases" | "Rx" | "Sheets" | "CommLogSuperFamily" | "All";
  ChartViewProcStat: "None" | "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "All";
  ChartViewSave: { ChartViewNum?: number | null; Description?: string; ProcStatuses?: Array<Schemas["ChartViewProcStat"]>; ObjectTypes?: Array<Schemas["ChartViewObjs"]>; ShowProcNotes?: boolean; IsAudit?: boolean; SelectedTeethOnly?: boolean; DatesShowing?: Schemas["ChartViewDates"]; IsTpCharting?: boolean; DisplayFields: Array<Schemas["DisplayFieldSave"]> };
  ChartViewWhole: (Schemas["ChartView"]) & ({ DisplayFields?: Array<Schemas["DisplayField"]> });
  Claim: { ClaimNum?: number; PatNum?: number | null; DateService?: string | null; DateSent?: string | null; ClaimStatus?: string; DateReceived?: string | null; PlanNum?: number | null; ProvTreat?: number | null; ClaimFee?: number; InsPayEst?: number; InsPayAmt?: number; DedApplied?: number; PreAuthString?: string; IsProsthesis?: string; PriorDate?: string | null; ReasonUnderPaid?: string; ClaimNote?: string; ClaimType?: string; ProvBill?: number | null; ReferringProv?: number | null; RefNumString?: string; PlaceService?: Schemas["PlaceOfService"]; AccidentRelated?: string; AccidentDate?: string | null; AccidentST?: string; EmployRelated?: Schemas["YN"]; IsOrtho?: boolean; OrthoRemainM?: number; OrthoDate?: string | null; PatRelat?: Schemas["Relat"]; PlanNum2?: number | null; PatRelat2?: Schemas["Relat"]; WriteOff?: number; Radiographs?: number; ClinicNum?: number | null; ClaimForm?: number | null; AttachedImages?: number; AttachedModels?: number; AttachedFlags?: string; AttachmentID?: string; CanadianMaterialsForwarded?: string; CanadianReferralProviderNum?: string; CanadianReferralReason?: number; CanadianIsInitialLower?: string; CanadianDateInitialLower?: string | null; CanadianMandProsthMaterial?: number; CanadianIsInitialUpper?: string; CanadianDateInitialUpper?: string | null; CanadianMaxProsthMaterial?: number; InsSubNum?: number | null; InsSubNum2?: number | null; CanadaTransRefNum?: string; CanadaEstTreatStartDate?: string | null; CanadaInitialPayment?: number; CanadaPaymentMode?: number; CanadaTreatDuration?: number; CanadaNumAnticipatedPayments?: number; CanadaAnticipatedPayAmount?: number; PriorAuthorizationNumber?: string; SpecialProgramCode?: Schemas["EnumClaimSpecialProgram"]; UniformBillType?: string; MedType?: Schemas["EnumClaimMedType"]; AdmissionTypeCode?: string; AdmissionSourceCode?: string; PatientStatusCode?: string; CustomTracking?: number | null; DateResent?: string | null; CorrectionType?: Schemas["ClaimCorrectionType"]; ClaimIdentifier?: string; OrigRefNum?: string; ProvOrderOverride?: number | null; OrthoTotalM?: number; ShareOfCost?: number; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; OrderingReferralNum?: number | null; DateSentOrig?: string | null; DateIllnessInjuryPreg?: string | null; DateIllnessInjuryPregQualifier?: Schemas["DateIllnessInjuryPregQualifier"]; DateOther?: string | null; DateOtherQualifier?: Schemas["DateOtherQualifier"]; IsOutsideLab?: boolean; Narrative?: string; SeatHold?: Schemas["ClaimSeatHold"] | null; LegacySend?: Schemas["ClaimLegacySend"] | null };
  ClaimAnswers: Record<string, string>;
  ClaimAttach: { ClaimAttachNum?: number; ClaimNum?: number | null; DisplayedFileName?: string; ActualFileName?: string; ImageReferenceId?: number };
  ClaimCondCodeLog: { ClaimCondCodeLogNum?: number; ClaimNum?: number | null; Code0?: string; Code1?: string; Code2?: string; Code3?: string; Code4?: string; Code5?: string; Code6?: string; Code7?: string; Code8?: string; Code9?: string; Code10?: string };
  ClaimCorrectionType: "Original" | "Replacement" | "Void";
  ClaimCreateResult: { Claims: Array<Schemas["Claim"]>; Messages?: Array<string>; ErrorText?: string | null; ErrorTitle?: string | null; SeatHeldClaimNums?: Array<number> };
  ClaimEditData: { ClaimNum: number; PatNum: number; Claim: (Schemas["Claim"]) & ({ ETag: string }); PreparedClaimIdentifier: string | null; IsPreparedClaimIdentifierWithheld: boolean; IsPlanGone: boolean; ConditionCodes: Schemas["ClaimCondCodeLog"] | null; ValueCodes: Array<Schemas["ClaimValCodeLog"]>; Attachments: Array<(Schemas["ClaimAttach"]) & ({ ImgType: "Document" | "Radiograph" | "Photo" | "File" | "Attachment" | null })>; People: Array<Schemas["ClaimWindowPerson"]>; PatPlans: Array<Schemas["PatPlan"]>; InvalidPatPlans: Array<Schemas["PatPlanInvalid"]>; InsSubs: Array<Schemas["InsSub"]>; InsPlans: Array<Schemas["InsPlan"]>; ClaimProcs: Array<Schemas["ClaimProc"]>; OtherClaimProcs: Array<Schemas["ClaimProc"]>; Procedures: Array<Schemas["Procedure"]>; Totals: Schemas["ClaimEditTotals"]; Payments: Array<{ ClaimPaymentNum: number; CheckDate: string | null; PayType: number | null; InsPayAmt: number; CheckNum: string; BankBranch: string; Note: string; IsPartial: boolean; HasEob: boolean }>; Trackings: Array<Schemas["ClaimTracking"]>; Sending: Schemas["ClaimEditSending"]; Delivery: Schemas["ClearinghouseDelivery"] | null; DeliveryState: "NotThroughApi" | "Known" | "NotFound" | "Unknown"; EraEtransNums: Array<number>; HasPreAuthEob: boolean; MissingTeeth: Array<string>; ExtractedTeeth: Array<{ ToothNum: string; ProcDate: string | null }>; PaymentEntry?: { PayPlans: Array<Schemas["PayPlan"]>; BlueBookClaimProcNums: Array<number> }; OrthoBanding?: { ClaimNum: number | null }; SeatProcedures?: Array<{ ProcNum: number; ProcDate: string | null; CodeNum: number | null; ToothNum: string; ToothRange: string; ProvNum: number | null }>; ProcedureNotes?: Array<{ ProcNum: number; IsGroupNote: boolean; ProcDate: string | null; Note: string; UserNum: number | null; EntryDateTime: string | null }>; MedicalEob?: { DentalClaims: Array<{ ClaimNum: number; DateService: string | null; CarrierName: string }>; EobAttaches: Array<{ EobAttachNum: number; FileName: string }> }; Covers: Schemas["Covers"] };
  ClaimEditLock: { ClaimNum: number; Holder: Schemas["ClaimEditLockHolder"] | null; KeepSeconds: number; FreeMinutes: number };
  ClaimEditLockAnswer: (Schemas["ClaimEditLock"]) & ({ IsMine: boolean });
  ClaimEditLockHolder: { LockNum: number; UserNum: number; UserName: string; ComputerName: string; DateTimeTaken: string };
  ClaimEditLockRequest: { ComputerName: string };
  ClaimEditPart: "PaymentEntry" | "OrthoBanding" | "SeatProcedures" | "MedicalEob" | "ProcedureNotes";
  ClaimEditSave: { Claim: Schemas["ClaimUpdate"]; ClaimProcs?: Array<(Schemas["ClaimProcUpdate"]) & ({ ClaimProcNum: number; SecDateTEdit?: string | null })>; Attachments?: Array<{ DisplayedFileName?: string; ActualFileName: string; ImageReferenceId?: number; ImgType?: "Document" | "Radiograph" | "Photo" | "File" | "Attachment" | null }> | null; ValueCodes?: Array<{ ClaimField?: string; ValCode: string; ValAmount?: number; Ordinal?: number }> | null; ConditionCodes?: Record<string, string> | null; CorrectionType?: Schemas["ClaimCorrectionType"]; ClaimIdentifier?: string; OrigRefNum?: string; AttachedImages?: number; AttachedModels?: number; Recalculate?: boolean; IsNew?: boolean; Answers?: Schemas["ClaimAnswers"] };
  ClaimEditSending: { ClearinghouseNum: number | null; HqClearinghouseNum: number | null; CommBridge: Schemas["ClearinghouseBridge"] | null; Eformat: Schemas["ElectronicClaimFormat"] | null; IsAttachmentSendAllowed: boolean; NoSendElect: Schemas["NoSendElectType"]; Ordinal: number; CanSendElect: boolean; UnconfirmedSend: string | null; HasIcd9?: boolean };
  ClaimEditTotals: { FeeBilled: number; DedApplied: number; AllowedOverride: number; InsPayEst: number; InsPayAmt: number; WriteOff: number; PatPortion: number };
  ClaimEstimatePreview: { Items: Array<{ ProcIndex: number; ProcNum?: number | null; ScheduledFee?: number; ClaimProcs: Array<Schemas["ClaimProc"]> }> };
  ClaimEstimatePreviewRequest: { PatNum: number; Procedures: Array<{ ProcNum?: number | null; Procedure: Schemas["ProcedureUpdate"]; EstimateDate?: string | null; UseProcDateOnProc?: boolean; IsInitialEntry?: boolean }>; ClaimProcs?: Array<(Schemas["ClaimProcUpdate"]) & ({ ClaimProcNum?: number | null; ProcIndex: number; PlanNum: number; InsSubNum: number })>; History?: boolean; Cumulative?: boolean; OnlyRow?: boolean; TreatPlanNum?: number; AsOf?: string; SortByTooth?: boolean };
  ClaimFinding: { Kind: string; IsWarning: boolean; Text: string; Place?: string; Message?: string; HowToFix?: string };
  ClaimForm: { ClaimFormNum?: number; Description?: string; IsHidden?: boolean; FontName?: string; FontSize?: number; UniqueID?: string; PrintImages?: boolean; OffsetX?: number; OffsetY?: number; Width?: number; Height?: number };
  ClaimFormItem: { ClaimFormItemNum?: number; ClaimFormNum?: number; ImageFileName?: string; FieldName?: string; FormatString?: string; XPos?: number; YPos?: number; Width?: number; Height?: number };
  ClaimFormItemSave: { ClaimFormItemNum?: number | null; ImageFileName?: string; FieldName?: string; FormatString?: string; XPos?: number; YPos?: number; Width?: number; Height?: number };
  ClaimFormReassigned: { PlanCount: number };
  ClaimFormSave: { ClaimFormNum?: number | null; Description?: string; IsHidden?: boolean; FontName?: string; FontSize?: number; UniqueID?: string; PrintImages?: boolean; OffsetX?: number; OffsetY?: number; Width?: number; Height?: number; Items: Array<Schemas["ClaimFormItemSave"]> };
  ClaimFormWhole: (Schemas["ClaimForm"]) & ({ Items?: Array<Schemas["ClaimFormItem"]> });
  ClaimHistory: { Items: Array<Schemas["ClaimHistoryItem"]>; ItemsNext: string | null };
  ClaimHistoryItem: { EtransNum: number; DateTimeTrans: string | null; Etype: Schemas["EtransType"]; PatNum: number | null; PatName: string; CarrierName: string; Clearinghouse: string; ClaimNum: number | null; AckCode: string; Note: string; UserNum: number | null; OfficeSequenceNumber: number; CarrierTransCounter: number; TranSetId835: string; EtransMessageTextNum: number | null };
  ClaimLegacySend: { LegacySendNum: number; State: Schemas["LegacySendState"]; DateTimeBegun: string; DateTimeExpected: string; DateTimeSettled?: string | null; SettledBy?: "Result" | "Evidence" | "Person" | "Interrupted" | null; UserNum: number; UserName?: string | null; ComputerName: string; ClearinghouseNum?: number; BatchNumber?: number; EtransNum?: number | null; IsResend: boolean; Reason?: string | null };
  ClaimList: { Items: Array<Schemas["Claim"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClaimPaySplit: { ClaimNum: number; PatNum: number; PatName: string; CarrierName: string; DateService: string | null; ProvTreat: number | null; ClinicNum: number | null; ClaimStatus: string; ClaimIdentifier: string; FeeBilled: number; InsPayAmt: number };
  ClaimPaySplitList: { Items: Array<Schemas["ClaimPaySplit"]>; Covers: Schemas["Covers"] };
  ClaimPayment: { ClaimPaymentNum?: number; CheckDate?: string | null; CheckAmt?: number; CheckNum?: string; BankBranch?: string; Note?: string; ClinicNum?: number | null; DepositNum?: number | null; CarrierName?: string; DateIssued?: string | null; IsPartial?: boolean; PayType?: number | null; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; PayGroup?: number | null };
  ClaimPaymentAutoDeposit: { DateDeposit: string; Batch?: string; DepositAccountNum?: number };
  ClaimPaymentCreate: { CheckDate?: string | null; CheckAmt: number; CheckNum?: string; BankBranch?: string; Note?: string; ClinicNum?: number | null; DepositNum?: number | null; CarrierName?: string; DateIssued?: string | null; PayType?: number | null; PayGroup?: number | null };
  ClaimPaymentEditData: { ClaimPaymentNum: number; ClaimPayment: (Schemas["ClaimPayment"]) & ({ ETag: string }); HasEob: boolean; Deposit: { DepositNum: number; DateDeposit: string | null; DepositAccountNum: number | null; Amount: number; Batch: string; IsAuto: boolean } | null; Claims: Array<(Schemas["ClaimPaySplit"]) & ({ PaymentRow: number })>; TotalAttached: number; Covers: Schemas["Covers"]; SecondaryClaims?: Array<{ PatNum: number; PatName: string; ProcDate: string | null }> };
  ClaimPaymentEditPart: "SecondaryClaims";
  ClaimPaymentEntry: { Mode: "ByTotal" | "ByProcedure" | "Supplemental" | "InPlace"; InsPayAmt?: number; WriteOff?: number; DedApplied?: number; Procedures?: Array<{ ClaimProcNum: number; RowKey?: string | null; NewRow?: "Total" | "Supplemental" | "LabsTotal" | null; FromClaimProcNum?: number | null; Status?: "Received" | "Supplemental" | "Preauth" | "CapClaim" | null; InsPayEst?: number | null; ProvNum?: number | null; ProcDate?: string | null; DateCP?: string | null; CodeSent?: string | null; FeeBilled?: number | null; DedEstOverride?: number | null; InsEstTotalOverride?: number | null; PaidOtherInsOverride?: number | null; WriteOffEstOverride?: number | null; PayPlanNum?: number | null; ClaimPaymentTracking?: number | null; SecDateTEdit?: string | null; InsPayAmt?: number; WriteOff?: number; DedApplied?: number; AllowedOverride?: number | null; Remarks?: string }>; DateCP?: string; Answers?: Schemas["ClaimAnswers"] };
  ClaimPaymentList: { Items: Array<Schemas["ClaimPayment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClaimPaymentToCreate: (Schemas["ClaimPaymentCreate"]) & ({ AutoDeposit?: Schemas["ClaimPaymentAutoDeposit"]; SavedWithRequiredFieldsMissing?: boolean });
  ClaimPaymentToUpdate: (Schemas["ClaimPaymentUpdate"]) & ({ AutoDeposit?: Schemas["ClaimPaymentAutoDeposit"]; SavedWithRequiredFieldsMissing?: boolean });
  ClaimPaymentUpdate: { CheckDate?: string | null; CheckAmt?: number; CheckNum?: string; BankBranch?: string; Note?: string; ClinicNum?: number | null; DepositNum?: number | null; CarrierName?: string; DateIssued?: string | null; PayType?: number | null; PayGroup?: number | null; IsPartial?: boolean };
  ClaimProc: { ClaimProcNum?: number; ProcNum?: number | null; ClaimNum?: number | null; PatNum?: number | null; ProvNum?: number | null; FeeBilled?: number; InsPayEst?: number; DedApplied?: number; Status?: Schemas["ClaimProcStatus"]; InsPayAmt?: number; Remarks?: string; ClaimPaymentNum?: number | null; PlanNum?: number | null; DateCP?: string | null; WriteOff?: number; CodeSent?: string; AllowedOverride?: number; Percentage?: number; PercentOverride?: number; CopayAmt?: number; NoBillIns?: boolean; PaidOtherIns?: number; BaseEst?: number; CopayOverride?: number; ProcDate?: string | null; DateEntry?: string | null; LineNumber?: number; DedEst?: number; DedEstOverride?: number; InsEstTotal?: number; InsEstTotalOverride?: number; PaidOtherInsOverride?: number; EstimateNote?: string; WriteOffEst?: number; WriteOffEstOverride?: number; ClinicNum?: number | null; InsSubNum?: number | null; PaymentRow?: number; PayPlanNum?: number | null; ClaimPaymentTracking?: number | null; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; DateSuppReceived?: string | null; DateInsFinalized?: string | null; IsTransfer?: boolean; ClaimAdjReasonCodes?: string; IsOverpay?: boolean; Etrans835AttachNum?: number | null };
  ClaimProcEditData: { ClaimProcNum: number; PatNum: number; ClaimProc: (Schemas["ClaimProc"]) & ({ ETag: string }); Claim: Schemas["Claim"] | null; Procedure: Schemas["Procedure"] | null; OtherClaimProcsOfClaim: Array<Schemas["ClaimProc"]>; People: Array<Schemas["ClaimWindowPerson"]>; PatPlans: Array<Schemas["PatPlan"]>; InsSubs: Array<Schemas["InsSub"]>; InsPlans: Array<Schemas["InsPlan"]>; Benefits: Array<Schemas["Benefit"]>; SubstitutionLinks: Array<Schemas["SubstitutionLink"]>; Fees: { FeeSched: number | null; PpoFeeSched: number | null; AllowedFeeSched: number | null; SubstCodeNum: number | null; CarrierAllowed: number | null } | null; OtherInsurance: { Paid: number; BaseEst: number; WriteOff: number }; PayPlans: Array<Schemas["PayPlan"]>; InsBlueBookLogs: Array<Schemas["InsBlueBookLog"]>; NextInsBlueBookLog: Schemas["InsBlueBookLog"] | null; IsOrthoLinked: boolean; AptProvNum?: number | null; Covers: Schemas["Covers"] };
  ClaimProcList: { Items: Array<Schemas["ClaimProc"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClaimProcStatus: "NotReceived" | "Received" | "Preauth" | "Adjustment" | "Supplemental" | "CapClaim" | "Estimate" | "CapComplete" | "CapEstimate" | "InsHist";
  ClaimProcUpdate: { ProvNum?: number | null; FeeBilled?: number; InsPayEst?: number; DedApplied?: number; Status?: Schemas["ClaimProcStatus"]; InsPayAmt?: number; Remarks?: string; ClaimPaymentNum?: number | null; DateCP?: string | null; WriteOff?: number; CodeSent?: string; AllowedOverride?: number; Percentage?: number; PercentOverride?: number; CopayAmt?: number; NoBillIns?: boolean; PaidOtherIns?: number; BaseEst?: number; CopayOverride?: number; ProcDate?: string | null; LineNumber?: number; DedEst?: number; DedEstOverride?: number; InsEstTotal?: number; InsEstTotalOverride?: number; PaidOtherInsOverride?: number; EstimateNote?: string; WriteOffEst?: number; WriteOffEstOverride?: number; ClinicNum?: number | null; PaymentRow?: number; PayPlanNum?: number | null; ClaimPaymentTracking?: number | null; DateSuppReceived?: string | null; DateInsFinalized?: string | null; ClaimAdjReasonCodes?: string; IsOverpay?: boolean; Etrans835AttachNum?: number | null };
  ClaimSeatHold: { HoldNum: number; State: "Waiting" | "Released"; Group?: string | null; PrepDate: string; ProcNums: Array<number>; SeatCodes: Array<string>; WaitFrom?: string | null; SeatBooked?: { AptNum: number; AptDateTime: string } | null; AlertDate?: string | null; DateTimeCreated: string; Released?: Array<{ ProcNums: Array<number>; On: "Seat" | "PrepDate" | "ClaimGone"; SeatProcNum?: number | null; SeatDate?: string | null; ClaimNums?: Array<number>; UserNum?: number | null; DateTimeReleased: string }> };
  ClaimSeatHoldList: { Items: Array<Schemas["ClaimSeatHoldListItem"]>; ServerDateTime: Schemas["ServerDateTime"] };
  ClaimSeatHoldListItem: { ClaimNum: number; PatNum: number; ClinicNum?: number; Hold: Schemas["ClaimSeatHold"]; Alert?: "NotBooked" | "SeatMissed" | null; References?: Array<Schemas["RecordReference"]> };
  ClaimSeatHoldReleaseResult: { Claims: Array<Schemas["Claim"]> };
  ClaimSendResult: { Claims: Array<Schemas["Claim"]>; EtransNum?: number; BatchNumber?: number; ClearinghouseBatchNum?: number | null };
  ClaimSplitResult: { Claim: Schemas["Claim"]; NewClaim: Schemas["Claim"] };
  ClaimToSend: { ClaimNum: number; PatNum: number | null; PatName: string; ClaimStatus: "U" | "H" | "W" | "P" | "S" | "R" | "I"; DateService: string | null; CarrierName: string; CarrierNum: number | null; ClinicNum: number | null; ProvTreat: number | null; MedType: Schemas["EnumClaimMedType"]; ClearinghouseNum: number | null; NoSendElect: Schemas["NoSendElectType"]; Ordinal: number; CanSendElect: boolean; ProcCodes: Array<string>; CustomTracking: number | null; HasIcd9: boolean; UnconfirmedSend: string | null; LegacySend: Schemas["ClaimLegacySend"] | null; SecDateTEdit: string | null; Validation?: Schemas["ClaimValidation"] | null };
  ClaimTracking: { ClaimTrackingNum?: number; ClaimNum?: number | null; TrackingType?: Schemas["ClaimTrackingType"]; UserNum?: number | null; DateTimeEntry?: string | null; Note?: string; TrackingDefNum?: number | null; TrackingErrorDefNum?: number | null };
  ClaimTrackingList: { Items: Array<Schemas["ClaimTracking"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClaimTrackingType: "StatusHistory" | "ClaimUser" | "ClaimProcReceived";
  ClaimTrackingUpdate: { TrackingType?: Schemas["ClaimTrackingType"]; UserNum?: number | null; Note?: string; TrackingDefNum?: number | null; TrackingErrorDefNum?: number | null };
  ClaimUpdate: { PatNum?: number | null; DateService?: string | null; DateSent?: string | null; ClaimStatus?: string; DateReceived?: string | null; PlanNum?: number | null; ProvTreat?: number | null; PreAuthString?: string; IsProsthesis?: string; PriorDate?: string | null; ReasonUnderPaid?: string; ClaimNote?: string; ClaimType?: string; ProvBill?: number | null; ReferringProv?: number | null; RefNumString?: string; PlaceService?: Schemas["PlaceOfService"]; AccidentRelated?: string; AccidentDate?: string | null; AccidentST?: string; EmployRelated?: Schemas["YN"]; IsOrtho?: boolean; OrthoRemainM?: number; OrthoDate?: string | null; PatRelat?: Schemas["Relat"]; PlanNum2?: number | null; PatRelat2?: Schemas["Relat"]; Radiographs?: number; ClinicNum?: number | null; ClaimForm?: number | null; AttachedFlags?: string; AttachmentID?: string; CanadianMaterialsForwarded?: string; CanadianReferralProviderNum?: string; CanadianReferralReason?: number; CanadianIsInitialLower?: string; CanadianDateInitialLower?: string | null; CanadianMandProsthMaterial?: number; CanadianIsInitialUpper?: string; CanadianDateInitialUpper?: string | null; CanadianMaxProsthMaterial?: number; InsSubNum?: number | null; InsSubNum2?: number | null; CanadaTransRefNum?: string; CanadaEstTreatStartDate?: string | null; CanadaInitialPayment?: number; CanadaPaymentMode?: number; CanadaTreatDuration?: number; CanadaNumAnticipatedPayments?: number; CanadaAnticipatedPayAmount?: number; PriorAuthorizationNumber?: string; SpecialProgramCode?: Schemas["EnumClaimSpecialProgram"]; UniformBillType?: string; MedType?: Schemas["EnumClaimMedType"]; AdmissionTypeCode?: string; AdmissionSourceCode?: string; PatientStatusCode?: string; CustomTracking?: number | null; DateResent?: string | null; ProvOrderOverride?: number | null; OrthoTotalM?: number; ShareOfCost?: number; OrderingReferralNum?: number | null; DateSentOrig?: string | null; DateIllnessInjuryPreg?: string | null; DateIllnessInjuryPregQualifier?: Schemas["DateIllnessInjuryPregQualifier"]; DateOther?: string | null; DateOtherQualifier?: Schemas["DateOtherQualifier"]; IsOutsideLab?: boolean; Narrative?: string };
  ClaimValCodeLog: { ClaimValCodeLogNum?: number; ClaimNum?: number | null; ClaimField?: string; ValCode?: string; ValAmount?: number; Ordinal?: number };
  ClaimValidation: { ClaimNum: number; CanSend: boolean; MissingData: Array<string>; Warnings: Array<string>; Findings?: Array<Schemas["ClaimFinding"]>; AttachmentsIncompleteProcNums?: Array<number>; References?: Array<Schemas["RecordReference"]> };
  ClaimValidationList: { Items: Array<Schemas["ClaimValidation"]> };
  ClaimWindowPerson: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string };
  ClaimsMaintenanceCheckName: "DatesNoZeros" | "TablesWithClinicNumNegative" | "ClaimDeleteWithNoClaimProcs" | "ClaimWithInvalidInsSub" | "ClaimWithInvalidPatNum" | "ClaimWithInvalidProvTreat" | "ClaimWriteoffSum" | "ClaimPaymentCheckAmt" | "ClaimPaymentDetachMissingDeposit" | "ClaimProcEstimateAttachedToGroupNote" | "ClaimProcDateNotMatchCapComplete" | "ClaimProcDateNotMatchPayment" | "ClaimProcDeleteDroppedInsPlanEstimates" | "ClaimProcDeleteDuplicateEstimateForSameInsPlan" | "ClaimProcDeleteInvalidAdjustments" | "ClaimProcDeleteWithInvalidClaimNum" | "ClaimProcDeleteMismatchPatNum" | "ClaimProcDeleteEstimateWithInvalidProcNum" | "ClaimProcDeleteCapEstimateWithProcComplete" | "ClaimProcEstNoBillIns" | "ClaimProcEstWithInsPaidAmt" | "ClaimProcPatNumMissing" | "ClaimProcProvNumMissing" | "ClaimProcTotalPaymentWithInvalidDate" | "ClaimProcUpdateStatusWithInvalidClaim" | "ClaimProcWithInvalidClaimNum" | "ClaimProcWithInvalidClaimPaymentNum" | "ClaimProcWithInvalidPayPlanNum" | "ClaimProcWithInvalidProvNum" | "ClaimProcWithInvalidSubNum" | "CanadaClaimProcForWrongPatient" | "Etrans835MultipleForEtrans" | "Etrans835AttachWithInvalidClaimNum" | "EtransInvalidRotResponses" | "InsPlanInvalidNum" | "InsSubNumMismatchPlanNum" | "ClaimMissingProcedures" | "ClaimPaymentsNotPartialWithNoClaimProcs" | "ClaimProcPreauthNotMatchClaim" | "ClaimProcStatusNotMatchClaim" | "ClaimProcWriteOffNegative" | "ProcedurelogMultipleClaimProcForInsSub" | "ProcedurelogTpAttachedToClaim";
  ClaimsMaintenanceCheckResult: { Check: Schemas["ClaimsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  ClaimsOwner: { LegacyProgram: boolean; PreferenceExists: boolean; InFlight: { ClaimsQueued: number; DeliveriesOpen: number; ImportsRunning: boolean; LegacySendsOpen?: number }; SendingOnly?: boolean; OlderProgramComputers?: Array<string> };
  ClaimsToSend: { Items: Array<Schemas["ClaimToSend"]>; Covers: Schemas["Covers"] };
  ClassRequirementCount: { ProvNum: number; LName: string; FName: string; CountCompleted: number; Count: number };
  ClassRequirements: { SchoolClassNum: number; SchoolCourseNum: number; Items: Array<Schemas["ClassRequirementCount"]>; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  Clearinghouse: { ClearinghouseNum?: number; Description?: string; ExportPath?: string; Payors?: string; Eformat?: Schemas["ElectronicClaimFormat"]; ISA05?: string; SenderTIN?: string; ISA07?: string; ISA08?: string; ISA15?: string; ResponsePath?: string; LastBatchNumber?: number; SenderName?: string; SenderTelephone?: string; GS03?: string; ISA02?: string; ISA04?: string; ISA16?: string; SeparatorData?: string; SeparatorSegment?: string; ClinicNum?: number | null; HqClearinghouseNum?: number | null; IsEraDownloadAllowed?: Schemas["EraBehaviors"]; IsClaimExportAllowed?: boolean; IsAttachmentSendAllowed?: boolean; LocationID?: string; CommBridge?: Schemas["ClearinghouseBridge"]; HasLocationID?: boolean; HasISA02?: boolean; HasISA04?: boolean };
  ClearinghouseAddress: { Name: string; Attention?: string | null; Address: string; Address2?: string | null; City: string; State: string; Zip: string };
  ClearinghouseAttachmentLimits: { MaxFiles?: number | null; MaxTotalBytes?: number | null; MaxFileBytes?: number | null; ContentTypes?: Array<string>; Supported?: boolean };
  ClearinghouseBridge: "None" | "WebMD" | "BCBSGA" | "Renaissance" | "ClaimConnect" | "RECS" | "Inmediata" | "AOS" | "PostnTrack" | "ITRANS" | "Tesia" | "MercuryDE" | "ClaimX" | "DentiCal" | "EmdeonMedical" | "Claimstream" | "NHS" | "EDS" | "Ramq" | "EdsMedical" | "Lantek" | "ITRANS2" | "VyneDental" | "OpenPmsApi";
  ClearinghouseChannel: "Electronic" | "Fax" | "Mail";
  ClearinghouseDelivery: { DeliveryNum: number; BatchNum: number; ClaimIdentifier: string; ClaimNum?: number | null; PatNum?: number | null; PayerNum?: number | null; AttachmentNum?: number | null; State: Schemas["ClearinghouseDeliveryState"]; FailReason?: string | null; IsMixed?: boolean; MayBeWithPayer?: boolean | null; Parts: Array<Schemas["ClearinghouseDeliveryPart"]>; DateTimeCreated?: string; DateTStamp?: string };
  ClearinghouseDeliveryList: { Items: Array<Schemas["ClearinghouseDelivery"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClearinghouseDeliveryPart: { PartNum: number; Channel: Schemas["ClearinghouseChannel"]; Contents: Array<"Claim" | "Narrative" | "Images">; ImageNums?: Array<number>; State: Schemas["ClearinghouseDeliveryState"]; WhyThisChannel?: string | null; ConfirmationNumber?: string | null; FaxNum?: number | null; MailingNum?: number | null; Attempts?: number; FailReason?: string | null; MayBeWithPayer?: boolean | null; FailureClass?: Schemas["ClearinghouseFailureClass"] | null; FailureEvidence?: Schemas["ClearinghouseFailureEvidence"] | null; WorkerVersion?: string | null; WaitingFor?: "Person" | "Attachments" | "Site" | "WorkflowFix" | "WorkerRestart" | "RecentClaimsCheck" | null; AutoRetries?: number; RecentClaimsCheck?: Schemas["ClearinghouseRecentClaimsCheck"] | null; TransactionNum?: number | null; DateTimeSent?: string | null; DateTimeConfirmed?: string | null };
  ClearinghouseDeliveryState: "Pending" | "Sent" | "Confirmed" | "AwaitingMail" | "Mailed" | "Failed" | "Cancelled" | "Held";
  ClearinghouseEdit: { ClearinghouseNum: number; HasPassword: boolean; HasLocationID?: boolean; HasISA02?: boolean; HasISA04?: boolean; Description?: string; Eformat?: Schemas["ElectronicClaimFormat"]; Payors?: string; ISA02?: string; ISA04?: string; ISA05?: string; SenderTIN?: string; SenderName?: string; SenderTelephone?: string; ISA07?: string; ISA08?: string; ISA15?: string; GS03?: string; SeparatorData?: string; ISA16?: string; SeparatorSegment?: string; LoginID?: string; ExportPath?: string; ResponsePath?: string; CommBridge?: Schemas["ClearinghouseBridge"]; ModemPort?: number; ClientProgram?: string; LocationID?: string; IsClaimExportAllowed?: boolean; IsEraDownloadAllowed?: Schemas["EraBehaviors"]; IsAttachmentSendAllowed?: boolean; EnableXConnect?: boolean; Clinics: Array<{ ClinicNum: number; HasPassword: boolean; HasLocationID?: boolean; LoginID?: string; ExportPath?: string; ResponsePath?: string; ClientProgram?: string; LocationID?: string; SenderTIN?: string; SenderName?: string; SenderTelephone?: string; IsClaimExportAllowed?: boolean; IsEraDownloadAllowed?: Schemas["EraBehaviors"]; IsAttachmentSendAllowed?: boolean; EnableXConnect?: boolean }> };
  ClearinghouseFailureClass: "SiteDown" | "WorkflowFault" | "WorkerFault" | "Undecided" | "NeedsPerson" | "PayerRefused" | "MayBeWithPayer";
  ClearinghouseFailureEvidence: { Codes: Array<string>; HttpStatuses?: Array<number>; Step?: string | null; Probe?: "SiteDown" | "SiteUp" | null; DateTimeProbed?: string | null };
  ClearinghouseIntervention: { InterventionNum: number; Kind: "OneTimeCode" | "AcceptTerms" | "SecurityQuestion" | "SignInFailed" | "PageChanged" | "Other"; State: Schemas["ClearinghouseInterventionState"]; PayerNum?: number | null; Prompt: string; ExpectsResponse?: boolean; AlertNum?: number | null; WaitingItems?: number; DateTimeRaised: string; DateTimeExpires?: string | null; AnsweredByUserNum?: number | null; DateTimeAnswered?: string | null };
  ClearinghouseInterventionList: { Items: Array<Schemas["ClearinghouseIntervention"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClearinghouseInterventionState: "Open" | "Answered" | "Done" | "Dismissed" | "Expired";
  ClearinghouseMailing: { MailingNum: number; DeliveryNum: number; ClaimIdentifier?: string; ClaimNum?: number | null; PatNum?: number | null; PayerNum?: number | null; ClinicNum?: number | null; Address: Schemas["ClearinghouseAddress"]; Contents: Array<"ClaimForm" | "Eob" | "Images" | "Narrative" | "CoverLetter" | "Label">; ClaimFormName?: string | null; Pages?: number; State: Schemas["ClearinghouseMailingState"]; TrackingNumber?: string | null; DateMailed?: string | null; PrintedByUserNum?: number | null; MailedByUserNum?: number | null; CancelReason?: string | null; DateTimeCreated?: string };
  ClearinghouseMailingList: { Items: Array<Schemas["ClearinghouseMailing"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClearinghouseMailingState: "Waiting" | "Printed" | "Mailed" | "Cancelled";
  ClearinghousePayer: { PayerNum: number; Name: string; PayerIds: Array<string>; CarrierNums?: Array<number>; Channels: Array<Schemas["ClearinghousePayerChannel"]>; ChannelOrder?: Array<Schemas["ClearinghouseChannel"]>; FaxRadiographs?: boolean; TaxId?: string | null; TaxIdInUse?: string | null; AddressFrom?: "Carrier" | "Payer" | "None"; TaxIdFrom?: "Carrier" | "Payer" | "None"; AddressInUse?: Schemas["ClearinghouseAddress"] | null; AddressCarrierNum?: number | null; TaxIdCarrierNum?: number | null; AddressesDiffer?: boolean; TaxIdsDiffer?: boolean; ElectronicClaims?: "Held" | "Automatic"; Notes?: string | null; IsPracticeAdded?: boolean; DateTStamp?: string };
  ClearinghousePayerChannel: { Channel: Schemas["ClearinghouseChannel"]; Transactions: Array<Schemas["ClearinghouseTransactionKind"]>; State: "Ok" | "Degraded" | "Down" | "NeedsPerson" | "Disabled"; StateDetail?: string | null; AttachmentLimits?: Schemas["ClearinghouseAttachmentLimits"]; FaxNumber?: string | null; Address?: Schemas["ClearinghouseAddress"] | null; TypicalReplyTime?: string | null; RequestsPerHour?: number | null };
  ClearinghousePayerCreate: { Name: string; PayerIds?: Array<string>; CarrierNums?: Array<number>; FaxNumber?: string | null; Address?: Schemas["ClearinghouseAddress"] | null; TaxId?: string | null; Notes?: string | null };
  ClearinghousePayerList: { Items: Array<Schemas["ClearinghousePayer"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClearinghousePayerUpdate: { PayerIds?: Array<string>; CarrierNums?: Array<number>; FaxNumber?: string | null; Address?: Schemas["ClearinghouseAddress"] | null; ChannelOrder?: Array<Schemas["ClearinghouseChannel"]>; FaxRadiographs?: boolean; TaxId?: string | null; ElectronicClaims?: "Held" | "Automatic"; Notes?: string | null };
  ClearinghouseRecentClaimsCheck: { State: "Waiting" | "Found" | "NotFound" | "Unavailable"; DateTimeDue?: string | null; DateTimeChecked?: string | null; ConfirmationNumber?: string | null };
  ClearinghouseSave: { ClearinghouseNum?: number | null; Password?: string; Description: string; Eformat: Schemas["ElectronicClaimFormat"]; Payors?: string; ISA02?: string; ISA04?: string; ISA05?: string; SenderTIN?: string; SenderName?: string; SenderTelephone?: string; ISA07?: string; ISA08?: string; ISA15?: string; GS03?: string; SeparatorData?: string; ISA16?: string; SeparatorSegment?: string; LoginID?: string; ExportPath?: string; ResponsePath?: string; CommBridge?: Schemas["ClearinghouseBridge"]; ModemPort?: number; ClientProgram?: string; LocationID?: string; IsClaimExportAllowed?: boolean; IsEraDownloadAllowed?: Schemas["EraBehaviors"]; IsAttachmentSendAllowed?: boolean; EnableXConnect?: boolean; Clinics?: Array<{ ClinicNum: number; Password?: string; LoginID?: string; ExportPath?: string; ResponsePath?: string; ClientProgram?: string; LocationID?: string; SenderTIN?: string; SenderName?: string; SenderTelephone?: string; IsClaimExportAllowed?: boolean; IsEraDownloadAllowed?: Schemas["EraBehaviors"]; IsAttachmentSendAllowed?: boolean; EnableXConnect?: boolean }> };
  ClearinghouseTransactionKind: "Claims837" | "Eligibility270" | "ClaimStatus276" | "Remittance835" | "Attachments" | "UnsolicitedStatus277";
  Clinic: { ClinicNum?: number; Description?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; BillingAddress?: string; BillingAddress2?: string; BillingCity?: string; BillingState?: string; BillingZip?: string; PayToAddress?: string; PayToAddress2?: string; PayToCity?: string; PayToState?: string; PayToZip?: string; Phone?: string; BankNumber?: string; DefaultPlaceService?: Schemas["PlaceOfService"]; InsBillingProv?: number | null; Fax?: string; EmailAddressNum?: number | null; DefaultProv?: number | null; IsMedicalOnly?: boolean; UseBillAddrOnClaims?: boolean; Region?: number | null; ItemOrder?: number; IsInsVerifyExcluded?: boolean; Abbr?: string; IsConfirmEnabled?: boolean; IsHidden?: boolean; ExternalID?: number; SchedNote?: string; HasProcOnRx?: boolean; TimeZone?: string; EmailAliasOverride?: string };
  ClinicPrefsSaved: { Changed: Array<{ PrefName: string; ValueString: string | null }> };
  ClinicSaveRequest: { ClinicNum?: number | null; Clinic?: Schemas["ClinicUpdate"]; MedLabAccountNum?: string | null; SpecialtyDefNums?: Array<number>; DefaultBillingType?: number | null; IsBenefitToPatient?: boolean; AutoReceiveNoAssign?: boolean | null };
  ClinicUpdate: { Description?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; BillingAddress?: string; BillingAddress2?: string; BillingCity?: string; BillingState?: string; BillingZip?: string; PayToAddress?: string; PayToAddress2?: string; PayToCity?: string; PayToState?: string; PayToZip?: string; Phone?: string; BankNumber?: string; DefaultPlaceService?: Schemas["PlaceOfService"]; InsBillingProv?: number | null; Fax?: string; EmailAddressNum?: number | null; DefaultProv?: number | null; IsMedicalOnly?: boolean; UseBillAddrOnClaims?: boolean; Region?: number | null; ItemOrder?: number; IsInsVerifyExcluded?: boolean; Abbr?: string; IsConfirmEnabled?: boolean; IsHidden?: boolean; ExternalID?: number; SchedNote?: string; HasProcOnRx?: boolean; TimeZone?: string; EmailAliasOverride?: string };
  ClinicWhole: { Clinic: Schemas["Clinic"]; MedLabAccountNum: string | null; SpecialtyDefNums: Array<number>; DefaultBillingType: number | null; IsBenefitToPatient: boolean; AutoReceiveNoAssign: boolean | null };
  ClinicalMaintenanceCheckName: "AllergyWithInvalidAllergyDef" | "DatesNoZeros" | "DiseaseWithInvalidDiseaseDef" | "EduResourceInvalidDiseaseDefNum" | "Icd9InvalidCodes" | "MedicationPatWithInvalidMedNum" | "MedicationWithInvalidGenericNum" | "OrthoChartDeleteDuplicates" | "OrthoChartFieldsWithoutValues" | "PerioMeasureDuplicateMissingTeeth" | "PerioMeasureWithInvalidIntTooth" | "PreferenceAllergiesIndicateNone" | "PreferenceMedicationsIndicateNone" | "PreferenceProblemsIndicateNone" | "RxAlertBadAllergyDefNum" | "SpecialCharactersInNotes" | "SummaryOfCaresWithoutReferralsAttached" | "ToothChartInvalidDrawingSegments" | "ToothChartInvalidInitialTypes";
  ClockEvent: { ClockEventNum?: number; EmployeeNum?: number | null; TimeEntered1?: string | null; TimeDisplayed1?: string | null; ClockStatus?: Schemas["TimeClockStatus"]; Note?: string; TimeEntered2?: string | null; TimeDisplayed2?: string | null; OTimeHours?: string; OTimeAuto?: string; Adjust?: string; AdjustAuto?: string; AdjustIsOverridden?: boolean; Rate2Hours?: string; Rate2Auto?: string; ClinicNum?: number | null; Rate3Hours?: string; Rate3Auto?: string; IsWorkingHome?: boolean };
  ClockEventChange: (Schemas["ClockEventUpdate"]) & ({ Answers?: Record<string, "Yes" | "No"> });
  ClockEventPunched: { ClockEvents: Array<Schemas["ClockEvent"]>; ClockStatus: string; DateTime: string; HasPayPeriod: boolean; IsGivenUp: boolean; Refusal?: string | null };
  ClockEventShown: (Schemas["ClockEvent"]) & ({ ETag?: string });
  ClockEventTimecard: { EmployeeNum: number; DateStart: string; DateEnd: string; ClockEvents: Array<Schemas["ClockEventShown"]>; TimeAdjusts: Array<Schemas["TimeAdjustShown"]>; Days: Array<Schemas["ClockEventTimecardTotals"]>; Totals: Schemas["ClockEventTimecardTotals"]; PayPeriodNote?: string | null; WeekBefore?: string };
  ClockEventTimecardList: { Items: Array<Schemas["ClockEventTimecard"]>; Results?: Array<{ EmployeeNum: number; Part: "Daily" | "Weekly"; Result: "Calculated" | "Exempt" | "Errors"; Message: string | null }>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ClockEventTimecardTotals: { Date: string | null; Worked: string; Breaks: string; Regular: string; Overtime: string; Rate2: string; Rate3: string; Pto: string; Adjust?: string; ProtectedLeave?: string };
  ClockEventUpdate: { EmployeeNum?: number | null; TimeDisplayed1?: string | null; ClockStatus?: Schemas["TimeClockStatus"]; Note?: string; TimeDisplayed2?: string | null; OTimeHours?: string; Adjust?: string; AdjustIsOverridden?: boolean; Rate2Hours?: string; ClinicNum?: number | null; Rate3Hours?: string; IsWorkingHome?: boolean };
  ClockEventsCleared: { ClockEventNums: Array<number>; TimeAdjustNums: Array<number> };
  ClockState: { EmployeeNum: number; LastClockStatus: "Home" | "Lunch" | "Break" | null; IsOpen: boolean; Until: string | null; ClockedOut: string | null };
  ClockStates: { Items: Array<Schemas["ClockState"]> };
  CloneCoverageResult: { Changed: boolean; Lines: Array<string>; Kept: Array<number> };
  CodeGroup: { CodeGroupNum?: number; GroupName?: string; ProcCodes?: string; ItemOrder?: number; CodeGroupFixed?: Schemas["EnumCodeGroupFixed"]; IsHidden?: boolean; ShowInAgeLimit?: boolean; ShowInFrequency?: boolean; ShowInOther?: boolean; ShowInHistory?: boolean; HistProcCode?: string; IsPerioFourQuads?: boolean };
  CodeGroupListItem: { CodeGroupNum?: number | null; GroupName: string; ProcCodes: string; CodeGroupFixed: Schemas["EnumCodeGroupFixed"]; IsHidden: boolean; ShowInAgeLimit: boolean; ShowInFrequency: boolean; ShowInOther: boolean; ShowInHistory: boolean; HistProcCode: string; IsPerioFourQuads: boolean };
  CodeGroupWholeList: { Items: Array<Schemas["CodeGroup"]> };
  CodeGroupWholeListUpdate: { Items: Array<Schemas["CodeGroupListItem"]> };
  CodeSystem: { CodeSystemNum?: number; CodeSystemName?: string; VersionCur?: string; VersionAvail?: string; HL7OID?: string; Note?: string };
  CodeSystemList: { Items: Array<Schemas["CodeSystem"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommBooking: { State: Schemas["CommBookingState"]; AptNum: number | null; AptDateTime: string | null };
  CommBookingState: "None" | "Scheduled" | "FirstVisitDone";
  CommCall: { CallNum: number; ExternalId?: string; ContactNum?: number | null; ContactName?: string | null; PatNum?: number | null; LineNum?: number | null; Direction: Schemas["CommDirection"]; State: Schemas["CommCallState"]; Outcome?: Schemas["CommCallOutcome"] | null; Phone?: string | null; CallerName?: string | null; PressedMenu?: boolean; Extension?: string | null; AnsweredByUserNum?: number | null; AnsweredByComputerNum?: number | null; DateTimeStart: string; DateTimeAnswered?: string | null; DateTimeEnd?: string | null; Duration?: string | null; HasRecording?: boolean; VoicemailNum?: number | null; PlacedCallNum?: number | null; DateTStamp?: string };
  CommCallList: { Items: Array<Schemas["CommCall"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommCallOutcome: "GreetingHangup" | "RingHangup" | "AnsweredByService" | "AnsweredByStaff" | "MenuVoicemail" | "MenuVoicemailEmpty" | "DirectVoicemail" | "DirectVoicemailEmpty" | "OutboundAnswered" | "OutboundUnanswered" | "Other";
  CommCallState: "Ringing" | "Answered" | "Ended";
  CommClassifyRequest: { Stage: Schemas["CommContactStage"]; LostReason?: Schemas["CommLostReason"] | null; IsCorrection?: boolean };
  CommContact: { ContactNum: number; ETag?: string; Phone: string | null; OtherPhones?: Array<string>; IsNoCallerId: boolean; DisplayName?: string; FName?: string | null; LName?: string | null; Preferred?: string | null; Email?: string | null; Birthdate?: string | null; Gender?: "Female" | "Male" | "Unknown" | null; Address?: string | null; Address2?: string | null; City?: string | null; State?: string | null; Zip?: string | null; ReferralSource?: string | null; IsReferralSourceListed?: boolean | null; Category: Schemas["CommContactCategory"]; CategorySource?: "Staff" | "Automatic" | null; ProspectStatus?: Schemas["CommProspectStatus"] | null; ProspectSince?: string | null; LostReason?: Schemas["CommLostReason"] | null; Stage: Schemas["CommContactStage"]; PatNum?: number | null; LinkedHow?: Schemas["CommLinkedHow"] | null; PatientName?: string | null; MatchReason?: Schemas["CommMatchReason"] | null; CallerName?: string | null; DismissedPatNums?: Array<number>; AssignedUserNum?: number | null; FollowUpAt?: string | null; IsOptedOut?: boolean | null; OpenInboxReasons?: Array<Schemas["CommInboxReason"]>; DateTimeLastInbound?: string | null; DateTimeLastActivity?: string | null; DateTimeCreated: string; CreatedFrom?: "Call" | "Text" | "Staff" | "Import"; Contacted?: Schemas["CommContacted"]; Booking?: Schemas["CommBooking"]; DateTStamp?: string };
  CommContactCategory: "Unreviewed" | "Prospect" | "Patient" | "Business" | "Spam";
  CommContactCreate: { Phone: string; FName?: string; LName?: string };
  CommContactList: { Items: Array<Schemas["CommContact"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommContactSearch: { Q?: string | null; Phone?: string | null; Stage?: Schemas["CommContactStage"] | null; Category?: Schemas["CommContactCategory"] | null; ProspectStatus?: Schemas["CommProspectStatus"] | null; AssignedUserNum?: number | null; FollowUpDue?: boolean | null; Contacted?: Schemas["CommContactedState"] | null; Booking?: Schemas["CommBookingState"] | null; ReferralSource?: string | null; PatNum?: number | null; Sort?: "Heard" | "Name" | "Added" | "FollowUp" | "Status" | "Source" | null; DateTStamp?: string | null; Offset?: number | null; Limit?: number | null };
  CommContactSearchResult: { Items: Array<Schemas["CommContact"]>; HasMore: boolean; ServerDateTime: Schemas["ServerDateTime"] };
  CommContactStage: "New" | "Lead" | "Patient" | "NewPatient" | "ExistingPatient" | "Lost" | "Spam" | "Business";
  CommContactUpdate: { FName?: string | null; LName?: string | null; Preferred?: string | null; Email?: string | null; Birthdate?: string | null; Gender?: "Female" | "Male" | "Unknown" | null; Address?: string | null; Address2?: string | null; City?: string | null; State?: string | null; Zip?: string | null; ReferralSource?: string | null; AssignedUserNum?: number | null; FollowUpAt?: string | null };
  CommContacted: { State: Schemas["CommContactedState"]; DateTime: string | null };
  CommContactedState: "NotYet" | "Tried" | "Reached";
  CommDirection: "Inbound" | "Outbound";
  CommFax: { FaxNum: number; Direction: Schemas["CommDirection"]; FaxNumber: string; LineNum?: number | null; PatNum?: number | null; ClaimNum?: number | null; Resource?: string | null; Recipient?: string | null; Pages?: number | null; State: Schemas["CommFaxState"]; Attempts?: number; FailReason?: string | null; RemoteId?: string | null; ProviderReference?: string | null; IsFiled?: boolean; DocNum?: number | null; Note?: string | null; SentByUserNum?: number | null; DateTimeCreated: string; DateTimeConfirmed?: string | null; DateTStamp?: string };
  CommFaxList: { Items: Array<Schemas["CommFax"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommFaxState: "Queued" | "Sending" | "Sent" | "Failed" | "Received";
  CommInboxItem: { InboxItemNum: number; ContactNum: number; Reason: Schemas["CommInboxReason"]; IsOpen: boolean; DateTimeOpened: string; DateTimeLastEvent: string; EventResources?: Array<string>; NoteNum?: number | null; Resolution?: Schemas["CommInboxResolution"] | null; ResolvedByUserNum?: number | null; ResolutionNote?: string | null; ClosedByResource?: string | null; DateTimeResolved?: string | null };
  CommInboxItemList: { Items: Array<Schemas["CommInboxItem"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommInboxList: { Items: Array<Schemas["CommInboxRow"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommInboxReason: "NewNumber" | "MissedCall" | "AnsweredByService" | "Voicemail" | "InboundText" | "RepeatHangup" | "FollowUpDue" | "CallNote" | "PutInInbox" | "IncomingFax" | "WebMessage";
  CommInboxResolution: "Responded" | "Booked" | "Handled" | "MarkedSpam" | "NotALead" | "FollowUpChanged" | "Noted" | "Filed";
  CommInboxRow: { Contact: Schemas["CommContact"]; Items: Array<Schemas["CommInboxItem"]>; DateTimeWaitingSince: string; LatestInbound?: string | null; LatestInboundSummary?: string | null; LatestInboundAnsweredByUserNum?: number | null; LatestInboundAnsweredByComputerNum?: number | null; IsOnCallNow?: boolean; CallerName?: string | null };
  CommItemMode: "None" | "Email" | "Mail" | "Phone" | "InPerson" | "Text" | "EmailAndText" | "PhoneAndText" | "Fax";
  CommItemSource: "User" | "WebSched" | "ProgramLink" | "ApptReminder" | "EServices" | "SupplementalBackup" | "ApptThankYou" | "FHIR" | "NewPatThankYou" | "MsgToPay" | "MassEmail";
  CommLine: { LineNum: number; Name: string; PhoneNumber: string; ClinicNum?: number | null; CanCall: boolean; CanText: boolean; CanFax: boolean; IsDefaultForTexts?: boolean; TextsPerDay?: number | null; MaxPictureBytes?: number | null; State: "Ok" | "Degraded" | "Down" | "Disabled"; StateDetail?: string | null };
  CommLineList: { Items: Array<Schemas["CommLine"]> };
  CommLinkedHow: "Created" | "Linked" | "AutoMatched" | "AutoBooked";
  CommLiveCall: { CallNum: number; LineNum?: number | null; State: "Ringing" | "Answered"; Phone?: string | null; CallerName?: string | null; ContactNum?: number | null; ContactName?: string | null; PatNum?: number | null; AnsweredByUserNum?: number | null; AnsweredByComputerNum?: number | null; DateTimeStart: string };
  CommLiveCallList: { Items: Array<Schemas["CommLiveCall"]>; IsStale: boolean; IsEnabled?: boolean; DateTimeRead?: string | null; ServerDateTime: Schemas["ServerDateTime"] };
  CommLostReason: "InNetworkOnly" | "PublicCoverage" | "InsuranceNotTaken" | "TreatmentNotOffered" | "TooFar" | "Cost" | "ChoseElsewhere" | "NoResponse" | "Other";
  CommMatchReason: "PracticeLine" | "Business" | "ActiveChart" | "UpcomingAppointment" | "OnlineRegistration" | "Booked" | "CameBack" | "ChartGone";
  CommNote: { NoteNum: number; ETag?: string; ContactNum: number; CallNum?: number | null; TextNum?: number | null; AuthorUserNum: number; Body: string; RevisionCount?: number; DateTimeCreated: string; DateTimeModified?: string | null };
  CommNoteCreate: { ContactNum: number; CallNum?: number | null; TextNum?: number | null; Body: string; PutInInbox?: boolean };
  CommNoteList: { Items: Array<Schemas["CommNote"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommNoteRevision: { NoteNum: number; Body: string; DateTimeReplaced: string; ReplacedByUserNum: number };
  CommOptOut: { OptOutNum: number; Channel: Schemas["CommOptOutChannel"]; Address: string; State: "OptedOut" | "OptedIn"; Source: "Keyword" | "UnsubscribeLink" | "Staff" | "Provider" | "Bounce" | "Patient"; Keyword?: string | null; TextNum?: number | null; PatNums?: Array<number>; UserNum?: number | null; Note?: string | null; DateTimeChanged: string };
  CommOptOutChannel: "Text" | "Email";
  CommOptOutCreate: { Channel: Schemas["CommOptOutChannel"]; Address: string; State: "OptedOut" | "OptedIn"; Note?: string };
  CommOptOutRecorded: (Schemas["CommOptOut"]) & ({ OptOutText?: Schemas["OptOutText"] });
  CommPatientCandidate: { PatNum: number; Name?: string; Birthdate?: string | null; PatStatus?: string; Guarantor?: number | null; MatchedOn: Array<"Phone" | "Name" | "Email"> };
  CommPhoneLookup: { Phone: string };
  CommPhoneMatch: { Phone: string | null; IsPracticeLine: boolean; IsTollFree?: boolean; IsTextable: boolean; Contact?: Schemas["CommContact"] | null; Patients: Array<{ PatNum: number; Name: string; PatStatus?: string; PhoneField: "HmPhone" | "WkPhone" | "WirelessPhone"; HasUpcomingAppointment?: boolean; TxtMsgOk?: string }>; Businesses: Array<{ Kind: "Carrier" | "Referral" | "Pharmacy"; Key: number; Name: string }> };
  CommProspectStatus: "Open" | "Converted" | "Lost";
  CommSendCheck: { Allowed: boolean; Code?: string | null; NeedsQuietHoursConfirmation?: boolean; Phone?: string | null; RemainingToday?: number | null };
  CommSentBy: "Staff" | "Workflow" | "Other" | "Unverified";
  CommSentOrReceived: "Neither" | "Sent" | "Received";
  CommSettings: { InboxClosedDays?: number; InboxAmberMinutes?: number; InboxRedMinutes?: number; TextPollSeconds?: number | null; ExcludedUserNames?: Array<string>; LeadSources?: Array<string>; TextCatchUpDays?: number; TextRetrySeconds?: number; TextReadSeconds?: number; TextNotifySeconds?: number; UnsubscribePageUrl?: string; EmailLayout?: boolean; EmailLayoutWebsiteUrl?: string; EmailLayoutHeaderColor?: string; DateTimeModified?: string | null };
  CommSourceStatus: { Source: "CallHistory" | "LiveCalls" | "Texts" | "Email" | "Fax" | "ChartMatching" | "Inbox"; State: "Ok" | "Stale" | "Failing" | "Disabled"; DateTimeLastSuccess?: string | null; DateTimeLastRun?: string | null; LastError?: string | null; DateTimeLastError?: string | null; ConsecutiveFailures?: number; LastWarning?: string | null; UnparsedRecords?: number; StoredRecords?: number | null; DateTimeLastWarning?: string | null };
  CommText: { TextNum: number; ContactNum?: number | null; PatNum?: number | null; LineNum?: number | null; ClinicNum?: number | null; Direction: Schemas["CommDirection"]; Channel: "Sms" | "Mms"; Phone: string; Body: string; Media?: Array<{ MediaIndex: number; ContentType: string; Bytes?: number | null }>; HasPicture?: boolean; Keyword?: "Stop" | "Start" | "Help" | null; State: Schemas["CommTextState"]; ErrorCode?: string | null; SentBy?: Schemas["CommSentBy"] | null; SentByUserNum?: number | null; RunItemNum?: number | null; Purpose?: string | null; ProviderMessageId?: string | null; Segments?: number | null; DateTime: string; DateTimeDelivered?: string | null; DateTStamp?: string };
  CommTextList: { Items: Array<Schemas["CommText"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommTextRecipient: { ContactNum?: number | null; PatNum?: number | null; Phone?: string | null };
  CommTextSend: { ContactNum?: number | null; PatNum?: number | null; Phone?: string | null; LineNum?: number | null; Body: string; AllowQuietHours?: boolean };
  CommTextState: "Sending" | "Sent" | "Delivered" | "Failed" | "Unknown" | "Received";
  CommTimelineChange: { Action: string; From?: string | null; To?: string | null; PatNum?: number | null; FollowUpAt?: string | null; AssigneeUserNum?: number | null; Reason?: string | null; Fields?: Array<string>; BookedBy?: "Staff" | "Online" | "AnsweringService" | null; EmailLeftOut?: boolean | null; GuarantorSet?: boolean | null; NowPatNum?: number | null; NowMatched?: boolean | null };
  CommTimelineEntry: { Kind: Schemas["CommTimelineKind"]; DateTime: string; Resource: string; Key?: number; Direction?: Schemas["CommDirection"] | null; Summary?: string; UserNum?: number | null; ComputerNum?: number | null; PatNum?: number | null; RelatedResource?: string | null; Notes?: Array<Schemas["CommNote"]>; Change?: Schemas["CommTimelineChange"] | null };
  CommTimelineKind: "Call" | "PlacedCall" | "Voicemail" | "Text" | "Email" | "Fax" | "Note" | "Change" | "InboxItem";
  CommTimelineList: { Items: Array<Schemas["CommTimelineEntry"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommVoicemail: { VoicemailNum: number; CallNum: number; ContactNum?: number | null; ContactName?: string | null; PatNum?: number | null; LineNum?: number | null; Phone?: string | null; Mailbox?: string | null; Duration?: string | null; Transcript?: string | null; HeardByUserNums?: Array<number>; IsAvailable?: boolean; DateTimeLeft: string };
  CommVoicemailList: { Items: Array<Schemas["CommVoicemail"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  Commlog: { CommlogNum?: number; PatNum?: number | null; CommDateTime?: string | null; CommType?: number | null; Note?: string; Mode_?: Schemas["CommItemMode"]; SentOrReceived?: Schemas["CommSentOrReceived"]; UserNum?: number | null; Signature?: string; SigIsTopaz?: boolean; DateTStamp?: string | null; DateTimeEnd?: string | null; CommSource?: Schemas["CommItemSource"]; ProgramNum?: number | null; DateTEntry?: string | null; ReferralNum?: number | null; CommReferralBehavior?: Schemas["EnumCommReferralBehavior"] };
  CommlogBatch: { Origin: "Window" | "Autosave" | "RecallList" | "ReactivationList" | "TextMessage" | "Appointment" | "Postcard" | "Letter" | "DiscountPlan" | "RepeatingCharge" | "Import" | "Referral"; Items: Array<Schemas["CommlogItem"]> };
  CommlogBatchResult: { Items: Array<{ Commlog: Schemas["Commlog"]; Created: boolean }> };
  CommlogChange: (Schemas["CommlogUpdate"]) & ({ Drawn?: Schemas["CommlogDrawn"]; OfNewEntry?: "Autosave" | "Save" });
  CommlogCreate: { PatNum?: number | null; CommDateTime: string | null; CommType?: number | null; Note: string; Mode_: Schemas["CommItemMode"]; SentOrReceived: Schemas["CommSentOrReceived"]; UserNum?: number | null; Signature?: string; SigIsTopaz?: boolean; DateTimeEnd?: string | null; CommSource?: Schemas["CommItemSource"]; ProgramNum?: number | null; ReferralNum?: number | null; CommReferralBehavior?: Schemas["EnumCommReferralBehavior"] };
  CommlogDrawn: { Strokes: Array<Array<Array<number>>>; BoxWidth?: number; BoxHeight?: number };
  CommlogHist: { CommlogHistNum?: number; HistSource?: Schemas["CommlogHistSource"]; DateTStamp?: string | null; DateTEntry?: string | null; CommlogNum?: number; PatNum?: number; CommDateTime?: string | null; CommType?: number; Note?: string; Mode_?: Schemas["CommItemMode"]; SentOrReceived?: Schemas["CommSentOrReceived"]; UserNum?: number; Signature?: string; DateTimeEnd?: string | null; CommSource?: Schemas["CommItemSource"]; ProgramNum?: number; ReferralNum?: number; CommReferralBehavior?: Schemas["EnumCommReferralBehavior"] };
  CommlogHistList: { Items: Array<Schemas["CommlogHist"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommlogHistSource: "WrapUp";
  CommlogItem: { PatNum?: number | null; ReferralNum?: number | null; CommDateTime?: string | null; TypeAuto?: "APPT" | "FIN" | "RECALL" | "MISC" | "TEXT" | "ODHQ" | "REACT" | "FHIR" | null; CommType?: number | null; Mode_: Schemas["CommItemMode"]; SentOrReceived: Schemas["CommSentOrReceived"]; Note: string; DateTimeEnd?: string | null; CommSource?: Schemas["CommItemSource"]; ProgramNum?: number | null; CommReferralBehavior?: Schemas["EnumCommReferralBehavior"] };
  CommlogList: { Items: Array<Schemas["Commlog"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CommlogNew: (Schemas["CommlogCreate"]) & ({ Autosave?: boolean; Drawn?: Schemas["CommlogDrawn"] });
  CommlogUndoCount: { Count: number };
  CommlogUndoResult: { DeletedCount: number };
  CommlogUpdate: { PatNum?: number | null; CommDateTime?: string | null; CommType?: number | null; Note?: string; Mode_?: Schemas["CommItemMode"]; SentOrReceived?: Schemas["CommSentOrReceived"]; UserNum?: number | null; Signature?: string; SigIsTopaz?: boolean; DateTimeEnd?: string | null; CommSource?: Schemas["CommItemSource"]; ProgramNum?: number | null; ReferralNum?: number | null; CommReferralBehavior?: Schemas["EnumCommReferralBehavior"] };
  Computer: { ComputerNum?: number; CompName?: string; LastHeartBeat?: string | null };
  ComputerPref: { ComputerPrefNum?: number; ComputerName?: string; GraphicsUseHardware?: boolean; GraphicsSimple?: Schemas["DrawingMode"]; AtoZpath?: string; TaskKeepListHidden?: boolean; TaskDock?: number; TaskX?: number; TaskY?: number; DirectXFormat?: string; ScanDocSelectSource?: boolean; ScanDocShowOptions?: boolean; ScanDocDuplex?: boolean; ScanDocGrayscale?: boolean; ScanDocResolution?: number; ScanDocQuality?: number; ClinicNum?: number | null; ApptViewNum?: number | null; PatSelectSearchMode?: Schemas["SearchMode"]; NoShowLanguage?: boolean; NoShowDecimal?: boolean; ComputerOS?: Schemas["PlatformOD"]; GraphicsUseDirectX11?: Schemas["YN"]; Zoom?: number; VideoRectangle?: string; CreditCardTerminalId?: string };
  ComputerPrefList: { Items: Array<Schemas["ComputerPref"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ConditionOperator: "Equals" | "NotEquals" | "GreaterThan" | "LessThan" | "GreaterThanOrEqual" | "LessThanOrEqual";
  ConfirmationList: { Items: Array<Schemas["ConfirmationListRow"]>; Patients: Array<Schemas["ConfirmationListPatient"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  ConfirmationListPatient: { PatNum: number; Guarantor: number; LName: string; FName: string; MiddleI: string; Preferred: string; AgeYears?: number | null; ClinicNum: number | null; PriProv: number | null; HmPhone: string; WkPhone: string; WirelessPhone: string; TxtMsgOk: Schemas["YN"]; Email: string; PreferConfirmMethod: Schemas["ContactMethod"]; AddrNote?: string; Premed?: boolean; MedUrgNote?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string };
  ConfirmationListRow: { AptNum: number; ETag: string; PatNum: number; AptDateTime: string | null; AptStatus: Schemas["ApptStatus"]; DateTimeAskedToArrive: string | null; DateTimeScheduled: string | null; Confirmed: number | null; ProcDescript: string; Note: string; ProvNum: number | null; ProvHyg: number | null; IsHygiene: boolean; ClinicNum: number | null };
  ConfirmationSource: "Schedule" | "ConfirmationList" | "ConfirmationListMessage" | "ScheduleMessage";
  Contact: { ContactNum?: number; LName?: string; FName?: string; WkPhone?: string; Fax?: string; Category?: number | null; Notes?: string };
  ContactCreate: { LName: string; FName?: string; WkPhone?: string; Fax?: string; Category: number | null; Notes?: string };
  ContactList: { Items: Array<Schemas["Contact"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ContactMethod: "None" | "DoNotCall" | "HmPhone" | "WkPhone" | "WirelessPh" | "Email" | "SeeNotes" | "Mail" | "TextMessage";
  ContactUpdate: { LName?: string; FName?: string; WkPhone?: string; Fax?: string; Category?: number | null; Notes?: string };
  ConversionTransfer: { PayNum: number; PatNum: number; PatientName?: Schemas["PatientNames"] | null; PayDate: string | null; DateEntry: string | null; SplitCounts: { Converted: number; AfterConversion: number; PayPlan: number; Unattached: number }; IsConversionTransfer: boolean };
  ConversionTransferList: { Items: Array<Schemas["ConversionTransfer"]> };
  ConversionTransfersMoved: { Moved: Array<number>; Skipped: Array<number>; LedgerSaveNum: number };
  County: { CountyNum?: number; CountyName?: string; CountyCode?: string };
  CountyCreate: { CountyName: string; CountyCode?: string };
  CountyUpdate: { CountyName?: string; CountyCode?: string };
  CovCat: { CovCatNum?: number; Description?: string; DefaultPercent?: number; CovOrder?: number; IsHidden?: boolean; EbenefitCat?: Schemas["EbenefitCategory"] };
  CovCatCreate: { Description?: string; DefaultPercent?: number; CovOrder?: number; IsHidden?: boolean; EbenefitCat?: Schemas["EbenefitCategory"] };
  CovCatUpdate: { Description?: string; DefaultPercent?: number; CovOrder?: number; IsHidden?: boolean; EbenefitCat?: Schemas["EbenefitCategory"] };
  CovSpan: { CovSpanNum?: number; CovCatNum?: number | null; FromCode?: string; ToCode?: string };
  CovSpanCreate: { CovCatNum: number | null; FromCode: string; ToCode: string };
  CovSpanUpdate: { FromCode?: string; ToCode?: string };
  CoverNewPlan: { CarrierNum?: number | null; CarrierName?: string; CarrierPhone?: string; EmployerName?: string; GroupName?: string; GroupNum?: string };
  CoverPatient: { PatNum: number; Relationship: Schemas["Relat"]; Ordinal: number; ReplacesPatPlanNum?: number | null };
  CoverResult: { CarrierNum?: number; PlanNum: number; InsSubNum: number; PatPlanNums: Array<number>; IsCarrierCreated: boolean; IsPlanCreated: boolean; IsInsSubCreated: boolean };
  CoverageServiceLimit: { BenefitNum: number; CovCatNum: number; CoverageLevel: Schemas["BenefitCoverageLevel"]; TimePeriod: Schemas["BenefitTimePeriod"]; Quantity: number; Used: number };
  Covers: { PatNums: Array<number> };
  Cpt: { CptNum?: number; CptCode?: string; Description?: string; VersionIDs?: string };
  CptList: { Items: Array<Schemas["Cpt"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  CreditCardSource: "None" | "XServer" | "XWeb" | "PayConnect" | "XServerPayConnect" | "XWebPortalLogin" | "PaySimple" | "PaySimpleACH" | "PayConnectPortal" | "PayConnectPortalLogin" | "CareCredit" | "EdgeExpressRCM" | "EdgeExpressCNP" | "API" | "EdgeExpressPaymentPortal" | "EdgeExpressPaymentPortalGuest" | "PayConnectPaymentPortal" | "PayConnectPaymentPortalGuest" | "PaySimplePaymentPortal" | "PaySimplePaymentPortalGuest" | "PaySimplePaymentPortalACH" | "XWebPaymentPortal" | "XWebPaymentPortalGuest" | "MeetInTheCloudTerminal" | "MeetInTheCloudPaymentPortal" | "MeetInTheCloudPaymentPortalGuest";
  Cvx: { CvxNum?: number; CvxCode?: string; Description?: string; IsActive?: string };
  CvxList: { Items: Array<Schemas["Cvx"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DashboardCell: { DashboardCellNum?: number; DashboardLayoutNum?: number | null; CellRow?: number; CellColumn?: number; CellType?: Schemas["DashboardCellType"]; CellSettings?: string; LastQueryTime?: string | null; LastQueryData?: string; RefreshRateSeconds?: number };
  DashboardCellType: "NotDefined" | "ProductionGraph" | "IncomeGraph" | "AccountsReceivableGraph" | "NewPatientsGraph" | "BrokenApptGraph" | "HQMtMessage" | "HQBillingInboundOutbound" | "HQBillingUsageAccess" | "HQMoMessage" | "HQPhone" | "HQSignups";
  DashboardGroup: { Items: Array<(Schemas["DashboardLayout"]) & ({ Cells: Array<Schemas["DashboardCell"]> })> };
  DashboardGroupUpdate: { Items: Array<{ UserNum?: number | null; UserGroupNum?: number | null; DashboardTabName: string; DashboardTabOrder?: number; DashboardRows?: number; DashboardColumns?: number; Cells: Array<{ CellRow?: number; CellColumn?: number; CellType: Schemas["DashboardCellType"]; CellSettings?: string; LastQueryTime?: string | null; LastQueryData?: string; RefreshRateSeconds?: number }> }> };
  DashboardLayout: { DashboardLayoutNum?: number; UserNum?: number | null; UserGroupNum?: number | null; DashboardTabName?: string; DashboardTabOrder?: number; DashboardRows?: number; DashboardColumns?: number; DashboardGroupName?: string };
  DataSubtype: "Unknown" | "ANT" | "ORM" | "ORP" | "OBS" | "MOD" | "L" | "PDF" | "TIF";
  DataTypeHL7: "CE" | "CNE" | "CP" | "CQ" | "CWE" | "CX" | "DR" | "DT" | "DTM" | "EI" | "EIP" | "FT" | "HD" | "ID" | "IS" | "MSG" | "NM" | "PL" | "PRL" | "PT" | "SI" | "ST" | "TQ" | "Varied" | "VID" | "XAD" | "XCN" | "XON" | "XPN" | "XTN";
  DateIllnessInjuryPregQualifier: "None" | "OnsetCurSymptoms" | "LastMenstrualPeriod";
  DateOtherQualifier: "None" | "ReportStart" | "ReportEnd" | "LatestVisitConsult" | "Accident" | "FirstVisitConsult" | "ChronicCondManifest" | "InitialTreatment" | "LastXray" | "Prescription";
  Def: { DefNum?: number; Category?: Schemas["DefCat"]; ItemOrder?: number; ItemName?: string; ItemValue?: string; ItemColor?: number; IsHidden?: boolean; Supp?: string };
  DefCat: "AccountColors" | "AdjTypes" | "ApptConfirmed" | "ApptProcsQuickAdd" | "BillingTypes" | "ClaimFormats" | "DunningMessages" | "FeeSchedNamesOld" | "MedicalNotes" | "OperatoriesOld" | "PaymentTypes" | "ProcCodeCats" | "ProgNoteColors" | "RecallUnschedStatus" | "ServiceNotes" | "DiscountTypes" | "Diagnosis" | "AppointmentColors" | "ImageCats" | "ApptPhoneNotes" | "TxPriorities" | "MiscColors" | "ChartGraphicColors" | "ContactCategories" | "LetterMergeCats" | "BlockoutTypes" | "ProcButtonCats" | "CommLogTypes" | "SupplyCats" | "PaySplitUnearnedType" | "Prognosis" | "ClaimCustomTracking" | "InsurancePaymentType" | "TaskPriorities" | "FeeColors" | "ProviderSpecialties" | "ClaimPaymentTracking" | "AccountQuickCharge" | "InsuranceVerificationStatus" | "Regions" | "ClaimPaymentGroups" | "AutoNoteCats" | "WebSchedNewPatApptTypes" | "ClaimErrorCode" | "ClinicSpecialty" | "JobPriorities" | "CarrierGroupNames" | "PayPlanCategories" | "AutoDeposit" | "InsuranceFilingCodeGroup" | "TimeCardAdjTypes" | "WebSchedExistingApptTypes" | "CertificationCategories" | "EClipboardImageCapture" | "TaskCategories" | "OperatoryTypes" | "EmployeeTitles" | "CommLogReferralTypes";
  DefCreate: { Category: Schemas["DefCat"]; ItemName: string; ItemValue?: string; ItemColor?: number; IsHidden?: boolean; Supp?: string };
  DefLink: { DefLinkNum?: number; DefNum?: number | null; FKey?: number; LinkType?: Schemas["DefLinkType"] };
  DefLinkList: { Items: Array<Schemas["DefLink"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DefLinkType: "ClinicSpecialty" | "Patient" | "AppointmentType" | "Operatory" | "BlockoutType" | "RecallType" | "User";
  DefUpdate: { ItemName?: string; ItemValue?: string; ItemColor?: number; IsHidden?: boolean; Supp?: string };
  DentalSchoolUserGroupSet: { Count: number; Refusals?: Array<"school_group_admin" | "last_admin" | "central_user"> };
  Deposit: { DepositNum?: number; DateDeposit?: string | null; BankAccountInfo?: string; Amount?: number; Memo?: string; Batch?: string; DepositAccountNum?: number | null; IsSentToQuickBooksOnline?: boolean };
  DepositClaimPayment: (Schemas["DepositSaveClaimPayment"]) & ({ CheckDate?: string | null; CarrierName?: string; PayType?: number; CheckNum?: string; BankBranch?: string; ClinicNum?: number | null });
  DepositListData: { Items: Array<(Schemas["Deposit"]) & ({ ClinicNums: Array<number>; TransactionNum: number | null; IsDraft: boolean; QuickBooksOnlineState?: "Sending" | "InDoubt" })>; ItemsNext: string | null };
  DepositPayment: (Schemas["DepositSavePayment"]) & ({ PatNum?: number; PayDate?: string | null; PayType?: number; CheckNum?: string; BankBranch?: string; ClinicNum?: number | null });
  DepositQuickBooksOnlineRequest: { DepositAccountID: string; IncomeAccountID: string; ClassID?: string | null; DateDeposit?: string; Memo?: string; Confirm?: Array<"already_sent"> };
  DepositQuickBooksOnlineSend: { DepositNum: number; State: "Sending" | "Sent" | "Refused" | "InDoubt"; StartedAt: string; UserNum: number; QuickBooksID: string | null; IsClassMissing: boolean; IntuitTid: string | null; Message: string | null; Found?: Array<{ ID: string; CreatedAt: string | null; TotalAmt: number; AccountName: string | null; Memo: string | null; IsSinceSend: boolean }> };
  DepositSave: { DepositNum?: number; DateDeposit: string; BankAccountInfo?: string; Memo?: string; Batch?: string; DepositAccountNum?: number; Payments?: Array<Schemas["DepositSavePayment"]>; ClaimPayments?: Array<Schemas["DepositSaveClaimPayment"]>; AccountNum?: number; IsDraft?: boolean; SentToQuickBooks?: "Desktop" | "Online"; Answers?: Record<string, "Yes" | "No"> };
  DepositSaveClaimPayment: { ClaimPaymentNum: number; CheckAmt: number };
  DepositSavePayment: { PayNum: number; PayAmt: number };
  DepositSaved: (Schemas["DepositWhole"]) & ({ LedgerSaveNum: number });
  DepositWhole: { Deposit: Schemas["Deposit"]; Payments: Array<Schemas["DepositPayment"]>; ClaimPayments: Array<Schemas["DepositClaimPayment"]>; IsDraft: boolean; QuickBooksOnlineState?: "Sending" | "InDoubt"; TransactionNum: number | null; AccountNum: number | null; AccountingDate?: string | null; AccountingAmt?: number | null; People?: Array<Schemas["ClaimWindowPerson"]>; Covers?: Schemas["Covers"]; DeleteRefusal: "AccountingLocked" | "OlderThan48Hours" | "Reconciled" | null };
  DetachedPlanPayment: { Num: number; PatNum: number; Amount: number; Date: string | null; PayPlanNum: number };
  DetachedPlanPayments: { Splits: Array<Schemas["DetachedPlanPayment"]>; ClaimProcs: Array<Schemas["DetachedPlanPayment"]>; LedgerSaveNum: number };
  DiscountPlan: { DiscountPlanNum?: number; Description?: string; FeeSchedNum?: number | null; DefNum?: number | null; IsHidden?: boolean; PlanNote?: string; ExamFreqLimit?: number; XrayFreqLimit?: number; ProphyFreqLimit?: number; FluorideFreqLimit?: number; PerioFreqLimit?: number; LimitedExamFreqLimit?: number; PAFreqLimit?: number; AnnualMax?: number; PatCount?: number };
  DiscountPlanCreate: { Description: string; FeeSchedNum: number | null; DefNum: number | null; IsHidden?: boolean; PlanNote?: string; ExamFreqLimit?: number; XrayFreqLimit?: number; ProphyFreqLimit?: number; FluorideFreqLimit?: number; PerioFreqLimit?: number; LimitedExamFreqLimit?: number; PAFreqLimit?: number; AnnualMax?: number };
  DiscountPlanList: { Items: Array<Schemas["DiscountPlan"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DiscountPlanPatients: { Items: Array<Schemas["PatientNames"]> };
  DiscountPlanSub: { DiscountSubNum?: number; DiscountPlanNum?: number | null; PatNum?: number | null; DateEffective?: string | null; DateTerm?: string | null; SubNote?: string; DiscountPlan?: Schemas["DiscountPlan"] | null; PatientName?: Schemas["PatientNames"] | null };
  DiscountPlanSubList: { Items: Array<Schemas["DiscountPlanSub"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DiscountPlanUpdate: { Description?: string; FeeSchedNum?: number | null; DefNum?: number | null; IsHidden?: boolean; PlanNote?: string; ExamFreqLimit?: number; XrayFreqLimit?: number; ProphyFreqLimit?: number; FluorideFreqLimit?: number; PerioFreqLimit?: number; LimitedExamFreqLimit?: number; PAFreqLimit?: number; AnnualMax?: number };
  Disease: { DiseaseNum?: number; PatNum?: number | null; DiseaseDefNum?: number | null; PatNote?: string; DateTStamp?: string | null; ProbStatus?: Schemas["ProblemStatus"]; DateStart?: string | null; DateStop?: string | null; SnomedProblemType?: string; FunctionStatus?: Schemas["FunctionalStatus"] };
  DiseaseCreate: { PatNum: number | null; DiseaseDefNum: number | null; PatNote?: string; ProbStatus?: Schemas["ProblemStatus"]; DateStart?: string | null; DateStop?: string | null; SnomedProblemType?: string; FunctionStatus?: Schemas["FunctionalStatus"] };
  DiseaseDef: { DiseaseDefNum?: number; DiseaseName?: string; ItemOrder?: number; IsHidden?: boolean; DateTStamp?: string | null; ICD9Code?: string; SnomedCode?: string; Icd10Code?: string };
  DiseaseDefCreate: { DiseaseName: string; IsHidden?: boolean; ICD9Code?: string; SnomedCode?: string; Icd10Code?: string };
  DiseaseDefListItem: { DiseaseDefNum?: number | null; DiseaseName: string; IsHidden: boolean; ICD9Code: string; SnomedCode: string; Icd10Code: string };
  DiseaseDefMergeResult: { DiseaseDefNumKept?: number; DiseaseNameKept?: string; DiseaseDefNumDiscarded?: number; DiseaseNameDiscarded?: string; CountProblemsMoved?: number; CountPatientsWithBoth?: number; CountRxAlertsMoved?: number; CountEduResourcesMoved?: number; CountFamilyHealthMoved?: number; CountReminderRulesMoved?: number; CountCdsTriggersMoved?: number; IsProblemsIndicateNoneMoved?: boolean; CountSheetFieldDefsNamingDiscarded?: number; CountEFormFieldDefsNamingDiscarded?: number };
  DiseaseDefNew: (Schemas["DiseaseDefCreate"]) & ({ AllowSameName?: boolean });
  DiseaseDefUpdate: { DiseaseName?: string; IsHidden?: boolean; ICD9Code?: string; SnomedCode?: string; Icd10Code?: string };
  DiseaseDefWholeList: { Items: Array<Schemas["DiseaseDef"]> };
  DiseaseDefWholeListUpdate: { Items: Array<Schemas["DiseaseDefListItem"]> };
  DiseaseUpdate: { PatNote?: string; ProbStatus?: Schemas["ProblemStatus"]; DateStart?: string | null; DateStop?: string | null; SnomedProblemType?: string; FunctionStatus?: Schemas["FunctionalStatus"] };
  DispSuppliesShown: { Items: Array<(Schemas["DispSupply"]) & ({ Descript: string })>; Count: number; Next: Schemas["NextLink"] };
  DispSupply: { DispSupplyNum?: number; SupplyNum?: number | null; ProvNum?: number | null; DateDispensed?: string | null; DispQuantity?: number; Note?: string };
  DisplayField: { DisplayFieldNum?: number; InternalName?: string; ItemOrder?: number; Description?: string; ColumnWidth?: number; Category?: Schemas["DisplayFieldCategory"]; ChartViewNum?: number | null; PickList?: string; DescriptionOverride?: string };
  DisplayFieldCategory: "None" | "PatientSelect" | "PatientInformation" | "AccountModule" | "RecallList" | "ChartPatientInformation" | "ProcedureGroupNote" | "TreatmentPlanModule" | "OrthoChart" | "AppointmentBubble" | "AccountPatientInformation" | "StatementMainGrid" | "FamilyRecallGrid" | "AppointmentEdit" | "PlannedAppointmentEdit" | "OutstandingInsReport" | "CEMTSearchPatients" | "ArManagerSentGrid" | "ArManagerUnsentGrid" | "ArManagerExcludedGrid" | "LimitedCustomStatement" | "SuperFamilyGridCols" | "AccountModuleServiceDateView" | "ERA";
  DisplayFieldSave: { DisplayFieldNum?: number | null; InternalName?: string; Description?: string; ColumnWidth?: number; PickList?: string; DescriptionOverride?: string };
  DisplayFieldWholeList: { Items: Array<Schemas["DisplayField"]> };
  DisplayFieldWholeListUpdate: { IsDefault?: boolean; Items?: Array<{ InternalName: string; Description?: string; ColumnWidth?: number; PickList?: string; DescriptionOverride?: string }> };
  DisplayReport: { DisplayReportNum?: number; InternalName?: string; ItemOrder?: number; Description?: string; Category?: Schemas["DisplayReportCategory"]; IsHidden?: boolean; IsVisibleInSubMenu?: boolean };
  DisplayReportCategory: "ProdInc" | "Daily" | "Monthly" | "Lists" | "PublicHealth" | "ArizonaPrimaryCare";
  DisplayReportWholeList: { Items: Array<Schemas["DisplayReport"]> };
  Document: { DocNum?: number; Description?: string; DateCreated?: string | null; DocCategory?: number | null; PatNum?: number | null; FileName?: string; ImgType?: Schemas["ImageType"]; IsFlipped?: boolean; DegreesRotated?: number; ToothNumbers?: string; Note?: string; SigIsTopaz?: boolean; Signature?: string; CropX?: number; CropY?: number; CropW?: number; CropH?: number; WindowingMin?: number; WindowingMax?: number; MountItemNum?: number | null; DateTStamp?: string | null; ExternalGUID?: string; ProvNum?: number | null; IsCropOld?: boolean; OcrResponseData?: string; ImageCaptureType?: Schemas["EnumOcrCaptureType"]; PrintHeading?: boolean; ChartLetterStatus?: number; UserNum?: number | null };
  DocumentAdjust: { DocumentAdjustNum?: number; DocNum?: number | null; Gamma?: number; Sharpen?: number; Smooth?: Schemas["ImageSmooth"]; IsAutoContrast?: boolean; IsInverted?: boolean; TrimStartMs?: number; TrimEndMs?: number };
  DocumentAllocation: { PatNum: number; Folder: string; FileName: string; Path: string };
  DocumentChange: (Schemas["DocumentUpdate"]) & ({ Reason?: Schemas["DocumentChangeReason"]; SlotTeethToo?: boolean });
  DocumentChangeReason: "ItemInfo" | "Flip" | "RotateLeft" | "RotateRight" | "Rotate180" | "Crop" | "Size" | "Adjust" | "Teeth" | "Category";
  DocumentCreate: { Description?: string; DateCreated?: string | null; DocCategory: number | null; PatNum: number | null; FileName: string; ImgType?: Schemas["ImageType"]; IsFlipped?: boolean; DegreesRotated?: number; ToothNumbers?: string; Note?: string; SigIsTopaz?: boolean; Signature?: string; CropX?: number; CropY?: number; CropW?: number; CropH?: number; WindowingMin?: number; WindowingMax?: number; MountItemNum?: number | null; ExternalGUID?: string; ProvNum?: number | null; OcrResponseData?: string; ImageCaptureType?: Schemas["EnumOcrCaptureType"]; PrintHeading?: boolean };
  DocumentFileStored: (Schemas["DocumentAllocation"]) & ({ FileKey: string; Size: number; Sha256: string; DocNum?: number | null });
  DocumentList: { Items: Array<Schemas["Document"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DocumentOrigin: "TreatPlan" | "PayPlan" | "Sheet" | "EForm" | "LetterMerge" | "MedLab" | "PerioChart" | "ToothChart" | "TaskAttachment" | "ClaimAttachment" | "ClaimResponse" | "ServiceDateView" | "ImagesForm" | "MountDrop" | "NoteFile" | "TigerView" | "StatementCsv";
  DocumentPair: { DocumentPairNum?: number; DocNumOriginal?: number | null; DocNumDisplay?: number | null; CaptureId?: string; Rendering?: string; Adjustments?: string; ImagingDeviceNum?: number | null; DateTCreated?: string | null };
  DocumentPairList: { Items: Array<Schemas["DocumentPair"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DocumentRecord: (Schemas["DocumentCreate"]) & ({ Sha256?: string; FillDocNum?: boolean; Origin?: Schemas["DocumentOrigin"]; TaskNum?: number });
  DocumentShown: { Document: Schemas["Document"]; ETag: string; IsNoteFile: boolean; Adjustments: Schemas["DocumentAdjust"] | null; Pair: { DocNum: number; Is: "Original" | "Display"; IsGone: boolean } | null; IsPairOfAnotherPatient?: boolean; Analysis: { Status: Schemas["ImageAnalysisStatus"]; DateTSent: string | null; DateTChecked: string | null } | null };
  DocumentSignature: { Note?: string; Strokes?: Schemas["TreatPlanStrokes"]; BoxWidth?: number; BoxHeight?: number; Digital?: boolean; Device?: { Signature: string; KeyText: string }; Clear?: boolean };
  DocumentSignatureState: { IsSigned: boolean; Valid: boolean | null; KeyText: string | null; KeyTextWithoutFile: string };
  DocumentStore: { Kind: "Folder" | "Database" | "Other" | "Sftp" | "Dropbox"; AcceptsFiles?: boolean; MaxFileBytes?: number | null; IsAvailable?: boolean; CheckedAt?: string | null; Roots?: Array<string>; QuarantineFolder?: string };
  DocumentUpdate: { Description?: string; DateCreated?: string | null; DocCategory?: number | null; PatNum?: number | null; FileName?: string; ImgType?: Schemas["ImageType"]; IsFlipped?: boolean; DegreesRotated?: number; ToothNumbers?: string; Note?: string; SigIsTopaz?: boolean; Signature?: string; CropX?: number; CropY?: number; CropW?: number; CropH?: number; WindowingMin?: number; WindowingMax?: number; MountItemNum?: number | null; ExternalGUID?: string; ProvNum?: number | null; OcrResponseData?: string; ImageCaptureType?: Schemas["EnumOcrCaptureType"]; PrintHeading?: boolean };
  DocumentView: (Schemas["DocumentShown"]) & ({ Drawings: Array<Schemas["ImageDrawingShown"]>; Place: { MountNum: number; Description: string; MountItemNum: number; ItemOrder: number } | null; FileSize?: number; Covers: Schemas["Covers"] });
  DocumentsAdopted: { Items: Array<Schemas["Document"]>; CountRecategorized: number };
  DrawingMode: "DirectX" | "Simple2D" | "OpenGL";
  DroppedPlanEstimatesResult: { Mode: "Check" | "Fix"; NumberFound: number; Procedures: number; StillToCompute: number; Log: string };
  DrugManufacturer: { DrugManufacturerNum?: number; ManufacturerName?: string; ManufacturerCode?: string };
  DrugManufacturerCreate: { ManufacturerName: string; ManufacturerCode: string };
  DrugManufacturerUpdate: { ManufacturerName?: string; ManufacturerCode?: string };
  DrugUnit: { DrugUnitNum?: number; UnitIdentifier?: string; UnitText?: string };
  DrugUnitCreate: { UnitIdentifier: string; UnitText: string };
  DrugUnitUpdate: { UnitIdentifier?: string; UnitText?: string };
  Dunning: { DunningNum?: number; DunMessage?: string; BillingType?: number | null; AgeAccount?: number; InsIsPending?: Schemas["YN"]; MessageBold?: string; EmailSubject?: string; EmailBody?: string; DaysInAdvance?: number; ClinicNum?: number | null; IsSuperFamily?: boolean; EmailType?: Schemas["EmailType"] };
  DunningCreate: { DunMessage: string; BillingType?: number | null; AgeAccount?: number; InsIsPending?: Schemas["YN"]; MessageBold?: string; EmailSubject?: string; EmailBody?: string; DaysInAdvance?: number; ClinicNum?: number | null; IsSuperFamily?: boolean; EmailType?: Schemas["EmailType"] };
  DunningList: { Items: Array<Schemas["Dunning"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  DunningUpdate: { DunMessage?: string; BillingType?: number | null; AgeAccount?: number; InsIsPending?: Schemas["YN"]; MessageBold?: string; EmailSubject?: string; EmailBody?: string; DaysInAdvance?: number; ClinicNum?: number | null; IsSuperFamily?: boolean; EmailType?: Schemas["EmailType"] };
  DynamicPayPlanTPOptions: "None" | "AwaitComplete" | "TreatAsComplete";
  EForm: { EFormNum?: number; FormType?: Schemas["EnumEFormType"]; PatNum?: number; DateTimeShown?: string | null; Description?: string; DateTEdited?: string | null; MaxWidth?: number; EFormDefNum?: number; Status?: Schemas["EnumEFormStatus"]; RevID?: number; ShowLabelsBold?: boolean; SpaceBelowEachField?: number; SpaceToRightEachField?: number; SaveImageCategory?: number | null; DateTimeSubmitted?: string | null };
  EFormDef: { EFormDefNum?: number; FormType?: Schemas["EnumEFormType"]; Description?: string; DateTCreated?: string | null; IsInternalHidden?: boolean; MaxWidth?: number; RevID?: number; ShowLabelsBold?: boolean; SpaceBelowEachField?: number; SpaceToRightEachField?: number; SaveImageCategory?: number | null };
  EFormDefSave: { EFormDefNum?: number | null; EFormDef: Schemas["EFormDefUpdate"]; Fields: Array<Schemas["EFormFieldDefSave"]> };
  EFormDefUpdate: { FormType?: Schemas["EnumEFormType"]; Description?: string; IsInternalHidden?: boolean; MaxWidth?: number; ShowLabelsBold?: boolean; SpaceBelowEachField?: number; SpaceToRightEachField?: number; SaveImageCategory?: number | null };
  EFormDefWhole: { EFormDef: Schemas["EFormDef"]; Fields: Array<(Schemas["EFormFieldDef"]) & ({ Translations: Array<Schemas["EFormFieldTranslation"]> })> };
  EFormField: { EFormFieldNum?: number; EFormNum?: number; PatNum?: number; FieldType?: Schemas["EnumEFormFieldType"]; DbLink?: string; ValueLabel?: string; ValueString?: string; ItemOrder?: number; PickListVis?: string; PickListDb?: string; IsHorizStacking?: boolean; IsTextWrap?: boolean; Width?: number; FontScale?: number; IsRequired?: boolean; ConditionalParent?: string; ConditionalValue?: string; LabelAlign?: Schemas["EnumEFormLabelAlign"]; SpaceBelow?: number; ReportableName?: string; IsLocked?: boolean; Border?: Schemas["EnumEFormBorder"]; IsWidthPercentage?: boolean; MinWidth?: number; WidthLabel?: number; SpaceToRight?: number; AutoImport?: boolean; PrefillFromGuar?: boolean; ValueLabelEnglish?: string; PickListVisEnglish?: string; DateTimeSig?: string | null };
  EFormFieldDef: { EFormFieldDefNum?: number; EFormDefNum?: number; FieldType?: Schemas["EnumEFormFieldType"]; DbLink?: string; ValueLabel?: string; ItemOrder?: number; PickListVis?: string; PickListDb?: string; IsHorizStacking?: boolean; IsTextWrap?: boolean; Width?: number; FontScale?: number; IsRequired?: boolean; ConditionalParent?: string; ConditionalValue?: string; LabelAlign?: Schemas["EnumEFormLabelAlign"]; SpaceBelow?: number; ReportableName?: string; IsLocked?: boolean; Border?: Schemas["EnumEFormBorder"]; IsWidthPercentage?: boolean; MinWidth?: number; WidthLabel?: number; SpaceToRight?: number; AutoImport?: boolean; PrefillFromGuar?: boolean };
  EFormFieldDefSave: (Schemas["EFormFieldDefUpdate"]) & ({ EFormFieldDefNum?: number | null; Translations?: Array<Schemas["EFormFieldTranslation"]> });
  EFormFieldDefUpdate: { FieldType?: Schemas["EnumEFormFieldType"]; DbLink?: string; ValueLabel?: string; ItemOrder?: number; PickListVis?: string; PickListDb?: string; IsHorizStacking?: boolean; IsTextWrap?: boolean; Width?: number; FontScale?: number; IsRequired?: boolean; ConditionalParent?: string; ConditionalValue?: string; LabelAlign?: Schemas["EnumEFormLabelAlign"]; SpaceBelow?: number; ReportableName?: string; IsLocked?: boolean; Border?: Schemas["EnumEFormBorder"]; IsWidthPercentage?: boolean; MinWidth?: number; WidthLabel?: number; SpaceToRight?: number; AutoImport?: boolean; PrefillFromGuar?: boolean };
  EFormFieldSaveWhole: (Schemas["EFormFieldUpdate"]) & ({ EFormFieldNum?: number | null; Signature?: Schemas["FormBoxSignature"] });
  EFormFieldTranslation: { Language: string; Translation: string };
  EFormFieldUpdate: { PatNum?: number; FieldType?: Schemas["EnumEFormFieldType"]; DbLink?: string; ValueLabel?: string; ValueString?: string; ItemOrder?: number; PickListVis?: string; PickListDb?: string; IsHorizStacking?: boolean; IsTextWrap?: boolean; Width?: number; FontScale?: number; IsRequired?: boolean; ConditionalParent?: string; ConditionalValue?: string; LabelAlign?: Schemas["EnumEFormLabelAlign"]; SpaceBelow?: number; ReportableName?: string; IsLocked?: boolean; Border?: Schemas["EnumEFormBorder"]; IsWidthPercentage?: boolean; MinWidth?: number; WidthLabel?: number; SpaceToRight?: number; AutoImport?: boolean; PrefillFromGuar?: boolean; ValueLabelEnglish?: string; PickListVisEnglish?: string; DateTimeSig?: string | null };
  EFormFilled: { EForm: Schemas["EForm"]; Fields: Array<Schemas["EFormField"]>; IsMinor?: boolean | null };
  EFormSaveWhole: { EFormNum?: number | null; EForm: Schemas["EFormUpdate"]; Fields?: Array<Schemas["EFormFieldSaveWhole"]>; ClearSignatures?: boolean; IsMedicationNone?: boolean };
  EFormUpdate: { FormType?: Schemas["EnumEFormType"]; PatNum?: number; DateTimeShown?: string | null; Description?: string; DateTEdited?: string | null; MaxWidth?: number; EFormDefNum?: number; Status?: Schemas["EnumEFormStatus"]; RevID?: number; ShowLabelsBold?: boolean; SpaceBelowEachField?: number; SpaceToRightEachField?: number; SaveImageCategory?: number | null; DateTimeSubmitted?: string | null };
  EFormWhole: { EForm: Schemas["EForm"]; Fields: Array<Schemas["EFormField"]>; Signatures: Array<{ EFormFieldNum: number; IsSigned: boolean; Valid: boolean | null }>; IsAutoImportDue: boolean; IsMinor?: boolean | null };
  EbenefitCategory: "None" | "General" | "Diagnostic" | "Periodontics" | "Restorative" | "Endodontics" | "MaxillofacialProsth" | "Crowns" | "Accident" | "Orthodontics" | "Prosthodontics" | "OralSurgery" | "RoutinePreventive" | "DiagnosticXRay" | "Adjunctive";
  Ebill: { EbillNum?: number; ClinicNum?: number | null; ClientAcctNumber?: string; PracticeAddress?: Schemas["EbillAddress"]; RemitAddress?: Schemas["EbillAddress"]; HasCredentials?: boolean };
  EbillAddress: "PracticePhysical" | "PracticeBilling" | "PracticePayTo" | "ClinicPhysical" | "ClinicBilling" | "ClinicPayTo";
  EbillCreate: { ClinicNum?: number | null; ClientAcctNumber: string; PracticeAddress?: Schemas["EbillAddress"]; RemitAddress?: Schemas["EbillAddress"] };
  EbillList: { Items: Array<Schemas["Ebill"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EbillUpdate: { ClinicNum?: number | null; ClientAcctNumber?: string; PracticeAddress?: Schemas["EbillAddress"]; RemitAddress?: Schemas["EbillAddress"] };
  EclaimCobInsPaidBehavior: "Default" | "ClaimLevel" | "ProcedureLevel" | "Both";
  EduResource: { EduResourceNum?: number; DiseaseDefNum?: number | null; MedicationNum?: number | null; LabResultID?: string; LabResultName?: string; LabResultCompare?: string; ResourceUrl?: string; SmokingSnoMed?: string };
  EduResourceCreate: { DiseaseDefNum?: number | null; MedicationNum?: number | null; LabResultID?: string; LabResultName?: string; LabResultCompare?: string; ResourceUrl: string; SmokingSnoMed?: string };
  EduResourceList: { Items: Array<Schemas["EduResource"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EduResourceUpdate: { DiseaseDefNum?: number | null; MedicationNum?: number | null; LabResultID?: string; LabResultName?: string; LabResultCompare?: string; ResourceUrl?: string; SmokingSnoMed?: string };
  EhrAmendment: { EhrAmendmentNum?: number; PatNum?: number | null; IsAccepted?: Schemas["YN"]; Description?: string; Source?: Schemas["AmendmentSource"]; SourceName?: string; FileName?: string; DateTRequest?: string | null; DateTAcceptDeny?: string | null; DateTAppend?: string | null };
  EhrAmendmentCreate: { PatNum: number | null; IsAccepted?: Schemas["YN"]; Description?: string; Source?: Schemas["AmendmentSource"]; SourceName?: string; FileName?: string; DateTRequest?: string | null; DateTAcceptDeny?: string | null; DateTAppend?: string | null };
  EhrAmendmentList: { Items: Array<Schemas["EhrAmendment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrAmendmentUpdate: { IsAccepted?: Schemas["YN"]; Description?: string; Source?: Schemas["AmendmentSource"]; SourceName?: string; FileName?: string; DateTRequest?: string | null; DateTAcceptDeny?: string | null; DateTAppend?: string | null };
  EhrAptObs: { EhrAptObsNum?: number; AptNum?: number | null; IdentifyingCode?: Schemas["EhrAptObsIdentifier"]; ValType?: Schemas["EhrAptObsType"]; ValReported?: string; UcumCode?: string; ValCodeSystem?: string };
  EhrAptObsCreate: { AptNum: number | null; IdentifyingCode: Schemas["EhrAptObsIdentifier"]; ValType: Schemas["EhrAptObsType"]; ValReported?: string; UcumCode?: string; ValCodeSystem?: string };
  EhrAptObsIdentifier: "BodyTemp" | "DateIllnessOrInjury" | "PatientAge" | "PrelimDiag" | "TriageNote" | "OxygenSaturation" | "CheifComplaint" | "TreatFacilityID" | "TreatFacilityLocation" | "VisitType";
  EhrAptObsList: { Items: Array<Schemas["EhrAptObs"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrAptObsType: "Address" | "Coded" | "DateAndTime" | "Numeric" | "Text";
  EhrAptObsUpdate: { IdentifyingCode?: Schemas["EhrAptObsIdentifier"]; ValType?: Schemas["EhrAptObsType"]; ValReported?: string; UcumCode?: string; ValCodeSystem?: string };
  EhrCarePlan: { EhrCarePlanNum?: number; PatNum?: number | null; SnomedEducation?: string; Instructions?: string; DatePlanned?: string | null };
  EhrCarePlanCreate: { PatNum: number | null; SnomedEducation: string; Instructions?: string; DatePlanned: string | null };
  EhrCarePlanList: { Items: Array<Schemas["EhrCarePlan"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrCarePlanUpdate: { SnomedEducation?: string; Instructions?: string; DatePlanned?: string | null };
  EhrCriterion: "Problem" | "Medication" | "Allergy" | "Age" | "Gender" | "LabResult";
  EhrLab: { EhrLabNum?: number; PatNum?: number | null; OrderControlCode?: Schemas["HL70119"] | null; PlacerOrderNum?: string; PlacerOrderNamespace?: string; PlacerOrderUniversalID?: string; PlacerOrderUniversalIDType?: string; FillerOrderNum?: string; FillerOrderNamespace?: string; FillerOrderUniversalID?: string; FillerOrderUniversalIDType?: string; PlacerGroupNum?: string; PlacerGroupNamespace?: string; PlacerGroupUniversalID?: string; PlacerGroupUniversalIDType?: string; OrderingProviderID?: string; OrderingProviderLName?: string; OrderingProviderFName?: string; OrderingProviderMiddleNames?: string; OrderingProviderSuffix?: string; OrderingProviderPrefix?: string; OrderingProviderAssigningAuthorityNamespaceID?: string; OrderingProviderAssigningAuthorityUniversalID?: string; OrderingProviderAssigningAuthorityIDType?: string; OrderingProviderNameTypeCode?: Schemas["HL70200"] | null; OrderingProviderIdentifierTypeCode?: Schemas["HL70203"] | null; SetIdOBR?: number; UsiID?: string; UsiText?: string; UsiCodeSystemName?: string; UsiIDAlt?: string; UsiTextAlt?: string; UsiCodeSystemNameAlt?: string; UsiTextOriginal?: string; ObservationDateTimeStart?: string; ObservationDateTimeEnd?: string; SpecimenActionCode?: Schemas["HL70065"] | null; ResultDateTime?: string; ResultStatus?: Schemas["HL70123"] | null; ParentObservationID?: string; ParentObservationText?: string; ParentObservationCodeSystemName?: string; ParentObservationIDAlt?: string; ParentObservationTextAlt?: string; ParentObservationCodeSystemNameAlt?: string; ParentObservationTextOriginal?: string; ParentObservationSubID?: string; ParentPlacerOrderNum?: string; ParentPlacerOrderNamespace?: string; ParentPlacerOrderUniversalID?: string; ParentPlacerOrderUniversalIDType?: string; ParentFillerOrderNum?: string; ParentFillerOrderNamespace?: string; ParentFillerOrderUniversalID?: string; ParentFillerOrderUniversalIDType?: string; ListEhrLabResultsHandlingF?: boolean; ListEhrLabResultsHandlingN?: boolean; TQ1SetId?: number; TQ1DateTimeStart?: string; TQ1DateTimeEnd?: string; IsCpoe?: boolean; OriginalPIDSegment?: string; ResultCount?: number };
  EhrLabClinicalInfo: { EhrLabClinicalInfoNum?: number; EhrLabNum?: number | null; ClinicalInfoID?: string; ClinicalInfoText?: string; ClinicalInfoCodeSystemName?: string; ClinicalInfoIDAlt?: string; ClinicalInfoTextAlt?: string; ClinicalInfoCodeSystemNameAlt?: string; ClinicalInfoTextOriginal?: string };
  EhrLabClinicalInfoSave: { EhrLabClinicalInfoNum?: number | null; ClinicalInfoID?: string; ClinicalInfoText?: string; ClinicalInfoCodeSystemName?: string; ClinicalInfoIDAlt?: string; ClinicalInfoTextAlt?: string; ClinicalInfoCodeSystemNameAlt?: string; ClinicalInfoTextOriginal?: string };
  EhrLabImage: { EhrLabImageNum?: number; EhrLabNum?: number | null; DocNum?: number | null };
  EhrLabImageList: { Items: Array<Schemas["EhrLabImage"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrLabList: { Items: Array<Schemas["EhrLab"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrLabNote: { EhrLabNoteNum?: number; EhrLabNum?: number | null; EhrLabResultNum?: number | null; Comments?: string };
  EhrLabNoteSave: { EhrLabNoteNum?: number | null; Comments?: string };
  EhrLabResult: { EhrLabResultNum?: number; EhrLabNum?: number | null; SetIdOBX?: number; ValueType?: Schemas["HL70125"] | null; ObservationIdentifierID?: string; ObservationIdentifierText?: string; ObservationIdentifierCodeSystemName?: string; ObservationIdentifierIDAlt?: string; ObservationIdentifierTextAlt?: string; ObservationIdentifierCodeSystemNameAlt?: string; ObservationIdentifierTextOriginal?: string; ObservationIdentifierSub?: string; ObservationValueCodedElementID?: string; ObservationValueCodedElementText?: string; ObservationValueCodedElementCodeSystemName?: string; ObservationValueCodedElementIDAlt?: string; ObservationValueCodedElementTextAlt?: string; ObservationValueCodedElementCodeSystemNameAlt?: string; ObservationValueCodedElementTextOriginal?: string; ObservationValueDateTime?: string; ObservationValueTime?: string; ObservationValueComparator?: string; ObservationValueNumber1?: number; ObservationValueSeparatorOrSuffix?: string; ObservationValueNumber2?: number; ObservationValueNumeric?: number; ObservationValueText?: string; UnitsID?: string; UnitsText?: string; UnitsCodeSystemName?: string; UnitsIDAlt?: string; UnitsTextAlt?: string; UnitsCodeSystemNameAlt?: string; UnitsTextOriginal?: string; ReferenceRange?: string; AbnormalFlags?: string; ObservationResultStatus?: Schemas["HL70085"] | null; ObservationDateTime?: string; AnalysisDateTime?: string; PerformingOrganizationName?: string; PerformingOrganizationNameAssigningAuthorityNamespaceId?: string; PerformingOrganizationNameAssigningAuthorityUniversalId?: string; PerformingOrganizationNameAssigningAuthorityUniversalIdType?: string; PerformingOrganizationIdentifierTypeCode?: Schemas["HL70203"] | null; PerformingOrganizationIdentifier?: string; PerformingOrganizationAddressStreet?: string; PerformingOrganizationAddressOtherDesignation?: string; PerformingOrganizationAddressCity?: string; PerformingOrganizationAddressStateOrProvince?: Schemas["USPSAlphaStateCode"] | null; PerformingOrganizationAddressZipOrPostalCode?: string; PerformingOrganizationAddressCountryCode?: string; PerformingOrganizationAddressAddressType?: Schemas["HL70190"] | null; PerformingOrganizationAddressCountyOrParishCode?: string; MedicalDirectorID?: string; MedicalDirectorLName?: string; MedicalDirectorFName?: string; MedicalDirectorMiddleNames?: string; MedicalDirectorSuffix?: string; MedicalDirectorPrefix?: string; MedicalDirectorAssigningAuthorityNamespaceID?: string; MedicalDirectorAssigningAuthorityUniversalID?: string; MedicalDirectorAssigningAuthorityIDType?: string; MedicalDirectorNameTypeCode?: Schemas["HL70200"] | null; MedicalDirectorIdentifierTypeCode?: Schemas["HL70203"] | null };
  EhrLabResultList: { Items: Array<Schemas["EhrLabResult"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrLabResultSave: { EhrLabResultNum?: number | null; SetIdOBX?: number; ValueType?: Schemas["HL70125"] | null; ObservationIdentifierID?: string; ObservationIdentifierText?: string; ObservationIdentifierCodeSystemName?: string; ObservationIdentifierIDAlt?: string; ObservationIdentifierTextAlt?: string; ObservationIdentifierCodeSystemNameAlt?: string; ObservationIdentifierTextOriginal?: string; ObservationIdentifierSub?: string; ObservationValueCodedElementID?: string; ObservationValueCodedElementText?: string; ObservationValueCodedElementCodeSystemName?: string; ObservationValueCodedElementIDAlt?: string; ObservationValueCodedElementTextAlt?: string; ObservationValueCodedElementCodeSystemNameAlt?: string; ObservationValueCodedElementTextOriginal?: string; ObservationValueDateTime?: string; ObservationValueTime?: string; ObservationValueComparator?: string; ObservationValueNumber1?: number; ObservationValueSeparatorOrSuffix?: string; ObservationValueNumber2?: number; ObservationValueNumeric?: number; ObservationValueText?: string; UnitsID?: string; UnitsText?: string; UnitsCodeSystemName?: string; UnitsIDAlt?: string; UnitsTextAlt?: string; UnitsCodeSystemNameAlt?: string; UnitsTextOriginal?: string; ReferenceRange?: string; AbnormalFlags?: string; ObservationResultStatus?: Schemas["HL70085"] | null; ObservationDateTime?: string; AnalysisDateTime?: string; PerformingOrganizationName?: string; PerformingOrganizationNameAssigningAuthorityNamespaceId?: string; PerformingOrganizationNameAssigningAuthorityUniversalId?: string; PerformingOrganizationNameAssigningAuthorityUniversalIdType?: string; PerformingOrganizationIdentifierTypeCode?: Schemas["HL70203"] | null; PerformingOrganizationIdentifier?: string; PerformingOrganizationAddressStreet?: string; PerformingOrganizationAddressOtherDesignation?: string; PerformingOrganizationAddressCity?: string; PerformingOrganizationAddressStateOrProvince?: Schemas["USPSAlphaStateCode"] | null; PerformingOrganizationAddressZipOrPostalCode?: string; PerformingOrganizationAddressCountryCode?: string; PerformingOrganizationAddressAddressType?: Schemas["HL70190"] | null; PerformingOrganizationAddressCountyOrParishCode?: string; MedicalDirectorID?: string; MedicalDirectorLName?: string; MedicalDirectorFName?: string; MedicalDirectorMiddleNames?: string; MedicalDirectorSuffix?: string; MedicalDirectorPrefix?: string; MedicalDirectorAssigningAuthorityNamespaceID?: string; MedicalDirectorAssigningAuthorityUniversalID?: string; MedicalDirectorAssigningAuthorityIDType?: string; MedicalDirectorNameTypeCode?: Schemas["HL70200"] | null; MedicalDirectorIdentifierTypeCode?: Schemas["HL70203"] | null; Notes: Array<Schemas["EhrLabNoteSave"]> };
  EhrLabResultWhole: (Schemas["EhrLabResult"]) & ({ Notes?: Array<Schemas["EhrLabNote"]> });
  EhrLabResultsCopyTo: { EhrLabResultsCopyToNum?: number; EhrLabNum?: number | null; CopyToID?: string; CopyToLName?: string; CopyToFName?: string; CopyToMiddleNames?: string; CopyToSuffix?: string; CopyToPrefix?: string; CopyToAssigningAuthorityNamespaceID?: string; CopyToAssigningAuthorityUniversalID?: string; CopyToAssigningAuthorityIDType?: string; CopyToNameTypeCode?: Schemas["HL70200"] | null; CopyToIdentifierTypeCode?: Schemas["HL70203"] | null };
  EhrLabResultsCopyToSave: { EhrLabResultsCopyToNum?: number | null; CopyToID?: string; CopyToLName?: string; CopyToFName?: string; CopyToMiddleNames?: string; CopyToSuffix?: string; CopyToPrefix?: string; CopyToAssigningAuthorityNamespaceID?: string; CopyToAssigningAuthorityUniversalID?: string; CopyToAssigningAuthorityIDType?: string; CopyToNameTypeCode?: Schemas["HL70200"] | null; CopyToIdentifierTypeCode?: Schemas["HL70203"] | null };
  EhrLabSave: { EhrLabNum?: number | null; PatNum?: number | null; OrderControlCode?: Schemas["HL70119"] | null; PlacerOrderNum?: string; PlacerOrderNamespace?: string; PlacerOrderUniversalID?: string; PlacerOrderUniversalIDType?: string; FillerOrderNum?: string; FillerOrderNamespace?: string; FillerOrderUniversalID?: string; FillerOrderUniversalIDType?: string; PlacerGroupNum?: string; PlacerGroupNamespace?: string; PlacerGroupUniversalID?: string; PlacerGroupUniversalIDType?: string; OrderingProviderID?: string; OrderingProviderLName?: string; OrderingProviderFName?: string; OrderingProviderMiddleNames?: string; OrderingProviderSuffix?: string; OrderingProviderPrefix?: string; OrderingProviderAssigningAuthorityNamespaceID?: string; OrderingProviderAssigningAuthorityUniversalID?: string; OrderingProviderAssigningAuthorityIDType?: string; OrderingProviderNameTypeCode?: Schemas["HL70200"] | null; OrderingProviderIdentifierTypeCode?: Schemas["HL70203"] | null; SetIdOBR?: number; UsiID?: string; UsiText?: string; UsiCodeSystemName?: string; UsiIDAlt?: string; UsiTextAlt?: string; UsiCodeSystemNameAlt?: string; UsiTextOriginal?: string; ObservationDateTimeStart?: string; ObservationDateTimeEnd?: string; SpecimenActionCode?: Schemas["HL70065"] | null; ResultDateTime?: string; ResultStatus?: Schemas["HL70123"] | null; ParentObservationID?: string; ParentObservationText?: string; ParentObservationCodeSystemName?: string; ParentObservationIDAlt?: string; ParentObservationTextAlt?: string; ParentObservationCodeSystemNameAlt?: string; ParentObservationTextOriginal?: string; ParentObservationSubID?: string; ParentPlacerOrderNum?: string; ParentPlacerOrderNamespace?: string; ParentPlacerOrderUniversalID?: string; ParentPlacerOrderUniversalIDType?: string; ParentFillerOrderNum?: string; ParentFillerOrderNamespace?: string; ParentFillerOrderUniversalID?: string; ParentFillerOrderUniversalIDType?: string; ListEhrLabResultsHandlingF?: boolean; ListEhrLabResultsHandlingN?: boolean; TQ1SetId?: number; TQ1DateTimeStart?: string; TQ1DateTimeEnd?: string; OriginalPIDSegment?: string; Source?: "Window" | "Message"; AutoOrderNumber?: boolean; IsNewOrder?: boolean; EvenIfOlder?: boolean; Notes: Array<Schemas["EhrLabNoteSave"]>; Results: Array<Schemas["EhrLabResultSave"]>; CopyTos: Array<Schemas["EhrLabResultsCopyToSave"]>; ClinicalInfos: Array<Schemas["EhrLabClinicalInfoSave"]>; Specimens: Array<Schemas["EhrLabSpecimenSave"]> };
  EhrLabSaved: (Schemas["EhrLabWhole"]) & ({ MovedFromPatNum?: number | null; ImagesLeftCount?: number });
  EhrLabSpecimen: { EhrLabSpecimenNum?: number; EhrLabNum?: number | null; SetIdSPM?: number; SpecimenTypeID?: string; SpecimenTypeText?: string; SpecimenTypeCodeSystemName?: string; SpecimenTypeIDAlt?: string; SpecimenTypeTextAlt?: string; SpecimenTypeCodeSystemNameAlt?: string; SpecimenTypeTextOriginal?: string; CollectionDateTimeStart?: string; CollectionDateTimeEnd?: string };
  EhrLabSpecimenCondition: { EhrLabSpecimenConditionNum?: number; EhrLabSpecimenNum?: number | null; SpecimenConditionID?: string; SpecimenConditionText?: string; SpecimenConditionCodeSystemName?: string; SpecimenConditionIDAlt?: string; SpecimenConditionTextAlt?: string; SpecimenConditionCodeSystemNameAlt?: string; SpecimenConditionTextOriginal?: string };
  EhrLabSpecimenConditionSave: { EhrLabSpecimenConditionNum?: number | null; SpecimenConditionID?: string; SpecimenConditionText?: string; SpecimenConditionCodeSystemName?: string; SpecimenConditionIDAlt?: string; SpecimenConditionTextAlt?: string; SpecimenConditionCodeSystemNameAlt?: string; SpecimenConditionTextOriginal?: string };
  EhrLabSpecimenRejectReason: { EhrLabSpecimenRejectReasonNum?: number; EhrLabSpecimenNum?: number | null; SpecimenRejectReasonID?: string; SpecimenRejectReasonText?: string; SpecimenRejectReasonCodeSystemName?: string; SpecimenRejectReasonIDAlt?: string; SpecimenRejectReasonTextAlt?: string; SpecimenRejectReasonCodeSystemNameAlt?: string; SpecimenRejectReasonTextOriginal?: string };
  EhrLabSpecimenRejectReasonSave: { EhrLabSpecimenRejectReasonNum?: number | null; SpecimenRejectReasonID?: string; SpecimenRejectReasonText?: string; SpecimenRejectReasonCodeSystemName?: string; SpecimenRejectReasonIDAlt?: string; SpecimenRejectReasonTextAlt?: string; SpecimenRejectReasonCodeSystemNameAlt?: string; SpecimenRejectReasonTextOriginal?: string };
  EhrLabSpecimenSave: { EhrLabSpecimenNum?: number | null; SetIdSPM?: number; SpecimenTypeID?: string; SpecimenTypeText?: string; SpecimenTypeCodeSystemName?: string; SpecimenTypeIDAlt?: string; SpecimenTypeTextAlt?: string; SpecimenTypeCodeSystemNameAlt?: string; SpecimenTypeTextOriginal?: string; CollectionDateTimeStart?: string; CollectionDateTimeEnd?: string; Conditions: Array<Schemas["EhrLabSpecimenConditionSave"]>; RejectReasons: Array<Schemas["EhrLabSpecimenRejectReasonSave"]> };
  EhrLabSpecimenWhole: (Schemas["EhrLabSpecimen"]) & ({ Conditions?: Array<Schemas["EhrLabSpecimenCondition"]>; RejectReasons?: Array<Schemas["EhrLabSpecimenRejectReason"]> });
  EhrLabWhole: (Schemas["EhrLab"]) & ({ Notes?: Array<Schemas["EhrLabNote"]>; Results?: Array<Schemas["EhrLabResultWhole"]>; CopyTos?: Array<Schemas["EhrLabResultsCopyTo"]>; ClinicalInfos?: Array<Schemas["EhrLabClinicalInfo"]>; Specimens?: Array<Schemas["EhrLabSpecimenWhole"]> });
  EhrMeasureEvent: { EhrMeasureEventNum?: number; DateTEvent?: string | null; EventType?: Schemas["EhrMeasureEventType"]; PatNum?: number | null; MoreInfo?: string; CodeValueEvent?: string; CodeSystemEvent?: string; CodeValueResult?: string; CodeSystemResult?: string; FKey?: number; DateStartTobacco?: string | null; TobaccoCessationDesire?: number };
  EhrMeasureEventCreate: { DateTEvent: string | null; EventType: Schemas["EhrMeasureEventType"]; PatNum?: number | null; MoreInfo?: string; CodeValueEvent?: string; CodeSystemEvent?: string; CodeValueResult?: string; CodeSystemResult?: string; FKey?: number; DateStartTobacco?: string | null; TobaccoCessationDesire?: number };
  EhrMeasureEventList: { Items: Array<Schemas["EhrMeasureEvent"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrMeasureEventType: "EducationProvided" | "OnlineAccessProvided" | "ElectronicCopyRequested" | "ElectronicCopyProvidedToPt" | "ClinicalSummaryProvidedToPt" | "ReminderSent" | "MedicationReconcile" | "SummaryOfCareProvidedToDr" | "TobaccoUseAssessed" | "TobaccoCessation" | "CurrentMedsDocumented" | "CPOE_MedOrdered" | "CPOE_LabOrdered" | "CPOE_RadOrdered" | "SummaryOfCareProvidedToDrElectronic" | "SecureMessageFromPat" | "DrugDrugInteractChecking" | "DrugFormularyChecking" | "ProtectElectHealthInfo" | "ImmunizationRegistries" | "SyndromicSurveillance" | "PatientList" | "ClinicalInterventionRules";
  EhrMeasureEventUpdate: { DateTEvent?: string | null; EventType?: Schemas["EhrMeasureEventType"]; PatNum?: number | null; MoreInfo?: string; CodeValueEvent?: string; CodeSystemEvent?: string; CodeValueResult?: string; CodeSystemResult?: string; FKey?: number; DateStartTobacco?: string | null; TobaccoCessationDesire?: number };
  EhrNotPerformed: { EhrNotPerformedNum?: number; PatNum?: number | null; ProvNum?: number | null; CodeValue?: string; CodeSystem?: string; CodeValueReason?: string; CodeSystemReason?: string; Note?: string; DateEntry?: string | null };
  EhrNotPerformedCreate: { PatNum: number | null; ProvNum?: number | null; CodeValue: string; CodeSystem: string; CodeValueReason?: string; CodeSystemReason?: string; Note?: string; DateEntry: string | null };
  EhrNotPerformedList: { Items: Array<Schemas["EhrNotPerformed"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrPatient: { PatNum?: number | null; MotherMaidenFname?: string; MotherMaidenLname?: string; VacShareOk?: Schemas["YN"]; MedicaidState?: string; SexualOrientation?: string; GenderIdentity?: string; SexualOrientationNote?: string; GenderIdentityNote?: string; DischargeDate?: string | null };
  EhrPatientUpdate: { MotherMaidenFname?: string; MotherMaidenLname?: string; VacShareOk?: Schemas["YN"]; MedicaidState?: string; SexualOrientation?: string; GenderIdentity?: string; SexualOrientationNote?: string; GenderIdentityNote?: string; DischargeDate?: string | null };
  EhrProvKey: { EhrProvKeyNum?: number; PatNum?: number | null; LName?: string; FName?: string; ProvKey?: string; FullTimeEquiv?: number; Notes?: string; YearValue?: number };
  EhrProvKeyCreate: { PatNum?: number | null; LName: string; FName: string; ProvKey?: string; FullTimeEquiv?: number; Notes?: string; YearValue?: number };
  EhrProvKeyList: { Items: Array<Schemas["EhrProvKey"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrProvKeyUpdate: { PatNum?: number | null; LName?: string; FName?: string; ProvKey?: string; FullTimeEquiv?: number; Notes?: string; YearValue?: number };
  EhrSummaryCcd: { EhrSummaryCcdNum?: number; PatNum?: number | null; DateSummary?: string | null; ContentSummary?: string; EmailAttachNum?: number | null };
  EhrSummaryCcdList: { Items: Array<Schemas["EhrSummaryCcd"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrTrigger: { EhrTriggerNum?: number; Description?: string; ProblemSnomedList?: string; ProblemIcd9List?: string; ProblemIcd10List?: string; ProblemDefNumList?: string; MedicationNumList?: string; RxCuiList?: string; CvxList?: string; AllergyDefNumList?: string; DemographicsList?: string; LabLoincList?: string; VitalLoincList?: string; Instructions?: string; Bibliography?: string; Cardinality?: Schemas["MatchCardinality"] };
  EhrTriggerCreate: { Description: string; ProblemSnomedList?: string; ProblemIcd9List?: string; ProblemIcd10List?: string; ProblemDefNumList?: string; MedicationNumList?: string; RxCuiList?: string; CvxList?: string; AllergyDefNumList?: string; DemographicsList?: string; LabLoincList?: string; VitalLoincList?: string; Instructions?: string; Bibliography?: string; Cardinality?: Schemas["MatchCardinality"] };
  EhrTriggerList: { Items: Array<Schemas["EhrTrigger"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EhrTriggerUpdate: { Description?: string; ProblemSnomedList?: string; ProblemIcd9List?: string; ProblemIcd10List?: string; ProblemDefNumList?: string; MedicationNumList?: string; RxCuiList?: string; CvxList?: string; AllergyDefNumList?: string; DemographicsList?: string; LabLoincList?: string; VitalLoincList?: string; Instructions?: string; Bibliography?: string; Cardinality?: Schemas["MatchCardinality"] };
  ElectID: { ElectIDNum?: number; PayorID?: string; CarrierName?: string; IsMedicaid?: boolean; ProviderTypes?: string; Comments?: string; Attributes?: string; CommBridge?: Schemas["ClearinghouseBridge"] };
  ElectIDCreate: { PayorID: string; CarrierName: string; IsMedicaid?: boolean; ProviderTypes?: string; Comments?: string };
  ElectIDUpdate: { PayorID?: string; CarrierName?: string; IsMedicaid?: boolean; ProviderTypes?: string; Comments?: string };
  ElectIDsUpserted: { Created: number; Updated: number };
  ElectronicClaimFormat: "None" | "x837D_4010" | "Renaissance" | "Canadian" | "Dutch" | "x837D_5010_dental" | "x837_5010_med_inst" | "Ramq";
  EmailAddress: { EmailAddressNum?: number; SMTPserver?: string; EmailUsername?: string; ServerPort?: number; UseSSL?: boolean; SenderAddress?: string; Pop3ServerIncoming?: string; ServerPortIncoming?: number; UserNum?: number | null; DownloadInbox?: boolean; QueryString?: string; AuthenticationType?: Schemas["OAuthType"]; CredentialState?: "None" | "Stored" | "NeedsSignIn"; SignedInAs?: string | null; CanReceive?: boolean; LastReceivedAt?: string | null; IsMailboxOfCaller?: boolean; LastReceiveError?: string | null };
  EmailAddressCreate: { SMTPserver: string; EmailUsername: string; ServerPort?: number; UseSSL?: boolean; SenderAddress?: string; Pop3ServerIncoming?: string; ServerPortIncoming?: number; UserNum?: number | null; DownloadInbox?: boolean; QueryString?: string; AuthenticationType?: Schemas["OAuthType"] };
  EmailAddressList: { Items: Array<Schemas["EmailAddress"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmailAddressUpdate: { SMTPserver?: string; EmailUsername?: string; ServerPort?: number; UseSSL?: boolean; SenderAddress?: string; Pop3ServerIncoming?: string; ServerPortIncoming?: number; UserNum?: number | null; DownloadInbox?: boolean; QueryString?: string; AuthenticationType?: Schemas["OAuthType"]; Password?: string };
  EmailAttach: { EmailAttachNum?: number; EmailMessageNum?: number | null; DisplayedFileName?: string; ActualFileName?: string; EmailTemplateNum?: number | null };
  EmailAttachAllocation: { ActualFileName: string; Path: string };
  EmailAttachCreate: { EmailMessageNum?: number | null; DisplayedFileName: string; ActualFileName: string; EmailTemplateNum?: number | null };
  EmailAttachFileStored: (Schemas["EmailAttachAllocation"]) & ({ FileKey: string; Size: number; Sha256: string });
  EmailAttachList: { Items: Array<Schemas["EmailAttach"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmailAttachSource: { DisplayedFileName: string; ActualFileName?: string | null; DocNum?: number | null };
  EmailAutograph: { EmailAutographNum?: number; Description?: string; EmailAddress?: string; AutographText?: string };
  EmailAutographCreate: { Description: string; EmailAddress?: string; AutographText: string };
  EmailAutographUpdate: { Description?: string; EmailAddress?: string; AutographText?: string };
  EmailCertificate: { Thumbprint: string; Subject: string; Issuer?: string | null; NotBefore?: string | null; NotAfter: string; Binding?: "Address" | "Domain" | null; Purpose?: "Signing" | "Encryption" | "Both" | null; IsValidToday?: boolean };
  EmailCertificateImport: { Kept: Array<Schemas["EmailCertificate"]>; Replaced: Array<Schemas["EmailCertificate"]>; Skipped: Array<{ Thumbprint: string; Reason: "NoPrivateKey" | "NotBound" | "NotValidToday" | "NotUsable" | "NotAuthority" }> };
  EmailCertificateList: { Items: Array<Schemas["EmailCertificate"]> };
  EmailContacts: { Items: Array<{ Address: string; NumMessages: number }>; HasMore: boolean; ServerDateTime: Schemas["ServerDateTime"] };
  EmailContactsQuery: { EmailAddressNum: number; Text?: string | null; Offset?: number | null; Limit?: number | null };
  EmailMessage: { EmailMessageNum?: number; PatNum?: number | null; ToAddress?: string; FromAddress?: string; Subject?: string; BodyText?: string; MsgDateTime?: string | null; SentOrReceived?: Schemas["EmailSentOrReceived"]; RecipientAddress?: string; RawEmailIn?: string; PatNumSubj?: number | null; CcAddress?: string; BccAddress?: string; HideIn?: Array<Schemas["HideInFlags"]>; AptNum?: number | null; UserNum?: number | null; HtmlType?: Schemas["EmailType"]; SecDateTEntry?: string | null; SecDateTEdit?: string | null; MsgType?: Schemas["EmailMessageSource"]; FailReason?: string; IsSendInDoubt?: boolean };
  EmailMessageCreate: { PatNum?: number | null; ToAddress?: string; FromAddress?: string; Subject?: string; BodyText?: string; MsgDateTime?: string | null; SentOrReceived: Schemas["EmailSentOrReceived"]; RecipientAddress?: string; PatNumSubj?: number | null; CcAddress?: string; BccAddress?: string; HideIn?: Array<Schemas["HideInFlags"]>; AptNum?: number | null; UserNum?: number | null; HtmlType?: Schemas["EmailType"]; MsgType?: Schemas["EmailMessageSource"]; FailReason?: string };
  EmailMessageList: { Items: Array<Schemas["EmailMessage"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmailMessageSearch: { EmailAddressNum?: number | null; Box?: "Inbox" | "Sent" | null; Text?: string | null; Address?: string | null; PatNum?: number | null; DateStart?: string | null; DateEnd?: string | null; HasAttachments?: boolean | null; WithoutHidden?: boolean | null; WithoutFailed?: boolean | null; MsgTypes?: Array<Schemas["EmailMessageSource"]> | null; Offset?: number | null; Limit?: number | null };
  EmailMessageSearchResult: { EmailAddressNum: number | null; EmailAddressNums: Array<number>; Items: Array<Schemas["EmailMessageSearchRow"]>; HasMore: boolean; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmailMessageSearchRow: { EmailMessageNum: number; PatNum: number | null; PatNumSubj: number | null; PatientName: Schemas["PatientNames"] | null; FromAddress: string; ToAddress: string; RecipientAddress: string; Subject: string; BodyStart: string; MsgDateTime: string | null; SentOrReceived: Schemas["EmailSentOrReceived"]; HideIn: Array<Schemas["HideInFlags"]>; MsgType: Schemas["EmailMessageSource"]; FailReason: string; IsSendInDoubt?: boolean; Signature: "None" | "NotTrusted" | "Trusted"; ETag: string; Attachments: Array<{ EmailAttachNum: number; DisplayedFileName: string }> };
  EmailMessageSend: { EmailMessageNum?: number | null; EmailAddressNum: number; FromAddress?: string | null; ToAddress?: string | null; CcAddress?: string | null; BccAddress?: string | null; Subject?: string | null; BodyText?: string | null; HtmlType?: Schemas["EmailType"]; HtmlText?: string | null; AreImagesDownloaded?: boolean; EmailAutographNum?: number | null; PatNum?: number | null; PatNumSubj?: number | null; AptNum?: number | null; MsgType?: Schemas["EmailMessageSource"]; HideIn?: Array<Schemas["HideInFlags"]>; Attachments?: Array<Schemas["EmailAttachSource"]>; Sign?: boolean; Direct?: boolean; Purpose?: Schemas["EmailPurpose"]; Confirm?: Array<"send_in_doubt"> };
  EmailMessageSource: "Undefined" | "Legacy" | "Confirmation" | "Cryo" | "EConfirmation" | "EHR" | "EReminder" | "Forward" | "Hosting" | "JobManager" | "Manual" | "PatPortalInvite" | "PatPortalReset" | "PaymentReceipt" | "Promotion" | "Recall" | "Reply" | "Sheet" | "Statement" | "ThankYou" | "TreatmentPlan" | "Verification" | "WebMail" | "WebSchedASAP" | "WebSchedRecall" | "GeneralMessage" | "NewPatThankYou" | "MsgToPay" | "EClipboardWeb";
  EmailMessageUpdate: { PatNum?: number | null; ToAddress?: string; FromAddress?: string; Subject?: string; BodyText?: string; MsgDateTime?: string | null; SentOrReceived?: Schemas["EmailSentOrReceived"]; RecipientAddress?: string; PatNumSubj?: number | null; CcAddress?: string; BccAddress?: string; HideIn?: Array<Schemas["HideInFlags"]>; AptNum?: number | null; UserNum?: number | null; HtmlType?: Schemas["EmailType"]; MsgType?: Schemas["EmailMessageSource"]; FailReason?: string };
  EmailMessageWithAttachments: (Schemas["EmailMessageCreate"]) & ({ Attachments?: Array<Schemas["EmailAttachSource"]> });
  EmailPurpose: "Individual" | "Recall" | "Confirmation" | "Reminder" | "General" | "Statement" | "PaymentFailure";
  EmailReceiveResult: { EmailAddressNum: number; Status: "Done" | "StillRunning" | "Failed"; Received: number; Encrypted?: number; AcksSent?: number; Error?: string | null };
  EmailRecipientCheck: { Items: Array<{ PatNum: number; Address?: string | null; Allowed: boolean; Reason: "None" | "OptedOut" | "DoNotContact" | "NoAddress" | "InvalidAddress" }> };
  EmailSentOrReceived: "Neither" | "Sent" | "Received" | "Read" | "WebMailReceived" | "WebMailRecdRead" | "WebMailSent" | "WebMailSentRead" | "SentDirect" | "ReceivedEncrypted" | "ReceivedDirect" | "ReadDirect" | "AckDirectProcessed" | "AckDirectNotSent" | "SecureEmailSent" | "SecureEmailReceivedUnread" | "SecureEmailReceivedRead" | "SendFailed";
  EmailSignIn: { EmailAddressNum: number; State: string; Status: "Pending" | "SignedIn" | "Failed" | "Expired"; AuthorizeUrl?: string | null; UserCode?: string | null; VerificationUri?: string | null; ExpiresAt: string; SignedInAs?: string | null; ReadAccessGranted?: boolean | null; Error?: string | null };
  EmailSignInRequest: { Method?: "Browser" | "DeviceCode"; RedirectUri?: string | null; Download?: boolean };
  EmailTemplate: { EmailTemplateNum?: number; Subject?: string; BodyText?: string; Description?: string; TemplateType?: Schemas["EmailType"] };
  EmailTemplateCreate: { Subject?: string; BodyText?: string; Description: string; TemplateType?: Schemas["EmailType"] };
  EmailTemplateUpdate: { Subject?: string; BodyText?: string; Description?: string; TemplateType?: Schemas["EmailType"] };
  EmailTrustList: { Items: Array<{ Address: string; Trusted: boolean; UntrustedCount: number }> };
  EmailType: "Regular" | "Html" | "RawHtml";
  Employee: { EmployeeNum?: number; LName?: string; FName?: string; MiddleI?: string; IsHidden?: boolean; ClockStatus?: string; PhoneExt?: number; PayrollID?: string; WirelessPhone?: string; EmailWork?: string; EmailPersonal?: string; IsFurloughed?: boolean; IsWorkingHome?: boolean; ReportsTo?: number | null; Title?: number | null };
  EmployeeCreate: { LName?: string; FName?: string; MiddleI?: string; IsHidden?: boolean; PhoneExt?: number; PayrollID?: string; WirelessPhone?: string; EmailWork?: string; EmailPersonal?: string; IsFurloughed?: boolean; IsWorkingHome?: boolean; ReportsTo?: number | null; Title?: number | null };
  EmployeeList: { Items: Array<Schemas["Employee"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmployeeUpdate: { LName?: string; FName?: string; MiddleI?: string; IsHidden?: boolean; PhoneExt?: number; PayrollID?: string; WirelessPhone?: string; EmailWork?: string; EmailPersonal?: string; IsFurloughed?: boolean; IsWorkingHome?: boolean; ReportsTo?: number | null; Title?: number | null };
  EmployeesDeleted: { EmployeeNums: Array<number>; Kept: Array<{ EmployeeNum: number; Reason: "ClockEvents" | "TimeAdjusts" | "User" }> };
  Employer: { EmployerNum?: number; EmpName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string };
  EmployerCreate: { EmpName: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string };
  EmployerList: { Items: Array<Schemas["Employer"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EmployerNew: (Schemas["EmployerCreate"]) & ({ Source?: "Api" | "Ins834" });
  EmployerUpdate: { EmpName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string };
  Encounter: { EncounterNum?: number; PatNum?: number | null; ProvNum?: number | null; CodeValue?: string; CodeSystem?: string; Note?: string; DateEncounter?: string | null; CodeDescription?: string | null };
  EncounterCreate: { PatNum: number | null; ProvNum: number | null; CodeValue: string; CodeSystem: string; Note?: string; DateEncounter: string | null };
  EncounterList: { Items: Array<Schemas["Encounter"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EncounterUpdate: { ProvNum?: number | null; CodeValue?: string; CodeSystem?: string; Note?: string; DateEncounter?: string | null };
  EnteredForRules: { Kind: "Problem" | "Medication" | "RxNorm" | "Allergy" | "LabResult" | "VitalSign"; IsNew?: boolean; DiseaseDefNum?: number; MedicationNum?: number; RxCui?: number; AllergyDefNum?: number; EhrLabResultNum?: number; ObservationIdentifierID?: string; ObservationIdentifierIDAlt?: string; ObservationIdentifierText?: string; ObservationIdentifierTextAlt?: string; ObservationIdentifierTextOriginal?: string; VitalsignNum?: number; Height?: number; Weight?: number };
  EnumAutomationTrigger: "ProcedureComplete" | "ApptBreak" | "ApptNewPatCreate" | "PatientOpen" | "ApptCreate" | "ProcSchedule" | "BillingTypeSet" | "RxCreate" | "ClaimCreate" | "ClaimOpen" | "ApptComplete" | "DoNotBillInsuranceCheck";
  EnumClaimMedType: "Dental" | "Medical" | "Institutional";
  EnumClaimSpecialProgram: "none" | "EPSDT_1" | "Handicapped_2" | "SpecialFederal_3" | "Disability_5" | "SecondOpinion_9";
  EnumCobRule: "Basic" | "Standard" | "CarveOut" | "SecondaryMedicaid";
  EnumCodeGroupFixed: "None" | "BW" | "PanoFMX" | "Exam" | "Perio" | "Prophy" | "SRP" | "FMDebride" | "Fluoride" | "Sealant";
  EnumCommReferralBehavior: "None" | "TopAnchored" | "Hidden";
  EnumEFormBorder: "None" | "ThreeD";
  EnumEFormFieldType: "TextField" | "Label" | "DateField" | "CheckBox" | "RadioButtons" | "SigBox" | "PageBreak" | "MedicationList" | "PatientList" | "InsPick";
  EnumEFormLabelAlign: "TopLeft" | "LeftLeft" | "Right";
  EnumEFormStatus: "None" | "ShowInEClipboard" | "Filled";
  EnumEFormType: "PatientForm" | "MedicalHistory" | "Consent";
  EnumImgDeviceType: "TwainRadiograph" | "XDR" | "TwainMulti";
  EnumLimitedCustomFamily: "None" | "Patient" | "Family" | "SuperFamily";
  EnumMaintFailingAnswer: "No" | "Yes" | "None";
  EnumMaintFieldType: "PassFail" | "Number" | "Text" | "Date" | "Attachment" | "ChecklistStep" | "YesNo";
  EnumMaintIntervalUnit: "Days" | "Weeks" | "Months" | "Years";
  EnumMaintScheduleType: "Interval" | "Weekdays" | "AfterCompletion";
  EnumOcrCaptureType: "Miscellaneous" | "PrimaryInsFront" | "PrimaryInsBack" | "SecondaryInsFront" | "SecondaryInsBack";
  EnumOrthoHardwareType: "Bracket" | "Wire" | "Elastic";
  EnumOrthoInsPayConsolidate: "Global" | "ForceConsolidateOn" | "ForceConsolidateOff";
  EnumPaySuiteTransTypes: "None" | "ExtendedReversal" | "PlanDetails" | "Both";
  EnumPermType: "None" | "AppointmentsModule" | "FamilyModule" | "AccountModule" | "TPModule" | "ChartModule" | "ImagingModule" | "ManageModule" | "Setup" | "RxCreate" | "ProcComplEdit" | "ChooseDatabase" | "Schedules" | "Blockouts" | "ClaimSentEdit" | "PaymentCreate" | "PaymentEdit" | "AdjustmentCreate" | "AdjustmentEdit" | "UserQuery" | "StartupSingleUserOld" | "StartupMultiUserOld" | "Reports" | "ProcComplCreate" | "SecurityAdmin" | "AppointmentCreate" | "AppointmentMove" | "AppointmentEdit" | "Backup" | "TimecardsEditAll" | "DepositSlips" | "AccountingEdit" | "AccountingCreate" | "Accounting" | "AnesthesiaIntakeMeds" | "AnesthesiaControlMeds" | "InsPayCreate" | "InsPayEdit" | "TreatPlanEdit" | "ReportProdInc" | "TimecardDeleteEntry" | "EquipmentDelete" | "SheetEdit" | "CommlogEdit" | "ImageDelete" | "PerioEdit" | "ProcEditShowFee" | "AdjustmentEditZero" | "EhrEmergencyAccess" | "ProcDelete" | "EhrKeyAdd" | "ProviderEdit" | "EcwAppointmentRevise" | "ProcedureNoteFull" | "ReferralAdd" | "InsPlanChangeSubsc" | "RefAttachAdd" | "RefAttachDelete" | "CarrierCreate" | "GraphicalReports" | "AutoNoteQuickNoteEdit" | "EquipmentSetup" | "Billing" | "ProblemDefEdit" | "ProcFeeEdit" | "InsPlanChangeCarrierName" | "TaskNoteEdit" | "WikiListSetup" | "Copy" | "Printing" | "MedicalInfoViewed" | "PatProblemListEdit" | "PatMedicationListEdit" | "PatAllergyListEdit" | "PatFamilyHealthEdit" | "PatientPortal" | "RxEdit" | "AdminDentalStudents" | "AdminDentalInstructors" | "OrthoChartEditFull" | "PatientFieldEdit" | "AdminDentalEvaluations" | "TreatPlanDiscountEdit" | "UserLogOnOff" | "TaskEdit" | "EmailSend" | "WebMailSend" | "UserQueryAdmin" | "InsPlanChangeAssign" | "ImageEdit" | "EhrMeasureEventEdit" | "EServicesSetup" | "FeeSchedEdit" | "ProviderFeeEdit" | "PatientMerge" | "ClaimHistoryEdit" | "AppointmentCompleteEdit" | "WebMailDelete" | "RequiredFields" | "ReferralMerge" | "ProcEdit" | "ProviderMerge" | "MedicationMerge" | "AccountProcsQuickAdd" | "ClaimSend" | "TaskListCreate" | "PatientCreate" | "GraphicalReportSetup" | "PatientEdit" | "InsPlanCreate" | "InsPlanEdit" | "InsPlanCreateSub" | "InsPlanEditSub" | "InsPlanAddPat" | "InsPlanDropPat" | "InsPlanVerifyList" | "SplitCreatePastLockDate" | "ProcComplEditLimited" | "ClaimDelete" | "InsWriteOffEdit" | "ApptConfirmStatusEdit" | "GraphicsRemoteEdit" | "AuditTrail" | "TreatPlanPresenterEdit" | "ProviderAlphabetize" | "ClaimProcReceivedEdit" | "StatementPatNumMismatch" | "MobileWeb" | "PatPlanCreate" | "PatPriProvEdit" | "ReferralEdit" | "PatientBillingEdit" | "ReportProdIncAllProviders" | "ReportDaily" | "ReportDailyAllProviders" | "PatientApptRestrict" | "SheetDelete" | "UpdateCustomTracking" | "GraphicsEdit" | "InsPlanOrthoEdit" | "ClaimProcClaimAttachedProvEdit" | "InsPlanMerge" | "InsCarrierCombine" | "PopupEdit" | "InsPlanPickListExisting" | "OrthoChartEditUser" | "ProcedureNoteUser" | "GroupNoteEditSigned" | "WikiAdmin" | "PayPlanEdit" | "ClaimEdit" | "CommandQuery" | "ReplicationSetup" | "PreAuthSentEdit" | "LogFeeEdit" | "LogSubscriberEdit" | "RecallEdit" | "ProcCodeEdit" | "AddNewUser" | "ClaimView" | "RepeatChargeTool" | "DiscountPlanAddDrop" | "TreatPlanSign" | "ProcExistingEdit" | "UnrestrictedSearch" | "ArchivedPatientEdit" | "CommlogPersistent" | "VerifyPhoneOwnership" | "SalesTaxAdjEdit" | "InsuranceVerification" | "CreditCardMove" | "AgingRan" | "HeadmasterSetup" | "DashboardWidget" | "NewClaimsProcNotBilled" | "PatientPortalLogin" | "FAQEdit" | "FeatureRequestEdit" | "TaskReminderPopup" | "SupplementalBackup" | "WebSchedRecallManualSend" | "PatientSSNView" | "PatientDOBView" | "FamAgingTruncate" | "DiscountPlanMerge" | "ProcCompleteStatusEdit" | "ProcCompleteAddAdj" | "ProcCompleteEditMisc" | "ProcCompleteNote" | "ProcCompleteEdit" | "ProtectedLeaveAdjustmentEdit" | "TimeAdjustEdit" | "QueryMonitor" | "CommlogCreate" | "WebFormAccess" | "CloseOtherSessions" | "RepeatChargeCreate" | "RepeatChargeUpdate" | "RepeatChargeDelete" | "Zoom" | "FormAdded" | "ImageExport" | "ImageCreate" | "CertificationEmployee" | "CertificationSetup" | "EmployerCreate" | "AllowLoginFromAnyLocation" | "LogDoseSpotMedicationNoteEdit" | "PayPlanChargeDateEdit" | "DiscountPlanAdd" | "DiscountPlanEdit" | "AllowFeeEditWhileReceivingClaim" | "ManageHighSecurityProgProperties" | "CreditCardEdit" | "MedicationDefEdit" | "AllergyDefEdit" | "Advertising" | "TextMessageView" | "TextMessageSend" | "RxMerge" | "DefEdit" | "UpdateInstall" | "AdjustmentTypeDeny" | "StatementCSV" | "CarrierEdit" | "ApiSubscription" | "SecurityGlobal" | "EditReadOnlyTasks" | "TaskDelete" | "SetupWizard" | "ShowFeatures" | "PrinterSetup" | "ProviderAdd" | "ClinicEdit" | "ApiAccountEdit" | "RegistrationKeyCreate" | "RegistrationKeyEdit" | "AppointmentDelete" | "AppointmentCompleteDelete" | "AppointmentTypeEdit" | "TextingAccountEdit" | "WebChatEdit" | "SupplierEdit" | "SupplyPurchases" | "PreferenceEditBroadcastMonitor" | "AppointmentResize" | "CreditCardTerminal" | "ViewAppointmentAuditTrail" | "PayPlanChargeEdit" | "ArchivedPatientSelect" | "CloudCustomerEdit" | "ChanSpy" | "ClaimProcFieldsBilledToInsEdit" | "AllergyMerge" | "AiChatSession" | "BadgeIdEdit" | "ChildDaycareEdit" | "PerioEditCopy" | "LicenseAccept" | "EFormEdit" | "EFormDelete" | "MobileNotification" | "ChartViewsEdit" | "SuperFamilyDisband" | "ImageSignatureCreate" | "SignedImageEdit" | "BlockoutsFlagged" | "PayPlanUnlock" | "SendAlertsFromHQ" | "TextAllEmployees" | "ProcTPEditFee" | "EFormImport" | "BlockoutAdd" | "BlockoutDelete" | "PhoneExtension" | "PatientSelected" | "LogScraperHQ" | "AdvancedTextingAccountEdit" | "MaintenanceSetup" | "MaintenanceRecord" | "InventoryAdjust" | "SshHostKeys" | "ImageAdjustPresets" | "CommContacts" | "CallRecordingListen" | "WorkflowSetup" | "AnalyticsDrillDown" | "SpeechDictate" | "PredeterminationDecide" | "PatientServicesSetup" | "EmailMessageDelete";
  EnumPopupLevel: "Patient" | "Family" | "SuperFamily" | "Automation";
  EnumProcDrugUnit: "None" | "InternationalUnit" | "Gram" | "Milligram" | "Milliliter" | "Unit";
  EnumRepeatChargeFrequency: "Monthly" | "Quarterly" | "Annually";
  EnumRequiredProcCodesNeeded: "None" | "AtLeastOne" | "All";
  EnumScaleType: "PickList" | "Percentage" | "Weighted";
  EnumTaskFilterType: "Disabled" | "Default" | "None" | "Clinic" | "Region";
  EnumToolBar: "AccountModule" | "ApptModule" | "ChartModule" | "ImagingModule" | "FamilyModule" | "TreatmentPlanModule" | "ClaimsSend" | "MainToolbar" | "ReportsMenu";
  EnumWaitingRmName: "LastFirst" | "FirstLastI" | "First";
  EobAttach: { EobAttachNum?: number; ClaimPaymentNum?: number | null; DateTCreated?: string | null; FileName?: string; ClaimNumPreAuth?: number | null };
  EobAttachList: { Items: Array<Schemas["EobAttach"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  Equipment: { EquipmentNum?: number; Description?: string; SerialNumber?: string; ModelYear?: string; DatePurchased?: string | null; DateSold?: string | null; PurchaseCost?: number; MarketValue?: number; Location?: string; DateEntry?: string | null; ProvNumCheckedOut?: number | null; DateCheckedOut?: string | null; DateExpectedBack?: string | null; DispenseNote?: string; Status?: string };
  EquipmentCreate: { Description: string; SerialNumber?: string; ModelYear?: string; DatePurchased: string | null; DateSold?: string | null; PurchaseCost?: number; MarketValue?: number; Location?: string; ProvNumCheckedOut?: number | null; DateCheckedOut?: string | null; DateExpectedBack?: string | null; DispenseNote?: string; Status?: string };
  EquipmentList: { Items: Array<Schemas["Equipment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EquipmentUpdate: { Description?: string; SerialNumber?: string; ModelYear?: string; DatePurchased?: string | null; DateSold?: string | null; PurchaseCost?: number; MarketValue?: number; Location?: string; ProvNumCheckedOut?: number | null; DateCheckedOut?: string | null; DateExpectedBack?: string | null; DispenseNote?: string; Status?: string };
  EraAdjustment: { Group: Schemas["EraCode"]; Reason: Schemas["EraCode"] | null; Amount: number; IsDeductible: boolean; UnknownAmounts: Array<string> };
  EraAmount: { Name: string; Amount: number; UnknownAmounts: Array<string> };
  EraAutoProcessedReport: { Items: Array<(Schemas["EraListItem"]) & ({ Sums: Schemas["EraSums"] })>; ItemsNext: string | null };
  EraAutomationMode: "UseGlobal" | "ReviewAll" | "SemiAutomatic" | "FullyAutomatic";
  EraBehaviors: "None" | "DownloadDoNotReceive" | "DownloadAndReceive";
  EraClaim: { ClpSegmentIndex: number; ProviderNpi: string | null; ControlNumber: string; PayerControlNumber: string; Status: Schemas["EraCode"]; IsPreauth: boolean; IsReversal: boolean; Fee: number; Paid: number; PreauthEstimate: number; PatientResponsibility: number; PatientPortion: number; Deductible: number; Writeoff: number; Allowed: number; Patient: Schemas["EraName"]; Subscriber: Schemas["EraName"]; DateServiceFrom: string | null; DateServiceTo: string | null; DatePayerReceived: string | null; Adjustments: Array<Schemas["EraAdjustment"]>; Adjudication: Array<{ Name: string; Value: string; IsRemark: boolean; UnknownAmounts: Array<string> }>; Supplemental: Array<Schemas["EraAmount"]>; Procedures: Array<Schemas["EraProcedure"]>; SplitWith: Array<number>; MatchKind: Schemas["EraMatchKind"]; Claim: Schemas["EraMatchedClaim"] | null; DoNamesDiffer: boolean | null; IsEntered: boolean; NotEnteredPaid: number; MayBeEntered: boolean; IsSupplemental: boolean; CarcHolds: Array<{ Group: string; Reason: string; SegmentIndex: number | null }>; Sums?: Schemas["EraSums"] | null; UnsentClaims?: Array<{ ClaimNum: number; ClaimStatus: string; PlanNum: number }>; UnknownAmounts: Array<string> };
  EraClaimChoices: { PatNum: number | null; People: Array<Schemas["ClaimWindowPerson"]>; Claims: Array<(Schemas["EraMatchedClaim"]) & ({ Ordinal: number; IsSameFee: boolean | null; IsSameDate: boolean | null; IsSamePlan: boolean | null; IsLikely: boolean; Procedures: Array<{ ClaimProcNum: number; ProcNum: number; Status: Schemas["ClaimProcStatus"]; CodeSent: string; FeeBilled: number; SegmentIndex: number | null }> })> };
  EraClaimPreview: { UnknownAmounts?: Array<string>; IsSupplemental: boolean; InsPayPlanNum?: number | null; Patient?: Schemas["ClaimWindowPerson"]; DateService?: string | null; CarrierName?: string; Ordinal?: number; HasAllowedFeeSched?: boolean; CanLeaveOutWriteOffs?: boolean; IncludeWriteOffs?: boolean; WithoutRow?: Array<Schemas["EraLineWithoutRow"]>; WithoutRowPaid?: number; Unreadable?: Array<Schemas["EraUnreadable"]>; Rows: Array<{ UnknownAmounts?: Array<string>; RowKey: string; ClaimProcNum: number; ProcNum: number; Status: Schemas["ClaimProcStatus"]; CodeSent?: string; FeeBilled?: number; DedApplied?: number; AllowedOverride?: number | null; InsPayAmt?: number; InsPayEst?: number; WriteOff?: number; Remarks?: string; ClaimAdjReasonCodes?: string; IsNew?: boolean; ETag?: string | null; ClaimNum?: number; Date?: string | null; ProvNum?: number; CodeNum?: number | null; ToothNum?: string; Surf?: string; ToothRange?: string; ClaimPaymentTracking?: number; ClaimPaymentNum?: number; EraProcedures?: Array<{ ClpSegmentIndex: number; SegmentIndex: number }>; Stored?: { DedApplied: number; AllowedOverride: number | null; InsPayAmt: number; InsPayEst: number; WriteOff: number } | null; FeeLessCredits?: number | null; ProcFee?: number | null; ProcFeeTotal?: number | null; Adjustments?: number | null; OtherWriteOffs?: number | null; MayEditWriteOff?: boolean }> };
  EraCode: { Code: string; Descript: string | null };
  EraEditData: { Etrans: (Schemas["Etrans"]) & ({ ETag: string }); Summary: Schemas["EraSummary"] | null; Choices: Array<{ UnknownAmounts: Array<string>; TransactionSet: string; PayerName: string; PayeeName: string; Amount: number; IsCredit: boolean; TraceNumber: string; Patients: Array<Schemas["EraName"]> }>; ChoicesReason: "NotSaid" | "SameNumber" | null; ChoicesWords: string | null; Message: Schemas["EraMessage"] | null; DeleteRefusal: "ReceivedClaims" | null; AutoProcessRefusal: "Status" | "NotRead" | null; BatchRefusal: "NoPayment" | "ClaimsNotReceived" | "RowsNotReceived" | null; People: Array<Schemas["ClaimWindowPerson"]>; Covers: Schemas["Covers"]; PrintEntered?: boolean };
  EraLineWithoutRow: { ClpSegmentIndex: number; SegmentIndex: number; CodeBilled: string; Fee: number; Paid: number; Reason: "Received" | "OnSplitOffClaim" | "Unclear" | "NoProcedure"; UnknownAmounts: Array<string> };
  EraListData: { Items: Array<Schemas["EraListItem"]>; ItemsNext: string | null };
  EraListItem: (Schemas["EraSummary"]) & ({ Unreadable: { Count: number; Words: string } | null; DateTimeTrans: string; Note: string; ClinicNums: Array<number> });
  EraMatchKind: "None" | "Found" | "Attached" | "Detached";
  EraMatchedClaim: { ClaimNum: number; PatNum: number; ClinicNum: number | null; ClaimType: string; ClaimStatus: string; DateService: string | null; ClaimFee: number; PlanNum: number; CarrierName: string };
  EraMessage: { TransactionSet: string; Handling: Schemas["EraCode"]; Amount: number; IsCredit: boolean; Method: Schemas["EraCode"]; AccountDigits: string; DateEffective: string | null; TraceNumber: string; Payer: { Name: string; Number: string; Address: string; City: string; State: string; Zip: string; Contacts: Array<{ Kind: "Technical" | "Business" | "Web"; Text: string }> }; Payee: { Name: string; NumberKind: string; Number: string }; Claims: Array<Schemas["EraClaim"]>; ProviderAdjustments: Array<{ UnknownAmounts: Array<string>; Npi: string; DateFiscalPeriod: string | null; Reason: Schemas["EraCode"]; Reference: string; Amount: number }>; ClaimsPaidSum: number; ProviderAdjustmentsSum: number; Difference: number; NotRead: Array<Schemas["EraNotRead"]>; Unreadable: Array<Schemas["EraUnreadable"]>; UnknownAmounts: Array<string> };
  EraName: { LName: string; FName: string; MiddleName: string; Suffix: string; SubscriberId: string; SubscriberIdKind: string };
  EraNotRead: { Place: string; SegmentIndex: number; Text: string; ClpSegmentIndex: number | null; HoldsBack: boolean };
  EraProcedure: { SegmentIndex: number; ProcNum: number | null; Procedure: { CodeNum: number; ToothNum: string; Surf: string; ProcDate: string | null } | null; CodeAdjudicated: string; CodeBilled: string; Fee: number; Paid: number; PreauthEstimate: number; PatientResponsibility: number; PatientPortion: number; Deductible: number; Writeoff: number; Allowed: number; DateServiceFrom: string | null; DateServiceTo: string | null; PlanNum: number | null; Ordinal: number | null; Adjustments: Array<Schemas["EraAdjustment"]>; Remarks: Array<Schemas["EraCode"]>; Supplemental: Array<Schemas["EraAmount"]>; UnknownAmounts: Array<string> };
  EraSummary: (Schemas["Etrans835"]) & ({ UnknownAmounts: Array<string> });
  EraSums: { InsPayEst: number; InsPayAmt: number; WriteOffEst: number; WriteOff: number };
  EraUnreadable: { Kind: string; Place: string; SegmentIndex: number; ClpSegmentIndex: number | null; SvcSegmentIndex: number | null; Text: string | null; Leaves: "Claim" | "Era" | "Nothing"; Words: string };
  ErxAsked: "Asked" | "NotDue" | "NotConfigured" | "NotAllowed" | "Paused" | "Incomplete" | "Rejected" | "Unreachable" | "Failed";
  ErxClinicTested: { IsAccepted: boolean; Reason: string | null };
  ErxEnabledStatus: "Disabled" | "Enabled" | "EnabledWithLegacy";
  ErxOption: "NewCrop" | "DoseSpot" | "DoseSpotWithNewCrop";
  ErxPageAddress: { Url: string };
  ErxRefreshed: { IsChanged: boolean; CountsStatus: Schemas["ErxAsked"]; Counts: { RefillRequests: number; TransactionErrors: number; PendingPrescriptions: number; AsOf: string } | null; PatientStatus: Schemas["ErxAsked"]; Prescriptions: Schemas["ErxSynced"] | null; RetryAfter?: number };
  ErxStatus: "Disabled" | "Enabled" | "Undefined" | "PendingAccountId" | "NeedsManualAccountId" | "PendingEmail" | "Pending" | "PendingEconnTransmit" | "InTransitToEconn" | "NeedsManualOfficeContact" | "NeedsErxId";
  ErxSynced: { Changed: boolean; New: Array<{ ExternalId: string; RxNum: number | null; MedicationPatNum: number; IsControlled?: boolean }>; DeletedRxNums: Array<number>; StoppedMedicationPatNums: Array<number> };
  Etrans: { EtransNum?: number; DateTimeTrans?: string | null; ClearingHouseNum?: number | null; Etype?: Schemas["EtransType"]; ClaimNum?: number | null; OfficeSequenceNumber?: number; CarrierTransCounter?: number; CarrierTransCounter2?: number; CarrierNum?: number | null; CarrierNum2?: number | null; PatNum?: number | null; BatchNumber?: number; AckCode?: string; TransSetNum?: number; Note?: string; EtransMessageTextNum?: number | null; AckEtransNum?: number | null; PlanNum?: number | null; InsSubNum?: number | null; TranSetId835?: string; CarrierNameRaw?: string; PatientNameRaw?: string; UserNum?: number | null };
  Etrans835: { Etrans835Num?: number; EtransNum?: number | null; PayerName?: string; TransRefNum?: string; InsPaid?: number; ControlId?: string; PaymentMethodCode?: string; PatientName?: string; Status?: Schemas["X835Status"]; AutoProcessed?: Schemas["X835AutoProcessed"]; IsApproved?: boolean };
  EtransBenefitAnswer: { SubscriberDates: Array<{ Qualifier: string; DateFrom: string | null; DateTo: string | null }>; IsGroupNumMatch: boolean | null };
  EtransEdit: { Etrans: Schemas["EtransWithText"]; Ack: Schemas["EtransWithText"] | null; Claim: { ClaimNum: number; DateService: string | null; CarrierName: string } | null; IsClaimGone: boolean; HasErasNotListed: boolean; BenefitAnswer: Schemas["EtransBenefitAnswer"] | null; Covers: Schemas["Covers"] };
  EtransList: { Items: Array<Schemas["Etrans"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EtransMessageText: { EtransMessageTextNum?: number; MessageText?: string };
  EtransType: "ClaimSent" | "ClaimPrinted" | "Claim_CA" | "Claim_Ren" | "ClaimAck_CA" | "ClaimEOB_CA" | "Eligibility_CA" | "EligResponse_CA" | "ClaimReversal_CA" | "Predeterm_CA" | "RequestOutstand_CA" | "RequestSumm_CA" | "RequestPay_CA" | "ClaimCOB_CA" | "ReverseResponse_CA" | "PredetermAck_CA" | "PredetermEOB_CA" | "OutstandingAck_CA" | "EmailResponse_CA" | "PaymentResponse_CA" | "SummaryResponse_CA" | "Acknowledge_997" | "StatusNotify_277" | "TextReport" | "BenefitInquiry270" | "BenefitResponse271" | "AckError" | "ERA_835" | "Acknowledge_999" | "Ack_Interchange" | "Claim_Ramq" | "ItransNcpl" | "HTML" | "DXCAttachments" | "Attachment_CA" | "AttachmentAck_CA" | "Claim_XConnect" | "ClaimAck_XConnect";
  EtransWithText: (Schemas["Etrans"]) & ({ ETag: string; MessageText: string });
  Evaluation: { EvaluationNum?: number; InstructNum?: number | null; StudentNum?: number | null; SchoolCourseNum?: number | null; EvalTitle?: string; DateEval?: string | null; GradingScaleNum?: number | null; OverallGradeShowing?: string; OverallGradeNumber?: number; Notes?: string };
  EvaluationCriterion: { EvaluationCriterionNum?: number; EvaluationNum?: number | null; CriterionDescript?: string; IsCategoryName?: boolean; GradingScaleNum?: number | null; GradeShowing?: string; GradeNumber?: number; Notes?: string; ItemOrder?: number; MaxPointsPoss?: number };
  EvaluationCriterionDef: { EvaluationCriterionDefNum?: number; EvaluationDefNum?: number | null; CriterionDescript?: string; IsCategoryName?: boolean; GradingScaleNum?: number | null; ItemOrder?: number; MaxPointsPoss?: number };
  EvaluationCriterionDefSave: { EvaluationCriterionDefNum?: number | null; CriterionDescript?: string; IsCategoryName?: boolean; GradingScaleNum?: number | null; MaxPointsPoss?: number };
  EvaluationCriterionSave: { EvaluationCriterionNum?: number | null; CriterionDescript?: string; IsCategoryName?: boolean; GradingScaleNum?: number | null; GradeShowing?: string; GradeNumber?: number; Notes?: string; ItemOrder?: number; MaxPointsPoss?: number };
  EvaluationDef: { EvaluationDefNum?: number; SchoolCourseNum?: number | null; EvalTitle?: string; GradingScaleNum?: number | null };
  EvaluationDefList: { Items: Array<Schemas["EvaluationDef"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EvaluationDefSave: { EvaluationDefNum?: number | null; SchoolCourseNum?: number | null; EvalTitle?: string; GradingScaleNum?: number | null; Criterions: Array<Schemas["EvaluationCriterionDefSave"]> };
  EvaluationDefWhole: (Schemas["EvaluationDef"]) & ({ Criterions?: Array<Schemas["EvaluationCriterionDef"]> });
  EvaluationList: { Items: Array<Schemas["Evaluation"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  EvaluationSave: { EvaluationNum?: number | null; StudentNum?: number | null; SchoolCourseNum?: number | null; EvalTitle?: string; DateEval?: string | null; GradingScaleNum?: number | null; OverallGradeShowing?: string; OverallGradeNumber?: number; Notes?: string; Criterions: Array<Schemas["EvaluationCriterionSave"]> };
  EvaluationWhole: (Schemas["Evaluation"]) & ({ Criterions?: Array<Schemas["EvaluationCriterion"]> });
  EventTypeHL7: "NotDefined" | "A04" | "A08" | "P03" | "PC1" | "PC2" | "S03" | "S04" | "S12" | "S13" | "S14" | "S15" | "S17";
  ExclusionRule: "PracticeDefault" | "DoNothing" | "UseUcrFee";
  FamilyHealth: { FamilyHealthNum?: number; PatNum?: number | null; Relationship?: Schemas["FamilyRelationship"]; DiseaseDefNum?: number | null; PersonName?: string };
  FamilyHealthCreate: { PatNum: number | null; Relationship: Schemas["FamilyRelationship"]; DiseaseDefNum: number | null; PersonName: string };
  FamilyHealthUpdate: { Relationship?: Schemas["FamilyRelationship"]; DiseaseDefNum?: number | null; PersonName?: string };
  FamilyModule: { PatNum: number; Family: Schemas["PatientFamily"]; MemberFacts: Array<Schemas["PatientMemberFacts"]>; OtherPatients: Array<Schemas["PatientNames"]>; PatientNote?: Schemas["PatientNote"]; Insurance?: Array<Schemas["FamilyModuleInsurance"]>; HasInvalidPatPlans?: boolean; InvalidPatPlans?: Array<Schemas["PatPlanInvalid"]>; Benefits?: Array<Schemas["Benefit"]>; InsHistory?: Array<{ PatPlanNum: number; CodeGroupNum: number; Quadrant: "" | "UL" | "UR" | "LL" | "LR"; Dates: Array<string> }>; InsPendings?: Array<Schemas["InsPending"]>; DiscountPlanSub?: Schemas["DiscountPlanSub"] | null; DiscountPlan?: Schemas["DiscountPlan"] | null; Recalls?: Array<Schemas["Recall"]>; PatFields?: Array<Schemas["PatField"]>; RefAttaches?: Array<Schemas["RefAttach"]>; Guardians?: Array<Schemas["Guardian"]>; PatRestrictions?: Array<Schemas["PatRestriction"]>; PayorType?: Schemas["PayorType"] | null; DischargeDate?: string | null; Picture?: Schemas["Document"] | null; SuperFamilyMembers?: Array<{ PatNum: number; Guarantor: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"]; HasSuperBilling: boolean; IsMerged: boolean; PatFields?: Array<{ FieldName: string; FieldValue: string }> }>; Clones?: Array<{ PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"]; ClinicNum: number | null; Specialty: number | null }>; PopUps?: Array<Schemas["Popup"]>; ETags: Array<{ Resource: "patients" | "patfields"; Key: number; ETag: string }>; Covers: Array<number> };
  FamilyModuleInsurance: { PatNum: number; Items: Array<{ PatPlan: Schemas["PatPlan"]; InsSub: Schemas["InsSub"]; Subscriber?: Schemas["PatientSimple"]; InsPlan: Schemas["InsPlan"]; Carrier: Schemas["Carrier"]; Employer?: Schemas["Employer"] | null }> };
  FamilyModulePart: "PatientNote" | "Insurance" | "FamilyInsurance" | "Benefits" | "InsHistory" | "InsPendings" | "DiscountPlan" | "Recalls" | "PatFields" | "Referrals" | "Guardians" | "PatRestrictions" | "PayorType" | "ResponsParty" | "Discharge" | "Picture" | "SuperFamily" | "Clones" | "PopUps";
  FamilyPopups: { PatNum: number; Items: Array<(Schemas["Popup"]) & ({ ETag: string; LName: string; FName: string; MiddleI: string; Preferred: string; IsOver: boolean; IsForPatient: boolean })>; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  FamilyRecallAppointments: { Items: Array<{ Appointment: Schemas["Appointment"]; RecallNum: number; DateDue: string | null }>; Skipped: Array<{ PatNum: number; Reason: "no_recall_due" | "recall_scheduled" | "patient_restricted" | "patient_status" | "failed" }> };
  FamilyRelationship: "Parent" | "Sibling" | "Offspring";
  Fee: { FeeNum?: number; Amount?: number; FeeSched?: number | null; UseDefaultFee?: boolean; UseDefaultCov?: boolean; CodeNum?: number | null; ClinicNum?: number | null; ProvNum?: number | null; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; DateEffective?: string | null };
  FeeCreate: { Amount: number; FeeSched: number | null; CodeNum: number | null; ClinicNum?: number | null; ProvNum?: number | null; DateEffective?: string | null };
  FeeList: { Items: Array<Schemas["Fee"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  FeeLookupResult: { CodeNum: number; Amount: number; FeeSched: number; FeeNum?: number | null; Source?: "Plan" | "Patient" | "Provider" | "Given"; UcrAmount?: number | null };
  FeeSched: { FeeSchedNum?: number; Description?: string; FeeSchedType?: Schemas["FeeScheduleType"]; ItemOrder?: number; IsHidden?: boolean; IsGlobal?: boolean; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null };
  FeeSchedCount: { Count: number };
  FeeSchedCreate: { Description: string; FeeSchedType: Schemas["FeeScheduleType"]; ItemOrder?: number; IsHidden?: boolean; IsGlobal?: boolean };
  FeeSchedGroup: { FeeSchedGroupNum?: number; Description?: string; FeeSchedNum?: number | null; ClinicNums?: string };
  FeeSchedGroupList: { Items: Array<Schemas["FeeSchedGroup"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  FeeSchedNote: { FeeSchedNoteNum?: number; FeeSchedNum?: number | null; ClinicNums?: string; Note?: string; DateEntry?: string | null; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null };
  FeeSchedNoteCreate: { FeeSchedNum: number | null; ClinicNums?: string; Note: string; DateEntry: string | null };
  FeeSchedNoteList: { Items: Array<Schemas["FeeSchedNote"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  FeeSchedNoteUpdate: { FeeSchedNum?: number | null; ClinicNums?: string; Note?: string; DateEntry?: string | null };
  FeeSchedUpdate: { Description?: string; ItemOrder?: number; IsHidden?: boolean; IsGlobal?: boolean };
  FeeScheduleType: "Normal" | "CoPay" | "OutNetwork" | "FixedBenefit" | "ManualBlueBook";
  FeeToolRun: { RunNum: number; State: Schemas["InsRunState"]; Done: number; Total: number; FeeScheds: number; Inserted: number; Updated: number; Deleted: number; Unchanged: number; Skipped: number; Procedures: number; Message: string };
  FeeToolRunStart: { Kind: "Clear" | "Copy" | "Increase" | "Import" | "CopyCode" | "UpdateFees" | "UpdateWriteoffs"; FeeSched?: number | null; ClinicNum?: number; FeeSchedGroupNum?: number | null; ProvNum?: number; ToFeeSched?: number | null; ToClinicNums?: Array<number>; ToFeeSchedGroupNum?: number | null; ToProvNum?: number; DateEffective?: string | null; Percent?: number | null; RoundTo?: 0 | 1 | 2; AsOf?: string | null; Lines?: Array<{ ProcCode: string; Amount?: number | null; DateEffective?: string | null }>; CodeNum?: number | null; ToCodeNum?: number | null; ClinicNums?: Array<number>; AllClinics?: boolean; Answers?: Record<string, "Yes" | "No"> };
  FeeUpdate: { Amount?: number };
  FeeWindowOpened: { FeeNum: number };
  FeesSaved: { FeeNums: Array<number | null>; Inserted: number; Updated: number; Deleted: number };
  FieldDefLink: { FieldDefLinkNum?: number; FieldDefNum?: number | null; FieldDefType?: Schemas["FieldDefTypes"]; FieldLocation?: Schemas["FieldLocations"] };
  FieldDefLinkListItem: { FieldDefLinkNum?: number | null; FieldDefNum: number | null; FieldDefType: Schemas["FieldDefTypes"]; FieldLocation: Schemas["FieldLocations"] };
  FieldDefLinkWholeList: { Items: Array<Schemas["FieldDefLink"]> };
  FieldDefLinkWholeListUpdate: { Items: Array<Schemas["FieldDefLinkListItem"]> };
  FieldDefTypes: "Appointment" | "Patient";
  FieldError: { field: string; code: string; message?: string };
  FieldLocations: "Account" | "AppointmentEdit" | "Chart" | "Family" | "OrthoChart" | "GroupNote";
  FormBoxSignature: { Strokes?: Schemas["TreatPlanStrokes"]; BoxWidth?: number; BoxHeight?: number; Digital?: boolean; DigitalAt?: string; Device?: { Signature: string; KeySha256: string }; SignerUserNum?: number | null; SignerByDomain?: boolean; Clear?: boolean };
  FormPat: { FormPatNum?: number; PatNum?: number | null; FormDateTime?: string | null; Questions?: Array<Schemas["Question"]> };
  FormType: "None" | "FormEServicesWebSchedRecall" | "FormOnlinePayments" | "FormRadOrderList" | "FormEServicesSignupPortal" | "FormApptEdit" | "FormEServicesWebSchedNewPat" | "FormWebSchedAppts" | "FormPatientEdit" | "FormEServicesEConnector" | "FormDoseSpotAssignUserId" | "FormDoseSpotAssignClinicId" | "FormEmailInbox" | "FormEmailAddresses" | "FormCareCreditTransactions" | "FormCloudManagement" | "FormWebForms" | "FormModuleSetup" | "FormEServicesAutoMsging" | "FrmStatementSendSetup" | "FormAdvertisingMassEmailUpload" | "FrmPaySuiteReconciliation" | "FormMaintenanceBoard" | "FormSupplyInventory" | "FormMedLabEdit";
  FormsCodeRange: { From: string; To: string };
  FormsDueItem: { EFormDefNum: number; Description: string; FormType?: "PatientForm" | "MedicalHistory" | "Consent"; IsDue: boolean; Reason: Schemas["FormsDueReason"]; RuleNum?: number | null; RequiredBeforeVisit?: boolean; LastCompleted?: string | null; NextDue?: string | null; LastEFormNum?: number | null; OpenFormNum?: number | null; ProcNums?: Array<number>; Teeth?: Array<string>; Blocked?: "guardian_required" | "staff_required" | null };
  FormsDueReason: "Once" | "FirstTime" | "EachVisit" | "Interval" | "TreatmentPlanned" | "DiscountPlan" | "Unsigned" | "UpToDate" | "NeverAgain" | "Age" | "NotConfigured";
  FormsFrequency: "Once" | "EachVisit" | "Interval";
  FormsOnSigned: { TaskListNum?: number; PriorityDefNum?: number | null; Text?: string; IncludeFields?: Array<string> } | null;
  FormsRule: { RuleNum: number; EFormDefNum: number; Description?: string; Trigger: Schemas["FormsTrigger"]; Frequency: Schemas["FormsFrequency"]; IntervalDays?: number | null; MinAge?: number | null; MaxAge?: number | null; AppointmentTypeNums?: Array<number> | null; CodeRanges?: Array<Schemas["FormsCodeRange"]>; DiscountPlanNums?: Array<number> | null; ExcludeDiscountPlanNums?: Array<number>; JoinedSince?: string | null; UndatedSubsAfter?: number | null; ClinicNum?: number | null; RequiredBeforeVisit?: boolean; StaffPresentOnly?: boolean; OnSigned?: Schemas["FormsOnSigned"]; ItemOrder?: number; StoredAs?: "CheckInRule" | "Api"; DateTStamp?: string };
  FormsRuleList: { Items: Array<Schemas["FormsRule"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  FormsTrigger: "Patient" | "Appointment" | "Treatment" | "DiscountPlan";
  FrequencyToRunEnum: "Daily";
  FrontdeskDevice: { DeviceNum: number; Name: string; ClientNum?: number; ClinicNum?: number | null; Roles: Array<Schemas["FrontdeskRole"]>; State: "Active" | "Locked" | "Revoked"; LockedUntil?: string | null; PinFailures?: number; CheckinFailures?: number; DateTimeEnrolled?: string; DateTimeLastSeen?: string | null; DateTimeRevoked?: string | null; RevokedReason?: "Administrator" | "Unused" | null; Settings?: Schemas["FrontdeskSettings"] };
  FrontdeskDeviceList: { Items: Array<Schemas["FrontdeskDevice"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  FrontdeskKiosk: { KioskNum: number; ComputerName: string; KioskName: string; ProcessId: number; SessionNum: number; IsSessionOpen: boolean; UserNum: number; DateTimeOpened: string; Patient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string } | null; Forms: Array<{ SheetNum: number; Description: string; ShowInTerminal: number }> };
  FrontdeskKioskList: { Items: Array<Schemas["FrontdeskKiosk"]>; HasClosePassword: boolean; ServerDateTime: Schemas["ServerDateTime"] };
  FrontdeskPin: { PinNum: number; Kind: "Staff" | "Employee"; UserNum?: number | null; EmployeeNum?: number | null; Name?: string; IsActive: boolean; DateTimeSet?: string };
  FrontdeskPinAssigned: (Schemas["FrontdeskPin"]) & ({ Pin: string });
  FrontdeskRole: "StaffSessions" | "CheckIn" | "TimeClock";
  FrontdeskSession: { SessionNum: number; DeviceNum: number; Kind: Schemas["FrontdeskSessionKind"]; Mode?: "SelfCheckIn" | "Chairside" | null; UserNum?: number | null; StaffName?: string | null; EmployeeNum?: number | null; EmployeeName?: string | null; FirstName?: string | null; AptNum?: number | null; AptDateTime?: string | null; StaffPresent?: boolean; IdleTimeout: string; ExpiresAt: string; DateTimeStart?: string; DateTimeLastActive?: string | null; State?: "Active" | "Ended" };
  FrontdeskSessionKind: "DeviceStaff" | "DevicePatient" | "DeviceEmployee";
  FrontdeskSettings: { StaffIdle?: string; StaffMax?: string; PatientSelfIdle?: string; PatientChairsideIdle?: string; PatientMax?: string; EmployeeIdle?: string; EmployeeMax?: string; EndEmployeeSessionAfterPunch?: boolean; LockoutFailures?: number; LockoutDuration?: string; FailureWindow?: string; PracticePinFailureCap?: number; PracticePinFailureAlert?: number; DeviceUnusedRevokeDays?: number; EnrollCodeLifetime?: string; ScheduleDayRange?: number; HandoffDaysBefore?: number; HandoffDaysAfter?: number; HealthHistoryStaleDays?: number; NewPinsPerHour?: number; DevicesActAsUserNum?: number | null };
  FunctionalStatus: "Problem" | "CognitiveResult" | "CognitiveProblem" | "FunctionalResult" | "FunctionalProblem";
  GradingScale: { GradingScaleNum?: number; ScaleType?: Schemas["EnumScaleType"]; Description?: string };
  GradingScaleItem: { GradingScaleItemNum?: number; GradingScaleNum?: number | null; GradeShowing?: string; GradeNumber?: number; Description?: string };
  GradingScaleItemSave: { GradingScaleItemNum?: number | null; GradeShowing?: string; GradeNumber?: number; Description?: string };
  GradingScaleList: { Items: Array<Schemas["GradingScale"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  GradingScaleSave: { GradingScaleNum?: number | null; ScaleType?: Schemas["EnumScaleType"]; Description?: string; Items: Array<Schemas["GradingScaleItemSave"]> };
  GradingScaleWhole: (Schemas["GradingScale"]) & ({ IsInUse?: boolean; Items?: Array<Schemas["GradingScaleItem"]> });
  GroupPermission: { GroupPermKey: string; NewerDate?: string | null; NewerDays?: number; UserGroupNum: number | null; PermType: Schemas["EnumPermType"]; FKey?: number };
  GroupPermissionChange: { Grant?: Array<{ PermType: Schemas["EnumPermType"]; NewerDate?: string | null; NewerDays?: number }>; Revoke?: Array<Schemas["EnumPermType"]>; SetAll?: true; SetNone?: true; DeniedAdjustmentTypes?: Array<number>; AreAllAdjustmentTypesDenied?: true };
  GroupPermissionItemsSet: { PermType: "Reports" | "DashboardWidget"; Groups: Array<{ UserGroupNum: number; FKeys: Array<number>; IsAll?: boolean; FKeysOld: Array<number>; IsAllOld?: boolean }> };
  GroupPermissionList: { Items: Array<Schemas["GroupPermission"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  GroupPermissionsOfGroup: { Items: Array<Schemas["GroupPermission"]> };
  GrowthBehaviorEnum: "None" | "DownLocal" | "DownGlobal" | "FillRightDown" | "FillDown" | "FillRight" | "FillDownFitColumns";
  Guardian: { GuardianNum?: number; PatNumChild?: number | null; PatNumGuardian?: number | null; Relationship?: Schemas["GuardianRelationship"]; IsGuardian?: boolean };
  GuardianRelationship: "None" | "Mother" | "Stepfather" | "Stepmother" | "Grandfather" | "Grandmother" | "Father" | "Brother" | "CareGiver" | "FosterChild" | "Guardian" | "Grandparent" | "Other" | "Parent" | "Stepchild" | "Self" | "Sibling" | "Sister" | "Spouse" | "Child" | "LifePartner" | "Friend" | "Grandchild" | "Sitter";
  HL70065: "A" | "G" | "L" | "O";
  HL70085: "D" | "F" | "N" | "O" | "S" | "W" | "P" | "C" | "X" | "R" | "U" | "I";
  HL70119: "CA" | "CR" | "XO" | "XR" | "CH" | "CN" | "DE" | "DC" | "DR" | "HD" | "LI" | "NW" | "OP" | "PY" | "NA" | "RE" | "HR" | "OK" | "OC" | "XX" | "OD" | "OH" | "AF" | "DF" | "OF" | "FU" | "OE" | "RP" | "PA" | "PR" | "RF" | "RL" | "OR" | "RQ" | "RU" | "RO" | "RR" | "SR" | "SN" | "SS" | "SC" | "UA" | "UC" | "UX" | "UD" | "UH" | "UF" | "UR" | "UM" | "UN";
  HL70123: "A" | "C" | "F" | "I" | "O" | "P" | "R" | "S" | "X";
  HL70125: "CE" | "CWE" | "DT" | "FT" | "NM" | "SN" | "ST" | "TM" | "TS" | "TX";
  HL70190: "BA" | "N" | "BDL" | "F" | "C" | "B" | "H" | "L" | "M" | "O" | "P" | "RH" | "BR";
  HL70200: "C" | "A" | "S" | "D" | "T" | "L" | "I" | "M" | "B" | "P" | "N" | "R" | "U";
  HL70203: "AN" | "ANC" | "AND" | "APRN" | "AM" | "ANON" | "BA" | "BC" | "BR" | "BRN" | "CC" | "CY" | "DDS" | "DI" | "DS" | "DN" | "DR" | "DL" | "DEA" | "DFN" | "EI" | "EN" | "FI" | "GL" | "GN" | "GI" | "HC" | "IND" | "JHN" | "LI" | "LN" | "PE" | "LR" | "MS" | "MD" | "MR" | "UPIN" | "MB" | "MCN" | "MI" | "NE" | "NH" | "NII" | "NIIP" | "NNxxx" | "NPI" | "NI" | "NP" | "OD" | "XX" | "DO" | "PPN" | "PT" | "PI" | "MA" | "MC" | "PCN" | "PEN" | "PRC" | "PN" | "RPH" | "PA" | "DPM" | "MCD" | "MCR" | "PRN" | "QA" | "RR" | "RRI" | "RN" | "RI" | "SS" | "SID" | "SL" | "SR" | "SN" | "TAX" | "ANT" | "PNT" | "MRT" | "TN" | "U" | "VS" | "VN" | "WC" | "WCN";
  HL7Def: { HL7DefNum?: number; Description?: string; ModeTx?: Schemas["ModeTxHL7"]; IncomingFolder?: string; OutgoingFolder?: string; IncomingPort?: string; OutgoingIpPort?: string; FieldSeparator?: string; ComponentSeparator?: string; SubcomponentSeparator?: string; RepetitionSeparator?: string; EscapeCharacter?: string; IsInternal?: boolean; InternalType?: Schemas["HL7InternalType"]; InternalTypeVersion?: string; IsEnabled?: boolean; Note?: string; HL7Server?: string; HL7ServiceName?: string; ShowDemographics?: Schemas["HL7ShowDemographics"]; ShowAppts?: boolean; ShowAccount?: boolean; IsQuadAsToothNum?: boolean; LabResultImageCat?: number | null; SftpUsername?: string; SftpInSocket?: string; HasLongDCodes?: boolean; IsProcApptEnforced?: boolean };
  HL7DefField: { HL7DefFieldNum?: number; HL7DefSegmentNum?: number | null; OrdinalPos?: number; TableId?: string; DataType?: Schemas["DataTypeHL7"]; FieldName?: string; FixedText?: string };
  HL7DefFieldSave: { HL7DefFieldNum?: number | null; OrdinalPos?: number; TableId?: string; DataType?: Schemas["DataTypeHL7"]; FieldName?: string; FixedText?: string };
  HL7DefList: { Items: Array<Schemas["HL7Def"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  HL7DefMessage: { HL7DefMessageNum?: number; HL7DefNum?: number | null; MessageType?: Schemas["MessageTypeHL7"]; EventType?: Schemas["EventTypeHL7"]; InOrOut?: Schemas["InOutHL7"]; ItemOrder?: number; Note?: string; MessageStructure?: Schemas["MessageStructureHL7"] };
  HL7DefMessageSave: { HL7DefMessageNum?: number | null; MessageType?: Schemas["MessageTypeHL7"]; EventType?: Schemas["EventTypeHL7"]; InOrOut?: Schemas["InOutHL7"]; ItemOrder?: number; Note?: string; MessageStructure?: Schemas["MessageStructureHL7"]; Segments: Array<Schemas["HL7DefSegmentSave"]> };
  HL7DefMessageWhole: (Schemas["HL7DefMessage"]) & ({ Segments?: Array<Schemas["HL7DefSegmentWhole"]> });
  HL7DefSave: { HL7DefNum?: number | null; Description?: string; ModeTx?: Schemas["ModeTxHL7"]; IncomingFolder?: string; OutgoingFolder?: string; IncomingPort?: string; OutgoingIpPort?: string; FieldSeparator?: string; ComponentSeparator?: string; SubcomponentSeparator?: string; RepetitionSeparator?: string; EscapeCharacter?: string; IsInternal?: boolean; InternalType?: Schemas["HL7InternalType"]; InternalTypeVersion?: string; IsEnabled?: boolean; Note?: string; HL7Server?: string; HL7ServiceName?: string; ShowDemographics?: Schemas["HL7ShowDemographics"]; ShowAppts?: boolean; ShowAccount?: boolean; IsQuadAsToothNum?: boolean; LabResultImageCat?: number | null; SftpUsername?: string; SftpInSocket?: string; HasLongDCodes?: boolean; IsProcApptEnforced?: boolean; SftpPassword?: string; Messages: Array<Schemas["HL7DefMessageSave"]> };
  HL7DefSegment: { HL7DefSegmentNum?: number; HL7DefMessageNum?: number | null; ItemOrder?: number; CanRepeat?: boolean; IsOptional?: boolean; SegmentName?: Schemas["SegmentNameHL7"]; Note?: string };
  HL7DefSegmentSave: { HL7DefSegmentNum?: number | null; ItemOrder?: number; CanRepeat?: boolean; IsOptional?: boolean; SegmentName?: Schemas["SegmentNameHL7"]; Note?: string; Fields: Array<Schemas["HL7DefFieldSave"]> };
  HL7DefSegmentWhole: (Schemas["HL7DefSegment"]) & ({ Fields?: Array<Schemas["HL7DefField"]> });
  HL7DefWhole: (Schemas["HL7Def"]) & ({ SftpPasswordIsSet?: boolean; Messages?: Array<Schemas["HL7DefMessageWhole"]> });
  HL7InternalType: "eCWFull" | "eCWStandalone" | "eCWTight" | "Centricity" | "HL7v2_6" | "MedLabv2_3";
  HL7MessageStatus: "OutPending" | "OutSent" | "OutFailed" | "InProcessed" | "InFailed";
  HL7Msg: { HL7MsgNum?: number; HL7Status?: Schemas["HL7MessageStatus"]; MsgText?: string; AptNum?: number | null; DateTStamp?: string | null; PatNum?: number | null; Note?: string };
  HL7MsgList: { Items: Array<Schemas["HL7Msg"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  HL7ShowDemographics: "Hide" | "Show" | "Change" | "ChangeAndAdd";
  Hcpcs: { HcpcsNum?: number; HcpcsCode?: string; DescriptionShort?: string };
  HcpcsList: { Items: Array<Schemas["Hcpcs"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  HealthImportAllergy: { Do: "Add" | "Stop" | "Reactivate"; AllergyNum?: number | null; AllergyDefNum?: number | null; RxCui?: number | null; Name?: string; Unlisted?: Schemas["HealthImportUnlisted"] };
  HealthImportDone: { Result: "Added" | "Stopped" | "Reactivated" | "NoteSet" | "Updated" | "AlreadyThere" | "LeftOut"; Key?: number | null };
  HealthImportMedication: { Do: "Add" | "Stop" | "Reactivate" | "SetNote"; MedicationPatNum?: number | null; MedicationNum?: number | null; RxCui?: number | null; Name?: string; Text?: string };
  HealthImportProblem: { Do: "Add" | "Stop" | "Reactivate" | "SetNote" | "SetFromMessage"; DiseaseNum?: number | null; DiseaseDefNum?: number | null; SnomedCode?: string; Name?: string; Text?: string; KeepDateStop?: boolean; DateStart?: string | null; DateStop?: string | null; ExternalRoot?: string; ExternalId?: string; Unlisted?: Schemas["HealthImportUnlisted"] };
  HealthImportResult: { Allergies: Array<Schemas["HealthImportDone"]>; Problems: Array<Schemas["HealthImportDone"]>; Medications: Array<Schemas["HealthImportDone"]>; VitalsignNum?: number | null; VitalsAlreadyThere: boolean; Changes: Array<string>; NotImported: Array<string> };
  HealthImportUnlisted: "Other" | "Definition" | "LeaveOut";
  HealthImportVitals: { DateTaken: string; Height?: number | null; Weight?: number | null; BpSystolic?: number | null; BpDiastolic?: number | null; Pulse?: number | null };
  HideInFlags: "None" | "EmailInbox" | "ApptEdit" | "ChartProgNotes" | "AccountProgNotes" | "AccountCommLog";
  HieCarrierFlags: "AllCarriers" | "Medicaid";
  HieClinic: { HieClinicNum?: number; ClinicNum?: number | null; SupportedCarrierFlags?: Array<Schemas["HieCarrierFlags"]>; PathExportCCD?: string; TimeOfDayExportCCD?: string; IsEnabled?: boolean };
  HieClinicListItem: { HieClinicNum?: number | null; ClinicNum: number | null; SupportedCarrierFlags: Array<Schemas["HieCarrierFlags"]>; PathExportCCD: string; TimeOfDayExportCCD: string; IsEnabled: boolean };
  HieClinicWholeList: { Items: Array<Schemas["HieClinic"]> };
  HieClinicWholeListUpdate: { Items: Array<Schemas["HieClinicListItem"]> };
  ICD9: { ICD9Num?: number; ICD9Code?: string; Description?: string; DateTStamp?: string | null };
  ICD9List: { Items: Array<Schemas["ICD9"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  Icd10: { Icd10Num?: number; Icd10Code?: string; Description?: string; IsCode?: string };
  Icd10List: { Items: Array<Schemas["Icd10"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  IdentifierType: "Root" | "LabOrder" | "Patient" | "Provider" | "CqmItem" | "Problem" | "Appointment" | "InsPlan" | "Procedure";
  ImageAdjustPreset: { ImageAdjustPresetNum?: number; Description?: string; ItemOrder?: number; WindowingMin?: number; WindowingMax?: number; Gamma?: number; Sharpen?: number; Smooth?: Schemas["ImageSmooth"]; IsAutoContrast?: boolean; IsInverted?: boolean; IsHidden?: boolean };
  ImageAdjustPresetCreate: { Description: string; ItemOrder?: number; WindowingMin?: number; WindowingMax?: number; Gamma?: number; Sharpen?: number; Smooth?: Schemas["ImageSmooth"]; IsAutoContrast?: boolean; IsInverted?: boolean; IsHidden?: boolean };
  ImageAdjustPresetList: { Items: Array<Schemas["ImageAdjustPreset"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ImageAdjustPresetUpdate: { Description?: string; ItemOrder?: number; WindowingMin?: number; WindowingMax?: number; Gamma?: number; Sharpen?: number; Smooth?: Schemas["ImageSmooth"]; IsAutoContrast?: boolean; IsInverted?: boolean; IsHidden?: boolean };
  ImageAdjustment: { DocNum: number; WindowingMin?: number; WindowingMax?: number; Filters?: { Gamma: number; Sharpen: number; Smooth: Schemas["ImageSmooth"]; IsAutoContrast: boolean; IsInverted: boolean }; Trim?: { StartMs: number; EndMs: number } };
  ImageAdjustmentsSaved: { Items: Array<{ DocNum: number; Saved: boolean; Refused?: "not_granted" | "date_locked" | "signed" | "not_found" | null; WindowingMin?: number; WindowingMax?: number }> };
  ImageAnalysis: { DocNum: number; MountNum?: number | null; Status: Schemas["ImageAnalysisStatus"] | null; RequestId?: string | null; DateTSent?: string | null; DateTChecked?: string | null; Findings: Array<Schemas["ImageFinding"]> };
  ImageAnalysisStatus: "Polling" | "Received" | "Error" | "TimedOut" | "Uploading" | "ErrorUploading" | "ErrorProcessing" | "NoResults";
  ImageCapture: { CaptureKey: string; PatNum: number; MountNum?: number | null; MountItemNum?: number | null; Extra?: boolean; Images: Array<Schemas["ImageCaptureFile"]>; DateCreated?: string; ProvNum?: number | null; ImgType?: "Radiograph" | "Photo" | "Document" | "File"; PrintHeading?: boolean; ToothNumbers?: string; DegreesRotated?: 0 | 90 | 180 | 270; IsFlipped?: boolean; Description?: string; ImagingDeviceNum?: number | null; CaptureId?: string; Rendering?: string; Adjustments?: string; LogText?: string; Recovery?: Schemas["ImageCaptureRecovery"] };
  ImageCaptureFile: { Role?: "Single" | "Original" | "Display"; FileKey: string; DocCategory: number; Description?: string; WindowingMin?: number; WindowingMax?: number };
  ImageCaptureFiled: { CaptureKey: string; Document: Schemas["Document"]; DocumentOriginal?: Schemas["Document"] | null; MountItem?: Schemas["MountItem"] | null; IsRepeated: boolean };
  ImageCaptureRecovery: { Kind: "Assigned" | "Recovered" | "Reassigned"; PatNumFrom?: number | null; Reason?: string; ReceivedAt: string; TakenByUserNum?: number | null; Text: string; CopyText?: string };
  ImageChosenFor: "Sheet" | "Email" | "Task" | "Claim" | "Medications" | "LabOrder" | "Procedure";
  ImageDraw: { ImageDrawNum?: number; DocNum?: number | null; MountNum?: number | null; ColorDraw?: number; ColorBack?: number; DrawingSegment?: string; DrawText?: string; FontSize?: number; DrawType?: Schemas["ImageDrawType"] };
  ImageDrawCreate: { DocNum?: number | null; MountNum?: number | null; ColorDraw?: number; ColorBack?: number; DrawingSegment?: string; DrawText?: string; FontSize?: number; DrawType: Schemas["ImageDrawType"] };
  ImageDrawType: "Text" | "Line" | "Pen" | "ScaleValue" | "Polygon";
  ImageDrawUpdate: { DocNum?: number | null; MountNum?: number | null; ColorDraw?: number; ColorBack?: number; DrawingSegment?: string; DrawText?: string; FontSize?: number; DrawType?: Schemas["ImageDrawType"] };
  ImageDrawingShown: (Schemas["ImageDraw"]) & ({ Finding?: { Service: "Pearl" | "BetterDiagnostics" | "BetterDiagnosticsPatientView"; Layer: number; Details?: string } });
  ImageFinding: { DrawType: Schemas["ImageDrawType"]; ColorDraw?: number; ColorBack?: number; DrawingSegment?: string; DrawText?: string; FontSize?: number; Details?: string; Layer: number };
  ImageSeen: { DocNum: number; ETag: string; PixelWidth?: number; PixelHeight?: number };
  ImageSmooth: "Off" | "Low" | "High";
  ImageType: "Document" | "Radiograph" | "Photo" | "File" | "Attachment";
  ImagesCopied: { MountNum?: number | null; DocNums: Array<number>; Originals?: Array<{ DocNum: number; DocNumOriginal: number }>; DocNumsWithoutFindings?: Array<number> };
  ImagesCopy: { DocNum?: number; MountNum?: number; PatNum: number; DocCategory: number; MountItemNum?: number; WithDrawings?: boolean; PixelWidth?: number; PixelHeight?: number };
  ImagesMaintenanceCheckName: "DatesNoZeros" | "DocumentWithInvalidDate" | "DocumentWithNoCategory" | "SheetDepositSlips" | "SheetFieldsWithEmptyItemColor" | "SheetsWithNoSheetFields" | "CreateDocumentsFromBase64Notes";
  ImagesMaintenanceCheckResult: { Check: Schemas["ImagesMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  ImagesModule: { PatNum: number; Family: Schemas["PatientFamily"]; MemberFacts: Array<Schemas["PatientMemberFacts"]>; Images?: Array<Schemas["ImagesModuleRow"]>; MountedImages?: Array<Schemas["MountedImageRow"]>; Capture?: { ProvNumRadiograph: number | null }; Chosen?: { Document?: Schemas["DocumentView"]; Mount?: Schemas["MountView"] } | null; ETags: Array<{ Resource: "patients"; Key: number; ETag: string }>; Covers: Schemas["Covers"] };
  ImagesModulePart: "List" | "Mounted" | "Capture";
  ImagesModuleRow: { DocNum?: number; MountNum?: number; DocCategory: number | null; Description: string; DateCreated: string | null; ImgType?: Schemas["ImageType"]; FileName?: string; IsSigned?: boolean; HasSmallPicture?: boolean; SmallPictureVersion?: string; MountItemNum?: number; IsChartLetter?: boolean; ToothNumbers?: string };
  ImagesMove: { PatNum: number; Documents?: Array<Schemas["ImageSeen"]>; Mount?: { MountNum: number; ETag: string; Documents: Array<Schemas["ImageSeen"]> }; Partners?: Array<Schemas["ImageSeen"]> };
  ImagesMoved: { DocNums: Array<number>; MountNum?: number | null; FilesLeft: number };
  ImagesToChoose: { PatNum: number; Images: Array<Schemas["ImagesModuleRow"]>; Covers: Schemas["Covers"] };
  ImagingDevice: { ImagingDeviceNum?: number; Description?: string; ComputerName?: string; DeviceType?: Schemas["EnumImgDeviceType"]; TwainName?: string; ItemOrder?: number; ShowTwainUI?: boolean };
  ImagingDeviceCreate: { Description: string; ComputerName?: string; DeviceType: Schemas["EnumImgDeviceType"]; TwainName?: string; ItemOrder?: number; ShowTwainUI?: boolean };
  ImagingDeviceUpdate: { Description?: string; ComputerName?: string; DeviceType?: Schemas["EnumImgDeviceType"]; TwainName?: string; ItemOrder?: number; ShowTwainUI?: boolean };
  InOutHL7: "Incoming" | "Outgoing";
  IncomeTransferMade: { Payment: Schemas["Payment"] | null; Splits: Array<Schemas["PaymentDraftSplit"]>; Warnings: Array<string>; Errors: Array<string>; References?: Array<Schemas["RecordReference"]>; Basis: string };
  InsBenefitType: "ActiveCoverage" | "CoInsurance" | "Deductible" | "CoPayment" | "Exclusions" | "Limitations" | "WaitingPeriod";
  InsBlueBookLog: { InsBlueBookLogNum?: number; ClaimProcNum?: number | null; AllowedFee?: number; DateTEntry?: string | null; Description?: string };
  InsBlueBookRule: { InsBlueBookRuleNum?: number; ItemOrder?: number; RuleType?: Schemas["InsBlueBookRuleType"]; LimitValue?: number; LimitType?: Schemas["InsBlueBookRuleLimitType"] };
  InsBlueBookRuleLimitType: "None" | "Years" | "Months" | "Weeks" | "Days";
  InsBlueBookRuleList: { Items: Array<Schemas["InsBlueBookRule"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsBlueBookRuleType: "InsurancePlan" | "GroupNumber" | "InsuranceCarrier" | "InsuranceCarrierGroup" | "ManualBlueBookSchedule" | "ProviderFee";
  InsBlueBookSaved: { Rules: Array<Schemas["InsBlueBookRule"]>; PlanCount?: number };
  InsEditLogType: "InsPlan" | "Carrier" | "Benefit" | "Employer";
  InsEditPatLogType: "PatPlan" | "Subscriber" | "Adjustment";
  InsFilingCode: { InsFilingCodeNum?: number; Descript?: string; EclaimCode?: string; ItemOrder?: number; GroupType?: number | null; ExcludeOtherCoverageOnPriClaims?: boolean };
  InsFilingCodeCreate: { Descript: string; EclaimCode: string; ItemOrder?: number; GroupType?: number | null; ExcludeOtherCoverageOnPriClaims?: boolean };
  InsFilingCodeSubtype: { InsFilingCodeSubtypeNum?: number; InsFilingCodeNum?: number | null; Descript?: string };
  InsFilingCodeSubtypeCreate: { InsFilingCodeNum: number | null; Descript: string };
  InsFilingCodeSubtypeUpdate: { InsFilingCodeNum?: number | null; Descript?: string };
  InsFilingCodeUpdate: { Descript?: string; EclaimCode?: string; ItemOrder?: number; GroupType?: number | null; ExcludeOtherCoverageOnPriClaims?: boolean };
  InsPending: { InsPendingNum?: number; PatNum?: number | null; PatNumSubscriber?: number | null; Ordinal?: number; Relationship?: Schemas["Relat"]; GroupNum?: string; GroupName?: string; Employer?: string; SubscriberID?: string; Phone?: string; CarrierName?: string };
  InsPendingConvertResult: { CarrierNum: number; PlanNum: number; InsSubNum: number; IsCarrierCreated?: boolean; IsPlanCreated?: boolean; IsInsSubCreated?: boolean; PatPlanNums: Array<number>; PatNumsChanged?: Array<number>; Notes?: Array<string> };
  InsPendingCreate: { PatNum: number | null; PatNumSubscriber?: number | null; Ordinal?: number; Relationship?: Schemas["Relat"]; GroupNum?: string; GroupName?: string; Employer?: string; SubscriberID?: string; Phone?: string; CarrierName?: string };
  InsPendingToChoose: { InsPendingNum: number; PatNum: number; Ordinal: number; CarrierName: string; PatNumSubscriber: number; SubscriberName: Schemas["PatientNames"] | null; SubscriberID: string };
  InsPendingToCreate: (Schemas["InsPendingCreate"]) & ({ EFormNum?: number });
  InsPendingUpdate: { PatNum?: number | null; PatNumSubscriber?: number | null; Ordinal?: number; Relationship?: Schemas["Relat"]; GroupNum?: string; GroupName?: string; Employer?: string; SubscriberID?: string; Phone?: string; CarrierName?: string };
  InsPlan: { PlanNum?: number; GroupName?: string; GroupNum?: string; PlanNote?: string; FeeSched?: number | null; PlanType?: string; ClaimFormNum?: number | null; UseAltCode?: boolean; ClaimsUseUCR?: boolean; CopayFeeSched?: number | null; EmployerNum?: number | null; CarrierNum?: number | null; AllowedFeeSched?: number | null; TrojanID?: string; DivisionNo?: string; IsMedical?: boolean; FilingCode?: number | null; DentaideCardSequence?: number; ShowBaseUnits?: boolean; CodeSubstNone?: boolean; IsHidden?: boolean; MonthRenew?: number; FilingCodeSubtype?: number | null; CanadianPlanFlag?: string; CanadianDiagnosticCode?: string; CanadianInstitutionCode?: string; RxBIN?: string; CobRule?: Schemas["EnumCobRule"]; SopCode?: string; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; HideFromVerifyList?: boolean; OrthoType?: Schemas["OrthoClaimType"]; OrthoAutoProcFreq?: Schemas["OrthoAutoProcFrequency"]; OrthoAutoProcCodeNumOverride?: number; OrthoAutoFeeBilled?: number; OrthoAutoClaimDaysWait?: number; BillingType?: number | null; HasPpoSubstWriteoffs?: boolean; ExclusionFeeRule?: Schemas["ExclusionRule"]; ManualFeeSchedNum?: number | null; IsBlueBookEnabled?: boolean; InsPlansZeroWriteOffsOnAnnualMaxOverride?: Schemas["YN"]; InsPlansZeroWriteOffsOnFreqOrAgingOverride?: Schemas["YN"]; PerVisitPatAmount?: number; PerVisitInsAmount?: number };
  InsPlanBenefitNotes: { InsSubNum: number | null; BenefitNotes: string };
  InsPlanBenefitRequest: { EtransNum: number; Etype: "BenefitInquiry270" | "Eligibility_CA"; DateTimeTrans: string | null; Note: string; PatNum: number | null; PatientName: Schemas["PatientNames"] | null };
  InsPlanBenefitRequests: { Items: Array<Schemas["InsPlanBenefitRequest"]>; Covers: Schemas["Covers"] };
  InsPlanChange: { InsEditLogNum: number | null; DateTStamp: string | null; UserNum: number | null; LogType: Schemas["InsEditLogType"]; FKey: number; ParentKey: number; Description: string; FieldName: string; OldValue: string; NewValue: string; OldName?: string; NewName?: string };
  InsPlanChanges: { Items: Array<Schemas["InsPlanChange"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsPlanCount: { Count: number };
  InsPlanEdit: { Plan: Schemas["InsPlan"]; Carrier?: Schemas["Carrier"] | null; EmployerName?: string; Benefits: Array<Schemas["InsPlanEditBenefit"]>; SubstitutionLinks: Array<Schemas["InsPlanSubstitution"]>; InsSub?: Schemas["InsSub"] | null; PatPlan?: Schemas["PatPlan"] | null; OtherSubscriptionCount: number; OtherSubscribers: Schemas["InsPlanSubscribers"]; Subscriber: Schemas["PatientNames"] | null; SubscriberFamily: Array<Schemas["InsPlanEditFamilyMember"]>; Patient: Schemas["PatientNames"] | null; Adjustments: Array<Schemas["InsPlanEditAdjustment"]>; DateLastBenefitRequest: string | null; DateBenefitsVerified?: string | null; DateEligibilityVerified?: string | null; Covers: Schemas["Covers"] };
  InsPlanEditAdjustment: { ClaimProcNum: number; ETag: string; PlanNum: number | null; ProcDate: string | null; InsPayAmt: number; DedApplied: number };
  InsPlanEditBenefit: { BenefitNum?: number | null; IsPatientOwn?: boolean; CovCatNum?: number | null; BenefitType: Schemas["InsBenefitType"]; Percent?: number | null; MonetaryAmt?: number | null; TimePeriod?: Schemas["BenefitTimePeriod"]; QuantityQualifier?: Schemas["BenefitQuantity"]; Quantity?: number; CodeNum?: number | null; CoverageLevel: Schemas["BenefitCoverageLevel"]; CodeGroupNum?: number | null; TreatArea?: Schemas["TreatmentArea"]; ToothRange?: string; YearlyMaximum?: Schemas["BenefitYearlyMaximum"] };
  InsPlanEditCarrier: { CarrierName: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; ElectID?: string; NoSendElect?: Schemas["NoSendElectType"] };
  InsPlanEditFamilyMember: (Schemas["PatientNames"]) & ({ PatStatus: Schemas["PatientStatus"] });
  InsPlanEditSaved: { Edit: Schemas["InsPlanEdit"]; Written: "None" | "Update" | "InsertCopy" | "FillNewPlan"; PatNumsRecomputed: Array<number>; SetBillingType?: number | null; Warnings: Array<string> };
  InsPlanList: { Items: Array<Schemas["InsPlan"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsPlanMemberCoverage: { Result: "Written" | "Dropped" | "NotCovered" | "PlanDiffers"; PlanNum: number | null; InsSubNum: number | null; PatPlanNum: number | null; IsPlanCreated: boolean; IsInsSubCreated: boolean; IsPatPlanCreated: boolean; Differs: Array<"GroupNum" | "FilingCode" | "EmployerNum"> };
  InsPlanMemberImport: { CarrierNum: number; IsCarrierCreated: boolean; Coverages: Array<Schemas["InsPlanMemberCoverage"]>; DroppedPatPlanNums: Array<number> };
  InsPlanMergeResult: { PlanNum: number; MergedPlanNums: Array<number>; Refused: Array<{ PlanNum: number; Reason: string }> };
  InsPlanMoveRun: { RunNum: number; State: Schemas["InsRunState"]; Done: number; Total: number; SubscribersMoved: number; Message: string };
  InsPlanPrefFKeyType: "ProcCodeNoBillIns";
  InsPlanShown: { PlanNum: number; ETag: string; CarrierNum: number; CarrierName: string; Phone: string; Address: string; City: string; State: string; Zip: string; ElectID: string; NoSendElect: Schemas["NoSendElectType"]; IsCDA: boolean; EmployerNum: number | null; EmpName: string | null; GroupNum: string; GroupName: string; PlanType: string; IsHidden: boolean; TrojanID: string; FeeSched: number | null; CopayFeeSched: number | null; AllowedFeeSched: number | null; ManualFeeSchedNum: number | null; IsBlueBookEnabled: boolean; SubscriberCount: number; NoBillIns?: string | null };
  InsPlanSubscriberPage: (Schemas["InsPlanSubscribers"]) & ({ Covers: Schemas["Covers"] });
  InsPlanSubscribers: { Items: Array<{ InsSubNum: number; PatNum: number; LName: string; FName: string }>; Count: number; HasMore: boolean };
  InsPlanSubstitution: { SubstitutionLinkNum?: number | null; CodeNum: number; SubstitutionCode: string; SubstOnlyIf: Schemas["SubstitutionCondition"] };
  InsPlanToChoose: { InsSubNum: number; PlanNum: number; Subscriber: number; SubscriberName: Schemas["PatientNames"] | null; CarrierNum: number | null; CarrierName: string; ClaimFormNum: number | null; IsMedical: boolean; DateEffective: string | null; DateTerm: string | null; IsOfPatient: boolean; PatPlanCount: number; IsPlanGone: boolean; IsPlanHidden: boolean; SubscriberID?: string };
  InsPlanUpdate: { GroupName?: string; GroupNum?: string; PlanNote?: string; FeeSched?: number | null; PlanType?: string; ClaimFormNum?: number | null; UseAltCode?: boolean; ClaimsUseUCR?: boolean; CopayFeeSched?: number | null; EmployerNum?: number | null; CarrierNum?: number | null; AllowedFeeSched?: number | null; TrojanID?: string; DivisionNo?: string; IsMedical?: boolean; FilingCode?: number | null; DentaideCardSequence?: number; ShowBaseUnits?: boolean; CodeSubstNone?: boolean; IsHidden?: boolean; MonthRenew?: number; FilingCodeSubtype?: number | null; CanadianPlanFlag?: string; CanadianDiagnosticCode?: string; CanadianInstitutionCode?: string; RxBIN?: string; CobRule?: Schemas["EnumCobRule"]; SopCode?: string; HideFromVerifyList?: boolean; OrthoType?: Schemas["OrthoClaimType"]; OrthoAutoProcFreq?: Schemas["OrthoAutoProcFrequency"]; OrthoAutoProcCodeNumOverride?: number; OrthoAutoFeeBilled?: number; OrthoAutoClaimDaysWait?: number; BillingType?: number | null; HasPpoSubstWriteoffs?: boolean; ExclusionFeeRule?: Schemas["ExclusionRule"]; ManualFeeSchedNum?: number | null; IsBlueBookEnabled?: boolean; InsPlansZeroWriteOffsOnAnnualMaxOverride?: Schemas["YN"]; InsPlansZeroWriteOffsOnFreqOrAgingOverride?: Schemas["YN"]; PerVisitPatAmount?: number; PerVisitInsAmount?: number };
  InsPlansShown: { Items: Array<Schemas["InsPlanShown"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsPlansToChoose: { PatNum: number; PatPlans: Array<{ PatPlanNum: number; Ordinal: number; InsSubNum: number; Relationship: Schemas["Relat"] }>; InsSubs: Array<Schemas["InsPlanToChoose"]>; InsPendings?: Array<Schemas["InsPendingToChoose"]>; Family?: Array<Schemas["PatientNames"]>; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsRunState: "Running" | "Done" | "Cancelled" | "Failed" | "Interrupted";
  InsSub: { InsSubNum?: number; PlanNum?: number | null; Subscriber?: number | null; DateEffective?: string | null; DateTerm?: string | null; ReleaseInfo?: boolean; AssignBen?: boolean; SubscriberID?: string; BenefitNotes?: string; SubscNote?: string; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null };
  InsSubList: { Items: Array<Schemas["InsSub"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsSubUpdate: { Subscriber?: number | null; DateEffective?: string | null; DateTerm?: string | null; ReleaseInfo?: boolean; AssignBen?: boolean; SubscriberID?: string; BenefitNotes?: string; SubscNote?: string };
  InsSubUse: { ClaimCount: number; ClaimProcCount: number; EtransCount: number; PayPlanCount: number; StopsChange: boolean; StopsDelete: boolean };
  InsVerify: { InsVerifyNum?: number; DateLastVerified?: string | null; UserNum?: number | null; VerifyType?: Schemas["VerifyTypes"]; FKey?: number; DefNum?: number | null; DateLastAssigned?: string | null; Note?: string; DateTimeEntry?: string | null; HoursAvailableForVerification?: number; SecDateTEdit?: string | null };
  InsVerifyCount: { Count: number };
  InsVerifyHist: { InsVerifyHistNum?: number; VerifyUserNum?: number | null; InsVerifyNum?: number; DateLastVerified?: string | null; UserNum?: number; VerifyType?: Schemas["VerifyTypes"]; FKey?: number; DefNum?: number; Note?: string; DateLastAssigned?: string | null; DateTimeEntry?: string | null; HoursAvailableForVerification?: number; SecDateTEdit?: string | null };
  InsVerifyHistList: { Items: Array<Schemas["InsVerifyHist"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsVerifyWorklist: { Items: Array<Schemas["InsVerifyWorklistItem"]>; Covers?: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  InsVerifyWorklistItem: { InsVerify: Schemas["InsVerify"]; PatNum: number; AptNum: number; AptDateTime: string; ClinicNum?: number | null; PatPlanNum?: number | null; InsSubNum?: number | null; PlanNum?: number; CarrierNum?: number; CarrierName?: string; ETag?: string; PlanInsVerify?: Schemas["InsVerify"] | null; PlanInsVerifyETag?: string | null; IsMedicaid?: boolean; LName?: string; FName?: string; MiddleI?: string; Preferred?: string; Birthdate?: string; Subscriber?: number | null; SubscriberID?: string; SubscriberLName?: string; SubscriberFName?: string; SubscriberMiddleI?: string; SubscriberPreferred?: string; SubscriberBirthdate?: string; SubscriberSSN?: string; GroupName?: string; GroupNum?: string; PlanNote?: string; EmpName?: string; CarrierPhone?: string };
  InstallmentPlan: { InstallmentPlanNum?: number; PatNum?: number | null; DateAgreement?: string | null; DateFirstPayment?: string | null; MonthlyPayment?: number; APR?: number; Note?: string };
  InstallmentPlanCreate: { PatNum: number | null; DateAgreement?: string | null; DateFirstPayment?: string | null; MonthlyPayment: number; APR?: number; Note?: string };
  InstallmentPlanList: { Items: Array<Schemas["InstallmentPlan"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InstallmentPlanUpdate: { DateAgreement?: string | null; DateFirstPayment?: string | null; MonthlyPayment?: number; APR?: number; Note?: string };
  InsuranceLimitMet: { Kind: "Frequency" | "Age"; Ordinal: number; Quantity?: number | null; Period?: "Months" | "Years" | "ServiceYear" | "CalendarYear" | "Last12Months" | "Lifetime" | "Days" | "Other" | null; Periods?: number | null; Per?: "Patient" | "Tooth" | "Quadrant" | "Arch" | null; LastDate?: string | null; DateAvailable?: string | null; AgeMax?: number | null };
  InsuranceMaintenanceCheckName: "DatesNoZeros" | "BenefitsWithExactDuplicatesForInsPlan" | "BenefitYearlyMaxWithInvalidBenefit" | "CanadaCarriersCdaMissingInfo" | "DiscountPlanSubWithInvalidDiscountPlanNum" | "FeeDeleteDuplicates" | "FeeDeleteForInvalidProc" | "FeeScheduleHiddenWithPatient" | "InsPendingWithInvalidPatient" | "InsPlanInvalidCarrier" | "InsPlanNoClaimForm" | "InsVerifyRedundantEntries" | "PatPlanDeleteWithInvalidInsSubNum" | "PatPlanDeleteWithInvalidPatNum" | "PatPlanOrdinalTwoToOne" | "PatPlanOrdinalZeroToOne" | "BenefitsWithPartialDuplicatesForInsPlan" | "ClearinghouseInvalidCommBridge" | "ClearinghouseInvalidFormat" | "PatPlanOrdinalDuplicates";
  InsuranceMaintenanceCheckResult: { Check: Schemas["InsuranceMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  InsurancePaymentList: { Items: Array<(Schemas["ClaimPayment"]) & ({ HasEob: boolean })>; ItemsNext: string | null };
  Interval: { Years?: number; Months?: number; Weeks?: number; Days?: number };
  Intervention: { InterventionNum?: number; PatNum?: number | null; ProvNum?: number | null; CodeValue?: string; CodeSystem?: string; Note?: string; DateEntry?: string | null; CodeSet?: Schemas["InterventionCodeSet"]; IsPatDeclined?: boolean; CodeDescription?: string | null };
  InterventionCodeSet: "AboveNormalWeight" | "BelowNormalWeight" | "Nutrition" | "PhysicalActivity" | "TobaccoCessation" | "Dialysis" | "None";
  InterventionCreate: { PatNum: number | null; ProvNum?: number | null; CodeValue: string; CodeSystem: string; Note?: string; DateEntry?: string | null; CodeSet?: Schemas["InterventionCodeSet"]; IsPatDeclined?: boolean };
  InterventionList: { Items: Array<Schemas["Intervention"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  InterventionUpdate: { ProvNum?: number | null; CodeValue?: string; CodeSystem?: string; Note?: string; DateEntry?: string | null; CodeSet?: Schemas["InterventionCodeSet"]; IsPatDeclined?: boolean };
  InvalidCharactersColumn: "patient.LName" | "patient.FName" | "patient.MiddleI" | "patient.Preferred" | "patient.Address" | "patient.Address2" | "patient.City" | "patient.State" | "patient.Zip" | "patient.AddrNote" | "patient.FamFinUrgNote" | "patient.MedUrgNote" | "patient.ApptModNote" | "appointment.Note" | "appointment.ProcDescript" | "procnote.Note" | "commlog.Note" | "definition.ItemName" | "sheetfield.FieldValue" | "wikipage.PageContent";
  InvalidCharactersResult: { Mode: "Scan" | "Fix"; Columns: Array<{ Column: Schemas["InvalidCharactersColumn"]; CountRows: number; CountChars: number; CountRowsSigned: number; CountRowsFixed: number; CountRowsChanged: number }>; Previews: Array<{ Column: Schemas["InvalidCharactersColumn"]; PriKey: number; IsSigned: boolean; CountChars: number; ValueShown: string }>; Log: string };
  InvoiceChoice: { Type: "Procedure" | "Adjustment" | "PayPlanCharge"; ProcNum?: number; AdjNum?: number; PayPlanChargeNum?: number; Date: string | null; PatNum: number; ProvNum: number | null; CodeNum?: number; ToothNum?: string; AdjType?: number; Amount: number };
  InvoiceChoiceList: { TotalCount: number; Items: Array<Schemas["InvoiceChoice"]>; Patients: Array<Schemas["PatientNames"]>; Covers: Schemas["Covers"] };
  JournalEntry: { JournalEntryNum?: number; TransactionNum?: number | null; AccountNum?: number | null; DateDisplayed?: string | null; DebitAmt?: number; CreditAmt?: number; Memo?: string; Splits?: string; CheckNumber?: string; ReconcileNum?: number | null; SecUserNumEntry?: number | null; SecDateTEntry?: string | null; SecUserNumEdit?: number | null; SecDateTEdit?: string | null; Payee?: string; Notes?: string; NeedsReview?: boolean };
  LabAbnormalFlag: "None" | "Below" | "Normal" | "Above";
  LabCase: { LabCaseNum?: number; PatNum?: number | null; LaboratoryNum?: number | null; AptNum?: number | null; PlannedAptNum?: number | null; DateTimeDue?: string | null; DateTimeCreated?: string | null; DateTimeSent?: string | null; DateTimeRecd?: string | null; DateTimeChecked?: string | null; ProvNum?: number | null; Instructions?: string; LabFee?: number; DateTStamp?: string | null; InvoiceNum?: string };
  LabCaseAppointment: { AptNum: number; AptStatus: Schemas["ApptStatus"]; AptDateTime: string | null; ProcDescript: string };
  LabCaseEditWindow: { LabCase: (Schemas["LabCaseWhole"]) & ({ ETag: string }); Patient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string } | null; Appointment: Schemas["LabCaseAppointment"] | null; PlannedAppointment: Schemas["LabCaseAppointment"] | null; LabSlipSheetNum: number | null; Glidewell: Schemas["LabCaseGlidewell"] | null; Covers: Schemas["Covers"] };
  LabCaseGlidewell: { Accounts: Array<{ GlidewellAcctNum: number; AccountNumber: string; ProvNums: Array<number> }>; Sent: { GlidewellAcctNum: number; Scanner: "ITero" | "Medit"; OrderStatus: "Initialized" | "Received" | "InProgress" | "OnHold" | "Shipped" | "Cancelled" | "CreditPending" | "Credited" | null; VendorRxId: string; IsAnswerReadable: boolean; VendorOrderId: string; OutboundCarrier: string; OutboundTrackingNumber: string; Products: string; Shade: string; ToothRange: string; Notes: string } | null };
  LabCaseList: { Items: Array<Schemas["LabCase"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LabCaseProduct: { LabCaseProductNum?: number; LabCaseNum?: number | null; PatNum?: number | null; Material?: string; Shade?: string; ToothRange?: string; Notes?: string };
  LabCaseProductSave: { LabCaseProductNum?: number | null; Material?: string; Shade?: string; ToothRange?: string; Notes?: string };
  LabCaseSave: { LabCaseNum?: number | null; LaboratoryNum?: number | null; AptNum?: number | null; PlannedAptNum?: number | null; DateTimeDue?: string | null; DateTimeCreated?: string | null; DateTimeSent?: string | null; DateTimeRecd?: string | null; DateTimeChecked?: string | null; ProvNum?: number | null; Instructions?: string; LabFee?: number; InvoiceNum?: string; PatNum?: number; Products: Array<Schemas["LabCaseProductSave"]> };
  LabCaseShown: { LabCaseNum: number; ETag: string; PatNum: number | null; LName: string; FName: string; MiddleI: string; Preferred: string; AptNum: number | null; AptStatus: Schemas["ApptStatus"] | null; AptDateTime: string | null; AptClinicNum: number | null; Op: number | null; ProcDescript: string; LaboratoryNum: number | null; LaboratoryName: string; LaboratoryPhone: string; DateTimeSent: string | null; DateTimeRecd: string | null; DateTimeChecked: string | null; Instructions: string };
  LabCaseWhole: (Schemas["LabCase"]) & ({ Products?: Array<Schemas["LabCaseProduct"]> });
  LabCasesShown: { Items: Array<Schemas["LabCaseShown"]>; Next: Schemas["NextLink"]; Count: number; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  LabPanel: { LabPanelNum?: number; PatNum?: number | null; RawMessage?: string; LabNameAddress?: string; DateTStamp?: string | null; SpecimenCondition?: string; SpecimenSource?: string; ServiceId?: string; ServiceName?: string; MedicalOrderNum?: number | null };
  LabPanelList: { Items: Array<Schemas["LabPanel"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LabResult: { LabResultNum?: number; LabPanelNum?: number | null; DateTimeTest?: string | null; TestName?: string; DateTStamp?: string | null; TestID?: string; ObsValue?: string; ObsUnits?: string; ObsRange?: string; AbnormalFlag?: Schemas["LabAbnormalFlag"] };
  LabResultList: { Items: Array<Schemas["LabResult"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LabTurnaround: { LabTurnaroundNum?: number; LaboratoryNum?: number | null; Description?: string; DaysPublished?: number; DaysActual?: number };
  LabTurnaroundList: { Items: Array<Schemas["LabTurnaround"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LabTurnaroundSave: { LabTurnaroundNum?: number | null; Description?: string; DaysPublished?: number; DaysActual?: number };
  Laboratory: { LaboratoryNum?: number; Description?: string; Phone?: string; Notes?: string; Slip?: number | null; Address?: string; City?: string; State?: string; Zip?: string; Email?: string; WirelessPhone?: string; IsHidden?: boolean };
  LaboratoryList: { Items: Array<Schemas["Laboratory"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LaboratorySave: { LaboratoryNum?: number | null; Description?: string; Phone?: string; Notes?: string; Slip?: number | null; Address?: string; City?: string; State?: string; Zip?: string; Email?: string; WirelessPhone?: string; IsHidden?: boolean; Turnarounds: Array<Schemas["LabTurnaroundSave"]> };
  LaboratoryWhole: (Schemas["Laboratory"]) & ({ Turnarounds?: Array<Schemas["LabTurnaround"]> });
  Language: { LanguageNum?: number; ClassType?: string; English?: string; IsObsolete?: boolean };
  LanguageForeign: { LanguageForeignNum?: number; ClassType?: string; English?: string; Culture?: string; Translation?: string; Comments?: string };
  LanguageForeignCreate: { ClassType: string; English: string; Culture: string; Translation?: string; Comments?: string };
  LanguageForeignList: { Items: Array<Schemas["LanguageForeign"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LanguageForeignUpdate: { Translation?: string; Comments?: string };
  LanguageList: { Items: Array<Schemas["Language"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  LedgerMaintenanceCheckName: "DatesNoZeros" | "InsPayPlanWithNonZeroGuarantor" | "InsPayPlanWithPatientPayments" | "PaymentDetachMissingDeposit" | "PaymentIncomeTransferIssues" | "PaymentMissingPaySplit" | "PayPlanChargeWithInvalidPayPlanNum" | "PayPlanLinkWithInvalidPayPlanNum" | "PaySplitAttachedToDeletedProc" | "PaySplitAttachedToItself" | "PaySplitTransfersWithNoUnearnedType" | "PaySplitUnearnedAttachedToCompletedProcedures" | "PaySplitWithInvalidPayNum" | "PaySplitWithInvalidPayPlanChargeNum" | "PaySplitWithInvalidPayPlanNum" | "PaySplitWithMissingPayPlanCharge" | "StatementDateRangeMax" | "StatementsWithInvalidDocNum" | "SpecialCharactersInNotes" | "TablesWithClinicNumNegative" | "ClaimProcAttachedToPatientPaymentPlans" | "DepositsWithIncorrectAmount" | "PaymentAmtNotMatchPaySplitTotal" | "PayPlanChargeProvNum" | "PaySplitAttachedToInsurancePaymentPlan" | "PaySplitWithInvalidPrePayNum" | "TransactionsWithFutureDates";
  LedgerMaintenanceCheckResult: { Check: Schemas["LedgerMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; PayPlanNums?: Array<number>; Log: string; References?: Array<Schemas["RecordReference"]> };
  LedgerSave: { LedgerSaveNum: number; Operation: string; State: "Running" | "Stopped" | "Finished" | "Closed"; UserNum: number | null; DateTimeStarted: string; PatNums: Array<number>; StepsDone: Array<Schemas["LedgerSaveStep"]>; StepsMissing: Array<Schemas["LedgerSaveStep"]>; Resources: Array<string>; Amount?: number | null; TypeDefNum?: number | null; RecordDate?: string | null; PatNum?: number | null; ClinicNum?: number | null; References?: Array<Schemas["RecordReference"]>; EnteredSince?: string | null };
  LedgerSaveList: { Items: Array<Schemas["LedgerSave"]>; Patients?: Array<Schemas["PatientNames"]> };
  LedgerSaveStep: "Adjustments" | "InstallmentPlan" | "Payment" | "Splits" | "RecurringCharge" | "Document" | "Accounting" | "Entries" | "PlanOverpayment" | "PrepaidReturn" | "SavedCard" | "WebAnswer" | "Collections" | "LateCharges" | "CardTransaction" | "Deposit" | "DepositPayments" | "InsurancePayment" | "PayPlan" | "PayPlanCharges" | "PayPlanLinks" | "Transfer" | "BillingDay" | "RepeatCharge" | "Procedure" | "Commlogs" | "ClaimProcs" | "Claim" | "Fees" | "Estimates" | "Delete" | "Logs" | "Aging";
  LegacyClaimFile: { ClaimNum: number | null; Text: string };
  LegacyClaimSend: { LegacySendNum: number; State: Schemas["LegacySendState"]; ClearinghouseNum: number; BatchNumber: number; Context: "SendClaims" | "EditClaim" | "Predetermination"; IsResend: boolean; UserNum: number; UserName?: string | null; ComputerName: string; DateTimeBegun: string; DateTimeExpected: string; HandedOver?: "Answered" | "FileWritten" | "ProgramStarted" | null; HasMessageText?: boolean; Claims: Array<{ ClaimNum: number; PatNum?: number; State: Schemas["LegacySendState"]; EtransNum?: number | null; SecDateTEdit?: string | null; DateTimeSettled?: string | null; SettledBy?: "Result" | "Evidence" | "Person" | "Interrupted" | null; Reason?: string | null }>; NextInsuranceClaimNums?: Array<number>; References?: Array<Schemas["RecordReference"]>; Files?: Array<Schemas["LegacyClaimFile"]>; SignIn?: Schemas["LegacySignIn"]; Connection?: Schemas["LegacyConnection"] };
  LegacyConnection: { Description: string; CommBridge: Schemas["ClearinghouseBridge"] | null; Eformat: Schemas["ElectronicClaimFormat"] | null; ExportPath: string; ResponsePath: string; ClientProgram: string; ISA08: string; ISA15: string; IsClaimExportAllowed: boolean; IsEraDownloadAllowed: Schemas["EraBehaviors"] | null; IsAttachmentSendAllowed: boolean; EnableXConnect: boolean };
  LegacySendState: "Sending" | "Unknown" | "Sent" | "NotSent";
  LegacySignIn: { LoginID: string; Password: string; LocationID: string | null; Partner: { Client: string; ServiceID: string } | null };
  LetterMerge: { LetterMergeNum?: number; Description?: string; TemplateName?: string; DataFileName?: string; Category?: number | null; ImageFolder?: number | null };
  LetterMergeData: { LetterMergeNum: number; PatNum: number; Values: Array<Schemas["LetterMergeValue"]> };
  LetterMergeField: { FieldNum?: number; LetterMergeNum?: number | null; FieldName?: string };
  LetterMergeFieldSave: { FieldNum?: number | null; FieldName?: string };
  LetterMergeSave: { LetterMergeNum?: number | null; Description?: string; TemplateName?: string; DataFileName?: string; Category?: number | null; ImageFolder?: number | null; Fields: Array<Schemas["LetterMergeFieldSave"]> };
  LetterMergeValue: { FieldName: string; Value: string | number | boolean | null };
  LetterMergeWhole: (Schemas["LetterMerge"]) & ({ Fields?: Array<Schemas["LetterMergeField"]> });
  LogicalOperator: "None" | "And" | "Or";
  Loinc: { LoincNum?: number; LoincCode?: string; Component?: string; PropertyObserved?: string; TimeAspct?: string; SystemMeasured?: string; ScaleType?: string; MethodType?: string; StatusOfCode?: string; NameShort?: string; ClassType?: string; UnitsRequired?: boolean; OrderObs?: string; HL7FieldSubfieldID?: string; ExternalCopyrightNotice?: string; NameLongCommon?: string; UnitsUCUM?: string; RankCommonTests?: number; RankCommonOrders?: number };
  LoincList: { Items: Array<Schemas["Loinc"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MaintBoard: { DateToday: string; Items: Array<Schemas["MaintBoardItem"]>; Equipments: Array<Schemas["Equipment"]>; WorkDays: Schemas["MaintWorkDays"] };
  MaintBoardItem: { Item: Schemas["MaintItem"]; DateLastDone: string | null; DateCoveredThrough: string | null; LastRecord: Schemas["MaintRecord"] | null };
  MaintField: { MaintFieldNum?: number; MaintItemNum?: number | null; ItemOrder?: number; FieldName?: string; FieldType?: Schemas["EnumMaintFieldType"]; Unit?: string; HasMin?: boolean; ValueMin?: number; HasMax?: boolean; ValueMax?: number; IsRequired?: boolean; FailingAnswer?: Schemas["EnumMaintFailingAnswer"] };
  MaintItem: { MaintItemNum?: number; ItemName?: string; Description?: string; EquipmentNum?: number | null; ScheduleType?: Schemas["EnumMaintScheduleType"]; IntervalCount?: number; IntervalUnit?: Schemas["EnumMaintIntervalUnit"]; Weekdays?: number; DateAnchor?: string | null; LeadDays?: number; UserNumAssigned?: number | null; UserGroupNumAssigned?: number | null; IsHidden?: boolean; SecUserNumEntry?: number | null; SecDateTEntry?: string | null; SecDateTEdit?: string | null };
  MaintItemCreate: { ItemName: string; Description?: string; EquipmentNum?: number | null; ScheduleType: Schemas["EnumMaintScheduleType"]; IntervalCount?: number; IntervalUnit?: Schemas["EnumMaintIntervalUnit"]; Weekdays?: number; DateAnchor?: string | null; LeadDays?: number; UserNumAssigned?: number | null; UserGroupNumAssigned?: number | null; IsHidden?: boolean };
  MaintItemSetup: { Item: Schemas["MaintItem"]; Steps: Array<Schemas["MaintStep"]>; Fields: Array<Schemas["MaintField"]> };
  MaintItemSetupField: { MaintFieldNum?: number | null; FieldName: string; FieldType: Schemas["EnumMaintFieldType"]; Unit?: string; HasMin?: boolean; ValueMin?: number; HasMax?: boolean; ValueMax?: number; IsRequired?: boolean; FailingAnswer?: Schemas["EnumMaintFailingAnswer"] };
  MaintItemSetupRequest: { Item: Schemas["MaintItemCreate"]; Steps: Array<Schemas["MaintItemSetupStep"]>; Fields: Array<Schemas["MaintItemSetupField"]> };
  MaintItemSetupStep: { MaintStepNum?: number | null; Description: string; ImageFileName?: string };
  MaintItemWhole: { Item: (Schemas["MaintItem"]) & ({ ETag: string }); Steps: Array<Schemas["MaintStep"]>; Fields: Array<Schemas["MaintField"]>; DateLastDone: string | null; DateCoveredThrough: string | null; LastRecord: Schemas["MaintRecord"] | null; Records: Array<Schemas["MaintRecord"]> };
  MaintRecord: { MaintRecordNum?: number; MaintItemNum?: number | null; DateDone?: string | null; DateDue?: string | null; UserNum?: number | null; Note?: string; CorrectiveActions?: string; IsFlagged?: boolean; SecDateTEntry?: string | null; UserNumCorrected?: number | null; DateTCorrected?: string | null };
  MaintRecordCreate: { MaintItemNum?: number | null; DateDone?: string | null; DateDue?: string | null; Note?: string; CorrectiveActions?: string };
  MaintRecordCreateRequest: (Schemas["MaintRecordCreate"]) & ({ Values: Array<Schemas["MaintRecordValueCreate"]> });
  MaintRecordList: { Items: Array<Schemas["MaintRecord"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MaintRecordValue: { MaintRecordValueNum?: number; MaintRecordNum?: number | null; MaintStepNum?: number | null; MaintFieldNum?: number | null; ItemOrder?: number; FieldType?: Schemas["EnumMaintFieldType"]; Label?: string; Unit?: string; ValueText?: string; IsFlagged?: boolean };
  MaintRecordValueCreate: { MaintRecordNum?: number | null; MaintStepNum?: number | null; MaintFieldNum?: number | null; ItemOrder?: number; FieldType?: Schemas["EnumMaintFieldType"]; Label?: string; Unit?: string; ValueText?: string; IsFlagged?: boolean };
  MaintRecordValueList: { Items: Array<Schemas["MaintRecordValue"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MaintStep: { MaintStepNum?: number; MaintItemNum?: number | null; ItemOrder?: number; Description?: string; ImageFileName?: string };
  MaintWorkDays: { DateFrom: string; DateTo: string; Weekdays: number; ScheduledDays: Array<string>; Holidays: Array<string> };
  MaintenanceCheckList: { Items: Array<{ Check: string; IsHidden: boolean; IsOld: boolean; DateLastRun: string | null }> };
  MaintenanceRun: { StartedAt: string; EndedAt: string | null; UserNum: number | null; ClientNum: number | null; Operation: string; Check: string; Mode: Schemas["MaintenanceRunMode"]; PatNum: number | null; Outcome: "Done" | "Failed" | "NotFinished"; NumberFound: number | null; ProblemCode: string | null };
  MaintenanceRunList: { Items: Array<Schemas["MaintenanceRun"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MaintenanceRunMode: "Check" | "Breakdown" | "Scan" | "Fix";
  MatchCardinality: "One" | "OneOfEachCategory" | "TwoOrMore" | "All";
  MatchedRule: { EhrTrigger: Schemas["EhrTrigger"]; InterventionMessage: string; References: Array<{ Type: string; Code: string; CodeSystem: "None" | "Snomed" | "Icd9" | "Icd10" | "Loinc" | "RxNorm" | "ProblemDef" | "AllergyDef"; Description: string }> };
  MatchedRules: { Items: Array<{ Rules: Array<Schemas["MatchedRule"]> }> };
  MedLab: { MedLabNum?: number; ProvNum?: number | null; SendingApp?: string; SendingFacility?: string; PatNum?: number | null; PatIDLab?: string; PatIDAlt?: string; PatAge?: string; PatAccountNum?: string; PatFasting?: Schemas["YN"]; SpecimenID?: string; SpecimenIDFiller?: string; ObsTestID?: string; ObsTestDescript?: string; ObsTestLoinc?: string; ObsTestLoincText?: string; DateTimeCollected?: string | null; TotalVolume?: string; ActionCode?: Schemas["ResultAction"]; ClinicalInfo?: string; DateTimeEntered?: string | null; OrderingProvNPI?: string; OrderingProvLocalID?: string; OrderingProvLName?: string; OrderingProvFName?: string; SpecimenIDAlt?: string; DateTimeReported?: string | null; ResultStatus?: Schemas["ResultStatus"]; ParentObsID?: string; ParentObsTestID?: string; NotePat?: string; NoteLab?: string; FileName?: string; OriginalPIDSegment?: string };
  MedLabFacility: { MedLabFacilityNum?: number; FacilityName?: string; Address?: string; City?: string; State?: string; Zip?: string; Phone?: string; DirectorTitle?: string; DirectorLName?: string; DirectorFName?: string };
  MedLabMessage: { Text: string; IsLeftOut?: boolean; ModifiedAt: string | null };
  MedLabOrder: { MedLabNum: number; PatNum: number | null; LName: string; FName: string; MiddleI: string; ProvNum: number | null; ClinicNum: number | null; SpecimenID: string; SpecimenIDFiller: string; DateTimeReported: string | null; DateTimeEntered: string | null; ResultStatus: Schemas["ResultStatus"] | null; IsPreliminary: boolean; ObsTestDescripts: Array<string> };
  MedLabOrders: { Items: Array<Schemas["MedLabOrder"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  MedLabReport: { Reports: Array<Schemas["MedLabReportOrder"]>; Results: Array<Schemas["MedLabReportResult"]>; Facilities: Array<Schemas["MedLabFacility"]>; Patient: Schemas["MedLabReportPatient"] | null; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  MedLabReportOrder: (Schemas["MedLab"]) & ({ ETag: string; PatientDifference: "Name" | "Birthdate" | "NameAndBirthdate" | null });
  MedLabReportPatient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; SSN: string; Birthdate?: string | null; Gender: Schemas["PatientGender"] };
  MedLabReportResult: (Schemas["MedLabResult"]) & ({ FacilityNums: Array<number> });
  MedLabResult: { MedLabResultNum?: number; MedLabNum?: number | null; ObsID?: string; ObsText?: string; ObsLoinc?: string; ObsLoincText?: string; ObsIDSub?: string; ObsValue?: string; ObsSubType?: Schemas["DataSubtype"]; ObsUnits?: string; ReferenceRange?: string; AbnormalFlag?: Schemas["AbnormalFlag"]; ResultStatus?: Schemas["ResultStatus"]; DateTimeObs?: string | null; FacilityID?: string; DocNum?: number | null; Note?: string };
  MedLabResultList: { Items: Array<Schemas["MedLabResult"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MedicalHistory: { PatNum: number; Patient: { Premed: boolean; MedUrgNote: string; SmokingSnoMed: string }; PatientNote: Schemas["PatientNote"]; Medications: Array<Schemas["MedicationPat"]>; Problems: Array<Schemas["Disease"]>; Allergies: Array<(Schemas["Allergy"]) & ({ Description: string | null })>; Vitalsigns: Array<Schemas["Vitalsign"]>; DocumentedToday: { EhrMeasureEventNum: number | null; EhrNotPerformedNum: number | null }; FamilyHealths?: Array<Schemas["FamilyHealth"]>; Tobacco?: Schemas["MedicalHistoryTobacco"]; ETags: Array<{ Resource: "patients" | "patientnotes" | "medicationpats" | "diseases" | "allergies" | "vitalsigns" | "familyhealths" | "ehrmeasureevents" | "interventions"; Key: number; ETag: string }>; Covers: Schemas["Covers"] };
  MedicalHistoryCode: { CodeValue: string; CodeSystem: string; Description: string };
  MedicalHistoryPart: "FamilyHealth" | "Tobacco";
  MedicalHistoryTobacco: { SmokingStatuses: Array<{ SnomedCode: string; Description: string | null }>; Assessments: Array<(Schemas["EhrMeasureEvent"]) & ({ EventDescription: string | null; ResultDescription: string | null })>; Interventions: Array<(Schemas["Intervention"]) & ({ CodeDescription: string | null })>; CessationMedications: Array<{ MedicationPatNum: number; CodeDescription: string | null }>; AssessmentCodes: Array<Schemas["MedicalHistoryCode"]>; UserCodes: Array<Schemas["MedicalHistoryCode"]>; NonUserCodes: Array<Schemas["MedicalHistoryCode"]>; UsedStatusCodes: Array<Schemas["MedicalHistoryCode"]>; CounselingCodes: Array<Schemas["MedicalHistoryCode"]>; MedicationCodes: Array<Schemas["MedicalHistoryCode"]>; UsedInterventionCodes: Array<Schemas["MedicalHistoryCode"]> };
  MedicalListState: "Listed" | "None" | "NoneActive" | "NotEntered";
  MedicalOrder: { MedicalOrderNum?: number; MedOrderType?: Schemas["MedicalOrderType"]; PatNum?: number | null; DateTimeOrder?: string | null; Description?: string; IsDiscontinued?: boolean; ProvNum?: number | null };
  MedicalOrderList: { Items: Array<Schemas["MedicalOrder"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  MedicalOrderType: "Laboratory" | "Radiology";
  Medication: { MedicationNum?: number; MedName?: string; GenericNum?: number | null; Notes?: string; DateTStamp?: string | null; RxCui?: number | null; IsHidden?: boolean };
  MedicationCreate: { MedName: string; GenericNum?: number | null; Notes?: string; RxCui?: number | null; IsHidden?: boolean };
  MedicationPat: { MedicationPatNum?: number; PatNum?: number | null; MedicationNum?: number | null; PatNote?: string; DateTStamp?: string | null; DateStart?: string | null; DateStop?: string | null; ProvNum?: number | null; MedDescript?: string; RxCui?: number; ErxGuid?: string; IsCpoe?: boolean };
  MedicationPatCreate: { PatNum: number | null; MedicationNum?: number | null; PatNote?: string; DateStart?: string | null; DateStop?: string | null; ProvNum?: number | null; MedDescript?: string; RxCui?: number; IsCpoe?: boolean };
  MedicationPatUpdate: { MedicationNum?: number | null; PatNote?: string; DateStart?: string | null; DateStop?: string | null; ProvNum?: number | null; MedDescript?: string; RxCui?: number; IsCpoe?: boolean };
  MedicationUpdate: { MedName?: string; GenericNum?: number | null; Notes?: string; RxCui?: number | null; IsHidden?: boolean };
  MessageAppointment: { AptNum: number; AptDateTime: string; DateTimeAskedToArrive: string | null; ProvNum: number | null; Procedures: Array<Schemas["MessageProcedure"]> };
  MessageFamilyMember: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string };
  MessageGuarantor: { PatNum: number; Title: string; FName: string; LName: string; MiddleI: string; HmPhone: string; WkPhone: string; Address: string; Address2: string; City: string; State: string; Zip: string };
  MessageProcedure: { ProcNum: number; ProcDate: string | null; ProcCode: string; Descript: string };
  MessageReferral: { ReferralNum: number; IsDoctor: boolean; FName: string; LName: string; Telephone: string; Address: string; Address2: string; City: string; ST: string; Zip: string };
  MessageStructureHL7: "NotDefined" | "ADT_A01" | "DFT_P03" | "ORU_R01" | "PPR_PC1" | "SIU_S12" | "SRM_S01" | "SRR_S01";
  MessageTypeHL7: "NotDefined" | "ACK" | "ADT" | "DFT" | "ORU" | "PPR" | "SIU" | "SRM" | "SRR" | "VXU";
  ModeTxHL7: "File" | "TcpIp" | "Sftp";
  Mount: { MountNum?: number; PatNum?: number | null; DocCategory?: number | null; DateCreated?: string | null; Description?: string; Note?: string; Width?: number; Height?: number; ColorBack?: number; ProvNum?: number | null; ColorFore?: number; ColorTextBack?: number; FlipOnAcquire?: boolean; AdjModeAfterSeries?: boolean };
  MountChange: (Schemas["MountUpdate"]) & ({ Reason?: "MountInfo" | "Category" });
  MountDef: { MountDefNum?: number; Description?: string; ItemOrder?: number; Width?: number; Height?: number; ColorBack?: number; ColorFore?: number; ColorTextBack?: number; ScaleValue?: string; DefaultCat?: number | null; FlipOnAcquire?: boolean; AdjModeAfterSeries?: boolean };
  MountDefSave: { MountDefNum?: number | null; Description?: string; ItemOrder?: number; Width?: number; Height?: number; ColorBack?: number; ColorFore?: number; ColorTextBack?: number; ScaleValue?: string; DefaultCat?: number | null; FlipOnAcquire?: boolean; AdjModeAfterSeries?: boolean; IsPhotoMount?: boolean; Items: Array<Schemas["MountItemDefSave"]> };
  MountDefWhole: (Schemas["MountDef"]) & ({ IsPhotoMount?: boolean; Items?: Array<Schemas["MountItemDefWhole"]> });
  MountImagePlace: { Gesture: "MoveToSlot" | "Unmount" | "Remount"; Document: Schemas["ImageSeen"]; MountItemNum?: number; InSlot?: Schemas["ImageSeen"] | null; Crop?: { CropX: number; CropY: number; CropW: number; CropH: number } };
  MountImagesPlaced: { MountNum: number; Documents: Array<Schemas["Document"]>; Items?: Array<Schemas["MountItem"]> };
  MountItem: { MountItemNum?: number; MountNum?: number | null; Xpos?: number; Ypos?: number; ItemOrder?: number; Width?: number; Height?: number; RotateOnAcquire?: number; ToothNumbers?: string; TextShowing?: string; FontSize?: number };
  MountItemDef: { MountItemDefNum?: number; MountDefNum?: number | null; Xpos?: number; Ypos?: number; Width?: number; Height?: number; ItemOrder?: number; RotateOnAcquire?: number; ToothNumbers?: string; TextShowing?: string; FontSize?: number };
  MountItemDefGuide: { MountItemDefGuideNum?: number; MountItemDefNum?: number | null; GuideLabel?: string; IsMirror?: boolean; SlotKind?: Schemas["MountSlotKind"] };
  MountItemDefSave: { MountItemDefNum?: number | null; Xpos?: number; Ypos?: number; Width?: number; Height?: number; RotateOnAcquire?: number; ToothNumbers?: string; TextShowing?: string; FontSize?: number; Guide?: { GuideLabel?: string; IsMirror?: boolean; SlotKind?: Schemas["MountSlotKind"] } | null };
  MountItemDefWhole: (Schemas["MountItemDef"]) & ({ Guide?: Schemas["MountItemDefGuide"] | null });
  MountItemGuide: { MountItemGuideNum?: number; MountItemNum?: number | null; GuideLabel?: string; IsMirror?: boolean; SlotKind?: Schemas["MountSlotKind"] };
  MountSlotKind: "Radiograph" | "Intraoral" | "Extraoral";
  MountUpdate: { PatNum?: number | null; DocCategory?: number | null; DateCreated?: string | null; Description?: string; Note?: string; Width?: number; Height?: number; ColorBack?: number; ProvNum?: number | null; ColorFore?: number; ColorTextBack?: number; FlipOnAcquire?: boolean; AdjModeAfterSeries?: boolean };
  MountView: { Mount: Schemas["Mount"]; ETag: string; Items: Array<Schemas["MountItem"]>; Guides: Array<Schemas["MountItemGuide"]>; Documents: Array<Schemas["DocumentShown"]>; Drawings: Array<Schemas["ImageDrawingShown"]>; Covers: Schemas["Covers"] };
  MountedImageRow: { DocNum: number; MountNum: number; MountItemNum: number; ItemOrder: number; DocCategory: number | null; Description: string; DateCreated: string | null; ImgType: Schemas["ImageType"]; FileName: string; IsSigned?: boolean; HasSmallPicture?: boolean; SmallPictureVersion?: string };
  MyAlertItem: (Schemas["AlertItem"]) & ({ IsRead: boolean });
  MyAlertItemList: { Items: Array<Schemas["MyAlertItem"]> };
  MyTask: { Task: Schemas["Task"]; TaskETag: string; IsUnread: boolean; IsNew: boolean; LastNoteUserNum: number | null; IsListBlocked: boolean; IsListArchived: boolean; TaskListDescript?: string | null; About?: Schemas["TaskAbout"] | null };
  MyTaskList: { TaskListNums: Array<number>; Items: Array<Schemas["MyTask"]>; BlockedMakesSound: boolean; References?: Schemas["TaskReferences"]; ServerDateTime: Schemas["ServerDateTime"] };
  NewClaimProcEditData: { PatNum: number; Claim: Schemas["Claim"] | null; Procedure: Schemas["Procedure"] | null; OtherClaimProcsOfClaim: Array<Schemas["ClaimProc"]>; People: Array<Schemas["ClaimWindowPerson"]>; PatPlans: Array<Schemas["PatPlan"]>; InsSubs: Array<Schemas["InsSub"]>; InsPlans: Array<Schemas["InsPlan"]>; Benefits: Array<Schemas["Benefit"]>; SubstitutionLinks: Array<Schemas["SubstitutionLink"]>; Fees: { FeeSched: number | null; PpoFeeSched: number | null; AllowedFeeSched: number | null; SubstCodeNum: number | null; CarrierAllowed: number | null } | null; OtherInsurance: { Paid: number; BaseEst: number; WriteOff: number }; PayPlans: Array<Schemas["PayPlan"]>; BlueBookText: string | null; IsOrthoLinked: boolean; AptProvNum?: number | null; Covers: Schemas["Covers"] };
  NewDepositEdit: { BankAccountInfo: string; Payments: Array<Schemas["DepositPayment"]>; ClaimPayments: Array<Schemas["DepositClaimPayment"]>; People: Array<Schemas["ClaimWindowPerson"]>; Covers: Schemas["Covers"] };
  NextLink: string | null;
  NoSendElectType: "SendElect" | "NoSendElect" | "NoSendSecondaryElect";
  NullTextsResult: { Mode: "Check" | "Fix"; NumberFound: number; Columns: Array<{ Column: string; Count: number }>; LeftOut: Array<string>; Log: string };
  OAuthType: "None" | "Google" | "Microsoft";
  OIDInternal: { OIDInternalNum?: number; IDType?: Schemas["IdentifierType"]; IDRoot?: string };
  OIDInternalList: { Items: Array<Schemas["OIDInternal"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  OidInternalRows: { Items: Array<Schemas["OIDInternal"]> };
  OldSecurityLogsDeleted: { DeletedCount: number; IsDone: boolean };
  OldTransactionTextsResult: { Mode: "Check" | "Fix"; NumberFound: number; Texts: number; Before: string; Log: string };
  OnlinePayment: { PayNum: number; PatNum: number; PatientName: Schemas["PatientNames"] | null; ClinicNum: number | null; PayDate: string | null; PayAmt: number; PayType: number | null; PayNote: string; PaymentSource: Schemas["CreditCardSource"]; ProcessStatus: Schemas["ProcessStat"] };
  OnlinePaymentList: { Items: Array<Schemas["OnlinePayment"]>; Count: number; Offset: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  OpenCardApprovals: { Items: Array<Schemas["CardTransaction"]> };
  OperatoriesMerged: { OperatoryNum: number; AptNumsMoved: Array<number> };
  Operatory: { OperatoryNum?: number; OpName?: string; Abbrev?: string; ItemOrder?: number; IsHidden?: boolean; ProvDentist?: number | null; ProvHygienist?: number | null; IsHygiene?: boolean; ClinicNum?: number | null; SetProspective?: boolean; DateTStamp?: string | null; IsWebSched?: boolean; OperatoryType?: number | null };
  OperatoryCreate: { OpName: string; Abbrev?: string; ItemOrder?: number; IsHidden?: boolean; ProvDentist?: number | null; ProvHygienist?: number | null; IsHygiene?: boolean; ClinicNum?: number | null; SetProspective?: boolean; IsWebSched?: boolean; OperatoryType?: number | null };
  OperatoryListItem: { OperatoryNum?: number | null; OpName: string; Abbrev: string; IsHidden: boolean; ProvDentist: number | null; ProvHygienist: number | null; IsHygiene: boolean; ClinicNum: number | null; SetProspective: boolean; IsWebSched: boolean; OperatoryType: number | null; WebSchedDefNums?: Array<number> };
  OperatoryProvidersUpdated: { AptNumsChanged: Array<number>; AptNumsSkipped: Array<number> };
  OperatoryUpdate: { OpName?: string; Abbrev?: string; ItemOrder?: number; IsHidden?: boolean; ProvDentist?: number | null; ProvHygienist?: number | null; IsHygiene?: boolean; ClinicNum?: number | null; SetProspective?: boolean; IsWebSched?: boolean; OperatoryType?: number | null };
  OperatoryWholeList: { Items: Array<Schemas["Operatory"]> };
  OperatoryWholeListUpdate: { Items: Array<Schemas["OperatoryListItem"]> };
  OptOutText: { State: "Sent" | "NotDue" | "NotSent" | "Failed" | "Unknown"; Reason: "SettingOff" | "AlreadyStopped" | "NoChartSaidYes" | "NoNumber" | "NewNumber" | "ConfirmedToday" | "AnsweredMeanwhile" | "Deceased" | "ChartDeleted" | "QuietHours" | "SendingDisabled" | "NotOnTestAllowlist" | "DailyLimit" | "NotTextable" | "TooLate" | "CheckUnavailable" | "ProviderRejected" | "ProviderUnavailable" | "NoAnswer" | null; TextNum: number | null };
  OrthoAutoClaim: { PatPlanNum: number; ETag: string; PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; Ordinal: number; InsSubNum: number; PlanNum: number; CarrierName: string; OrthoAutoNextClaimDate: string; MonthsTreat: number; CodeNum: number | null; DateBanding: string | null; ProvNum: number | null; ClinicNum: number | null; SentCount: number; DateLastSent: string | null; FeeBilled: number; HasClaim: boolean; ProcNum: number | null };
  OrthoAutoClaims: { Items: Array<Schemas["OrthoAutoClaim"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  OrthoAutoProcFrequency: "Monthly" | "Quarterly" | "SemiAnnual" | "Annual";
  OrthoCase: { OrthoCaseNum?: number; PatNum?: number | null; ProvNum?: number | null; ClinicNum?: number | null; Fee?: number; FeeInsPrimary?: number; FeePat?: number; BandingDate?: string | null; DebondDate?: string | null; DebondDateExpected?: string | null; IsTransfer?: boolean; OrthoType?: number | null; SecDateTEntry?: string | null; SecUserNumEntry?: number | null; SecDateTEdit?: string | null; IsActive?: boolean; FeeInsSecondary?: number };
  OrthoCaseActivated: { OrthoCase: Schemas["OrthoCase"]; Warnings: Array<string> };
  OrthoCaseEditWindow: { PatNum: number; OrthoCase: Schemas["OrthoCase"]; RowETag: string; Schedule: Schemas["OrthoSchedule"] | null; Procedures: Array<{ OrthoProcLinkNum: number; ProcLinkType: Schemas["OrthoProcType"]; ProcNum: number; ProcDate: string | null; ProcStatus: Schemas["ProcStatOfRow"]; CodeNum: number; Fee: number; AptNum: number | null }>; PayPlanNum: number | null; PayPlan: Schemas["PayPlan"] | null; HasSecondaryInsurance: boolean; Covers: Schemas["Covers"] };
  OrthoChart: { OrthoChartNum?: number; PatNum?: number | null; DateService?: string | null; FieldName?: string; FieldValue?: string; UserNum?: number | null; ProvNum?: number | null; OrthoChartRowNum?: number | null };
  OrthoChartLock: { PatNum: number; Holder: "User" | "Free" | "SameUserTakeover" | "LocalSwitch"; UserNum: number | null };
  OrthoChartRow: { OrthoChartRowNum?: number; PatNum?: number | null; DateTimeService?: string | null; UserNum?: number | null; ProvNum?: number | null; Signature?: string };
  OrthoChartRowSave: { OrthoChartRowNum?: number | null; DateTimeService?: string | null; ProvNum?: number | null; IsSigners?: boolean; SignerUserNum?: number | null; Cells: Array<{ FieldName: string; FieldValue: string }>; Signature?: Schemas["OrthoChartRowSignature"] };
  OrthoChartRowSignature: { Strokes?: Array<Array<Array<number>>>; BoxWidth?: number; BoxHeight?: number; Sealed?: string; SigIsTopaz?: boolean; Clear?: boolean };
  OrthoChartRowWhole: (Schemas["OrthoChartRow"]) & ({ Cells: Array<Schemas["OrthoChart"]> });
  OrthoChartTab: { OrthoChartTabNum?: number; TabName?: string; ItemOrder?: number; IsHidden?: boolean };
  OrthoChartTabLink: { OrthoChartTabLinkNum?: number; ItemOrder?: number; OrthoChartTabNum?: number | null; DisplayFieldNum?: number | null; ColumnWidthOverride?: number };
  OrthoChartTabList: { Items: Array<Schemas["OrthoChartTab"]> };
  OrthoChartWhole: { PatNum: number; Rows: Array<Schemas["OrthoChartRowWhole"]> };
  OrthoChartWindow: { PatNum: number; Patient: Schemas["AccountPerson"]; Lock: Schemas["OrthoChartLock"]; Rows: Array<Schemas["OrthoChartRowWhole"]>; PatFields: Array<Schemas["PatField"]>; Ortho?: { DateFirstProc: string | null; MonthsTotal: number; MonthsInTreatment: number | null } };
  OrthoClaimType: "InitialClaimOnly" | "InitialPlusVisit" | "InitialPlusPeriodic";
  OrthoHardware: { OrthoHardwareNum?: number; PatNum?: number | null; DateExam?: string | null; OrthoHardwareType?: Schemas["EnumOrthoHardwareType"]; OrthoHardwareSpecNum?: number | null; ToothRange?: string; Note?: string; IsHidden?: boolean };
  OrthoHardwareList: { Items: Array<Schemas["OrthoHardware"]> };
  OrthoHardwareSpec: { OrthoHardwareSpecNum?: number; OrthoHardwareType?: Schemas["EnumOrthoHardwareType"]; Description?: string; ItemColor?: number; IsHidden?: boolean; ItemOrder?: number };
  OrthoHardwareSpecCreate: { OrthoHardwareType: Schemas["EnumOrthoHardwareType"]; Description: string; ItemColor?: number; IsHidden?: boolean; ItemOrder?: number };
  OrthoHardwareSpecUpdate: { Description?: string; ItemColor?: number; IsHidden?: boolean; ItemOrder?: number };
  OrthoHardwareUpdate: { DateExam?: string | null; OrthoHardwareSpecNum?: number | null; ToothRange?: string; Note?: string; IsHidden?: boolean };
  OrthoProcLink: { OrthoProcLinkNum?: number; OrthoCaseNum?: number | null; ProcNum?: number | null; SecDateTEntry?: string | null; SecUserNumEntry?: number | null; ProcLinkType?: Schemas["OrthoProcType"] };
  OrthoProcType: "Banding" | "Debond" | "Visit";
  OrthoRx: { OrthoRxNum?: number; OrthoHardwareSpecNum?: number | null; Description?: string; ToothRange?: string; ItemOrder?: number };
  OrthoRxCreate: { OrthoHardwareSpecNum: number | null; Description: string; ToothRange?: string; ItemOrder?: number };
  OrthoRxUpdate: { OrthoHardwareSpecNum?: number | null; Description?: string; ToothRange?: string; ItemOrder?: number };
  OrthoSchedule: { OrthoScheduleNum?: number; BandingDateOverride?: string | null; DebondDateOverride?: string | null; BandingAmount?: number; VisitAmount?: number; DebondAmount?: number; IsActive?: boolean; SecDateTEdit?: string | null };
  OutstandingClaimList: { Items: Array<Schemas["ClaimPaySplit"]>; Covers: Schemas["Covers"]; ItemsNext: string | null };
  PatConsentFlags: "None" | "ShareMedicationHistoryErx";
  PatField: { PatFieldNum?: number; PatNum?: number | null; FieldName?: string; FieldValue?: string; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null };
  PatFieldCreate: { PatNum: number | null; FieldName: string; FieldValue: string };
  PatFieldDef: { PatFieldDefNum?: number; FieldName?: string; FieldType?: Schemas["PatFieldType"]; ItemOrder?: number; IsHidden?: boolean };
  PatFieldDefSave: { PatFieldDefNum?: number | null; FieldName?: string; FieldType?: Schemas["PatFieldType"]; ItemOrder?: number; IsHidden?: boolean; PickItems: Array<Schemas["PatFieldPickItemSave"]> };
  PatFieldDefWhole: (Schemas["PatFieldDef"]) & ({ PickItems?: Array<Schemas["PatFieldPickItem"]> });
  PatFieldPickItem: { PatFieldPickItemNum?: number; PatFieldDefNum?: number | null; Name?: string; Abbreviation?: string; IsHidden?: boolean; ItemOrder?: number };
  PatFieldPickItemSave: { PatFieldPickItemNum?: number | null; Name?: string; Abbreviation?: string; IsHidden?: boolean };
  PatFieldType: "Text" | "PickList" | "Date" | "Checkbox" | "Currency" | "InCaseOfEmergency" | "CareCreditStatus" | "CareCreditPreApprovalAmt" | "CareCreditAvailableCredit";
  PatFieldUpdate: { FieldValue?: string };
  PatPlan: { PatPlanNum?: number; PatNum?: number | null; Ordinal?: number; IsPending?: boolean; Relationship?: Schemas["Relat"]; PatID?: string; InsSubNum?: number | null; OrthoAutoFeeBilledOverride?: number; OrthoAutoNextClaimDate?: string | null; SecDateTEntry?: string | null; SecDateTEdit?: string | null; Warnings?: Array<string> };
  PatPlanBenefitsLeft: { PatPlanNum: number; FamilyAnnualMax: number | null; FamilyDeductible: number | null; AnnualMax: number | null; Deductible: number | null; DeductibleRemaining: number | null; Remaining: number | null; PendingInsEst: number; InsUsed: number };
  PatPlanChange: { InsEditPatLogNum: number | null; DateTStamp: string | null; UserNum: number | null; LogType: Schemas["InsEditPatLogType"]; FKey: number; ParentKey: number; Description: string; FieldName: string; OldValue: string; NewValue: string };
  PatPlanChanges: { Items: Array<Schemas["PatPlanChange"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  PatPlanInvalid: { PatPlanNum: number; PatNum: number; InsSubNum: number; IsSubscriptionGone: boolean };
  PatPlanSummary: { PatNum: number; Items: Array<Schemas["PatPlanSummaryItem"]> };
  PatPlanSummaryItem: { PatPlan: Schemas["PatPlan"]; InsSub: Schemas["InsSub"]; InsPlan: Schemas["InsPlan"]; Carrier: Schemas["Carrier"] | null; SubscriberName?: string; Subscriber?: Schemas["PatientNames"] | null; IsTerminated: boolean; BenefitYearStart?: string; BenefitYearEnd?: string; AnnualMax?: number | null; InsUsed?: number; PendingInsEst?: number; Remaining?: number | null; RemainingAfterPending?: number | null; Deductible?: number | null; DeductibleMet?: number; DeductibleRemaining?: number | null; FamilyAnnualMax?: number | null; FamilyDeductible?: number | null; ServiceLimits?: Array<Schemas["CoverageServiceLimit"]> };
  PatPlanUpdate: { PatNum?: number | null; Ordinal?: number; IsPending?: boolean; Relationship?: Schemas["Relat"]; PatID?: string; InsSubNum?: number | null; OrthoAutoFeeBilledOverride?: number; OrthoAutoNextClaimDate?: string | null };
  PatRace: "NotSet" | "Aboriginal" | "AfricanAmerican" | "AmericanIndian" | "Asian" | "DeclinedToSpecifyRace" | "HawaiiOrPacIsland" | "Hispanic" | "Multiracial" | "Other" | "White" | "NotHispanic" | "DeclinedToSpecifyEthnicity";
  PatRestrict: "None" | "ApptSchedule";
  PatRestriction: { PatRestrictionNum?: number; PatNum?: number | null; PatRestrictType?: Schemas["PatRestrict"] };
  PatRestrictionCreate: { PatNum: number | null; PatRestrictType: Schemas["PatRestrict"] };
  PatRestrictionList: { Items: Array<Schemas["PatRestriction"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PatScreenPerm: "Unknown" | "Allowed" | "NoPermission" | "Refused" | "Absent" | "Behavior" | "Other";
  Patient: { PatNum?: number; LName?: string; FName?: string; MiddleI?: string; Preferred?: string; PatStatus?: Schemas["PatientStatus"]; Gender?: Schemas["PatientGender"]; Position?: Schemas["PatientPosition"]; Birthdate?: string | null; SSN?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Guarantor?: number | null; CreditType?: string; Email?: string; Salutation?: string; EstBalance?: number; PriProv?: number | null; SecProv?: number | null; FeeSched?: number | null; BillingType?: number | null; ImageFolder?: string; AddrNote?: string; FamFinUrgNote?: string; MedUrgNote?: string; ApptModNote?: string; StudentStatus?: string; SchoolName?: string; ChartNumber?: string; MedicaidID?: string; Bal_0_30?: number; Bal_31_60?: number; Bal_61_90?: number; BalOver90?: number; InsEst?: number; BalTotal?: number; EmployerNum?: number | null; County?: string; GradeLevel?: Schemas["PatientGrade"]; Urgency?: Schemas["TreatmentUrgency"]; DateFirstVisit?: string | null; ClinicNum?: number | null; HasIns?: string; TrophyFolder?: string; PlannedIsDone?: boolean; Premed?: boolean; Ward?: string; PreferConfirmMethod?: Schemas["ContactMethod"]; PreferContactMethod?: Schemas["ContactMethod"]; PreferRecallMethod?: Schemas["ContactMethod"]; SchedBeforeTime?: string; SchedAfterTime?: string; SchedDayOfWeek?: number; Language?: string; AdmitDate?: string | null; Title?: string; PayPlanDue?: number; SiteNum?: number | null; DateTStamp?: string | null; ResponsParty?: number | null; CanadianEligibilityCode?: number; AskToArriveEarly?: number; PreferContactConfidential?: Schemas["ContactMethod"]; SuperFamily?: number | null; TxtMsgOk?: Schemas["YN"]; SmokingSnoMed?: string; Country?: string; DateTimeDeceased?: string | null; BillingCycleDay?: number; SecUserNumEntry?: number | null; SecDateEntry?: string | null; HasSuperBilling?: boolean; HasSignedTil?: boolean; ShortCodeOptIn?: Schemas["YN"]; AgeYears?: number | null; AgeMonths?: number | null; MessageFacts?: Schemas["PatientMessageFacts"] };
  PatientAppointmentShown: { AptNum: number; ETag: string; AptStatus: Schemas["ApptStatus"]; UnschedStatus: number | null; AptDateTime: string | null; Pattern: string; ProvNum: number | null; ProvHyg: number | null; IsHygiene: boolean; ClinicNum: number | null; Op: number | null; NextAptNum: number | null; ItemOrderPlanned: number; ProcDescript: string; Note: string; Procedures?: Array<{ ProcNum: number; ProcStatus: Schemas["ProcStat"] }>; HasOpenTask?: boolean };
  PatientAppointments: { Items: Array<Schemas["PatientAppointmentShown"]>; Undated: Array<Schemas["PatientAppointmentShown"]>; Patient: Schemas["PatientAppointmentsPatient"]; Family: Array<Schemas["PatientAppointmentsMember"]>; FamFinUrgNote: string; Covers: Schemas["Covers"] };
  PatientAppointmentsMember: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; Position: Schemas["PatientPosition"]; Gender: Schemas["PatientGender"]; AgeYears: number | null; Recall: { RecallNum: number; DateDue: string | null; DateScheduled: string | null; IsDisabled: boolean } | null };
  PatientAppointmentsPatient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"]; ApptModNote: string; PlannedIsDone: boolean; AskToArriveEarly: number; PriProv: number | null; SecProv: number | null; ClinicNum: number | null; DateFirstVisit: string | null; HasCompletedProcedures: boolean; IsScheduleRestricted: boolean; MergedInto: Array<{ PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; PatStatus: Schemas["PatientStatus"] }> };
  PatientChange: (Schemas["PatientUpdate"]) & ({ SameForFamily?: Array<"ArriveEarly" | "Address" | "AddressSuperFamily" | "BillingAndProviders" | "Notes" | "Phones">; Source?: "Api" | "Ins834"; WhenEmailTaken?: Schemas["WhenEmailTaken"] });
  PatientCloneSync: { Patients: Array<{ PatNum: number; Coverage?: Schemas["CloneCoverageResult"]; Changes: Array<{ Field: string; Was: unknown; Now: unknown }> }> };
  PatientCommOptOutType: "All" | "eConfirm" | "eReminder" | "eThankYou" | "WebSchedRecall" | "WebSchedASAP" | "PatientPortalInvites" | "Verify" | "Arrivals" | "Birthdays" | "GeneralMessages" | "MsgToPay";
  PatientCreate: { LName: string; FName: string; MiddleI?: string; Preferred?: string; PatStatus?: Schemas["PatientStatus"]; Gender?: Schemas["PatientGender"]; Position?: Schemas["PatientPosition"]; Birthdate?: string | null; SSN?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Guarantor?: number | null; CreditType?: string; Email?: string; Salutation?: string; PriProv?: number | null; SecProv?: number | null; FeeSched?: number | null; BillingType?: number | null; AddrNote?: string; FamFinUrgNote?: string; MedUrgNote?: string; ApptModNote?: string; StudentStatus?: string; SchoolName?: string; ChartNumber?: string; MedicaidID?: string; EmployerNum?: number | null; County?: string; GradeLevel?: Schemas["PatientGrade"]; Urgency?: Schemas["TreatmentUrgency"]; DateFirstVisit?: string | null; ClinicNum?: number | null; TrophyFolder?: string; PlannedIsDone?: boolean; Premed?: boolean; Ward?: string; PreferConfirmMethod?: Schemas["ContactMethod"]; PreferContactMethod?: Schemas["ContactMethod"]; PreferRecallMethod?: Schemas["ContactMethod"]; SchedBeforeTime?: string; SchedAfterTime?: string; SchedDayOfWeek?: number; Language?: string; AdmitDate?: string | null; Title?: string; SiteNum?: number | null; ResponsParty?: number | null; CanadianEligibilityCode?: number; AskToArriveEarly?: number; PreferContactConfidential?: Schemas["ContactMethod"]; SuperFamily?: number | null; TxtMsgOk?: Schemas["YN"]; SmokingSnoMed?: string; Country?: string; DateTimeDeceased?: string | null; BillingCycleDay?: number; HasSuperBilling?: boolean; HasSignedTil?: boolean; ShortCodeOptIn?: Schemas["YN"] };
  PatientDashboard: { PatNum: number; PatStatus: Schemas["PatientStatus"]; PriProv: number | null; SheetDefNum: number; Parts: Array<Schemas["PatientDashboardPart"]>; Texts?: Array<{ SheetFieldDefNum: number; FieldValue: string }>; Pictures?: Array<{ SheetFieldDefNum: number; Picture: Schemas["Document"] | null }>; Appointments?: Array<Schemas["PatientAppointmentShown"]>; ToothChart?: Schemas["ToothChartDrawn"]; HasActivePlan?: boolean; ProvNumsToday?: Array<number>; Coverages?: Array<Schemas["PatPlanBenefitsLeft"]>; Covers: Schemas["Covers"] };
  PatientDashboardPart: "Texts" | "Pictures" | "Appointments" | "ToothChart" | "Coverages";
  PatientEdit: { Patient: Schemas["Patient"]; EmployerName: string; Note: Schemas["PatientEditNote"]; EhrPatient: Schemas["PatientEditEhr"]; Races: Array<string>; Guardians: Array<Schemas["PatientEditGuardian"]>; IsApptScheduleRestricted: boolean; SpecialtyDefNum: number | null; CommOptOuts: Schemas["PatientEditOptOuts"]; SameForFamily: Schemas["PatientEditBoxes"]; MembersChanged?: Array<number>; OptOutText?: Schemas["OptOutText"] };
  PatientEditBoxes: { ArriveEarly?: boolean; Address?: boolean; AddressSuperFamily?: boolean; BillingAndProviders?: boolean; Notes?: boolean; Phones?: boolean };
  PatientEditEhr: { MotherMaidenFname?: string; MotherMaidenLname?: string; MedicaidState?: string; SexualOrientation?: string; SexualOrientationNote?: string; GenderIdentity?: string; GenderIdentityNote?: string; DischargeDate?: string | null };
  PatientEditGuardian: { GuardianNum?: number; PatNumChild: number; PatNumGuardian: number; Relationship: Schemas["GuardianRelationship"]; IsGuardian?: boolean };
  PatientEditNote: { ICEName?: string; ICEPhone?: string; Pronoun?: Schemas["PronounPreferred"]; Consent?: Array<Schemas["PatConsentFlags"]> };
  PatientEditOptOuts: { Text?: Array<Schemas["PatientCommOptOutType"]>; Email?: Array<Schemas["PatientCommOptOutType"]> };
  PatientEditSave: { Patient?: Schemas["PatientUpdate"]; EmployerName?: string; Note?: Schemas["PatientEditNote"]; EhrPatient?: Schemas["PatientEditEhr"]; Races?: Array<string>; Guardians?: Array<Schemas["PatientEditGuardian"]>; IsApptScheduleRestricted?: boolean; SpecialtyDefNum?: number | null; CommOptOuts?: Schemas["PatientEditOptOuts"]; SameForFamily?: Schemas["PatientEditBoxes"]; IsNew?: boolean; DuplicateOk?: boolean; DeleteFutureAppointments?: boolean; SavedWithRequiredFieldsMissing?: boolean };
  PatientEditWindow: (Schemas["PatientEdit"]) & ({ RaceNames: Array<{ CdcrecCode: string; Description: string; HeirarchicalCode: string }>; Family: Schemas["PatientFamily"]; MemberFacts: Array<Schemas["PatientMemberFacts"]>; OtherPatients: Array<Schemas["PatientNames"]>; RefAttaches: Array<Schemas["RefAttach"]>; Covers: Schemas["Covers"] });
  PatientFamily: { Guarantor: number; SuperFamily?: number | null; Members: Array<Schemas["Patient"]>; SuperFamilyGuarantors?: Array<Schemas["PatientSimple"]> };
  PatientFieldShown: { SSN?: string; Birthdate?: string };
  PatientFormImport: { Source: "Sheet" | "EForm" | "EFormAuto"; SheetNum?: number | null; EFormNum?: number | null; Patient?: Schemas["PatientUpdate"]; Note?: { ICEName?: string; ICEPhone?: string }; IsImported?: boolean; IsAddressSameForFamily?: boolean; PatFields?: Array<{ FieldName: string; FieldValue: string }>; ReferralNum?: number | null; OtherChanges?: Array<{ Field: string; From: string; To: string }>; Health?: { Allergies?: Array<Schemas["HealthImportAllergy"]>; Problems?: Array<Schemas["HealthImportProblem"]>; Medications?: Array<Schemas["HealthImportMedication"]>; Vitals?: Schemas["HealthImportVitals"] } };
  PatientFormImportWindow: { PatNum: number; Patient: { PatStatus: Schemas["PatientStatus"]; LName: string; FName: string; MiddleI: string; Preferred: string; Gender: Schemas["PatientGender"]; Position: Schemas["PatientPosition"]; Birthdate?: string | null; SSN: string; WkPhone: string; WirelessPhone: string; Email: string; PreferContactMethod: Schemas["ContactMethod"]; PreferConfirmMethod: Schemas["ContactMethod"]; PreferRecallMethod: Schemas["ContactMethod"]; StudentStatus: string; Address: string; Address2: string; City: string; State: string; Zip: string; HmPhone: string }; SSNDiffers?: boolean; BirthdateDiffers?: boolean; Note: { ICEName: string; ICEPhone: string }; IsAddressSameForFamily: boolean; Members: Array<(Schemas["PatientNames"]) & ({ PatStatus: Schemas["PatientStatus"] })>; OtherPatients: Array<Schemas["PatientNames"]>; Coverages: Array<{ PatPlanNum: number; Ordinal: number; Relationship: Schemas["Relat"]; InsSubNum: number | null; Subscriber: number | null; SubscriberID: string; PlanNum: number | null; GroupName: string; GroupNum: string; CarrierNum: number | null; CarrierName: string; CarrierPhone: string; EmployerNum: number | null; EmployerName: string }>; InsPendings: Array<Schemas["InsPending"]>; InsuranceCards: Array<{ DocNum: number; ImageCaptureType: "PrimaryInsFront" | "PrimaryInsBack" | "SecondaryInsFront" | "SecondaryInsBack"; DateCreated: string | null; Read: { SubscriberName: string; SubscriberID: string; CarrierName: string; CarrierPhone: string; EmployerName: string; GroupNum: string } | null }>; Allergies: Array<{ AllergyNum: number; AllergyDefNum: number | null; Description: string | null; Reaction: string; IsActive: boolean; DateTStamp?: string | null }>; Problems: Array<{ DiseaseNum: number; DiseaseDefNum: number | null; Description: string | null; PatNote: string; ProbStatus: Schemas["ProblemStatus"]; IsActive: boolean; DateTStamp?: string | null }>; Medications: Array<{ MedicationPatNum: number; MedicationNum: number | null; MedName: string; GenericName: string | null; PatNote: string; DateStart: string | null; DateStop: string | null; RxCui: number | null; IsActive: boolean; DateTStamp?: string | null }>; ReferredFrom: { RefAttachNum: number; ReferralNum: number } | null; PatFields: Array<{ PatFieldNum: number; FieldName: string; FieldValue: string }>; Vitalsign: { VitalsignNum: number; DateTaken: string | null; Height: number | null; Weight: number | null; BpSystolic: number | null; BpDiastolic: number | null; Pulse: number | null } | null; Covers: Schemas["Covers"] };
  PatientFormImported: { PatNum: number; Changed: Array<string>; IsEmailLeftOut: boolean; IsReferralAttached: boolean; MembersChanged: Array<number>; Health?: Schemas["HealthImportResult"] };
  PatientFormRow: { SheetNum?: number; EFormNum?: number; DocNum?: number; DateTime: string | null; Description: string; DateTEdited: string | null; DateTimeSubmitted?: string | null; SheetType?: Schemas["SheetTypeEnum"]; ShowInTerminal?: number; IsWebForm?: boolean; Status?: Schemas["EnumEFormStatus"]; IsImported?: boolean; DocCategory?: number | null; IsSigned?: boolean };
  PatientForms: { PatNum: number; Forms: Array<Schemas["PatientFormRow"]>; Covers: Schemas["Covers"] };
  PatientGender: "Male" | "Female" | "Unknown" | "Other";
  PatientGrade: "Unknown" | "First" | "Second" | "Third" | "Fourth" | "Fifth" | "Sixth" | "Seventh" | "Eighth" | "Ninth" | "Tenth" | "Eleventh" | "Twelfth" | "PrenatalWIC" | "PreK" | "Kindergarten" | "Other";
  PatientKioskForms: { PatNum: number; Forms: Array<{ SheetNum: number; Description: string; SheetType: Schemas["SheetTypeEnum"]; DateTimeSheet: string | null; ShowInTerminal: number }>; Covers: Schemas["Covers"] };
  PatientMemberFacts: { PatNum: number; AgeYears: number | null; AgeMonths: number | null; IsMerged: boolean; Specialty?: number | null };
  PatientMerged: (Schemas["Patient"]) & ({ FilesNotMoved?: number });
  PatientMergedInto: { PatNum: number; IsMerged: boolean; Into: Array<Schemas["PatientNames"]> };
  PatientMessageFacts: { NextAppointment: Schemas["MessageAppointment"] | null; RecallDateDue: string | null; MonthlyCardsOnFile: string; Guarantor: Schemas["MessageGuarantor"] | null; Family: Array<Schemas["MessageFamilyMember"]>; ReferredFrom: Array<Schemas["MessageReferral"]> };
  PatientNames: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string };
  PatientNew: (Schemas["PatientCreate"]) & ({ DuplicateOk?: boolean; Source?: "Api" | "SelectPatient" | "FamilyModule" | "Hl7" | "Ins834" | "EForm" | "Clone"; EFormNum?: number | null; WhenEmailTaken?: Schemas["WhenEmailTaken"] });
  PatientNote: { PatNum?: number | null; FamFinancial?: string; Medical?: string; Service?: string; MedicalComp?: string; Treatment?: string; ICEName?: string; ICEPhone?: string; OrthoMonthsTreatOverride?: number; DateOrthoPlacementOverride?: string | null; SecDateTEntry?: string | null; SecDateTEdit?: string | null; Consent?: Array<Schemas["PatConsentFlags"]>; UserNumOrthoLocked?: number | null; Pronoun?: Schemas["PronounPreferred"] };
  PatientNoteUpdate: { Medical?: string; Service?: string; MedicalComp?: string; Treatment?: string; ICEName?: string; ICEPhone?: string; OrthoMonthsTreatOverride?: number; DateOrthoPlacementOverride?: string | null; Consent?: Array<Schemas["PatConsentFlags"]>; Pronoun?: Schemas["PronounPreferred"] };
  PatientPosition: "Single" | "Married" | "Child" | "Widowed" | "Divorced";
  PatientProviderChanges: { Run: boolean; Patients: Array<{ PatNum: number; PriProv: number; SeenMost: number }> };
  PatientRace: { PatientRaceNum?: number; PatNum?: number | null; Race?: Schemas["PatRace"]; CdcrecCode?: string; Description?: string; HeirarchicalCode?: string; IsEthnicity?: boolean };
  PatientRaceList: { Items: Array<Schemas["PatientRace"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PatientRaceOld: "Unknown" | "Multiracial" | "HispanicLatino" | "AfricanAmerican" | "White" | "HawaiiOrPacIsland" | "AmericanIndian" | "Asian" | "Other" | "Aboriginal" | "BlackHispanic";
  PatientReferrals: { PatNum: number; RefAttaches: Array<(Schemas["RefAttach"]) & ({ ETag: string })>; Procedures: Array<{ ProcNum: number; CodeNum: number; ToothNum: string; Surf: string; ToothRange: string; UnitQty: number; UnitQtyType: Schemas["ProcUnitQtyType"] }>; Slips: Array<{ SheetNum: number; DateTimeSheet: string | null; ReferralNum: number }>; PriProv: number | null; LastVisitProvNum: number | null; Covers: Schemas["Covers"] };
  PatientSaved: (Schemas["Patient"]) & ({ OptOutText?: Schemas["OptOutText"] });
  PatientSearch: { LName?: string; LNameAnywhere?: boolean; FName?: string; Phone?: string; Address?: string; City?: string; State?: string; Country?: string; Birthdate?: string | null; SSN?: string; PatNum?: number | null; ChartNumber?: string; Email?: string; SubscriberID?: string; InvoiceNumber?: number | null; ClaimNumber?: string; BillingType?: number | null; SiteNum?: number | null; ClinicNums?: Array<number>; AllClinics?: boolean; PatNums?: Array<number>; Members?: Array<{ LName?: string | null; FName?: string | null; Birthdate?: string | null }> | null; IncludeInactive?: boolean; IncludeArchived?: boolean; IncludeMerged?: boolean; GuarantorsOnly?: boolean; InitialPatNum?: number | null; Sort?: "PatNum" | "LName" | "FName" | "Age" | "PatStatus" | "HmPhone" | "WkPhone" | "WirelessPhone" | null; SortDescending?: boolean; Parts?: Array<"Visits" | "Specialty" | "Discharge" | "Admission">; Offset?: number; Limit?: number };
  PatientSearchResult: { Items: Array<Schemas["PatientSearchRow"]>; HasMore: boolean; Matches?: Array<{ PatNums: Array<number> }>; ServerDateTime: Schemas["ServerDateTime"] };
  PatientSearchRow: (Schemas["PatientSimple"]) & ({ IsExactMatch?: boolean; MayOpen?: boolean; Age?: number | null; SSN?: string; Address2?: string; Country?: string; BillingType?: number; SecProv?: number | null; SiteNum?: number | null; Ward?: string; AdmitDate?: string | null; StatementNum?: number | null; NextVisit?: string | null; LastVisit?: string | null; Specialty?: number | null; DischargeDate?: string | null; AdmissionExamDone?: boolean; RecallTypeNumDue?: number | null });
  PatientSimple: { PatNum: number; LName: string; FName: string; MiddleI?: string; Preferred?: string; PatStatus: Schemas["PatientStatus"]; Birthdate?: string | null; Gender?: Schemas["PatientGender"]; Guarantor: number; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Email?: string; Address?: string; City?: string; State?: string; Zip?: string; ChartNumber?: string; PriProv?: number | null; ClinicNum?: number | null; TxtMsgOk?: Schemas["YN"] };
  PatientStatus: "Patient" | "NonPatient" | "Inactive" | "Archived" | "Deleted" | "Deceased" | "Prospective";
  PatientStatusesResult: { PatNums: Array<number>; Refused: Array<{ PatNum: number; Code: "email_taken" | "patient_merged" | "status_changed" }> };
  PatientUpdate: { LName?: string; FName?: string; MiddleI?: string; Preferred?: string; PatStatus?: Schemas["PatientStatus"]; Gender?: Schemas["PatientGender"]; Position?: Schemas["PatientPosition"]; Birthdate?: string | null; SSN?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Guarantor?: number | null; CreditType?: string; Email?: string; Salutation?: string; PriProv?: number | null; SecProv?: number | null; FeeSched?: number | null; BillingType?: number | null; AddrNote?: string; FamFinUrgNote?: string; MedUrgNote?: string; ApptModNote?: string; StudentStatus?: string; SchoolName?: string; ChartNumber?: string; MedicaidID?: string; EmployerNum?: number | null; County?: string; GradeLevel?: Schemas["PatientGrade"]; Urgency?: Schemas["TreatmentUrgency"]; DateFirstVisit?: string | null; ClinicNum?: number | null; TrophyFolder?: string; PlannedIsDone?: boolean; Premed?: boolean; Ward?: string; PreferConfirmMethod?: Schemas["ContactMethod"]; PreferContactMethod?: Schemas["ContactMethod"]; PreferRecallMethod?: Schemas["ContactMethod"]; SchedBeforeTime?: string; SchedAfterTime?: string; SchedDayOfWeek?: number; Language?: string; AdmitDate?: string | null; Title?: string; SiteNum?: number | null; ResponsParty?: number | null; CanadianEligibilityCode?: number; AskToArriveEarly?: number; PreferContactConfidential?: Schemas["ContactMethod"]; SuperFamily?: number | null; TxtMsgOk?: Schemas["YN"]; SmokingSnoMed?: string; Country?: string; DateTimeDeceased?: string | null; BillingCycleDay?: number; HasSuperBilling?: boolean; HasSignedTil?: boolean; ShortCodeOptIn?: Schemas["YN"] };
  PatientsChanged: { PatNums: Array<number> };
  PatientsForLabels: { Items: Array<{ PatNum: number; LName: string; FName: string; MiddleI: string; Address: string; Address2: string; City: string; State: string; Zip: string }>; HasMore: boolean; ServerDateTime: Schemas["ServerDateTime"] };
  PatientsForLabelsQuery: { PatStatuses: Array<Schemas["PatientStatus"]>; NameFrom?: string; NameTo?: string; PriProvNums?: Array<number>; ByFamily?: boolean; BirthdayFrom?: string | null; BirthdayTo?: string | null; Offset?: number; Limit?: number };
  PatientsForMailing: { Next: Schemas["NextLink"]; Count: number; ServerDateTime: Schemas["ServerDateTime"]; Items: Array<{ PatNum: number; LName: string; FName: string; Preferred: string; Birthdate?: string | null; AgeYears: number | null; Email: string; Address: string; Address2: string; City: string; State: string; Zip: string; Country: string; PatStatus: Schemas["PatientStatus"]; PreferContactMethod: Schemas["ContactMethod"]; ClinicNum: number | null; DateLastVisit: string | null; DateNextAppointment: string | null; NextAptNum: number | null; Guarantor: number | null; GuarantorLName: string; GuarantorFName: string; GuarantorPreferred: string }> };
  PatientsForStatus: { Next: Schemas["NextLink"]; Count: number; ServerDateTime: Schemas["ServerDateTime"]; Items: Array<{ PatNum: number; LName: string; FName: string; MiddleI: string; PatStatus: Schemas["PatientStatus"]; Birthdate?: string | null; ClinicNum: number | null }> };
  PatientsMaintenanceCheckName: "BillingTypesInvalid" | "ClaimPaymentCheckAmt" | "DatesNoZeros" | "InsSubInvalidSubscriber" | "PatFieldsDeleteDuplicates" | "PatientBadGuarantor" | "PatientBadGuarantorWithAnotherGuarantor" | "PatientDeletedWithClinicNumSet" | "PatientInvalidGradeLevel" | "PatientInvalidSuperFamilyHead" | "PatientMissing" | "PatientPriProvMissing" | "PatientUnDeleteWithBalance" | "PhoneNumbersWithEmptyDigits" | "RefAttachDeleteWithInvalidReferral" | "RefAttachesWithDuplicateOrder" | "SpecialCharactersInNotes" | "TablesWithClinicNumNegative" | "PatientNoClinicSet" | "PatientPriProvHidden" | "RecallDuplicatesWarn";
  PatientsMaintenanceCheckResult: { Check: Schemas["PatientsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  PatientsToMerge: { Patients: Array<(Schemas["PatientNames"]) & ({ Title: string; Birthdate: string | null; Gender: Schemas["PatientGender"]; Age: number | null })> };
  PayPeriod: { PayPeriodNum?: number; DateStart?: string | null; DateStop?: string | null; DatePaycheck?: string | null };
  PayPeriodCreate: { DateStart: string | null; DateStop: string | null; DatePaycheck?: string | null };
  PayPeriodList: { Items: Array<Schemas["PayPeriod"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PayPeriodNote: { EmployeeNum: number; PayPeriodNum: number; Note: string; TimeAdjustNum: number | null };
  PayPeriodSettings: { PayPeriodIntervalSetting?: "Weekly" | "BiWeekly" | "Monthly" | "SemiMonthly"; PayPeriodPayDay?: number; PayPeriodPayAfterNumberOfDays?: number; PayPeriodPayDateExcludesWeekends?: boolean; PayPeriodPayDateBeforeWeekend?: boolean };
  PayPeriodUpdate: { DateStart?: string | null; DateStop?: string | null; DatePaycheck?: string | null };
  PayPeriodsSaved: { Items: Array<Schemas["PayPeriod"]> };
  PayPlan: { PayPlanNum?: number; PatNum?: number | null; Guarantor?: number | null; PayPlanDate?: string | null; APR?: number; Note?: string; PlanNum?: number | null; CompletedAmt?: number; InsSubNum?: number | null; PaySchedule?: Schemas["PaymentSchedule"]; NumberOfPayments?: number; PayAmt?: number; DownPayment?: number; IsClosed?: boolean; Signature?: string; SigIsTopaz?: boolean; PlanCategory?: number | null; IsDynamic?: boolean; ChargeFrequency?: Schemas["PayPlanFrequency"]; DatePayPlanStart?: string | null; IsLocked?: boolean; DateInterestStart?: string | null; DynamicPayPlanTPOption?: Schemas["DynamicPayPlanTPOptions"]; MobileAppDeviceNum?: number | null; SheetDefNum?: number | null };
  PayPlanAdjustment: { AdjAmt: number };
  PayPlanCharge: { PayPlanChargeNum?: number; PayPlanNum?: number | null; Guarantor?: number | null; PatNum?: number | null; ChargeDate?: string | null; Principal?: number; Interest?: number; Note?: string; ProvNum?: number | null; ClinicNum?: number | null; ChargeType?: Schemas["PayPlanChargeType"]; ProcNum?: number | null; SecDateTEntry?: string | null; SecDateTEdit?: string | null; StatementNum?: number | null; FKey?: number; LinkType?: Schemas["PayPlanLinkType"]; IsOffset?: boolean; IsDownPayment?: boolean };
  PayPlanChargeType: "Debit" | "Credit";
  PayPlanChargeUpdate: { ChargeDate?: string | null; Principal?: number; Interest?: number; Note?: string; ProvNum?: number | null; ClinicNum?: number | null; ProcNum?: number | null; StatementNum?: number | null; FKey?: number; LinkType?: Schemas["PayPlanLinkType"]; IsOffset?: boolean; IsDownPayment?: boolean };
  PayPlanChargesDeleted: { Deleted: Array<number>; NotDeleted: Array<{ PayPlanChargeNum: number; Reason: "HasPayments" | "DownPayment" | "Credit" }> };
  PayPlanDebitTypes: "Unknown" | "Principal" | "Interest";
  PayPlanDynamicSave: { PayPlanNum?: number; PatNum: number; Guarantor?: number; PayPlanDate: string | null; DatePayPlanStart: string | null; DateInterestStart?: string | null; ChargeFrequency: Schemas["PayPlanFrequency"]; PayAmt?: number; NumberOfPayments?: number; DownPayment?: number; APR?: number; DynamicPayPlanTPOption?: Schemas["DynamicPayPlanTPOptions"]; IsLocked?: boolean; Note?: string; PlanCategory?: number; SheetDefNum?: number; Links: Array<Schemas["PayPlanSaveLink"]>; OrthoCaseNum?: number; IsClosed?: boolean; Close?: boolean; Answers?: Record<string, "Yes" | "No"> };
  PayPlanEditWindow: { PatNum: number; Type: "Patient" | "Dynamic" | "Insurance" | null; PayPlan: Schemas["PayPlan"] | null; WholeETag: string | null; Charges: Array<Schemas["PayPlanCharge"]>; Links: Array<Schemas["PayPlanLink"]>; IsUnfinished: boolean; Figures: Schemas["AccountPayPlan"] | null; Splits: Array<Schemas["PaySplit"]>; Payments: Array<{ PayNum: number; PayType: number | null; CheckNum: string; PayAmt: number }>; InsurancePayments: Array<{ ClaimNum: number; ClaimPaymentNum: number | null; DateCP: string | null; ProvNum: number | null; InsPayAmt: number; PayType: number | null; CheckNum: string | null; CheckAmt: number | null }>; InsurancePlan: { PlanNum: number; InsSubNum: number; CarrierNum: number; CarrierName: string; Subscriber: number; IsOfFamily: boolean } | null; Production: Array<Schemas["PayPlanProduction"]>; Projected: Array<Schemas["PayPlanCharge"]>; PeriodsSkipped?: Array<string>; CreditedProcedures?: Array<{ ProcNum: number; ProcStatus: Schemas["ProcStatOfRow"] }>; ChargesDue: boolean; OrthoCaseNum: number | null; Signature: Schemas["PayPlanSignatureState"] | null; ProvNum: number | null; ClinicNum: number | null; IsGuarantorInCollections: boolean; Patients: Array<Schemas["AccountPerson"]>; Covers: Schemas["Covers"] };
  PayPlanFrequency: "Weekly" | "EveryOtherWeek" | "OrdinalWeekday" | "Monthly" | "Quarterly";
  PayPlanItem: { PayPlanNum: number; LinkType: "Adjustment" | "Procedure"; FKey: number };
  PayPlanLink: { PayPlanLinkNum?: number; PayPlanNum?: number | null; LinkType?: Schemas["PayPlanLinkType"]; FKey?: number; AmountOverride?: number; SecDateTEntry?: string | null };
  PayPlanLinkType: "None" | "Adjustment" | "Procedure" | "OrthoCase";
  PayPlanList: { Items: Array<Schemas["PayPlan"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PayPlanProduction: { PayPlanLinkNum: number; LinkType: "Adjustment" | "Procedure"; FKey: number; PatNum: number; DateCredit: string | null; DateProduction: string | null; ProvNum: number | null; ClinicNum: number | null; CodeNum: number | null; ProcStatus?: Schemas["ProcStatOfRow"] | null; ToothNum: string; Descript: string; AdjType: number | null; Amount: number; AmountOverride: number | null; Charged: number; Paid: number };
  PayPlanProductionRemoved: (Schemas["PayPlanWhole"]) & ({ NotRemoved: Array<number> });
  PayPlanSaveLink: { PayPlanLinkNum?: number; LinkType: Schemas["PayPlanLinkType"]; FKey: number; AmountOverride?: number };
  PayPlanSaved: (Schemas["PayPlanWhole"]) & ({ AdjNums?: Array<number>; TransferPayNums?: Array<number>; LedgerSaveNum: number });
  PayPlanSignatureState: { IsSigned: boolean; Valid: boolean | null; KeyText: string };
  PayPlanStaticCharge: { PayPlanChargeNum?: number; ChargeType: Schemas["PayPlanChargeType"]; ChargeDate: string | null; Principal: number; Interest?: number; Note?: string; ProcNum?: number | null; IsDownPayment?: boolean };
  PayPlanStaticSave: { PayPlanNum?: number; PatNum: number; Guarantor?: number; PlanNum?: number; InsSubNum?: number; PayPlanDate: string | null; ProvNum: number; ClinicNum?: number; APR?: number; PaySchedule?: "Monthly" | "MonthlyDayOfWeek" | "Weekly" | "BiWeekly" | "Quarterly"; NumberOfPayments?: number; PayAmt?: number; DownPayment?: number; DateInterestStart?: string | null; CompletedAmt?: number; Note?: string; PlanCategory?: number; SheetDefNum?: number; Charges: Array<Schemas["PayPlanStaticCharge"]>; Adjustments?: Array<Schemas["PayPlanAdjustment"]>; IsNewSchedule?: boolean; IsClosed?: boolean; Close?: boolean; Answers?: Record<string, "Yes" | "No"> };
  PayPlanTemplate: { PayPlanTemplateNum?: number; PayPlanTemplateName?: string; ClinicNum?: number | null; APR?: number; InterestDelay?: number; PayAmt?: number; NumberOfPayments?: number; ChargeFrequency?: Schemas["PayPlanFrequency"]; DownPayment?: number; DynamicPayPlanTPOption?: Schemas["DynamicPayPlanTPOptions"]; Note?: string; IsHidden?: boolean; SheetDefNum?: number | null };
  PayPlanTemplateCreate: { PayPlanTemplateName: string; ClinicNum?: number | null; APR?: number; InterestDelay?: number; PayAmt?: number; NumberOfPayments?: number; ChargeFrequency?: Schemas["PayPlanFrequency"]; DownPayment?: number; DynamicPayPlanTPOption?: Schemas["DynamicPayPlanTPOptions"]; Note?: string; IsHidden?: boolean; SheetDefNum?: number | null };
  PayPlanTemplateList: { Items: Array<Schemas["PayPlanTemplate"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PayPlanTemplateUpdate: { PayPlanTemplateName?: string; ClinicNum?: number | null; APR?: number; InterestDelay?: number; PayAmt?: number; NumberOfPayments?: number; ChargeFrequency?: Schemas["PayPlanFrequency"]; DownPayment?: number; DynamicPayPlanTPOption?: Schemas["DynamicPayPlanTPOptions"]; Note?: string; IsHidden?: boolean; SheetDefNum?: number | null };
  PayPlanWhole: { PayPlan: Schemas["PayPlan"]; Charges: Array<Schemas["PayPlanCharge"]>; Links: Array<Schemas["PayPlanLink"]>; AmountPaid: number; IsUnfinished: boolean };
  PayPlansClosed: { NextAfterPayPlanNum: number | null; PayPlanNums: Array<number>; Skipped: Array<{ PayPlanNum: number; Reason: "Busy" | "Unfinished" }> };
  PayPlansOffset: { Offset: Array<(Schemas["PayPlanItem"]) & ({ PayPlanChargeNum: number; Principal: number })>; NotOffset: Array<(Schemas["PayPlanItem"]) & ({ Reason: "NotOvercharged" | "NotOnPlan" | "Busy" | "Unfinished" })> };
  PaySplit: { SplitNum?: number; SplitAmt?: number; PatNum?: number | null; ProcDate?: string | null; PayNum?: number | null; IsDiscount?: boolean; DiscountType?: number; ProvNum?: number | null; PayPlanNum?: number | null; DatePay?: string | null; ProcNum?: number | null; DateEntry?: string | null; UnearnedType?: number | null; ClinicNum?: number | null; SecUserNumEntry?: number | null; SecDateTEdit?: string | null; FSplitNum?: number; AdjNum?: number | null; PayPlanChargeNum?: number | null; PayPlanDebitType?: Schemas["PayPlanDebitTypes"] };
  PayTerminal: { PayTerminalNum?: number; Name?: string; ClinicNum?: number | null; TerminalID?: string; CCIntegration?: string };
  PayTerminalCreate: { Name?: string; ClinicNum?: number | null; TerminalID: string; CCIntegration?: string };
  PayTerminalList: { Items: Array<Schemas["PayTerminal"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PayTerminalUpdate: { Name?: string; ClinicNum?: number | null; TerminalID?: string; CCIntegration?: string };
  Payment: { PayNum?: number; PayType?: number | null; PayDate?: string | null; PayAmt?: number; CheckNum?: string; BankBranch?: string; PayNote?: string; IsSplit?: boolean; PatNum?: number | null; ClinicNum?: number | null; DateEntry?: string | null; DepositNum?: number | null; Receipt?: string; IsRecurringCC?: boolean; SecUserNumEntry?: number | null; SecDateTEdit?: string | null; PaymentSource?: Schemas["CreditCardSource"]; ProcessStatus?: Schemas["ProcessStat"]; RecurringChargeDate?: string | null; ExternalId?: string; PaymentStatus?: Schemas["PaymentStatus"]; IsCcCompleted?: boolean; MerchantFee?: number };
  PaymentDraft: { PayNum?: number | null; PatNum: number; PayDate: string; PayType?: number | null; ClinicNum?: number | null; Splits: Array<Schemas["PaymentDraftSplit"]>; DepositAccountNum?: number | null; IsRecurringCharge?: boolean; RecurringChargeDate?: string | null; CreditCardNum?: number | null; IsFromCollections?: boolean; PlanOverpayment?: "Principal" | "Prepayment"; PayNote?: string };
  PaymentDraftSplit: { SplitNum?: number | null; PatNum: number; SplitAmt: number; ProvNum?: number | null; ClinicNum?: number | null; ProcNum?: number | null; AdjNum?: number | null; PayPlanNum?: number | null; PayPlanChargeNum?: number | null; PayPlanDebitType?: Schemas["PayPlanDebitTypes"]; UnearnedType?: number | null; IsEditAnyway?: boolean };
  PaymentEditWindow: { PatNum: number; Payment: Schemas["Payment"] | null; WholeETag: string | null; Splits: Array<Schemas["PaySplit"]>; CardTransactions: Array<Schemas["CardTransaction"]>; OnlineTransaction: Schemas["PaymentOnlineTransaction"] | null; NumbersToVoid?: Array<string>; RecurringChargeNum: number | null; Deposit: { DepositNum: number; DateDeposit: string | null; Amount: number } | null; Accounting: { TransactionNum: number; AccountNum: number | null; DateDisplayed: string | null; Amount: number; IsReconciled: boolean; IsPast48Hours: boolean } | null; Patients: Array<Schemas["AccountPerson"]>; HasSuperFamily: boolean; PayPlans: Array<Schemas["AccountPayPlan"]>; CreditCards: Array<Schemas["SavedCard"]>; AccountCharges: Schemas["AccountCharges"]; Covers: Schemas["Covers"] };
  PaymentList: { Items: Array<Schemas["Payment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"]; Covers?: Schemas["Covers"] };
  PaymentOnlineTransaction: { Processor: "XWeb" | "PayConnect" | "CareCredit"; Number: number; TransType: string; Amount: number; DateTimeEntry: string | null; ReferenceNumber?: string; IsFromPortal: boolean; ClinicNum: number | null };
  PaymentSave: (Schemas["PaymentDraft"]) & ({ PayAmt: number; CheckNum?: string; BankBranch?: string; PayNote?: string; MerchantFee?: number; IsProcessed?: boolean; PaymentSource?: Schemas["CreditCardSource"]; ExternalId?: string; IsCcCompleted?: boolean; Receipt?: string; ProcessStatus?: Schemas["ProcessStat"]; CardTransactionNum?: number; Answers?: Record<string, "Yes" | "No"> });
  PaymentSaved: (Schemas["PaymentWhole"]) & ({ TransferPayNums?: Array<number>; Guarantors?: Array<number>; AccountingTransactionSkipped?: boolean; LedgerSaveNum: number });
  PaymentSchedule: "Monthly" | "MonthlyDayOfWeek" | "Weekly" | "BiWeekly" | "Quarterly";
  PaymentStatus: "None" | "PaySimpleAchPosted" | "PaySimpleAchSettled" | "PaySimpleAchFailed";
  PaymentWhole: { Payment: Schemas["Payment"]; Splits: Array<Schemas["PaySplit"]>; CardTransactionNums?: Array<number>; TransactionNum?: number | null };
  PayorType: { PayorTypeNum?: number; PatNum?: number | null; DateStart?: string | null; SopCode?: string; Note?: string };
  PayorTypeCreate: { PatNum: number | null; DateStart: string | null; SopCode: string; Note?: string };
  PayorTypeList: { Items: Array<Schemas["PayorType"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PayorTypeUpdate: { DateStart?: string | null; SopCode?: string; Note?: string };
  PdmpReport: { State: "Report" | "NoReport" | "Disallowed" | "Refused"; Url: string | null; QueryID: string | null; Scores: Array<{ ScoreType: string; ScoreValue: string }>; Message: string | null; Details: Array<string>; Source: string | null; RxNum: number | null; CertificateNotAfter: string | null };
  PdmpSetupTested: { Items: Array<{ StateAbbr: string | null; Check: "Url" | "Credentials" | "Facility" | "Certificate" | "Reachable"; Level: "Ok" | "Warning" | "Error"; Message: string }> };
  PerioChart: { PatNum: number; Exams: Array<(Schemas["PerioExamWhole"]) & ({ ETag: string })>; MissingTeeth: Array<string>; ImplantTeeth: Array<number>; CrownTeeth: Array<number>; Covers: Schemas["Covers"] };
  PerioExam: { PerioExamNum?: number; PatNum?: number | null; ExamDate?: string | null; ProvNum?: number | null; DateTMeasureEdit?: string | null; Note?: string };
  PerioExamCreate: { PatNum: number | null; ExamDate?: string | null; ProvNum?: number | null; Note?: string };
  PerioExamNew: (Schemas["PerioExamCreate"]) & ({ Kind?: "New" | "Default" | "Copy"; CopyFrom?: number | null; SkippedTeeth?: Array<number> | null; Measures?: Array<Schemas["PerioReading"]> });
  PerioExamUpdate: { ExamDate?: string | null; ProvNum?: number | null; Note?: string };
  PerioExamWhole: (Schemas["PerioExam"]) & ({ Measures: Array<Schemas["PerioReading"]>; SkippedTeeth: Array<number> });
  PerioReading: { SequenceType: Schemas["PerioReadingKind"]; IntTooth: number; ToothValue?: number; MBvalue?: number; Bvalue?: number; DBvalue?: number; MLvalue?: number; Lvalue?: number; DLvalue?: number };
  PerioReadingKind: "Mobility" | "Furcation" | "GingMargin" | "MGJ" | "Probing" | "BleedSupPlaqCalc";
  PharmClinic: { PharmClinicNum?: number; PharmacyNum?: number | null; ClinicNum?: number | null };
  PharmClinicList: { Items: Array<Schemas["PharmClinic"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PharmClinicSave: { PharmClinicNum?: number | null; ClinicNum?: number | null };
  Pharmacy: { PharmacyNum?: number; PharmID?: string; StoreName?: string; Phone?: string; Fax?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Note?: string; DateTStamp?: string | null };
  PharmacySave: { PharmacyNum?: number | null; StoreName?: string; Phone?: string; Fax?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Note?: string; Clinics: Array<Schemas["PharmClinicSave"]> };
  PharmacyWhole: (Schemas["Pharmacy"]) & ({ Clinics?: Array<Schemas["PharmClinic"]> });
  PhoneCallAnswer: { Result: "Placed" | "Refused" | "Unknown" };
  PhoneNumbersReformatted: { Patients: number; EmergencyContacts: number; Carriers: number };
  PlaceOfService: "Office" | "PatientsHome" | "InpatHospital" | "OutpatHospital" | "SkilledNursFac" | "CustodialCareFacility" | "OtherLocation" | "MobileUnit" | "School" | "MilitaryTreatFac" | "FederalHealthCenter" | "PublicHealthClinic" | "RuralHealthClinic" | "EmergencyRoomHospital" | "AmbulatorySurgicalCenter" | "TelehealthOutsideHome" | "TelehealthInHome" | "OutreachSiteOrStreet";
  PlatformOD: "Undefined" | "Win32S" | "Win32Windows" | "Win32NT" | "WinCE" | "Unix" | "MacOSX";
  Popup: { PopupNum?: number; PatNum?: number | null; Description?: string; IsDisabled?: boolean; PopupLevel?: Schemas["EnumPopupLevel"]; UserNum?: number | null; DateTimeEntry?: string | null; IsArchived?: boolean; PopupNumArchive?: number | null; DateTimeDisabled?: string | null };
  PopupCreate: { PatNum: number | null; Description: string; PopupLevel?: Schemas["EnumPopupLevel"]; DateTimeDisabled?: string | null };
  PopupList: { Items: Array<Schemas["Popup"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PopupUpdate: { Description?: string; PopupLevel?: Schemas["EnumPopupLevel"]; DateTimeDisabled?: string | null; IsArchived?: boolean };
  PortalPayment: { Processor: "XWeb" | "PayConnect"; Number: number; PatNum: number; PatientName: Schemas["PatientNames"]; DateTime: string | null; Type: "Payment" | "Return" | "Void"; IsPartial: boolean; IsDeclined: boolean; Amount: number; CardNumberMasked: string | null; CardExpiration: string | null; ClinicNum: number | null; TransactionID: string; PayNum: number | null; PaymentExists: boolean; PayDate: string | null; PayAmt: number | null; CanVoid: boolean };
  PortalPaymentList: { Items: Array<Schemas["PortalPayment"]>; Count: number; Offset: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  PostalAddress: { Address: string; Address2: string; City: string; State: string; Zip: string };
  PostalAddressCheck: { Result: "Found" | "NotFound" | "NotReadable" | "NotEnough"; Address: Schemas["PostalAddress"] | null; Confirmation: "Confirmed" | "UnitMissing" | "UnitNotConfirmed" | "NotConfirmed" | "Unknown" | null; Message: string | null };
  PostalAddressCheckTested: { IsAccepted: boolean; Reason: string | null };
  PostcardAccountTested: { Environment: "Sandbox" | "Production"; MoneyOnAccount: number | null };
  PostcardAddressCheck: { CheckID: string; State: "Running" | "Done" | "Failed"; Addresses: number; Checked: number; ValidAddresses: number; InvalidAddresses: number; InvalidPatNums: Array<number>; Code: string | null };
  PostcardDesignEditor: { DesignID: number; Url: string };
  PostcardDesigns: { Items: Array<{ DesignID: number; Name: string | null; SizeLabel: string | null; MailClasses: Array<"FirstClass" | "Standard">; ProofFront: string | null; IsUpload: boolean; UnfilledFields: Array<string> }> };
  PostcardEstimate: { EstimateID: string; ExpiresAt: string; Recipients: Schemas["PostcardRecipients"]; EstimatedTotal: number; LineItems: Array<{ Name: string; Quantity: number | null; Price: number | null; LineTotal: number | null }>; Environment: "Sandbox" | "Production" };
  PostcardOrder: { PostcardOrderNum: number; State: "Sending" | "Placed" | "Refused" | "InDoubt"; Reference: string; StartedAt: string; UserNum: number; ClinicNum: number; DesignID: number; MailClass: "FirstClass" | "Standard"; MailDate: string; Recipients: number; EstimatedTotal: number; Environment: "Sandbox" | "Production"; OrderID: number | null; BatchID: number | null; Message: string | null };
  PostcardRecipients: { Recipients: number; OutsideUS: number; IncompleteAddress: number; SharedCard: number; Check?: Schemas["PostcardAddressCheck"] };
  PostcardRecipientsRequest: { ClinicNum: number; PatNums: Array<number>; IsOneCardPerHousehold?: boolean };
  PostcardVendorOrder: { OrderID: number; OrderDate: string | null; Status: string | null; DesignID: number | null; BatchID: number | null; Reference: string | null; IsCancelable: boolean };
  PostcardVendorOrders: { Items: Array<Schemas["PostcardVendorOrder"]> };
  PostcardsState: { IsConfigured: boolean; Environment: "Sandbox" | "Production"; IsAgreementOnFile: boolean; ReturnAddress: string | null; DefaultMailClass: "FirstClass" | "Standard"; OpenOrders: Array<Schemas["PostcardOrder"]> };
  PracticeFile: { Name: string; Size: number; ModifiedAt: string | null };
  PracticeFileList: { Items: Array<Schemas["PracticeFile"]> };
  PracticeFolder: "SheetImages" | "ClaimForms" | "EmailImages" | "Wiki" | "LetterTemplates" | "Forms";
  Pref: { PrefNum?: number; PrefName?: string; ValueString?: string; Comments?: string };
  PrefList: { Items: Array<Schemas["Pref"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  PreferencesSaved: { Changed: Array<{ PrefName: string; ValueString: string | null }>; ProgramSettingsChanged: Array<string>; StoredValueReplaced?: boolean };
  Problem: { type: string; title: string; status: number; detail?: string; instance?: string; code: string; errors?: Array<Schemas["FieldError"]>; count?: number; UsedBy?: Array<{ Kind: string; Count: number }>; Reason?: string; CompanyName?: string; Appointments?: Array<{ AptNum: number; AptDateTime: string }>; Accounts?: Array<{ PatNum: number; SentAt: string; IsUnsettled: boolean }>; Permissions?: Array<string>; DateLimit?: string; PregnancyExams?: { Count: number; Dates: Array<string> }; MayBeWithPayer?: Array<{ DeliveryNum: number; ClaimNum: number | null; ClaimIdentifier: string; LookedForUntil: string | null }>; LegacySendNum?: number; Clients?: Array<string>; BatchNum?: number; OperatoryNums?: Array<number>; EhrLabNum?: number; AccountState?: string; AdjNums?: Array<number>; Analysis?: Schemas["ImageAnalysis"]; AptNums?: Array<number>; ClaimNum?: number; ClaimProcNum?: number; CodeNum?: number; DocNum?: number; Entry?: number | null; FeeNums?: Array<number>; Field?: string; GroupNames?: Array<string>; ImportStatus?: string; InFlight?: { ClaimsQueued: number; DeliveriesOpen: number; ImportsRunning: boolean; LegacySendsOpen?: number }; InstallmentPlanNum?: number; JournalEntryNum?: number; Kinds?: Array<{ Kind: string; Count: number }>; LedgerSaveNum?: number; NotBefore?: string; PatNumClone?: number; PatNums?: Array<number>; payments?: { PayNums: Array<number>; ClaimPaymentNums: Array<number> }; PayPlanChargeNums?: Array<number>; PayPlanLinkNums?: Array<number>; ProcNoteNum?: number; ProcNum?: number; ProcNums?: Array<number>; provNums?: Array<number>; Reasons?: Array<string>; Resource?: string; RunNum?: number; State?: string; stopped?: { LedgerSaveNum?: number; StepsDone?: Array<string>; StepsMissing?: Array<string>; Finished?: Array<string>; Failed?: string | null; CarrierNum?: number | null; EmployerNum?: number | null; FeeSchedNum?: number | null; PlanNum?: number | null; IsNewPlan?: boolean; BenefitsAdded?: number; DeletedPlanNum?: number | null; InsSubNum?: number | null; PatPlanNum?: number | null }; Until?: string; question?: { code: string; text: string; choices: Array<{ value: string; label: string }>; claimNums?: Array<number>; deliveryNums?: Array<number> }; references?: Array<{ kind: Schemas["RecordKind"]; num: number; text: string; name?: string; withheld?: boolean; short?: string; subject?: string; patNum?: number; isGone?: boolean }> };
  ProblemStatus: "Active" | "Resolved" | "Inactive";
  ProcApptColor: { ProcApptColorNum?: number; CodeRange?: string; ShowPreviousDate?: boolean; ColorText?: number };
  ProcApptColorCreate: { CodeRange: string; ShowPreviousDate?: boolean; ColorText?: number };
  ProcApptColorUpdate: { CodeRange?: string; ShowPreviousDate?: boolean; ColorText?: number };
  ProcButton: { ProcButtonNum?: number; Description?: string; ItemOrder?: number; Category?: number | null; ButtonImage?: string; IsMultiVisit?: boolean };
  ProcButtonQuick: { ProcButtonQuickNum?: number; Description?: string; CodeValue?: string; Surf?: string; YPos?: number; ItemOrder?: number; IsLabel?: boolean };
  ProcButtonQuickCreate: { Description?: string; CodeValue?: string; Surf?: string; YPos?: number; ItemOrder?: number; IsLabel?: boolean };
  ProcButtonQuickList: { Items: Array<Schemas["ProcButtonQuick"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ProcButtonQuickUpdate: { Description?: string; CodeValue?: string; Surf?: string; YPos?: number; ItemOrder?: number; IsLabel?: boolean };
  ProcButtonSave: { ProcButtonNum?: number | null; Description?: string; ItemOrder?: number; Category?: number | null; ButtonImage?: string; IsMultiVisit?: boolean; Codes: Array<{ CodeNum: number; Visit?: number | null }>; AutoCodeNums: Array<number> };
  ProcButtonWhole: (Schemas["ProcButton"]) & ({ Codes?: Array<{ CodeNum?: number; Visit?: number | null }>; AutoCodeNums?: Array<number> });
  ProcCodeNote: { ProcCodeNoteNum?: number; CodeNum?: number | null; ProvNum?: number | null; Note?: string; ProcTime?: string; ProcStatus?: Schemas["ProcStat"] | null };
  ProcCodeNoteCreate: { CodeNum: number | null; ProvNum: number | null; Note?: string; ProcTime?: string; ProcStatus: Schemas["ProcStat"] };
  ProcCodeNoteUpdate: { CodeNum?: number | null; ProvNum?: number | null; Note?: string; ProcTime?: string; ProcStatus?: Schemas["ProcStat"] };
  ProcMultiVisit: { ProcMultiVisitNum?: number; GroupProcMultiVisitNum?: number | null; ProcNum?: number | null; ProcStatus?: Schemas["ProcStat"]; IsInProcess?: boolean; SecDateTEntry?: string | null; SecDateTEdit?: string | null; PatNum?: number | null };
  ProcMultiVisitGroup: { Items: Array<Schemas["ProcMultiVisit"]> };
  ProcMultiVisitProcs: { ProcNums: Array<number> };
  ProcNote: { ProcNoteNum?: number; PatNum?: number | null; ProcNum?: number | null; EntryDateTime?: string | null; UserNum?: number | null; Note?: string; SigIsTopaz?: boolean; Signature?: string; UserNum2?: number | null; Signature2?: string; SigIsTopaz2?: boolean };
  ProcNoteDeviceSignature: { Signature: string; SigIsTopaz?: boolean };
  ProcNoteMergeChoice: "KeepMine" | "KeepTheirs" | "SaveMerged";
  ProcNoteSaved: { Saved: boolean; ProcNote?: Schemas["ProcNote"] | null };
  ProcNoteSignature: { Strokes: Array<Array<Array<number>>>; BoxWidth?: number; BoxHeight?: number };
  ProcNotesSigned: { Signed: Array<Schemas["ProcNote"]>; Skipped: Array<{ ProcNum: number; Reason: "NotFound" | "NotAllowed" | "AlreadySigned" | "Empty" | "PromptsLeft" | "SameSigner" | "Changed" | "InvalidSignature"; Detail: string }> };
  ProcStat: "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "TPi";
  ProcStatOfRow: "None" | "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "TPi";
  ProcTP: { ProcTPNum?: number; TreatPlanNum?: number | null; PatNum?: number | null; ProcNumOrig?: number | null; ItemOrder?: number; Priority?: number | null; ToothNumTP?: string; Surf?: string; ProcCode?: string; Descript?: string; FeeAmt?: number; PriInsAmt?: number; SecInsAmt?: number; PatAmt?: number; Discount?: number; Prognosis?: string; Dx?: string; ProcAbbr?: string; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; FeeAllowed?: number; TaxAmt?: number; ProvNum?: number | null; DateTP?: string | null; ClinicNum?: number | null; CatPercUCR?: number };
  ProcTPUpdate: { Priority?: number | null; ToothNumTP?: string; Surf?: string; ProcCode?: string; Descript?: string; FeeAmt?: number; PriInsAmt?: number; SecInsAmt?: number; PatAmt?: number; Discount?: number; Prognosis?: string; Dx?: string; ProcAbbr?: string; FeeAllowed?: number };
  ProcUnitQtyType: "MultProcs" | "MinutesAnesth" | "ServiceUnits" | "Days";
  ProcUrgency: "Normal" | "Emergency";
  Procedure: { ProcNum?: number; PatNum?: number | null; AptNum?: number | null; ProcDate?: string | null; ProcFee?: number; Surf?: string; ToothNum?: string; ToothRange?: string; Priority?: number | null; ProcStatus?: Schemas["ProcStat"] | null; ProvNum?: number | null; Dx?: number | null; PlannedAptNum?: number | null; PlaceService?: Schemas["PlaceOfService"]; Prosthesis?: string; DateOriginalProsth?: string | null; ClaimNote?: string; DateEntryC?: string | null; ClinicNum?: number | null; MedicalCode?: string; DiagnosticCode?: string; IsPrincDiag?: boolean; ProcNumLab?: number | null; BillingTypeOne?: number | null; BillingTypeTwo?: number | null; CodeNum?: number | null; CodeMod1?: string; CodeMod2?: string; CodeMod3?: string; CodeMod4?: string; RevCode?: string; UnitQty?: number; BaseUnits?: number; StartTime?: number; StopTime?: number; DateTP?: string | null; SiteNum?: number | null; HideGraphics?: boolean; CanadianTypeCodes?: string; ProcTime?: string; ProcTimeEnd?: string; DateTStamp?: string | null; Prognosis?: number | null; DrugUnit?: Schemas["EnumProcDrugUnit"]; DrugQty?: number; UnitQtyType?: Schemas["ProcUnitQtyType"]; StatementNum?: number | null; IsLocked?: boolean; BillingNote?: string; RepeatChargeNum?: number | null; DiagnosticCode2?: string; DiagnosticCode3?: string; DiagnosticCode4?: string; Discount?: number; SnomedBodySite?: string; ProvOrderOverride?: number | null; IsDateProsthEst?: boolean; IcdVersion?: number; IsCpoe?: boolean; SecUserNumEntry?: number | null; SecDateEntry?: string | null; DateComplete?: string | null; OrderingReferralNum?: number | null; TaxAmt?: number; Urgency?: Schemas["ProcUrgency"]; DiscountPlanAmt?: number; NoBillIns?: boolean; HasPaySplits?: boolean; HasReceivedClaimProc?: boolean; IsLingualClassV?: boolean | null };
  ProcedureAmounts: { PatNum: number; Items: Array<Schemas["ProcedureAmountsItem"]>; Totals: Schemas["ProcedureAmountsTotals"] };
  ProcedureAmountsItem: { ProcNum: number; ProcStatus: Schemas["ProcStat"] | null; CodeNum: number; ProcCode: string; Descript: string; AbbrDesc?: string; LaymanTerm?: string | null; ToothNum?: string | null; Surf?: string | null; IsLingualClassV?: boolean; ToothRange?: string | null; Priority?: number | null; ProcDate?: string | null; DateTP?: string | null; AptNum?: number | null; ProvNum?: number | null; ClinicNum?: number | null; Fee: number; Discount: number; InsEst: number; InsPaid: number; WriteOff: number; PatPortion: number; LimitsMet?: Array<Schemas["InsuranceLimitMet"]> };
  ProcedureAmountsTotals: { Fee: number; Discount: number; InsEst: number; InsPaid: number; WriteOff: number; PatPortion: number };
  ProcedureAnswers: Record<string, "Yes" | "No">;
  ProcedureAttachments: { ProcNum: number; PatNum?: number; ProvNum: number; ProcCode?: string; State: "NotNeeded" | "Needed" | "Draft" | "Completed"; Requirements: Array<{ Ordinal: number; PayerNum?: number | null; Required: Array<string>; Recommended?: Array<string> }>; Missing: Array<string>; DocNums: Array<number>; SuggestedDocNums: Array<number>; Narrative?: string | null; CompletedByUserNum?: number | null; DateTimeCompleted?: string | null; DateTimeReopened?: string | null; ClaimNums?: Array<number> };
  ProcedureCode: { CodeNum?: number; ProcCode?: string; Descript?: string; AbbrDesc?: string; ProcTime?: string; ProcCat?: number; TreatArea?: Schemas["TreatmentArea"]; NoBillIns?: boolean; IsProsth?: boolean; DefaultNote?: string; IsHygiene?: boolean; GTypeNum?: number; AlternateCode1?: string; MedicalCode?: string; IsTaxed?: boolean; PaintType?: Schemas["ToothPaintingType"]; GraphicColor?: number; LaymanTerm?: string; IsCanadianLab?: boolean; PreExisting?: boolean; BaseUnits?: number; SubstitutionCode?: string; SubstOnlyIf?: Schemas["SubstitutionCondition"]; DateTStamp?: string | null; IsMultiVisit?: boolean; DrugNDC?: string; RevenueCodeDefault?: string; ProvNumDefault?: number | null; CanadaTimeUnits?: number; IsRadiology?: boolean; DefaultClaimNote?: string; DefaultTPNote?: string; BypassGlobalLock?: Schemas["BypassLockStatus"]; TaxCode?: string; PaintText?: string; AreaAlsoToothRange?: boolean; DiagnosticCodes?: string };
  ProcedureCodeCreate: { ProcCode: string; Descript: string; AbbrDesc: string; ProcTime?: string; ProcCat: number; TreatArea?: Schemas["TreatmentArea"]; NoBillIns?: boolean; IsProsth?: boolean; DefaultNote?: string; IsHygiene?: boolean; GTypeNum?: number; AlternateCode1?: string; MedicalCode?: string; IsTaxed?: boolean; PaintType?: Schemas["ToothPaintingType"]; GraphicColor?: number; LaymanTerm?: string; IsCanadianLab?: boolean; PreExisting?: boolean; BaseUnits?: number; SubstitutionCode?: string; SubstOnlyIf?: Schemas["SubstitutionCondition"]; IsMultiVisit?: boolean; DrugNDC?: string; RevenueCodeDefault?: string; ProvNumDefault?: number | null; CanadaTimeUnits?: number; IsRadiology?: boolean; DefaultClaimNote?: string; DefaultTPNote?: string; BypassGlobalLock?: Schemas["BypassLockStatus"]; TaxCode?: string; PaintText?: string; AreaAlsoToothRange?: boolean; DiagnosticCodes?: string };
  ProcedureCodeImport: { Source: Schemas["ProcedureCodeImportSource"]; OtherCodeSystem?: Schemas["ProcedureCodeImportSystem"]; Updates?: Array<Schemas["ProcedureCodeImportField"]>; Adds?: Array<Schemas["ProcedureCodeImportAdd"]>; Changes?: Array<Schemas["ProcedureCodeImportChange"]>; CountSkipped?: number; CountNotFound?: number; CountRefused?: number; IsRunEntered?: boolean };
  ProcedureCodeImportAdd: { CategoryName?: string; Code: Schemas["ProcedureCode"] };
  ProcedureCodeImportChange: { CodeNum: number; Descript?: string; AbbrDesc?: string; TreatArea?: Schemas["TreatmentArea"]; PaintType?: Schemas["ToothPaintingType"]; MoveToObsolete?: boolean };
  ProcedureCodeImportField: "Descriptions" | "Abbreviations" | "TreatArea" | "PaintType";
  ProcedureCodeImportResult: { CountAdded: number; CountUpdated: number; CountDescriptionsUpdated: number; CountAbbrsFilled: number; CountMovedToObsolete: number; CountSkipped: number; CategoriesCreated: Array<string> };
  ProcedureCodeImportSource: "Cdt" | "Cda" | "Other" | "Xml" | "NCodes";
  ProcedureCodeImportSystem: "Cdha" | "DacEnglish" | "DacFrench" | "Ramq" | "Cda";
  ProcedureCodeUpdate: { Descript?: string; AbbrDesc?: string; ProcTime?: string; ProcCat?: number; TreatArea?: Schemas["TreatmentArea"]; NoBillIns?: boolean; IsProsth?: boolean; DefaultNote?: string; IsHygiene?: boolean; GTypeNum?: number; AlternateCode1?: string; MedicalCode?: string; IsTaxed?: boolean; PaintType?: Schemas["ToothPaintingType"]; GraphicColor?: number; LaymanTerm?: string; IsCanadianLab?: boolean; PreExisting?: boolean; BaseUnits?: number; SubstitutionCode?: string; SubstOnlyIf?: Schemas["SubstitutionCondition"]; IsMultiVisit?: boolean; DrugNDC?: string; RevenueCodeDefault?: string; ProvNumDefault?: number | null; CanadaTimeUnits?: number; IsRadiology?: boolean; DefaultClaimNote?: string; DefaultTPNote?: string; BypassGlobalLock?: Schemas["BypassLockStatus"]; TaxCode?: string; PaintText?: string; AreaAlsoToothRange?: boolean; DiagnosticCodes?: string };
  ProcedureCodeWhole: { ProcedureCode: (Schemas["ProcedureCode"]) & ({ ETag: string }); Fees: Array<Schemas["Fee"]>; Notes: Array<Schemas["ProcCodeNote"]> };
  ProcedureETags: Record<string, string>;
  ProcedureEditData: { ProcNum: number; PatNum: number; Procedure: (Schemas["Procedure"]) & ({ ETag: string }); Note: Schemas["ChartModuleProcNote"] | null; AptDateTime?: string | null; IsAptGone?: boolean; MultiVisit: Schemas["ProcedureMultiVisit"] | null; InvalidPatPlans: Array<Schemas["PatPlanInvalid"]>; SubstitutionLinks: Array<Schemas["SubstitutionLink"]>; LabProcedures: Array<{ ProcNum: number; CodeNum: number; ProcFee: number; ProcStatus: Schemas["ProcStatOfRow"] }>; PrimaryTeeth: Array<string>; BodySite: string | null; Materials: { Count: number; ImplantLots: Array<string> }; Covers: Schemas["Covers"]; PatPlans: Array<Schemas["PatPlan"]>; InsSubs: Array<Schemas["InsSub"]>; InsPlans: Array<Schemas["InsPlan"]>; Benefits: Array<Schemas["Benefit"]>; ClaimProcs: Array<Schemas["ClaimProc"]>; Claims: Array<Schemas["Claim"]>; PaySplits: Array<Schemas["PaySplit"]>; Payments: Array<Schemas["Payment"]>; Adjustments: Array<Schemas["Adjustment"]>; RefAttaches: Array<Schemas["RefAttach"]>; OrthoProcLink: Schemas["OrthoProcLink"] | null };
  ProcedureEntry: (Schemas["ProcedureUpdate"]) & ({ ProcCode?: string; Note?: string; AutoCode?: "Yes" | "No"; RepeatChargeNum?: number; ExternalId?: { Root: string; Extension: string } });
  ProcedureEntryEdited: { ProvNumOpened?: number; Signature?: Schemas["ProcNoteSignature"]; DeviceSignature?: Schemas["ProcNoteDeviceSignature"]; ExpectedKeyText?: string; IsLocked?: boolean; NoBillIns?: boolean; LabFees?: Array<number>; IsQuickAdd?: boolean; SignerUserNum?: number | null; Answers?: Schemas["ProcedureAnswers"] };
  ProcedureGroupNote: { ProcNum: number; PatNum: number; ProvNum?: number | null; ClinicNum?: number | null; ProcDate?: string | null; ProcNums: Array<number>; Note: string; ProcNoteNum?: number | null; IsSigned: boolean; IsSigned2?: boolean; IsLocked?: boolean; UserNum?: number | null; UserNum2?: number | null; EntryDateTime?: string | null };
  ProcedureGroupNoteNew: { PatNum: number; ProcNums?: Array<number>; ProcNumsJoined?: Array<number>; ProcNumsAtOpen?: Array<number>; Note?: string; ProcDate?: string; ProvNum?: number; ClinicNum?: number; IsLocked?: boolean; Signature?: Schemas["ProcNoteSignature"]; Signature2?: Schemas["ProcNoteSignature"] };
  ProcedureGroupNoteSave: { Note?: string; ProcNums?: Array<number>; ProcDate?: string; ProvNum?: number; ClinicNum?: number; IsLocked?: boolean; Signature?: Schemas["ProcNoteSignature"]; Signature2?: Schemas["ProcNoteSignature"]; ProcNoteNumSeen?: number; ETags?: Schemas["ProcedureETags"]; MergeChoice?: Schemas["ProcNoteMergeChoice"]; ProcNoteNumMerged?: number; NoteMerged?: string; ConfirmSignaturesCleared?: boolean };
  ProcedureGroupNoteWindow: (Schemas["ProcedureGroupNote"]) & ({ ETag: string; ProcStatus: Schemas["ProcStatOfRow"]; DateEntryC: string | null; AptNum: number | null; ProcGroupItemNums: Array<number>; Procedures: Array<{ ProcNum: number; ETag: string; ProcDate: string | null; CodeNum: number; ProcStatus: Schemas["ProcStatOfRow"]; ToothNum: string; ToothRange: string; Surf: string; IsLingualClassV: boolean; ProvNum: number | null; ProcFee: number; UnitQty: number; BaseUnits: number; IsLocked: boolean; MultiVisit: Schemas["ProcedureMultiVisit"] | null }>; Signed: Schemas["ProcedureNoteSigned"] | null; Signed2: Schemas["ProcedureNoteSigned"] | null; Covers: Schemas["Covers"] });
  ProcedureInsuranceHistoryDate: { ProcNum: number; ProcStatus: "C" | "EO"; CodeNum: number; ProcCode: string; Surf: string; ProcDate: string | null; DateEntryC: string | null; IsInsHist: boolean; ClaimProcs: Array<{ ClaimProcNum: number; Status: "InsHist" | "Received" }>; MayChange: boolean; MayRemove: boolean };
  ProcedureInsuranceHistoryEdit: { PatNum: number; InsSubNum: number; PlanNum: number; CarrierName: string; GroupName: string; GroupNum: string; Subscriber: Schemas["PatientNames"] | null; Rows: Array<Schemas["ProcedureInsuranceHistoryRow"]>; Covers: Schemas["Covers"] };
  ProcedureInsuranceHistoryRow: { CodeGroupNum: number; Quadrant: "" | "UL" | "UR" | "LL" | "LR"; Description: string; HistProcCode: string; HasValidHistProcCode: boolean; Dates: Array<Schemas["ProcedureInsuranceHistoryDate"]> };
  ProcedureList: { Items: Array<Schemas["Procedure"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"]; Covers?: Schemas["Covers"] };
  ProcedureMultiVisit: { GroupProcMultiVisitNum: number; IsInProcess: boolean };
  ProcedureNoteSigned: { Signature: string; SigIsTopaz: boolean; IsValid: boolean | null };
  ProcedureReferred: (Schemas["RefAttach"]) & ({ ETag: string; LName: string; FName: string; MiddleI: string; Preferred: string; CodeNum: number; ReferralLName: string; ReferralFName: string; ReferralMName: string });
  ProcedureUpdate: { PatNum?: number | null; AptNum?: number | null; ProcDate?: string | null; ProcFee?: number; Surf?: string; ToothNum?: string; ToothRange?: string; Priority?: number | null; ProcStatus?: Schemas["ProcStat"]; ProvNum?: number | null; Dx?: number | null; PlannedAptNum?: number | null; PlaceService?: Schemas["PlaceOfService"]; Prosthesis?: string; DateOriginalProsth?: string | null; ClaimNote?: string; ClinicNum?: number | null; MedicalCode?: string; DiagnosticCode?: string; IsPrincDiag?: boolean; ProcNumLab?: number | null; BillingTypeOne?: number | null; BillingTypeTwo?: number | null; CodeNum?: number | null; CodeMod1?: string; CodeMod2?: string; CodeMod3?: string; CodeMod4?: string; RevCode?: string; UnitQty?: number; BaseUnits?: number; StartTime?: number; StopTime?: number; DateTP?: string | null; SiteNum?: number | null; HideGraphics?: boolean; CanadianTypeCodes?: string; ProcTime?: string; ProcTimeEnd?: string; Prognosis?: number | null; DrugUnit?: Schemas["EnumProcDrugUnit"]; DrugQty?: number; UnitQtyType?: Schemas["ProcUnitQtyType"]; BillingNote?: string; DiagnosticCode2?: string; DiagnosticCode3?: string; DiagnosticCode4?: string; Discount?: number; SnomedBodySite?: string; ProvOrderOverride?: number | null; IsDateProsthEst?: boolean; IcdVersion?: number; IsCpoe?: boolean; OrderingReferralNum?: number | null; Urgency?: Schemas["ProcUrgency"]; NoBillIns?: boolean; IsLingualClassV?: boolean | null };
  ProceduresApproved: { ProcNums: Array<number> };
  ProceduresDeleted: { Deleted: Array<number>; Skipped: Array<{ ProcNum: number; Reason: "Completed" | "OrthoCase" | "NotAllowed" | "Preauth" | "Payments" | "Refused"; Detail: string }>; AptNumsDeleted: Array<number> };
  ProceduresLocked: { Locked: number };
  ProceduresMaintenanceCheckName: "DatesNoZeros" | "GroupNoteWithInvalidAptNum" | "GroupNoteWithInvalidProcStatus" | "ProcedurecodeCategoryNotSet" | "ProcedurecodeFixDuplicateProcedureCodes" | "ProcedurecodeInvalidPaintType" | "ProcedurecodeInvalidProvNum" | "ProcedurelogAttachedToApptWithProcStatusDeleted" | "ProcedurelogAttachedToWrongApptDate" | "ProcedurelogAttachedToWrongAppts" | "ProcedurelogBaseUnitsZero" | "ProcedurelogCodeNumInvalid" | "ProcedurelogFixInvalidToothranges" | "ProcedurelogLabAttachedToDeletedProc" | "ProcedurelogToothNums" | "ProcedurelogUnitQtyZero" | "ProcedurelogWithInvalidAptNum" | "ProcedurelogWithInvalidClinicNum" | "ProcedurelogWithInvalidProvNum" | "SpecialCharactersInNotes" | "TablesWithClinicNumNegative" | "ProcedurecodeCodeHasSeparator" | "ProcedurelogDeletedWithAttachedIncome" | "ProcedurelogNotCompletedAttachedToReceivedClaimprocOrPaySplitOrAdj" | "ProcedurelogProvNumMissing";
  ProceduresMaintenanceCheckResult: { Check: Schemas["ProceduresMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  ProceduresReferred: { Items: Array<Schemas["ProcedureReferred"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  ProceduresWritten: { Items: Array<Schemas["Procedure"]>; Warnings: Array<string> };
  ProcessStat: "OfficeProcessed" | "OnlineProcessed" | "OnlinePending";
  Program: { ProgramNum?: number; ProgName?: string; ProgDesc?: string; Enabled?: boolean; Path?: string; CommandLine?: string; Note?: string; PluginDllName?: string; ButtonImage?: string; FileTemplate?: string; FilePath?: string };
  ProgramClientCertificate: { ClinicNum: number; Source: "Imported" | "Computer" | "None"; Subject: string | null; Issuer: string | null; NotBefore: string | null; NotAfter: string | null; Thumbprint: string | null; Problem: "not_set" | "on_computer" | "unreadable" | "no_private_key" | "not_yet_valid" | "expired" | "not_for_client_sign_in" | null };
  ProgramLinkPreferences: { AccountingSoftware?: "QuickBooksOnline"; CareCreditBatchProcessDateTime?: string; CareCreditBatchPullbackDateTime?: string; TransworldServiceTimeDue?: string; TransworldServiceSendFrequency?: string; TransworldPaidInFullBillingType?: number; HL7FolderOut?: string; HL7FolderIn?: string };
  ProgramLinksEnsured: { Changed: Array<string> };
  ProgramLinksMaintenanceCheckName: "ProgramPropertiesDuplicateLocalPath" | "ProgramPropertiesDuplicatesForHQ" | "ProgramPropertiesMissingForClinic" | "AutoCodeItemsWithNoAutoCode" | "AutoCodesDeleteWithNoItems" | "ProcButtonItemsDeleteWithInvalidAutoCode" | "AutomationTriggersWithNoSheetDefs" | "ComputerPrefDuplicates" | "QuickPasteNoteWithInvalidCatNum" | "MessageButtonDuplicateButtonIndex";
  ProgramLinksMaintenanceCheckResult: { Check: Schemas["ProgramLinksMaintenanceCheckName"]; Mode: "Check" | "Fix"; NumberFound: number; Log: string };
  ProgramSetting: { PropertyDesc: string; ClinicNum: number; Value: string | null; IsSet: boolean; IsSameAsPractice?: boolean | null; IsMasked: boolean; IsHighSecurity: boolean };
  ProgramSettingSave: { PropertyDesc: string; ClinicNum?: number; Value: string; IsHighSecurity?: boolean };
  ProgramSettingsChanged: { Changed: Array<string>; StoredValueReplaced?: boolean };
  ProgramWhole: (Schemas["Program"]) & ({ ButtonText?: string; ToolBars?: Array<Schemas["EnumToolBar"]>; PathOverrides?: Array<{ ComputerName?: string; Path?: string }>; Properties?: Array<Schemas["ProgramSetting"]>; ClientCertificates?: Array<Schemas["ProgramClientCertificate"]> });
  PronounPreferred: "None" | "HeHim" | "SheHer" | "TheyThem";
  Provider: { ProvNum?: number; Abbr?: string; ItemOrder?: number; LName?: string; FName?: string; MI?: string; Suffix?: string; FeeSched?: number | null; Specialty?: number | null; SSN?: string; IsSecondary?: boolean; ProvColor?: number; IsHidden?: boolean; UsingTIN?: boolean; SigOnFile?: boolean; MedicaidID?: string; OutlineColor?: number; SchoolClassNum?: number | null; NationalProvID?: string; CanadianOfficeNum?: string; DateTStamp?: string | null; AnesthProvType?: number | null; TaxonomyCodeOverride?: string; IsCDAnet?: boolean; IsNotPerson?: boolean; EmailAddressNum?: number | null; IsInstructor?: boolean; EhrMuStage?: number; ProvNumBillingOverride?: number | null; CustomID?: string; ProvStatus?: Schemas["ProviderStatus"]; IsHiddenReport?: boolean; IsErxEnabled?: Schemas["ErxEnabledStatus"]; SchedNote?: string; Birthdate?: string | null; WebSchedDescript?: string; WebSchedImageLocation?: string; HourlyProdGoalAmt?: number; DateTerm?: string | null; PreferredName?: string; ClaimFormNum?: number | null };
  ProviderClinic: { ProviderClinicNum?: number; ProvNum?: number | null; ClinicNum?: number | null; DEANum?: string; StateLicense?: string; StateRxID?: string; StateWhereLicensed?: string };
  ProviderClinicList: { Items: Array<Schemas["ProviderClinic"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ProviderClinicNumbers: { StateLicense?: string; DEANum?: string; StateRxID?: string; StateWhereLicensed?: string; CareCreditMerchantId?: string; ClinicNum: number };
  ProviderErx: { ProviderErxNum?: number; NationalProviderID?: string; IsEnabled?: Schemas["ErxStatus"]; IsIdentifyProofed?: boolean; IsEpcs?: boolean; ErxType?: Schemas["ErxOption"] };
  ProviderIdentItem: { ProviderIdentNum?: number | null; PayorID: string; SuppIDType: Schemas["ProviderSupplementalID"]; IDNumber: string };
  ProviderNumbers: { StateLicense: string; DEANum: string; StateRxID: string; StateWhereLicensed: string; CareCreditMerchantId: string };
  ProviderOpenClaim: { ClaimNum: number; PatNum: number; LName: string; FName: string; DateService: string; ClaimStatus: string; ClaimFee: number; ClinicNum: number | null; CarrierName: string };
  ProviderOpenClaims: { Items: Array<Schemas["ProviderOpenClaim"]>; Count: number; CountElsewhere: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  ProviderSaveRequest: { ProvNum?: number | null; Provider?: Schemas["ProviderUpdate"]; Defaults?: Schemas["ProviderNumbers"]; ProviderClinics?: Array<Schemas["ProviderClinicNumbers"]>; IsAllClinics?: boolean; IsNoClinic?: boolean; ClinicNums?: Array<number>; Idents?: Array<Schemas["ProviderIdentItem"]>; User?: { UserName?: string; PasswordHash?: Schemas["UserodPasswordHash"]; IsStrong?: boolean; IsPasswordResetRequired?: boolean }; InsertBeforeProvNum?: number | null; Confirm?: Array<"default_billing_provider" | "clinic_billing_provider" | "abbr_in_use" | "future_schedule"> };
  ProviderSaved: { ProvNum: number; KeptClinicNums: Array<number> };
  ProviderStatus: "Active" | "Deleted";
  ProviderSupplementalID: "BlueCross" | "BlueShield" | "SiteNumber" | "CommercialNumber";
  ProviderUpdate: { Abbr?: string; ItemOrder?: number; LName?: string; FName?: string; MI?: string; Suffix?: string; FeeSched?: number | null; Specialty?: number | null; SSN?: string; IsSecondary?: boolean; ProvColor?: number; IsHidden?: boolean; UsingTIN?: boolean; SigOnFile?: boolean; MedicaidID?: string; OutlineColor?: number; SchoolClassNum?: number | null; NationalProvID?: string; CanadianOfficeNum?: string; AnesthProvType?: number | null; TaxonomyCodeOverride?: string; IsCDAnet?: boolean; IsNotPerson?: boolean; EmailAddressNum?: number | null; IsInstructor?: boolean; EhrMuStage?: number; ProvNumBillingOverride?: number | null; CustomID?: string; IsHiddenReport?: boolean; IsErxEnabled?: Schemas["ErxEnabledStatus"]; SchedNote?: string; Birthdate?: string | null; WebSchedDescript?: string; WebSchedImageLocation?: string; HourlyProdGoalAmt?: number; DateTerm?: string | null; PreferredName?: string; ClaimFormNum?: number | null };
  ProviderUsersCreated: { Items: Array<{ ProvNum: number; UserNum: number; UserName: string }> };
  ProviderWhole: { Provider: Schemas["Provider"]; Defaults: Schemas["ProviderNumbers"]; ProviderClinics: Array<Schemas["ProviderClinicNumbers"]>; IsAllClinics: boolean; IsNoClinic: boolean; ClinicNums: Array<number>; Idents: Array<Schemas["ProviderIdentItem"]>; User: null | { UserNum: number; UserName: string } };
  Question: { QuestionNum?: number; PatNum?: number | null; ItemOrder?: number; Description?: string; Answer?: string; FormPatNum?: number | null };
  QuestionUpdate: { Answer?: string };
  QuickBooksOnlineConnection: { State: "NotConnected" | "Connected" | "NeedsReconnect"; CompanyName: string | null; Environment: "Production" | "Sandbox"; ExpiresAt: string | null };
  QuickBooksOnlineDisconnected: { IsRevoked: boolean };
  QuickBooksOnlineItem: { ID: string; Name: string; IsStorable: boolean };
  QuickBooksOnlineLists: { DepositAccounts: Array<Schemas["QuickBooksOnlineItem"]>; IncomeAccounts: Array<Schemas["QuickBooksOnlineItem"]>; Classes: Array<Schemas["QuickBooksOnlineItem"]> };
  QuickBooksOnlineSignIn: { AuthorizeUrl: string; State: string; RedirectUri: string; RelayPort: number | null; ExpiresAt: string };
  QuickBooksOnlineSignInResult: { State: string; Code?: string | null; RealmID?: string | null; Error?: string | null; Confirm?: Array<"different_company"> };
  QuickPasteCat: { QuickPasteCatNum?: number; Description?: string; ItemOrder?: number; DefaultForTypes?: string };
  QuickPasteNote: { QuickPasteNoteNum?: number; QuickPasteCatNum?: number | null; ItemOrder?: number; Note?: string; Abbreviation?: string };
  QuickPasteWholeList: { Items: Array<(Schemas["QuickPasteCat"]) & ({ Notes: Array<Schemas["QuickPasteNote"]> })> };
  QuickPasteWholeListUpdate: { Items: Array<{ QuickPasteCatNum?: number | null; Description: string; DefaultForTypes: string; Notes: Array<{ QuickPasteNoteNum?: number | null; Note: string; Abbreviation: string }> }> };
  RadiologyOrder: { ProcNum: number; ETag: string; PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; CodeNum: number; AptNum: number; AptDateTime: string };
  RadiologyOrders: { ProvNum: number | null; Items: Array<Schemas["RadiologyOrder"]>; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  Reactivation: { ReactivationNum?: number; PatNum?: number | null; ReactivationStatus?: number | null; ReactivationNote?: string; DoNotContact?: boolean };
  ReactivationCreate: { PatNum: number | null; ReactivationStatus?: number | null; ReactivationNote?: string; DoNotContact?: boolean };
  ReactivationList: { Items: Array<Schemas["Reactivation"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ReactivationListRow: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; Birthdate?: string | null; AgeYears: number | null; PatStatus: Schemas["PatientStatus"]; Guarantor: number; GuarantorLName?: string; GuarantorFName?: string; GuarantorPreferred: string; GuarantorEmail?: string; DateLastSeen: string | null; PriProv?: number | null; ClinicNum?: number | null; SiteNum?: number | null; BillingType?: number | null; NumContacts: number; DateTimeLastContact: string | null; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Email?: string; PreferRecallMethod?: Schemas["ContactMethod"]; TxtMsgOk?: Schemas["YN"]; Language?: string; ReactivationNum: number | null; ReactivationStatus?: number | null; ReactivationNote?: string; DoNotContact?: boolean; ETag: string | null; PatientAddress?: Schemas["RecallListAddress"]; GuarantorAddress?: Schemas["RecallListAddress"] };
  ReactivationListRowList: { Items: Array<Schemas["ReactivationListRow"]>; Next: Schemas["NextLink"]; Count: number; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  ReactivationUpdate: { ReactivationStatus?: number | null; ReactivationNote?: string; DoNotContact?: boolean };
  Recall: { RecallNum?: number; PatNum?: number | null; DateDueCalc?: string | null; DateDue?: string | null; DatePrevious?: string | null; RecallInterval?: Schemas["Interval"]; RecallStatus?: number | null; Note?: string; IsDisabled?: boolean; DateTStamp?: string | null; RecallTypeNum?: number | null; DisableUntilBalance?: number; DisableUntilDate?: string | null; DateScheduled?: string | null; Priority?: Schemas["RecallPriority"]; TimePatternOverride?: string };
  RecallCreate: { PatNum: number | null; DateDue?: string | null; RecallInterval?: Schemas["Interval"]; RecallStatus?: number | null; Note?: string; IsDisabled?: boolean; RecallTypeNum: number | null; DisableUntilBalance?: number; DisableUntilDate?: string | null; Priority?: Schemas["RecallPriority"]; TimePatternOverride?: string };
  RecallList: { Items: Array<Schemas["Recall"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RecallListAddress: { Address: string; Address2: string; City: string; State: string; Zip: string; ClinicNum: number | null; Language: string };
  RecallListRow: { RecallNum: number; PatNum: number; Guarantor?: number; LName?: string; FName?: string; Preferred?: string; MiddleI?: string; Language?: string; Birthdate?: string | null; AgeYears?: number | null; BillingType?: number | null; GuarantorLName?: string; GuarantorFName?: string; GuarantorEmail?: string; FamilyDateDue?: string | null; CarrierNames?: Array<string>; RecallTypeNum: number; RecallInterval?: Schemas["Interval"]; DateDue: string | null; DatePrevious?: string | null; RecallStatus?: number | null; Note?: string; Priority?: Schemas["RecallPriority"]; NumReminders?: number; DateLastReminder?: string | null; HmPhone?: string; WkPhone?: string; WirelessPhone?: string; Email?: string; PreferRecallMethod?: Schemas["ContactMethod"]; TxtMsgOk?: Schemas["YN"]; ClinicNum?: number | null; DateScheduled?: string | null; ETag: string; PatientAddress?: Schemas["RecallListAddress"]; GuarantorAddress?: Schemas["RecallListAddress"] };
  RecallListRowList: { Items: Array<Schemas["RecallListRow"]>; Next: Schemas["NextLink"]; Count: number; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  RecallPriority: "Normal" | "ASAP";
  RecallReminder: { CommlogNum?: number; WebSchedRecallNum?: number; DateTimeSent: string; PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; Birthdate?: string | null; AgeYears: number | null; Way: "Commlog" | "OnlineByHand" | "OnlineByItself"; Mode_?: Schemas["CommItemMode"]; CommSource: Schemas["CommItemSource"]; ClinicNum: number | null; RecallNum?: number | null; RecallTypeNum?: number | null; DateDue?: string | null; RecallStatus?: number | null };
  RecallReminderList: { Items: Array<Schemas["RecallReminder"]>; Next: Schemas["NextLink"]; Count: number; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  RecallStatusResult: { Set: Array<number>; Unchanged: Array<number>; NotSet: Array<{ RecallNum: number; Reason: string }> };
  RecallSynchProgress: { JobNum?: number | null; RunNum?: number | null; State: "None" | "Queued" | "Running" | "Succeeded" | "PartlySucceeded" | "Failed" | "Cancelled"; DateTimeStart?: string | null; DateTimeEnd?: string | null; PatientsTotal: number; PatientsDone: number; RecallsAdded: number; RecallsChanged: number; PatientsFailed: number };
  RecallTrigger: { RecallTriggerNum?: number; RecallTypeNum?: number | null; CodeNum?: number | null };
  RecallTriggerList: { Items: Array<Schemas["RecallTrigger"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RecallType: { RecallTypeNum?: number; Description?: string; DefaultInterval?: Schemas["Interval"]; TimePattern?: string; Procedures?: string; AppendToSpecial?: boolean };
  RecallTypeCreate: { Description: string; DefaultInterval?: Schemas["Interval"]; TimePattern?: string; Procedures?: string; AppendToSpecial?: boolean };
  RecallTypeList: { Items: Array<Schemas["RecallType"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RecallTypeUpdate: { Description?: string; DefaultInterval?: Schemas["Interval"]; TimePattern?: string; Procedures?: string; AppendToSpecial?: boolean };
  RecallUpdate: { PatNum?: number | null; DateDue?: string | null; RecallInterval?: Schemas["Interval"]; RecallStatus?: number | null; Note?: string; IsDisabled?: boolean; RecallTypeNum?: number | null; DisableUntilBalance?: number; DisableUntilDate?: string | null; Priority?: Schemas["RecallPriority"]; TimePatternOverride?: string };
  ReceivableAccount: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; ClinicNum: number | null; PriProv: number | null; BillingType: number | null; Bal_0_30: number; Bal_31_60: number; Bal_61_90: number; BalOver90: number; BalTotal: number; InsEst: number; PayPlanDue: number; DateLastPay: string | null; DateLastProc: string | null; DateBalBegan: string | null; HasInsPending: boolean; HasUnreceivedClaim: boolean; HasUnsentProcs: boolean; HasAddress: boolean; IsAdult: boolean; LastTransType: string | null; LastTransDateTime: string | null; LastStatusType: string | null; LastStatusDateTime: string | null; DateTimeSuspended: string | null; ServiceType: string | null };
  ReceivableAccounts: { Next: Schemas["NextLink"]; Count: number; ServerDateTime: Schemas["ServerDateTime"]; Items: Array<Schemas["ReceivableAccount"]> };
  Reconcile: { ReconcileNum?: number; AccountNum?: number | null; StartingBal?: number; EndingBal?: number; DateReconcile?: string | null; IsLocked?: boolean };
  ReconcileEditWindow: { Reconcile: Schemas["Reconcile"] | null; WholeETag: string | null; Account: Schemas["Account"]; Items: Array<Schemas["JournalEntry"]>; Count: number; Next: Schemas["NextLink"] };
  ReconcileSave: { ReconcileNum?: number; AccountNum?: number; DateReconcile?: string; StartingBal?: number; EndingBal?: number; IsLocked?: boolean; Unlock?: boolean; JournalEntryNums?: Array<number> };
  ReconcileWhole: { Reconcile: Schemas["Reconcile"]; JournalEntryNums: Array<number> };
  ReconcilesShown: { Items: Array<Schemas["Reconcile"]>; Count: number; Offset: number; Next: Schemas["NextLink"] };
  RecordKind: "Claim" | "Patient" | "Procedure" | "Appointment" | "Task" | "TaskList" | "Delivery" | "Mailing" | "Era" | "Payment" | "InsPlan" | "Carrier" | "Provider" | "User" | "Clearinghouse" | "ClearinghouseTransaction" | "ClearinghouseReport" | "ClearinghouseBatch" | "EligibilityInquiry" | "WorkflowJob" | "WorkflowRun" | "PayPlan" | "Deposit" | "EForm" | "Document" | "Statement" | "StatementMailing" | "Adjustment" | "Clinic" | "RecallType" | "SchedulingRule" | "CardTransaction" | "Supply" | "Mount" | "InsPayment" | "Sheet";
  RecordReference: { Kind: Schemas["RecordKind"]; Num: number; Text: string; Name?: string; Withheld?: boolean; Short?: string; Subject?: string; PatNum?: number; IsGone?: boolean };
  RecordUseKind: "Patients" | "Allergies" | "Subscribers" | "ReferredTo" | "ReferredFrom" | "Custom" | "PlansFeeSched" | "PlansCopay" | "PlansAllowed" | "PlansManual" | "Plans" | "Recalls" | "Entries" | "FutureAppointments";
  RecordUses: { Uses: Array<{ Use: Schemas["RecordUseKind"]; Count: number; CountElsewhere?: number; Items: Array<(Schemas["PatientNames"]) & ({ Times: number; CarrierName?: string })>; HasMore: boolean }>; FieldNames?: Array<{ FieldName: string; Count: number }> };
  RecordsForSheet: { PatNum: number; Procedures?: Array<{ ProcNum: number; ProcDate: string | null; ProcStatus: Schemas["ProcStatOfRow"]; IsInProcess: boolean; CodeNum: number; ProcCode: string; Description: string; ToothNum: string; Surf: string; IsLingualClassV: boolean; ProcFee: number }>; Appointments?: Array<{ AptNum: number; AptStatus: Schemas["ApptStatus"]; AptDateTime: string | null; NextAptNum: number | null; ProvNum: number | null; ClinicNum: number | null; Minutes: number; ProcDescript: string; Note: string; ItemOrderPlanned?: number; IsPlannedDone?: boolean }>; Covers: Schemas["Covers"] };
  RecurringChargeInDoubt: { RecurringChargeNum: number; CreditCardNum: number; PatNum: number; ClinicNum: number; DetailsUnreadable?: boolean; Source?: Schemas["CardTransactionSource"] | null; Reference: string; ChargeAmt: number; DateTimeCharge: string; UserNum?: number | null };
  RefAttach: { RefAttachNum?: number; ReferralNum?: number | null; PatNum?: number | null; ItemOrder?: number; RefDate?: string | null; RefType?: Schemas["ReferralType"]; RefToStatus?: Schemas["ReferralToStatus"]; Note?: string; IsTransitionOfCare?: boolean; ProcNum?: number | null; DateProcComplete?: string | null; ProvNum?: number | null; DateTStamp?: string | null };
  RefAttachCreate: { ReferralNum: number | null; PatNum: number | null; RefDate?: string | null; RefType: Schemas["ReferralType"]; RefToStatus?: Schemas["ReferralToStatus"]; Note?: string; IsTransitionOfCare?: boolean; ProcNum?: number | null; DateProcComplete?: string | null; ProvNum?: number | null };
  RefAttachUpdate: { ReferralNum?: number | null; RefDate?: string | null; RefType?: Schemas["ReferralType"]; RefToStatus?: Schemas["ReferralToStatus"]; Note?: string; IsTransitionOfCare?: boolean; ProcNum?: number | null; DateProcComplete?: string | null; ProvNum?: number | null };
  ReferenceList: { Name: string; Version: string; Rows?: Array<Record<string, unknown>> };
  ReferenceListName: "AccountingAutoPays" | "Accounts" | "AlertCategories" | "AlertCategoryLinks" | "AppointmentRules" | "AppointmentTypes" | "ApptFieldDefs" | "ApptViewItems" | "ApptViews" | "AutoCodeConds" | "AutoCodeItems" | "AutoCodes" | "AutoNoteControls" | "AutoNotes" | "AutomationConditions" | "Automations" | "CanadianNetworks" | "Carriers" | "ChartViews" | "ClaimFormItems" | "ClaimForms" | "Clearinghouses" | "ClinicPrefs" | "Clinics" | "CodeGroups" | "Computers" | "Counties" | "CovCats" | "CovSpans" | "Defs" | "DictCustoms" | "DiseaseDefs" | "DisplayFields" | "DisplayReports" | "DrugManufacturers" | "DrugUnits" | "EFormDefs" | "EFormFieldDefs" | "EFormImportRules" | "Ebills" | "ElectIDs" | "EmailAddresses" | "EmailAutographs" | "EmailTemplates" | "Employees" | "Employers" | "FeeScheds" | "FieldDefLinks" | "ForkSettings" | "GroupPermissions" | "HL7DefFields" | "HL7DefMessages" | "HL7DefSegments" | "HL7Defs" | "ICD9s" | "ImagingDevices" | "InsFilingCodeSubtypes" | "InsFilingCodes" | "LanguageForeigns" | "LanguagePats" | "Lans" | "LetterMergeFields" | "LetterMerges" | "Letters" | "Medications" | "MountDefs" | "MountItemDefGuides" | "MountItemDefs" | "Operatories" | "OrthoChartTabLinks" | "OrthoChartTabs" | "OrthoHardwareSpecs" | "OrthoRxs" | "PatFieldDefs" | "PatFieldPickItems" | "PayPeriods" | "Pharmacies" | "Prefs" | "PrefsOfJobs" | "Printers" | "ProcApptColors" | "ProcButtonItems" | "ProcButtons" | "ProcCodeNotes" | "ProcMultiVisits" | "ProcedureCodes" | "ProgramProperties" | "Programs" | "ProviderClinicLinks" | "ProviderErxs" | "ProviderIdents" | "Providers" | "QuickPasteCats" | "QuickPasteNotes" | "RecallTriggers" | "RecallTypes" | "Referrals" | "ReplicationServers" | "RequiredFieldConditions" | "RequiredFields" | "SchoolClasses" | "SchoolCourses" | "SheetDefs" | "SheetFieldDefs" | "SigButDefs" | "SigElementDefs" | "Sites" | "Sops" | "StateAbbrs" | "TimeCardRules" | "ToolButItems" | "UpdateHistories" | "UserClinics" | "UserGroupAttaches" | "UserGroups" | "UserOdPrefs" | "Userods" | "VaccineDefs" | "WikiListHeaderWidths" | "WikiPages" | "ZipCodes";
  ReferenceLists: { Items: Array<Schemas["ReferenceList"]>; ServerDateTime: Schemas["ServerDateTime"] };
  ReferenceRecordNameRequest: { Records: Array<{ Kind: Schemas["RecordKind"]; Num: number }> };
  ReferenceRecordNames: { References: Array<Schemas["RecordReference"]> };
  Referral: { ReferralNum?: number; LName?: string; FName?: string; MName?: string; SSN?: string; UsingTIN?: boolean; Specialty?: number | null; ST?: string; Telephone?: string; Address?: string; Address2?: string; City?: string; Zip?: string; Note?: string; Phone2?: string; IsHidden?: boolean; NotPerson?: boolean; Title?: string; EMail?: string; PatNum?: number | null; NationalProvID?: string; Slip?: number | null; IsDoctor?: boolean; IsTrustedDirect?: boolean; DateTStamp?: string | null; IsPreferred?: boolean; BusinessName?: string; DisplayNote?: string };
  ReferralChange: (Schemas["ReferralUpdate"]) & ({ ClinicNums?: Array<number> });
  ReferralClinicLink: { ReferralClinicLinkNum?: number; ReferralNum?: number | null; ClinicNum?: number | null };
  ReferralClinicLinkList: { Items: Array<Schemas["ReferralClinicLink"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ReferralCreate: { LName: string; FName?: string; MName?: string; SSN?: string; UsingTIN?: boolean; Specialty?: number | null; ST?: string; Telephone?: string; Address?: string; Address2?: string; City?: string; Zip?: string; Note?: string; Phone2?: string; IsHidden?: boolean; NotPerson?: boolean; Title?: string; EMail?: string; PatNum?: number | null; NationalProvID?: string; Slip?: number | null; IsDoctor?: boolean; IsTrustedDirect?: boolean; IsPreferred?: boolean; BusinessName?: string; DisplayNote?: string };
  ReferralNew: (Schemas["ReferralCreate"]) & ({ ClinicNums?: Array<number>; CommlogNums?: Array<number>; SSNFromPatient?: boolean; DuplicateOk?: boolean });
  ReferralToStatus: "None" | "Declined" | "Scheduled" | "Consulted" | "InTreatment" | "Complete";
  ReferralType: "RefTo" | "RefFrom" | "RefCustom";
  ReferralUpdate: { LName?: string; FName?: string; MName?: string; SSN?: string; UsingTIN?: boolean; Specialty?: number | null; ST?: string; Telephone?: string; Address?: string; Address2?: string; City?: string; Zip?: string; Note?: string; Phone2?: string; IsHidden?: boolean; NotPerson?: boolean; Title?: string; EMail?: string; PatNum?: number | null; NationalProvID?: string; Slip?: number | null; IsDoctor?: boolean; IsTrustedDirect?: boolean; IsPreferred?: boolean; BusinessName?: string; DisplayNote?: string };
  ReferralWhole: { Covers: Schemas["Covers"]; Referral: (Schemas["Referral"]) & ({ ETag: string }); ClinicNums: Array<number>; Commlogs: Array<Schemas["Commlog"]> };
  Relat: "Self" | "Spouse" | "Child" | "Employee" | "HandicapDep" | "SignifOther" | "InjuredPlaintiff" | "LifePartner" | "Dependent";
  ReminderRule: { ReminderRuleNum?: number; ReminderCriterion?: Schemas["EhrCriterion"]; CriterionFK?: number; CriterionValue?: string; Message?: string };
  ReminderRuleCreate: { ReminderCriterion: Schemas["EhrCriterion"]; CriterionFK?: number; CriterionValue?: string; Message?: string };
  ReminderRuleList: { Items: Array<Schemas["ReminderRule"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ReminderRuleUpdate: { ReminderCriterion?: Schemas["EhrCriterion"]; CriterionFK?: number; CriterionValue?: string; Message?: string };
  RepeatCharge: { RepeatChargeNum?: number; PatNum?: number | null; ProcCode?: string; ChargeAmt?: number; DateStart?: string | null; DateStop?: string | null; Note?: string; CopyNoteToProc?: boolean; CreatesClaim?: boolean; IsEnabled?: boolean; UsePrepay?: boolean; Npi?: string; ErxAccountId?: string; ProviderName?: string; ChargeAmtAlt?: number; UnearnedTypes?: string; Frequency?: Schemas["EnumRepeatChargeFrequency"] };
  RepeatChargeAdded: { ProcNum: number; PayNum: number | null; LedgerSaveNum: number };
  RepeatChargeAmountsChanged: { Changed: Array<{ RepeatChargeNum: number; PatNum: number; IsEnabled: boolean; PatientName?: Schemas["PatientNames"] | null }>; LedgerSaveNum: number };
  RepeatChargeSave: { RepeatChargeNum?: number; PatNum: number; ProcCode?: string; ChargeAmt?: number; DateStart?: string; DateStop?: string | null; Frequency?: "Monthly" | "Quarterly" | "Annually"; Note?: string; CopyNoteToProc?: boolean; CreatesClaim?: boolean; IsEnabled?: boolean; UsePrepay?: boolean; UnearnedTypes?: Array<number>; BillingCycleDay?: number; Npi?: string; ErxAccountId?: string; ProviderName?: string; ChargeAmtAlt?: number; Answers?: Record<string, "Yes" | "No"> };
  ReportColumn: { Key: string; Kind: Schemas["ReportColumnKind"]; IsList: boolean; IsSum: boolean; IsMasked: boolean };
  ReportColumnKind: "Text" | "Date" | "DateTime" | "Time" | "Money" | "Number" | "Count" | "Percent" | "YesNo" | "Age" | "Patient" | "Provider" | "Clinic" | "Definition" | "Code" | "Carrier" | "User" | "Claim" | "Procedure" | "Appointment" | "PayPlan" | "ClaimPayment" | "Payment" | "Account" | "DiscountPlan" | "Employer" | "FeeSchedule" | "InsPlan" | "InsSub" | "Recall" | "RefAttach" | "Referral" | "Site" | "Transaction";
  ReportConditionField: { Field: string; Kind: "Text" | "Number" | "Date" | "YesNo" | "Choice" | "Definition" | "Provider" | "FeeSchedule"; Values: Array<string> | null; Category: string | null; TakesDates: boolean; ValueKinds: Array<string> | null; Description: string | null };
  ReportDefinition: { Report: string; Description: string; Permissions: Array<string>; Entries: Array<Schemas["ReportEntry"]>; IsLogged: boolean; AllProviders: string | null; Fields: Array<Schemas["ReportField"]>; Options: Array<Schemas["ReportOption"]>; Tables: Array<Schemas["ReportTableDefinition"]>; Totals: Array<Schemas["ReportTotalDefinition"]>; Notes: Array<{ Code: string; Description: string }>; Cut: "Family" | "Day" | "None" };
  ReportDefinitionList: { Items: Array<Schemas["ReportDefinition"]>; ServerDateTime: Schemas["ServerDateTime"] };
  ReportEntry: { InternalName: string; Only: string | null };
  ReportField: { Name: "DateFrom" | "DateTo" | "AsOf" | "ClinicNums" | "ProvNums" | "PatNums" | "Text"; Default: string | null; Description: string };
  ReportGroup: { Value: Schemas["ReportValue"]; Count: number; Sums: Schemas["ReportSums"] };
  ReportOption: { Name: string; Kind: "YesNo" | "Choice" | "Choices" | "Number" | "Numbers" | "Text" | "Definition" | "Definitions" | "Users" | "Conditions"; Values: Array<string> | null; Category: string | null; Conditions: Array<Schemas["ReportConditionField"]> | null; Default: unknown; DefaultPreference: string | null; MayBeEmpty: boolean; Description: string };
  ReportRows: { Table: string; Rows: Array<Array<Schemas["ReportValue"]>>; RowsNext: number | null };
  ReportRun: { RunId: string; Report: string; State: Schemas["ReportRunState"]; Ahead: number | null; Done: number | null; Total: number | null; DateTimeAsOf: string | null; Error: Schemas["ReportRunError"] | null; Used: Schemas["ReportUsed"]; Tables: Array<Schemas["ReportTable"]>; Totals: Array<Schemas["ReportTotal"]>; Notes: Array<string> };
  ReportRunError: { Code: string; RowCount: number | null };
  ReportRunRequest: { DateFrom?: string; DateTo?: string; AsOf?: string; ClinicNums?: Array<number>; ProvNums?: Array<number>; PatNums?: Array<number>; Text?: string; Options?: Record<string, unknown>; Wait?: number };
  ReportRunState: "Queued" | "Running" | "Succeeded" | "Failed" | "Cancelled";
  ReportSums: Record<string, number>;
  ReportTable: { Key: string; Columns: Array<Schemas["ReportColumn"]>; Rows: Array<Array<Schemas["ReportValue"]>>; RowsNext: number | null; Count: number; Sums: Schemas["ReportSums"]; GroupBy: string | null; Groups: Array<Schemas["ReportGroup"]> };
  ReportTableDefinition: { Key: string; When: string | null; Description: string; Columns: Array<{ Key: string; Kind: Schemas["ReportColumnKind"]; IsList: boolean; IsSum: boolean; When: string | null; Description: string }>; GroupBy: string | null; Order: Array<string> };
  ReportTotal: { Key: string; Kind: Schemas["ReportColumnKind"]; Value: number };
  ReportTotalDefinition: { Key: string; Kind: Schemas["ReportColumnKind"]; When: string | null; Description: string; Of: Array<string>; Less: Array<string> };
  ReportUsed: { DateFrom: string | null; DateTo: string | null; AsOf: string | null; ClinicNums: Array<number> | null; IsAllClinics: boolean; ProvNums: Array<number> | null; IsAllProviders: boolean; PatNums: Array<number> | null; Text: string | null; Options: Record<string, unknown>; IsCopy: boolean };
  ReportValue: unknown;
  ReqNeeded: { ReqNeededNum?: number; Descript?: string; SchoolCourseNum?: number | null; SchoolClassNum?: number | null };
  ReqNeededCreate: { Descript: string; SchoolCourseNum: number | null; SchoolClassNum: number | null };
  ReqNeededListItem: { ReqNeededNum?: number | null; Descript: string; SchoolCourseNum: number | null; SchoolClassNum: number | null };
  ReqNeededUpdate: { Descript?: string; SchoolCourseNum?: number | null; SchoolClassNum?: number | null };
  ReqNeededWholeList: { Items: Array<Schemas["ReqNeeded"]> };
  ReqNeededWholeListUpdate: { Items: Array<Schemas["ReqNeededListItem"]> };
  ReqStudent: { ReqStudentNum?: number; ReqNeededNum?: number | null; Descript?: string; SchoolCourseNum?: number | null; ProvNum?: number | null; AptNum?: number | null; PatNum?: number | null; InstructorNum?: number | null; DateCompleted?: string | null; ProcNum?: number | null };
  ReqStudentList: { Items: Array<Schemas["ReqStudent"]> };
  ReqStudentPage: { Items: Array<Schemas["ReqStudent"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ReqStudentUpdate: { AptNum?: number | null; PatNum?: number | null; InstructorNum?: number | null; DateCompleted?: string | null; ProcNum?: number | null };
  RequiredField: { RequiredFieldNum?: number; FieldType?: Schemas["RequiredFieldType"]; FieldName?: Schemas["RequiredFieldName"] };
  RequiredFieldCondition: { RequiredFieldConditionNum?: number; RequiredFieldNum?: number | null; ConditionType?: Schemas["RequiredFieldName"]; Operator?: Schemas["ConditionOperator"]; ConditionValue?: string; ConditionRelationship?: Schemas["LogicalOperator"] };
  RequiredFieldName: "Address" | "Address2" | "AddressPhoneNotes" | "AdmitDate" | "AskArriveEarly" | "BatchNumber" | "BillingType" | "Birthdate" | "Carrier" | "ChartNumber" | "CheckDate" | "CheckNumber" | "City" | "Clinic" | "CollegeName" | "County" | "CreditType" | "DateFirstVisit" | "DateTimeDeceased" | "DepositAccountNumber" | "DepositDate" | "DischargeDate" | "EligibilityExceptCode" | "EmailAddress" | "EmergencyName" | "EmergencyPhone" | "Employer" | "Ethnicity" | "FeeSchedule" | "FirstName" | "Gender" | "GenderIdentity" | "GradeLevel" | "GroupName" | "GroupNum" | "HomePhone" | "InsPayEditClinic" | "InsurancePhone" | "InsuranceSubscriber" | "InsuranceSubscriberID" | "Language" | "LastName" | "PaymentAmount" | "PaymentType" | "Position" | "MedicaidID" | "MedicaidState" | "MiddleInitial" | "MothersMaidenFirstName" | "MothersMaidenLastName" | "PatientStatus" | "PreferConfirmMethod" | "PreferContactMethod" | "PreferRecallMethod" | "PreferredName" | "PrimaryProvider" | "Race" | "ReferredFrom" | "ResponsibleParty" | "Salutation" | "SecondaryProvider" | "SexualOrientation" | "Site" | "SocialSecurityNumber" | "State" | "StudentStatus" | "TextOK" | "Title" | "TreatmentUrgency" | "TrophyFolder" | "Ward" | "WirelessPhone" | "WorkPhone" | "Zip";
  RequiredFieldType: "PatientInfo" | "InsPayEdit";
  ResultAction: "None" | "A" | "G";
  ResultStatus: "C" | "F" | "I" | "P" | "X";
  RxAlert: { RxAlertNum?: number; RxDefNum?: number | null; DiseaseDefNum?: number | null; AllergyDefNum?: number | null; MedicationNum?: number | null; NotificationMsg?: string; IsHighSignificance?: boolean };
  RxAlertMatch: { RxAlertNum: number; Kind: "Problem" | "Allergy" | "Medication"; DefNum: number; RowNum: number; Name: string | null; NotificationMsg: string; IsHighSignificance: boolean };
  RxAlertMatches: { Items: Array<Schemas["RxAlertMatch"]> };
  RxAlertSave: { RxAlertNum?: number | null; DiseaseDefNum?: number | null; AllergyDefNum?: number | null; MedicationNum?: number | null; NotificationMsg?: string; IsHighSignificance?: boolean };
  RxDef: { RxDefNum?: number; Drug?: string; Sig?: string; Disp?: string; Refills?: string; Notes?: string; IsControlled?: boolean; RxCui?: number; IsProcRequired?: boolean; PatientInstruction?: string };
  RxDefList: { Items: Array<Schemas["RxDef"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RxDefSave: { RxDefNum?: number | null; Drug?: string; Sig?: string; Disp?: string; Refills?: string; Notes?: string; IsControlled?: boolean; RxCui?: number; IsProcRequired?: boolean; PatientInstruction?: string; Alerts: Array<Schemas["RxAlertSave"]> };
  RxDefWhole: (Schemas["RxDef"]) & ({ Alerts?: Array<Schemas["RxAlert"]> });
  RxNorm: { RxNormNum?: number; RxCui?: string; MmslCode?: string; Description?: string };
  RxNormList: { Items: Array<Schemas["RxNorm"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RxPat: { RxNum?: number; PatNum?: number | null; RxDate?: string | null; Drug?: string; Sig?: string; Disp?: string; Refills?: string; ProvNum?: number | null; Notes?: string; PharmacyNum?: number | null; IsControlled?: boolean; DateTStamp?: string | null; SendStatus?: Schemas["RxSendStatus"]; RxCui?: number; DosageCode?: string; ErxGuid?: string; IsErxOld?: boolean; ErxPharmacyInfo?: string; IsProcRequired?: boolean; ProcNum?: number; DaysOfSupply?: number; PatientInstruction?: string; ClinicNum?: number | null; UserNum?: number | null; RxType?: Schemas["RxTypes"] };
  RxPatCreate: { PatNum: number | null; RxDate?: string | null; Drug?: string; Sig?: string; Disp?: string; Refills?: string; ProvNum: number | null; Notes?: string; PharmacyNum?: number | null; IsControlled?: boolean; SendStatus?: Schemas["RxSendStatus"]; RxCui?: number; DosageCode?: string; IsProcRequired?: boolean; ProcNum?: number; DaysOfSupply?: number; PatientInstruction?: string; ClinicNum?: number | null; RxType?: Schemas["RxTypes"] };
  RxPatEditWindow: { PatNum: number; RxPat: Schemas["RxPat"] | null; RowETag: string | null; SheetNum: number | null; PatientClinicNum: number | null; PriProv: number | null; Procedures: Array<Schemas["RxPatProcedure"]>; Covers: Schemas["Covers"] };
  RxPatList: { Items: Array<Schemas["RxPat"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  RxPatNew: (Schemas["RxPatCreate"]) & ({ RxDefNum?: number | null });
  RxPatProcedure: { ProcNum: number; CodeNum: number; ProcStatus: Schemas["ProcStatOfRow"]; DateTP: string | null; DateComplete: string | null; ToothNum: string; Surf: string; IsInProcess: boolean };
  RxPatUpdate: { PatNum?: number | null; RxDate?: string | null; Drug?: string; Sig?: string; Disp?: string; Refills?: string; ProvNum?: number | null; Notes?: string; PharmacyNum?: number | null; IsControlled?: boolean; SendStatus?: Schemas["RxSendStatus"]; RxCui?: number; DosageCode?: string; IsProcRequired?: boolean; ProcNum?: number; DaysOfSupply?: number; PatientInstruction?: string; ClinicNum?: number | null; RxType?: Schemas["RxTypes"] };
  RxSendStatus: "Unsent" | "InElectQueue" | "SentElect" | "Printed" | "Faxed" | "CalledIn" | "GaveScript" | "Pending";
  RxTypes: "Rx" | "LogicoyAccess" | "BambooAccess";
  SavedCard: (Schemas["SavedCardFields"]) & ({ CreditCardNum: number; PatNum: number; ClinicNum?: number | null; ItemOrder: number; CCSource: Schemas["CreditCardSource"]; HasToken: boolean; TokensFor?: Array<"XCharge" | "GlobalPaymentsV1" | "GlobalPaymentsV2" | "XWeb" | "PayConnect" | "PaySimple">; IsTokenShared?: boolean; IsRecurring?: boolean });
  SavedCardCreate: (Schemas["SavedCardFields"]) & ({ PatNum: number; ClinicNum?: number; CopyOfCreditCardNum?: number });
  SavedCardFields: { CCNumberMasked?: string; CCExpiration?: string | null; CardHolderName?: string; Address?: string; Zip?: string; Note?: string; PaymentType?: number | null; ChargeAmt?: number; DateStart?: string | null; DateStop?: string | null; PayPlanNum?: number | null; ChargeFrequency?: { DaysOfMonth?: Array<number>; WeekDay?: { Frequency: "Every" | "EveryOther" | "First" | "Second" | "Third" | "Fourth" | "Fifth"; Day: "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" } } | null; Procedures?: Array<string>; ExcludeProcSync?: boolean; CanChargeWhenNoBal?: boolean; IsRecurringActive?: boolean; Answers?: Record<string, "Yes" | "No"> };
  SavedCardList: { Items: Array<Schemas["SavedCard"]>; PayPlans?: Array<Schemas["AccountPayPlan"]>; Patients?: Array<Schemas["PatientNames"]>; Covers?: Schemas["Covers"] };
  SavedCardUpdate: Schemas["SavedCardFields"];
  SchedStatus: "Open" | "Override" | "Holiday";
  Schedule: { ScheduleNum?: number; SchedDate?: string | null; StartTime?: string; StopTime?: string; SchedType?: Schemas["ScheduleType"]; ProvNum?: number | null; BlockoutType?: number | null; Note?: string; Status?: Schemas["SchedStatus"]; EmployeeNum?: number | null; DateTStamp?: string | null; ClinicNum?: number | null };
  ScheduleAnswers: Record<string, string>;
  ScheduleBlock: (Schemas["Schedule"]) & ({ OperatoryNums: Array<number> });
  ScheduleChangeCount: { Count: number; CountDeleted?: number; CountSkipped?: number; CountHolidays?: number };
  ScheduleDay: { SchedDate: string; Items: Array<Schemas["ScheduleBlock"]> };
  ScheduleDayItem: { ScheduleNum?: number | null; SchedType?: Schemas["ScheduleType"]; ProvNum?: number | null; EmployeeNum?: number | null; StartTime?: string; StopTime?: string; Status?: Schemas["SchedStatus"]; Note?: string; ClinicNum?: number | null; OperatoryNums?: Array<number> };
  ScheduleMonth: { Items: Array<Schemas["ScheduleMonthRow"]>; ServerDateTime: Schemas["ServerDateTime"] };
  ScheduleMonthRow: { SchedDate: string; SchedType: Schemas["ScheduleType"]; Status: Schemas["SchedStatus"]; ProvNum: number | null; EmployeeNum: number | null; ClinicNum: number | null; StartTime: string; StopTime: string; Note: string };
  ScheduleType: "Practice" | "Provider" | "Blockout" | "Employee" | "WebSchedASAP";
  ScheduleWeekView: "FullWeek" | "WorkWeek" | "Weekend";
  ScheduledActionEnum: "RecallSync" | "InsVerifyBatch" | "Statements";
  ScheduledProcess: { ScheduledProcessNum?: number; ScheduledAction?: Schemas["ScheduledActionEnum"]; TimeToRun?: string | null; FrequencyToRun?: Schemas["FrequencyToRunEnum"]; LastRanDateTime?: string | null };
  ScheduledProcessCreate: { ScheduledAction: Schemas["ScheduledActionEnum"]; TimeToRun: string | null; FrequencyToRun: Schemas["FrequencyToRunEnum"] };
  ScheduledProcessList: { Items: Array<Schemas["ScheduledProcess"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ScheduledProcessUpdate: { ScheduledAction?: Schemas["ScheduledActionEnum"]; TimeToRun?: string | null; FrequencyToRun?: Schemas["FrequencyToRunEnum"] };
  SchedulingAudience: "ExistingPatient" | "NewPatient" | "Link" | "Staff";
  SchedulingCancellationRule: { PatientMayCancel?: boolean; Window?: string | null; ExemptIfBookedInsideWindow?: boolean; MoveInsideWindowIsLate?: boolean; FeeProcCode?: string | null; FeeMode?: "PerHourOfVisit" | "Flat"; RecordOnTimeCancellation?: boolean };
  SchedulingConfirmation: { ExistingPatient?: number | null; NewPatient?: number | null; Link?: number | null; Staff?: number | null; Confirmed?: number | null };
  SchedulingDayRule: { Day: Schemas["SchedulingWeekday"]; Open: string; Close: string; LatestStart?: string | null; Breaks?: Array<Schemas["SchedulingTimeRange"]> };
  SchedulingLinkRules: { LifetimeDays?: number; ConfirmValidDaysAfter?: number };
  SchedulingPacking: { Enabled?: boolean; MaxDeadAir?: string; MinUsableGap?: string; EmptyDayWallsOnly?: boolean };
  SchedulingRelease: { ReleaseNum: number; PatNum: number; PlannedAptNum: number; Mode: Schemas["SchedulingReleaseMode"]; State: Schemas["SchedulingReleaseState"]; WaitingFor: Array<Schemas["SchedulingReleaseWaitingFor"]>; ProvNum?: number | null; ProviderName?: string | null; OperatoryNums?: Array<number>; Windows?: Array<Schemas["SchedulingReleaseWindow"]>; AnyTime?: boolean; Preferences?: Schemas["SchedulingReleasePreferences"] | null; Minutes: number; VisitLabel?: string | null; ProcNums?: Array<number>; DateEarliest: string; DateLatest: string; After?: Schemas["SchedulingReleaseSequence"] | null; NotePatient?: string | null; NoteStaff?: string | null; ReleasedBy: "User" | "Rule"; ReleasedByUserNum?: number | null; RuleName?: string | null; ClinicNum?: number | null; RequestNum?: number | null; BookedAptNum?: number | null; ExhaustedTaskNum?: number | null; DateTimeCreated: string; DateTimeOpened?: string | null; DateTimeNotified?: string | null; DateTimeExhausted?: string | null; DateTimeClosed?: string | null; DateTStamp?: string };
  SchedulingReleaseAutoRule: { Name: string; IsEnabled?: boolean; ProcCodes: Array<string>; Mode: Schemas["SchedulingReleaseMode"]; UseProviderPreset?: boolean; Windows?: Array<Schemas["SchedulingReleaseWindowPattern"]>; LatestDays?: number | null; MaxMinutes?: number; Preferences?: Schemas["SchedulingReleasePreferences"] };
  SchedulingReleaseCreate: { PlannedAptNum: number; Mode: Schemas["SchedulingReleaseMode"]; ProvNum?: number | null; OperatoryNums?: Array<number> | null; Windows?: Array<Schemas["SchedulingReleaseWindow"]> | null; AnyTime?: boolean; Preferences?: Schemas["SchedulingReleasePreferences"]; DateEarliest?: string | null; DateLatest?: string | null; After?: Schemas["SchedulingReleaseSequence"] | null; NotePatient?: string | null; NoteStaff?: string | null; Notify?: boolean };
  SchedulingReleaseList: { Items: Array<Schemas["SchedulingRelease"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SchedulingReleaseMode: "SelfSchedule" | "StaffSchedule";
  SchedulingReleasePreferences: { Urgency?: "Routine" | "Soon" | "Asap" | "ByDate"; PartsOfDay?: Array<"Morning" | "Afternoon" | "Evening">; WithNextRecall?: boolean; NeedsAssistant?: boolean };
  SchedulingReleasePreset: { ProvNum: number; OperatoryNums?: Array<number>; Windows?: Array<Schemas["SchedulingReleaseWindowPattern"]>; LatestDays?: number | null };
  SchedulingReleasePreview: { Items: Array<Schemas["SchedulingSlot"]>; Count: number; From: string; To: string; WaitingFor: Array<Schemas["SchedulingReleaseWaitingFor"]>; ServerDateTime: Schemas["ServerDateTime"] };
  SchedulingReleaseRules: { Enabled?: boolean; DefaultLatestDays?: number; SoonDays?: number; ReopenOnCancel?: boolean; NotifyStaffSchedule?: boolean; NotifyWaitingSignature?: boolean; ExpiryStaffTask?: boolean; ExhaustedTaskListNum?: number | null; Presets?: Array<Schemas["SchedulingReleasePreset"]>; AutoRules?: Array<Schemas["SchedulingReleaseAutoRule"]> };
  SchedulingReleaseSequence: { AptNum: number; MinDays: number; MaxDays?: number | null };
  SchedulingReleaseState: "Waiting" | "Open" | "Exhausted" | "Booked" | "Expired" | "Withdrawn";
  SchedulingReleaseUpdate: { ProvNum?: number; OperatoryNums?: Array<number>; Windows?: Array<Schemas["SchedulingReleaseWindow"]>; AnyTime?: boolean; Preferences?: Schemas["SchedulingReleasePreferences"]; DateEarliest?: string; DateLatest?: string; After?: Schemas["SchedulingReleaseSequence"] | null; NotePatient?: string | null; NoteStaff?: string | null; Notify?: boolean };
  SchedulingReleaseWaitingFor: "Signature" | "PriorVisit" | "SavedPlan";
  SchedulingReleaseWindow: { DateFrom: string; DateTo: string; Days?: Array<Schemas["SchedulingWeekday"]>; Start: string; End: string };
  SchedulingReleaseWindowPattern: { Days?: Array<Schemas["SchedulingWeekday"]>; Start: string; End: string };
  SchedulingRequestRules: { TaskListNum?: number | null; TaskPriority?: number | null; Length?: string; MaxPreferredTimes?: number; RecallHoldDays?: number; ReasonTypes?: Array<{ Reason: string; AppointmentTypeNum: number; NeedsProcedures?: boolean }> };
  SchedulingRule: { RuleNum: number; Name: string; IsEnabled: boolean; ClinicNum?: number | null; Audiences: Array<Schemas["SchedulingAudience"]>; OperatoryNums: Array<number>; BusyOperatoryNums?: Array<number> | null; BlockingBlockoutTypes?: Array<number> | null; VisitTypes: Array<Schemas["SchedulingVisitTypeRule"]>; Days: Array<Schemas["SchedulingDayRule"]>; SlotStep: string; LeadTime: string; MaxDaysAhead: number; MaxFutureAppointments?: number | null; Packing?: Schemas["SchedulingPacking"]; Confirmation?: Schemas["SchedulingConfirmation"]; Cancellation?: Schemas["SchedulingCancellationRule"]; Requests?: Schemas["SchedulingRequestRules"]; Waitlist?: Schemas["SchedulingWaitlistRules"]; StaffTasks?: Schemas["SchedulingStaffTasks"]; Links?: Schemas["SchedulingLinkRules"]; Releases?: Schemas["SchedulingReleaseRules"]; DateTStamp?: string };
  SchedulingRuleCreate: { Name: string; IsEnabled?: boolean; ClinicNum?: number | null; Audiences: Array<Schemas["SchedulingAudience"]>; OperatoryNums: Array<number>; BusyOperatoryNums?: Array<number> | null; BlockingBlockoutTypes?: Array<number> | null; VisitTypes: Array<Schemas["SchedulingVisitTypeRule"]>; Days: Array<Schemas["SchedulingDayRule"]>; SlotStep: string; LeadTime: string; MaxDaysAhead: number; MaxFutureAppointments?: number | null; Packing?: Schemas["SchedulingPacking"]; Confirmation?: Schemas["SchedulingConfirmation"]; Cancellation?: Schemas["SchedulingCancellationRule"]; Requests?: Schemas["SchedulingRequestRules"]; Waitlist?: Schemas["SchedulingWaitlistRules"]; StaffTasks?: Schemas["SchedulingStaffTasks"]; Links?: Schemas["SchedulingLinkRules"]; Releases?: Schemas["SchedulingReleaseRules"] };
  SchedulingRuleList: { Items: Array<Schemas["SchedulingRule"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SchedulingRuleUpdate: { Name?: string; IsEnabled?: boolean; ClinicNum?: number | null; Audiences?: Array<Schemas["SchedulingAudience"]>; OperatoryNums?: Array<number>; BusyOperatoryNums?: Array<number> | null; BlockingBlockoutTypes?: Array<number> | null; VisitTypes?: Array<Schemas["SchedulingVisitTypeRule"]>; Days?: Array<Schemas["SchedulingDayRule"]>; SlotStep?: string; LeadTime?: string; MaxDaysAhead?: number; MaxFutureAppointments?: number | null; Packing?: Schemas["SchedulingPacking"]; Confirmation?: Schemas["SchedulingConfirmation"]; Cancellation?: Schemas["SchedulingCancellationRule"]; Requests?: Schemas["SchedulingRequestRules"]; Waitlist?: Schemas["SchedulingWaitlistRules"]; StaffTasks?: Schemas["SchedulingStaffTasks"]; Links?: Schemas["SchedulingLinkRules"]; Releases?: Schemas["SchedulingReleaseRules"] };
  SchedulingSlot: { DateTimeStart: string; DateTimeEnd: string; Minutes: number; OperatoryNum: number; ProvNum?: number | null };
  SchedulingStaffTasks: { Booked?: boolean; Cancelled?: boolean; BookedFromLink?: boolean; WaitlistJoined?: boolean; BookedFromRelease?: boolean; TaskListNum?: number | null; TaskLists?: { NewPatientBooked?: number | null; Booked?: number | null; BookedFromLink?: number | null; Cancelled?: number | null; WaitlistJoined?: number | null; BookedFromRelease?: number | null } };
  SchedulingTimeRange: { Start: string; End: string };
  SchedulingVisitTypeRule: { AppointmentTypeNum: number; Label?: string | null; Description?: string | null; Audiences: Array<Schemas["SchedulingAudience"]>; Mode: "Book" | "Request" | "Both"; OperatoryNums?: Array<number> | null; ProvNums?: Array<number> | null; IsDefault?: boolean };
  SchedulingWaitlistRules: { Enabled?: boolean; MinDaysOut?: number };
  SchedulingWeekday: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
  SchoolClass: { SchoolClassNum?: number; GradYear?: number; Descript?: string };
  SchoolClassCreate: { GradYear: number; Descript?: string };
  SchoolClassUpdate: { GradYear?: number; Descript?: string };
  SchoolCourse: { SchoolCourseNum?: number; CourseID?: string; Descript?: string; DateStart?: string | null; DateEnd?: string | null; SchoolClassNum?: number | null; GradingScaleNum?: number | null };
  SchoolCourseCreate: { CourseID?: string; Descript?: string; DateStart?: string | null; DateEnd?: string | null; SchoolClassNum?: number | null; GradingScaleNum?: number | null };
  SchoolCourseUpdate: { CourseID?: string; Descript?: string; DateStart?: string | null; DateEnd?: string | null; SchoolClassNum?: number | null; GradingScaleNum?: number | null };
  Screen: { ScreenNum?: number; Gender?: Schemas["PatientGender"]; RaceOld?: Schemas["PatientRaceOld"]; GradeLevel?: Schemas["PatientGrade"]; Age?: number; Urgency?: Schemas["TreatmentUrgency"]; HasCaries?: Schemas["YN"]; NeedsSealants?: Schemas["YN"]; CariesExperience?: Schemas["YN"]; EarlyChildCaries?: Schemas["YN"]; ExistingSealants?: Schemas["YN"]; MissingAllTeeth?: Schemas["YN"]; Birthdate?: string | null; ScreenGroupNum?: number | null; ScreenGroupOrder?: number; Comments?: string; ScreenPatNum?: number | null; SheetNum?: number | null };
  ScreenChange: (Schemas["ScreenUpdate"]) & ({ BirthdateFromPatient?: boolean });
  ScreenCreate: { Gender?: Schemas["PatientGender"]; RaceOld?: Schemas["PatientRaceOld"]; GradeLevel?: Schemas["PatientGrade"]; Age?: number; Urgency?: Schemas["TreatmentUrgency"]; HasCaries?: Schemas["YN"]; NeedsSealants?: Schemas["YN"]; CariesExperience?: Schemas["YN"]; EarlyChildCaries?: Schemas["YN"]; ExistingSealants?: Schemas["YN"]; MissingAllTeeth?: Schemas["YN"]; Birthdate?: string | null; ScreenGroupNum: number | null; ScreenGroupOrder?: number; Comments?: string; ScreenPatNum?: number | null; SheetNum?: number | null };
  ScreenGroup: { ScreenGroupNum?: number; Description?: string; SGDate?: string | null; ProvName?: string; ProvNum?: number | null; PlaceService?: Schemas["PlaceOfService"]; County?: string; GradeSchool?: string; SheetDefNum?: number | null };
  ScreenGroupEditWindow: { Group: Schemas["ScreenGroup"]; GroupETag: string; Patients: Array<(Schemas["ScreenPat"]) & ({ Name: Schemas["PatientNames"] | null; Withheld: boolean })>; Screens: Array<(Schemas["Screen"]) & ({ SheetPatNum: number | null })>; Covers: Schemas["Covers"] };
  ScreenGroupList: { Items: Array<Schemas["ScreenGroup"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  ScreenGroupSave: { ScreenGroupNum?: number | null; Description?: string; SGDate?: string | null; ProvName?: string; ProvNum?: number | null; PlaceService?: Schemas["PlaceOfService"]; County?: string; GradeSchool?: string; SheetDefNum?: number | null; Patients: Array<Schemas["ScreenPatSave"]> };
  ScreenGroupWhole: (Schemas["ScreenGroup"]) & ({ Patients?: Array<Schemas["ScreenPat"]> });
  ScreenNew: (Schemas["ScreenCreate"]) & ({ BirthdateFromPatient?: boolean });
  ScreenPat: { ScreenPatNum?: number; PatNum?: number | null; ScreenGroupNum?: number | null; SheetNum?: number | null; PatScreenPerm?: Schemas["PatScreenPerm"] };
  ScreenPatSave: { ScreenPatNum?: number | null; PatNum?: number | null; SheetNum?: number | null; PatScreenPerm?: Schemas["PatScreenPerm"] };
  ScreenResult: { Operation: string; Result: "There" | "LeftOut" | "NotAllowed" | "Failed"; ETag?: string; AsOf?: string; Body?: Record<string, unknown>; Code?: string };
  ScreenUpdate: { Gender?: Schemas["PatientGender"]; RaceOld?: Schemas["PatientRaceOld"]; GradeLevel?: Schemas["PatientGrade"]; Age?: number; Urgency?: Schemas["TreatmentUrgency"]; HasCaries?: Schemas["YN"]; NeedsSealants?: Schemas["YN"]; CariesExperience?: Schemas["YN"]; EarlyChildCaries?: Schemas["YN"]; ExistingSealants?: Schemas["YN"]; MissingAllTeeth?: Schemas["YN"]; Birthdate?: string | null; ScreenGroupOrder?: number; Comments?: string; ScreenPatNum?: number | null; SheetNum?: number | null };
  SearchMode: "Default" | "UseSearchButton" | "RefreshWhileTyping";
  SecurityMaintenanceCheckName: "ClinicNumMissingInvalid" | "DatesNoZeros" | "GroupPermissionInvalidNewerDays" | "PreferenceInsBillingProv" | "PreferencePracticeProv" | "ProviderMissingFromDB" | "ProviderWithInvalidFeeSched" | "UserodInvalidClinicNum" | "UserodInvalidRestrictedClinic" | "UserodWithoutPassword" | "ProviderHiddenWithClaimPayments" | "UserodDuplicateUser";
  SecurityMaintenanceCheckResult: { Check: Schemas["SecurityMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string; References?: Array<Schemas["RecordReference"]> };
  SegmentNameHL7: "AIG" | "AIL" | "AIP" | "AL1" | "ARQ" | "DG1" | "EVN" | "FT1" | "GT1" | "IN1" | "MSA" | "MSH" | "NK1" | "NTE" | "OBR" | "OBX" | "ORC" | "PID" | "PD1" | "PR1" | "PRB" | "PV1" | "RGS" | "RXA" | "RXR" | "SCH" | "SPM" | "TQ1" | "Unknown" | "ZEF" | "ZPS" | "ZX1";
  ServerDateTime: string;
  SetupMaintenanceCheckName: "DatesNoZeros" | "EbillDuplicates" | "EbillMissingDefaultEntry" | "EClipboardOrphanedSheetDefRow" | "SpecialCharactersInNotes";
  SetupMaintenanceCheckResult: { Check: Schemas["SetupMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  SeverityType: "Normal" | "Low" | "Medium" | "High";
  Sheet: { SheetNum?: number; SheetType?: Schemas["SheetTypeEnum"]; PatNum?: number | null; DateTimeSheet?: string | null; FontSize?: number; FontName?: string; Width?: number; Height?: number; IsLandscape?: boolean; InternalNote?: string; Description?: string; ShowInTerminal?: number; IsWebForm?: boolean; IsMultiPage?: boolean; IsDeleted?: boolean; SheetDefNum?: number | null; DocNum?: number | null; ClinicNum?: number | null; DateTSheetEdited?: string | null; HasMobileLayout?: boolean; RevID?: number; WebFormSheetID?: number | null; DateTimeSubmitted?: string | null };
  SheetDef: { SheetDefNum?: number; Description?: string; SheetType?: Schemas["SheetTypeEnum"]; FontSize?: number; FontName?: string; Width?: number; Height?: number; IsLandscape?: boolean; PageCount?: number; IsMultiPage?: boolean; BypassGlobalLock?: Schemas["BypassLockStatus"]; HasMobileLayout?: boolean; DateTCreated?: string | null; RevID?: number; AutoCheckSaveImage?: boolean; AutoCheckSaveImageDocCategory?: number | null };
  SheetDefSave: { SheetDefNum?: number | null; SheetDef: Schemas["SheetDefUpdate"]; Fields: Array<Schemas["SheetFieldDefSave"]>; RevID?: number; IsCopyWithoutDate?: boolean };
  SheetDefUpdate: { Description?: string; SheetType?: Schemas["SheetTypeEnum"]; FontSize?: number; FontName?: string; Width?: number; Height?: number; IsLandscape?: boolean; PageCount?: number; IsMultiPage?: boolean; BypassGlobalLock?: Schemas["BypassLockStatus"]; HasMobileLayout?: boolean; AutoCheckSaveImage?: boolean; AutoCheckSaveImageDocCategory?: number | null };
  SheetDefWhole: { SheetDef: Schemas["SheetDef"]; Fields: Array<Schemas["SheetFieldDef"]> };
  SheetField: { SheetFieldNum?: number; SheetNum?: number | null; FieldType?: Schemas["SheetFieldType"]; FieldName?: string; FieldValue?: string; FontSize?: number; FontName?: string; FontIsBold?: boolean; XPos?: number; YPos?: number; Width?: number; Height?: number; GrowthBehavior?: Schemas["GrowthBehaviorEnum"]; RadioButtonValue?: string; RadioButtonGroup?: string; IsRequired?: boolean; TabOrder?: number; ReportableName?: string; TextAlign?: "Left" | "Center" | "Right"; IsLocked?: boolean; ItemColor?: number; DateTimeSig?: string | null; TabOrderMobile?: number; UiLabelMobile?: string; UiLabelMobileRadioButton?: string; SheetFieldDefNum?: number | null; CanElectronicallySign?: boolean; IsSigProvRestricted?: boolean; UserSigned?: number | null };
  SheetFieldDef: { SheetFieldDefNum?: number; SheetDefNum?: number | null; FieldType?: Schemas["SheetFieldType"]; FieldName?: string; FieldValue?: string; FontSize?: number; FontName?: string; FontIsBold?: boolean; XPos?: number; YPos?: number; Width?: number; Height?: number; GrowthBehavior?: Schemas["GrowthBehaviorEnum"]; RadioButtonValue?: string; RadioButtonGroup?: string; IsRequired?: boolean; TabOrder?: number; ReportableName?: string; TextAlign?: "Left" | "Center" | "Right"; IsPaymentOption?: boolean; IsLocked?: boolean; ItemColor?: number; TabOrderMobile?: number; UiLabelMobile?: string; UiLabelMobileRadioButton?: string; LayoutMode?: Schemas["SheetFieldLayoutMode"]; Language?: string; CanElectronicallySign?: boolean; IsSigProvRestricted?: boolean };
  SheetFieldDefSave: (Schemas["SheetFieldDefUpdate"]) & ({ SheetFieldDefNum?: number | null });
  SheetFieldDefUpdate: { FieldType?: Schemas["SheetFieldType"]; FieldName?: string; FieldValue?: string; FontSize?: number; FontName?: string; FontIsBold?: boolean; XPos?: number; YPos?: number; Width?: number; Height?: number; GrowthBehavior?: Schemas["GrowthBehaviorEnum"]; RadioButtonValue?: string; RadioButtonGroup?: string; IsRequired?: boolean; TabOrder?: number; ReportableName?: string; TextAlign?: "Left" | "Center" | "Right"; IsPaymentOption?: boolean; IsLocked?: boolean; ItemColor?: number; TabOrderMobile?: number; UiLabelMobile?: string; UiLabelMobileRadioButton?: string; LayoutMode?: Schemas["SheetFieldLayoutMode"]; Language?: string; CanElectronicallySign?: boolean; IsSigProvRestricted?: boolean };
  SheetFieldLayoutMode: "Default" | "TreatPlan" | "Ecw" | "EcwTreatPlan" | "Orion" | "OrionTreatPlan" | "MedicalPractice" | "MedicalPracticeTreatPlan";
  SheetFieldSave: (Schemas["SheetFieldUpdate"]) & ({ SheetFieldNum?: number | null; FieldType?: Schemas["SheetFieldType"]; Signature?: Schemas["FormBoxSignature"] });
  SheetFieldType: "OutputText" | "InputField" | "StaticText" | "Parameter" | "Image" | "Drawing" | "Line" | "Rectangle" | "CheckBox" | "SigBox" | "PatImage" | "Special" | "Grid" | "ComboBox" | "ScreenChart" | "MobileHeader" | "SigBoxPractice" | "MobileStaticText";
  SheetFieldUpdate: { FieldName?: string; FieldValue?: string; FontSize?: number; FontName?: string; FontIsBold?: boolean; XPos?: number; YPos?: number; Width?: number; Height?: number; GrowthBehavior?: Schemas["GrowthBehaviorEnum"]; RadioButtonValue?: string; RadioButtonGroup?: string; IsRequired?: boolean; TabOrder?: number; ReportableName?: string; TextAlign?: "Left" | "Center" | "Right"; IsLocked?: boolean; ItemColor?: number; DateTimeSig?: string | null; TabOrderMobile?: number; UiLabelMobile?: string; UiLabelMobileRadioButton?: string; SheetFieldDefNum?: number | null; CanElectronicallySign?: boolean; IsSigProvRestricted?: boolean; UserSigned?: number | null };
  SheetFill: { SheetDefNum?: number; BuiltIn?: "LabelPatientMail" | "LabelPatientLFAddress" | "LabelPatientLFChartNumber" | "LabelPatientLFPatNum" | "LabelPatientRadiograph" | "LabelText" | "LabelCarrier" | "LabelReferral" | "LabelAppointment" | "ReferralSlip" | "ReferralLetter" | "Rx" | "RxMulti" | "RxInstruction" | "Consent" | "PatientLetter" | "PatientLetterTxFinder" | "PatientRegistration" | "FinancialAgreement" | "HIPAA" | "COVID19" | "RoutingSlip" | "MedicalHist" | "LabSlip" | "ExamSheet" | "Screening" | "MedLabResults"; PatNum?: number; AptNum?: number; ProcNums?: Array<number>; TreatmentPlanProcNums?: Array<number>; ReferralNum?: number; ProvNum?: number; RxNums?: Array<number>; LabCaseNum?: number; CarrierNum?: number; ScreenGroupNum?: number; MedLabNum?: number; Text?: string; ClinicNum?: number | null; FromSheetNum?: number };
  SheetFilled: { Sheet: Schemas["Sheet"]; Fields: Array<Schemas["SheetField"]>; Grids: Array<Schemas["SheetGrid"]> };
  SheetGrid: { FieldName: "ProcsWithFee" | "ProcsNoFee" | "ReferralLetterProceduresCompleted"; Rows: Array<{ ProcNum: number; ProcDate: string | null; ProvAbbr?: string; ProcCode: string; Descript: string; ToothNum: string; Surf: string; ProcFee?: number; Note?: string }> };
  SheetList: { Items: Array<Schemas["Sheet"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SheetSave: { SheetNum?: number | null; Sheet: Schemas["SheetUpdate"]; Fields?: Array<Schemas["SheetFieldSave"]>; ClearSignatures?: boolean; RequiredSkipped?: boolean; ToKiosk?: boolean; InKiosk?: boolean };
  SheetSignatureState: { SheetFieldNum: number; IsSigned: boolean; Valid: boolean | null };
  SheetTypeEnum: "LabelPatient" | "LabelCarrier" | "LabelReferral" | "ReferralSlip" | "LabelAppointment" | "Rx" | "Consent" | "PatientLetter" | "ReferralLetter" | "PatientForm" | "RoutingSlip" | "MedicalHistory" | "LabSlip" | "ExamSheet" | "DepositSlip" | "Statement" | "MedLabResults" | "TreatmentPlan" | "Screening" | "PaymentPlan" | "RxMulti" | "ERA" | "ERAGridHeader" | "RxInstruction" | "PatientDashboard" | "PatientDashboardWidget" | "ChartModule" | "None" | "Check";
  SheetUpdate: { SheetType?: Schemas["SheetTypeEnum"]; PatNum?: number | null; DateTimeSheet?: string | null; FontSize?: number; FontName?: string; Width?: number; Height?: number; IsLandscape?: boolean; InternalNote?: string; Description?: string; ShowInTerminal?: number; IsWebForm?: boolean; IsMultiPage?: boolean; IsDeleted?: boolean; SheetDefNum?: number | null; DocNum?: number | null; ClinicNum?: number | null; DateTSheetEdited?: string | null; HasMobileLayout?: boolean; RevID?: number; WebFormSheetID?: number | null; DateTimeSubmitted?: string | null };
  SheetWhole: { Sheet: Schemas["Sheet"]; Fields: Array<Schemas["SheetField"]>; Signatures: Array<Schemas["SheetSignatureState"]>; Grids?: Array<Schemas["SheetGrid"]>; Pictures?: Array<{ SheetFieldNum: number; DocNum?: number; MountNum?: number; Version?: string }>; LaboratoryEmail?: string };
  SheetsFill: { SheetDefNum?: number; BuiltIn?: "LabelPatientMail" | "LabelPatientLFAddress" | "LabelPatientLFChartNumber" | "LabelPatientLFPatNum" | "LabelPatientRadiograph" | "LabelText" | "LabelCarrier" | "LabelAppointment" | "Consent" | "PatientLetter" | "PatientLetterTxFinder" | "PatientRegistration" | "FinancialAgreement" | "HIPAA" | "COVID19" | "RoutingSlip" | "MedicalHist" | "ExamSheet"; AptNums?: Array<number>; CarrierNums?: Array<number>; PatNums?: Array<number>; ClinicNum?: number | null };
  SheetsFilled: { Sheets: Array<{ RecordNum: number; Sheet: Schemas["Sheet"]; Fields: Array<Schemas["SheetField"]>; Grids: Array<Schemas["SheetGrid"]> }>; LeftOut: Array<number> };
  SigButDef: { SigButDefNum?: number; ButtonText?: string; ButtonIndex?: number; SynchIcon?: number; ComputerName?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigButDefCreate: { ButtonText: string; ButtonIndex: number; SynchIcon?: number; ComputerName?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigButDefUpdate: { ButtonText?: string; ButtonIndex?: number; SynchIcon?: number; ComputerName?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigElementDef: { SigElementDefNum?: number; LightRow?: number; LightColor?: number; SigElementType?: Schemas["SignalElementType"]; SigText?: string; Sound?: string; ItemOrder?: number };
  SigElementDefCreate: { LightRow?: number; LightColor?: number; SigElementType: Schemas["SignalElementType"]; SigText: string; Sound?: string; ItemOrder?: number };
  SigElementDefUpdate: { LightRow?: number; LightColor?: number; SigElementType?: Schemas["SignalElementType"]; SigText?: string; Sound?: string; ItemOrder?: number };
  SigMessage: { SigMessageNum?: number; ButtonText?: string; ButtonIndex?: number; SynchIcon?: number; FromUser?: string; ToUser?: string; MessageDateTime?: string | null; AckDateTime?: string | null; SigText?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigMessageCreate: { ButtonText?: string; ButtonIndex?: number; SynchIcon?: number; FromUser?: string; ToUser?: string; SigText?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigMessageList: { Items: Array<Schemas["SigMessage"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SignalElementType: "User" | "Extra" | "Message";
  Site: { SiteNum?: number; Description?: string; Note?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; ProvNum?: number | null; PlaceService?: Schemas["PlaceOfService"] };
  SiteCreate: { Description: string; Note?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; ProvNum?: number | null; PlaceService?: Schemas["PlaceOfService"] };
  SiteList: { Items: Array<Schemas["Site"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SiteUpdate: { Description?: string; Note?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; ProvNum?: number | null; PlaceService?: Schemas["PlaceOfService"] };
  Snomed: { SnomedNum?: number; SnomedCode?: string; Description?: string };
  SnomedAllergy: "None" | "AllergyToSubstance" | "DrugAllergy" | "DrugIntolerance" | "FoodAllergy" | "FoodIntolerance" | "AdverseReactions" | "AdverseReactionsToDrug" | "AdverseReactionsToFood" | "AdverseReactionsToSubstance";
  SnomedList: { Items: Array<Schemas["Snomed"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  Sop: { SopNum?: number; SopCode?: string; Description?: string };
  SopList: { Items: Array<Schemas["Sop"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechAccept: { DraftKind?: Schemas["SpeechDraftKind"] | null };
  SpeechConsent: { ConsentNum: number; PatNum: number; Agreed: boolean; ConsentTextVersion: number; UserNum: number; DateTimeRecorded: string };
  SpeechConsentCreate: { PatNum: number; Agreed: boolean; ConsentTextVersion: number };
  SpeechConsentList: { Items: Array<Schemas["SpeechConsent"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechDevice: { Kind: "Microphone" | "Buttons"; DeviceKey: string; Name: string; ProvNum: number; Buttons: Array<Schemas["SpeechDeviceButton"]> };
  SpeechDeviceButton: { Button: string; Action: "Perio" | "Observations" | "Treatment" | "Note" | "Pause" | "Undo" | "Back" | "NextTooth" };
  SpeechDeviceList: { Items: Array<Schemas["SpeechDevice"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechDevicesUpdate: { Items: Array<Schemas["SpeechDevice"]> };
  SpeechDraft: { Kind: Schemas["SpeechDraftKind"]; Content: Schemas["SpeechDraftSummary"] | Schemas["SpeechDraftTemplate"] | Schemas["SpeechDraftProcedures"] | Schemas["SpeechDraftNextSteps"] | Schemas["SpeechDraftLabSlip"] | Schemas["SpeechDraftPrescription"] | Schemas["SpeechDraftMedHistory"] | Schemas["SpeechDraftDocument"] | Schemas["SpeechDraftAmbientNote"]; Model: string; Speed?: "fast" | "standard" | null; Redactions: number; DateTimeCreated: string };
  SpeechDraftAmbientNote: { Complaint: string | null; History: string | null; FindingsDiscussed: string | null; PlanDiscussed: string | null; PatientQuestions: Array<string>; Sentences?: Array<(Schemas["SpeechDraftUnit"]) & ({ Section?: "Complaint" | "History" | "FindingsDiscussed" | "PlanDiscussed" | "PatientQuestions" })>; Questions: Array<string> };
  SpeechDraftContext: { ToothNumbering?: Schemas["SpeechToothNumbering"]; ProcedureCodes?: Array<{ CodeNum?: number | null; ProcCode: string; AbbrDesc?: string | null; Descript?: string | null; TreatArea?: string | null }>; Providers?: Array<{ ProvNum: number; Abbr: string }>; TemplatePrompts?: Array<{ Name: string; Options?: Array<string>; Several?: boolean | null }>; Drugs?: Array<{ Name: string; Strengths?: Array<string> }>; DocumentType?: "ClaimNarrative" | "ReferralLetter" | "PatientSummary" | null; Change?: string | null; Previous?: string | null; Placeholders?: "Patient" | "Kinds" | null; Aftercare?: boolean | null; Priorities?: Array<Schemas["SpeechDraftDefinition"]>; Prognoses?: Array<Schemas["SpeechDraftDefinition"]>; ConditionCodeNum?: number | null };
  SpeechDraftDefinition: { DefNum: number; ItemName: string };
  SpeechDraftDocument: { Title: string; Text: string; Paragraphs?: Array<Schemas["SpeechDraftUnit"]>; Questions: Array<string> };
  SpeechDraftKind: "Summary" | "Template" | "TreatmentPlan" | "CompleteProcedure" | "NextSteps" | "LabSlip" | "Prescription" | "MedHistory" | "Document" | "AmbientNote";
  SpeechDraftLabSlip: { Restoration: string | null; Teeth: Array<string>; Material: string | null; Shade: string | null; DueDate: string | null; Instructions: string | null; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean; Questions: Array<string> };
  SpeechDraftMedHistory: { Flags: Array<{ Kind: "Allergy" | "Medication" | "Condition"; Text: string; Question: string | null; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean }>; Questions: Array<string> };
  SpeechDraftNextSteps: { Steps: Array<{ Kind: "Appointment" | "Task" | "Referral"; Text: string; ProcCodes: Array<string>; When: string | null; ProvNum: number | null; Question: string | null; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean }>; Questions: Array<string> };
  SpeechDraftPrescription: { Drug: string | null; Strength: string | null; Directions: string | null; Quantity: string | null; Refills: number | null; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean; Questions: Array<string> };
  SpeechDraftProcedures: { Items: Array<{ Kind?: "PlannedTreatment" | "CompletedTreatment" | "ExistingWork" | "Finding"; ToothNum?: string; Surfaces: string | null; Area?: "" | "UR" | "UL" | "LL" | "LR" | "1" | "2" | "3" | "4" | "5" | "6" | "U" | "L"; CodeNum?: number; Units?: number; PriorityDefNum?: number; PrognosisDefNum?: number; Words?: string; DoneHere?: boolean; DoneHereQuote?: Schemas["SpeechDraftQuote"] | null; Note: string | null; Question: string | null; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean; ProcCode: string | null; Tooth: string | null; Priority: number | null }>; Note: string | null; Sentences?: Array<Schemas["SpeechDraftUnit"]>; Questions: Array<string> };
  SpeechDraftQuote: { Text: string; Verified: boolean; Offset: number | null; Length: number | null; Start: number | null };
  SpeechDraftRequest: { Kind: Schemas["SpeechDraftKind"]; Context?: Schemas["SpeechDraftContext"] };
  SpeechDraftSummary: { Note: string; Sentences?: Array<Schemas["SpeechDraftUnit"]>; Questions: Array<string> };
  SpeechDraftTemplate: { Fields: Array<{ Prompt: string; Index?: number | null; Value: string | null; Values?: Array<string> | null; OptionIndexes?: Array<number> | null; Uncertain: boolean; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean }>; Questions: Array<string> };
  SpeechDraftUnit: { Text: string; Quotes?: Array<Schemas["SpeechDraftQuote"]>; Verified?: boolean; Aftercare?: boolean };
  SpeechFailure: { Attempt?: number; Reason: "missing_file" | "wrong_hash" | "bad_format" | "too_long" | "bad_name" | "outside_folder" | "engine_error" | "no_speech" | "lease_lapsed"; DateTimeFailed?: string | null };
  SpeechJob: { JobNum: number; Kind: Schemas["SpeechJobKind"]; State: Schemas["SpeechJobState"]; PatNum: number; AptNum?: number | null; Place: Schemas["SpeechPlace"]; AuthorUserNum: number; ProvNum?: number | null; AudioFileName?: string | null; AudioSha256?: string | null; AudioSeconds?: number | null; AudioDeleted?: boolean; Prompt?: string | null; Attempt?: number; LeaseExpires?: string | null; Transcript?: string | null; Segments?: Array<{ Text: string; Start: number; End: number }> | null; Drafts?: Array<Schemas["SpeechDraft"]>; Failure?: Schemas["SpeechFailure"] | null; AcceptedDraftKind?: Schemas["SpeechDraftKind"] | null; DateTimeCreated: string; DateTimeClaimed?: string | null; DateTimeTranscribed?: string | null; WaitMs?: number | null; RunMs?: number | null; DateTimeClosed?: string | null; DateTimeExpires: string; DateTStamp?: string };
  SpeechJobCreate: { Kind: Schemas["SpeechJobKind"]; PatNum: number; AptNum?: number | null; ProvNum?: number | null; Place: Schemas["SpeechPlace"]; AudioFileName?: string | null; AudioSha256?: string | null; AudioSeconds?: number | null; Prompt?: string | null; SourceText?: string | null };
  SpeechJobKind: "Note" | "Template" | "Perio" | "Conditions" | "Measurements" | "TreatmentPlan" | "CompleteProcedure" | "NextSteps" | "LabSlip" | "Prescription" | "MedHistory" | "Document" | "Ambient";
  SpeechJobList: { Items: Array<Schemas["SpeechJob"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechJobState: "Waiting" | "Transcribing" | "Ready" | "Failed" | "Accepted" | "Discarded" | "Expired";
  SpeechPlace: { Window: string; Field?: string | null; Keys?: Record<string, number> };
  SpeechQueue: { Waiting: number; Transcribing: number; OldestWaiting?: string | null; TranscriberLastSeen?: string | null; Items: Array<{ JobNum: number; Kind: Schemas["SpeechJobKind"]; AudioSeconds?: number | null; DateTimeCreated: string }>; AudioToDelete: Array<{ JobNum: number; AudioFileName: string }>; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechReviewAssistant: { UserNum: number; ProvNums: Array<number> };
  SpeechReviewAssistantList: { Items: Array<Schemas["SpeechReviewAssistant"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SpeechReviewAssistantsUpdate: { Items: Array<Schemas["SpeechReviewAssistant"]> };
  SpeechToothNumbering: "Universal" | "FDI" | "Haderup" | "Palmer";
  SpeechTranscriber: { State: "Ready" | "Loading" | "PausedForOtherProgram" | "Offline"; Problem?: "FolderUnreachable" | null; Device?: "Gpu" | "Cpu" | null; DeviceName?: string | null; Model?: string | null; Version?: string | null; DateTimeStarted?: string | null; DateTimeLastHeard?: string | null; PracticeTerms?: Array<string>; ServerDateTime: Schemas["ServerDateTime"] };
  SshHostKey: { SshHostKeyNum?: number; Host?: string; Port?: number; KeyType?: string; FingerprintSha256?: string; UserNum?: number | null; DateTStored?: string | null; IsAccepted?: boolean; RefusedKeyType?: string; RefusedFingerprintSha256?: string; DateTRefused?: string | null };
  SshHostKeyList: { Items: Array<Schemas["SshHostKey"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  StateAbbr: { StateAbbrNum?: number; Description?: string; Abbr?: string; MedicaidIDLength?: number };
  StateAbbrCreate: { Description: string; Abbr: string; MedicaidIDLength?: number };
  StateAbbrUpdate: { Description?: string; Abbr?: string; MedicaidIDLength?: number };
  Statement: { StatementNum?: number; PatNum?: number | null; SuperFamily?: number | null; DateSent?: string | null; DateRangeFrom?: string | null; DateRangeTo?: string | null; Note?: string; NoteBold?: string; Mode_?: Schemas["StatementMode"]; HidePayment?: boolean; SinglePatient?: boolean; Intermingled?: boolean; IsSent?: boolean; DocNum?: number | null; DateTStamp?: string | null; IsReceipt?: boolean; IsInvoice?: boolean; IsInvoiceCopy?: boolean; EmailSubject?: string; EmailBody?: string; IsBalValid?: boolean; InsEst?: number; BalTotal?: number; StatementType?: Schemas["StmtType"]; SmsSendStatus?: Schemas["AutoCommStatus"]; LimitedCustomFamily?: Schemas["EnumLimitedCustomFamily"]; ShowTransSinceBalZero?: boolean; IsServiceDateView?: boolean };
  StatementChange: (Schemas["StatementUpdate"]) & ({ IsSinceBalZero?: boolean });
  StatementCreate: { PatNum: number | null; SuperFamily?: number | null; DateSent?: string | null; DateRangeFrom?: string | null; DateRangeTo?: string | null; Note?: string; NoteBold?: string; Mode_?: Schemas["StatementMode"]; HidePayment?: boolean; SinglePatient?: boolean; Intermingled?: boolean; IsSent?: boolean; DocNum?: number | null; IsReceipt?: boolean; IsInvoice?: boolean; IsInvoiceCopy?: boolean; EmailSubject?: string; EmailBody?: string; StatementType?: Schemas["StmtType"]; SmsSendStatus?: Schemas["AutoCommStatus"]; LimitedCustomFamily?: Schemas["EnumLimitedCustomFamily"]; ShowTransSinceBalZero?: boolean; IsServiceDateView?: boolean };
  StatementDeleteResult: { Deleted: Array<number>; DocumentsKept?: Array<number>; NotDeleted: Array<{ StatementNum: number; Reason: string }> };
  StatementEditHead: { PatNum: number; SuperFamily: number | null; HasSuperBilling: boolean };
  StatementEditWindow: { Statement: (Schemas["Statement"]) & ({ ETag: string }); Patient: { PatNum: number; LName: string; FName: string; MiddleI: string; Preferred: string; Salutation: string; Email: string; ClinicNum: number | null; PriProv: number | null; BillingType: number | null; Guarantor: number } | null; Guarantor: Schemas["StatementEditHead"] | null; SuperHead: Schemas["StatementEditHead"] | null; Document: { DocNum: number; FileName: string; DateCreated: string | null } | null; Covers: Schemas["Covers"] };
  StatementEmailPreview: { StatementNum: number; PatNum: number; EmailAddressNum: number | null; IsSenderReady: boolean; FromAddress: string; ToAddress: string; Subject: string; BodyText: string; HtmlType: Schemas["EmailType"]; AttachmentName: string };
  StatementMode: "Mail" | "InPerson" | "Email" | "Electronic" | "API";
  StatementNew: (Schemas["StatementCreate"]) & ({ IsSinceBalZero?: boolean });
  StatementUpdate: { PatNum?: number | null; SuperFamily?: number | null; DateSent?: string | null; DateRangeFrom?: string | null; DateRangeTo?: string | null; Note?: string; NoteBold?: string; Mode_?: Schemas["StatementMode"]; HidePayment?: boolean; SinglePatient?: boolean; Intermingled?: boolean; IsSent?: boolean; DocNum?: number | null; IsReceipt?: boolean; IsInvoice?: boolean; IsInvoiceCopy?: boolean; EmailSubject?: string; EmailBody?: string; StatementType?: Schemas["StmtType"]; SmsSendStatus?: Schemas["AutoCommStatus"]; LimitedCustomFamily?: Schemas["EnumLimitedCustomFamily"]; ShowTransSinceBalZero?: boolean; IsServiceDateView?: boolean };
  StatementsChange: { DateSent?: string; IsSent?: boolean; Mode_?: Schemas["StatementMode"]; HidePayment?: boolean; SinglePatient?: boolean; Intermingled?: boolean; IsReceipt?: boolean; DateRangeFrom?: string | null; DateRangeTo?: string | null; Note?: string; NoteBold?: string; ShowTransSinceBalZero?: boolean; IsServiceDateView?: boolean; IsSinceBalZero?: boolean };
  StatementsUpdated: { Updated: Array<{ StatementNum: number; ETag: string; DateRangeFrom: string | null }>; NotUpdated: Array<{ StatementNum: number; Reason: string }> };
  StmtType: "NotSet" | "LimitedStatement" | "Walkout";
  StudentRequirement: { ReqStudentNum: number; ETag: string; Descript: string; SchoolCourseNum: number | null; CourseID: string; DateCompleted: string | null; PatNum: number | null; LName: string; FName: string; MiddleI: string; Preferred: string; AptNum: number | null; AptDateTime: string | null; ProcDescript: string };
  StudentRequirements: { ProvNum: number; Items: Array<Schemas["StudentRequirement"]>; Covers: Schemas["Covers"]; ServerDateTime: Schemas["ServerDateTime"] };
  SubstitutionCondition: "Always" | "Molar" | "SecondMolar" | "Never" | "Posterior";
  SubstitutionLink: { SubstitutionLinkNum?: number; PlanNum?: number | null; CodeNum?: number | null; SubstitutionCode?: string; SubstOnlyIf?: Schemas["SubstitutionCondition"] };
  SuperFamilyInsurance: { Added: Array<{ PatNum: number; PatPlanNum: number; InsSubNum: number }>; PatNumsNeedingID: Array<number> };
  Supplier: { SupplierNum?: number; Name?: string; Phone?: string; CustomerId?: string; Website?: string; Note?: string };
  SupplierChange: (Schemas["SupplierUpdate"]) & ({ UserName?: string; Password?: string });
  SupplierCreate: { Name: string; Phone?: string; CustomerId?: string; Website?: string; Note?: string };
  SupplierNew: (Schemas["SupplierCreate"]) & ({ UserName?: string; Password?: string });
  SupplierPassword: { Password: string };
  SupplierShown: (Schemas["Supplier"]) & ({ UserName: string; HasPassword: boolean; ETag: string });
  SupplierUpdate: { Name?: string; Phone?: string; CustomerId?: string; Website?: string; Note?: string };
  SuppliersShown: { Items: Array<Schemas["SupplierShown"]> };
  SuppliesMaintenanceCheckName: "DatesNoZeros";
  SuppliesMaintenanceCheckResult: { Check: Schemas["SuppliesMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  SuppliesShown: { Items: Array<Schemas["SupplyShown"]>; Count: number; Next: Schemas["NextLink"]; Suppliers?: Array<Schemas["Supplier"]> };
  Supply: { SupplyNum?: number; SupplierNum?: number | null; CatalogNumber?: string; Descript?: string; Category?: number | null; ItemOrder?: number; LevelDesired?: number; IsHidden?: boolean; Price?: number; BarCodeOrID?: string; DispDefaultQuant?: number; DispUnitsCount?: number; DispUnitDesc?: string; LevelOnHand?: number; OrderQty?: number };
  SupplyCount: { SupplyCountNum?: number; CountStatus?: Schemas["SupplyCountStatus"]; UserNum?: number | null; DateTimeEntry?: string | null; UserNumClosed?: number | null; DateTimeClosed?: string | null; Reason?: string };
  SupplyCountLine: { SupplyCountLineNum?: number; SupplyCountNum?: number | null; SupplyNum?: number | null; SupplyLotNum?: number | null; LotNumber?: string; DateExpiry?: string | null; QtyProgram?: number; QtyCounted?: number; QtyPosted?: number; UserNum?: number | null; DateTimeEntry?: string | null };
  SupplyCountOpen: { Count: Schemas["SupplyCount"] | null; UserName: string | null; CountLines: number; IsPostStopped: boolean; Lines: Array<Schemas["SupplyCountLine"]> | null; Supplies: Array<Schemas["SupplyCountSupply"]> | null };
  SupplyCountPosted: (Schemas["SupplyCount"]) & ({ LinesAdjusted: number });
  SupplyCountRow: { SupplyLotNum: number | null; LotNumber: string; DateExpiry: string | null; QtyProgram: number };
  SupplyCountStatus: "Open" | "Posting" | "Posted" | "Discarded";
  SupplyCountSupply: { Supply: Schemas["Supply"]; Rows: Array<Schemas["SupplyCountRow"]> };
  SupplyLedger: { SupplyLedgerNum?: number; SupplyNum?: number | null; SupplyLotNum?: number | null; LedgerType?: Schemas["SupplyLedgerType"]; Quantity?: number; UnitCost?: number; ProcNum?: number | null; PatNum?: number | null; SupplyOrderItemNum?: number | null; DispSupplyNum?: number | null; UserNum?: number | null; DateTimeEntry?: string | null; Reason?: string; SupplyCountLineNum?: number | null };
  SupplyLedgerList: { Items: Array<Schemas["SupplyLedger"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SupplyLedgerShown: (Schemas["SupplyLedger"]) & ({ UserName: string | null; Patient: { LName: string; FName: string; Preferred: string; MiddleI: string } | null; Order: { SupplyOrderNum: number; DatePlaced: string | null } | null });
  SupplyLedgerType: "Opening" | "Receive" | "Use" | "Restore" | "CountAdjust" | "Adjust" | "Dispense";
  SupplyList: { Items: Array<Schemas["Supply"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SupplyLot: { SupplyLotNum?: number; SupplyNum?: number | null; LotNumber?: string; DateExpiry?: string | null; QtyOnHand?: number; SupplyOrderItemNum?: number | null; DateTimeEntry?: string | null };
  SupplyLotList: { Items: Array<Schemas["SupplyLot"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SupplyLotShown: (Schemas["SupplyLot"]) & ({ ETag: string });
  SupplyLotUpdate: { LotNumber?: string; DateExpiry?: string | null };
  SupplyMaterials: { Procs: Array<Schemas["SupplyMaterialsProc"]>; Supplies: Array<Schemas["SupplyShown"]>; Lots: Array<Schemas["SupplyLot"]>; Covers: Schemas["Covers"] };
  SupplyMaterialsConfirmed: (Schemas["SupplyLedgerList"]) & ({ ProcNumsSkipped: Array<number> });
  SupplyMaterialsProc: { ProcNum: number; PatNum: number; ProcDate: string | null; ProcStatus: Schemas["ProcStatOfRow"]; ToothNum: string; CodeNum: number; ProcCode: string; AbbrDesc: string; IsAwaiting: boolean; Held: Array<{ SupplyNum: number; SupplyLotNum: number | null; Quantity: number }>; Defaults: Array<{ SupplyNum: number; SupplyLotNum: number | null; Lot: "Auto" | "None" | null; Quantity: number }> };
  SupplyNeeded: { SupplyNeededNum?: number; Description?: string; DateAdded?: string | null };
  SupplyNeededCreate: { Description: string; DateAdded?: string | null };
  SupplyNeededShown: (Schemas["SupplyNeeded"]) & ({ ETag: string });
  SupplyNeededUpdate: { Description?: string; DateAdded?: string | null };
  SupplyNeededsShown: { Items: Array<Schemas["SupplyNeededShown"]>; Count: number; Next: Schemas["NextLink"] };
  SupplyOrder: { SupplyOrderNum?: number; SupplierNum?: number | null; DatePlaced?: string | null; Note?: string; AmountTotal?: number; UserNum?: number | null; ShippingCharge?: number; DateReceived?: string | null };
  SupplyOrderChange: (Schemas["SupplyOrderUpdate"]) & ({ AmountTotal?: number; MarkItemsReceived?: boolean });
  SupplyOrderCreate: { SupplierNum: number | null; DatePlaced?: string | null; Note?: string; UserNum?: number | null; ShippingCharge?: number; DateReceived?: string | null };
  SupplyOrderItem: { SupplyOrderItemNum?: number; SupplyOrderNum?: number | null; SupplyNum?: number | null; Qty?: number; Price?: number; DateReceived?: string | null };
  SupplyOrderItemUpdate: { Qty?: number; Price?: number; DateReceived?: string | null };
  SupplyOrderList: { Items: Array<Schemas["SupplyOrder"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SupplyOrderUpdate: { DatePlaced?: string | null; Note?: string; UserNum?: number | null; ShippingCharge?: number; DateReceived?: string | null };
  SupplyOrderWhole: { Supplier: Schemas["Supplier"] | null; Order: (Schemas["SupplyOrder"]) & ({ ETag: string }); Items: Array<{ Item: (Schemas["SupplyOrderItem"]) & ({ ETag: string }); Supply: Schemas["Supply"] | null; IsShownOnOrder: boolean; IsLotTracked: boolean; QuantityReceived: number }> };
  SupplyOrdersCreated: { Items: Array<Schemas["SupplyOrder"]> };
  SupplyProcCode: { SupplyProcCodeNum?: number; CodeNum?: number | null; SupplyNum?: number | null; Quantity?: number; ItemOrder?: number };
  SupplyProcCodeList: { Items: Array<Schemas["SupplyProcCode"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SupplyProcCodesSaved: { Items: Array<Schemas["SupplyProcCode"]> };
  SupplyProcPending: { SupplyProcPendingNum?: number; ProcNum?: number | null; PatNum?: number | null; UserNum?: number | null; DateTimeEntry?: string | null };
  SupplyProcPendingShown: (Schemas["SupplyProcPending"]) & ({ CodeNum: number; ProcDate: string | null; ToothNum: string; Surf: string; ProcCode: string; Descript: string; LName: string; FName: string });
  SupplyProcPendingsShown: { Items: Array<Schemas["SupplyProcPendingShown"]>; Count: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  SupplySave: (Schemas["SupplyUpdate"]) & ({ SupplyNum?: number; LevelOnHand?: number; Settings?: Schemas["SupplySaveSettings"]; InsertBefore?: number | null });
  SupplySaveSettings: { ReorderLevel?: number; IsLotTracked?: boolean; IsImplant?: boolean };
  SupplySaved: { Supply: Schemas["Supply"]; Settings: Schemas["SupplySetting"] | null };
  SupplySetting: { SupplySettingNum?: number; SupplyNum?: number | null; ReorderLevel?: number; IsLotTracked?: boolean; IsImplant?: boolean };
  SupplyShown: (Schemas["Supply"]) & ({ ETag: string; Settings: Schemas["SupplySetting"] | null });
  SupplyStock: { Supply: Schemas["SupplyShown"]; QtyWithoutLot: number; Lots: Array<Schemas["SupplyLotShown"]>; Items: Array<Schemas["SupplyLedgerShown"]>; Count: number; Offset: number; Next: Schemas["NextLink"]; Covers: Schemas["Covers"] };
  SupplyStockRepaired: { ProcNums: Array<number>; CountAwaiting: number; CountSupplies: number; CountLots: number };
  SupplyUpdate: { SupplierNum?: number | null; CatalogNumber?: string; Descript?: string; Category?: number | null; ItemOrder?: number; LevelDesired?: number; IsHidden?: boolean; Price?: number; BarCodeOrID?: string; DispDefaultQuant?: number; DispUnitsCount?: number; DispUnitDesc?: string; OrderQty?: number };
  SupplyUsageReport: { Items: Array<Schemas["SupplyUsageReportRow"]>; Count: number; Next: Schemas["NextLink"]; CostTotal: number };
  SupplyUsageReportRow: { SupplyNum: number; Descript: string; CatalogNumber: string; QtyUsed: number; Cost: number; CodeNum: number | null; ProcCode: string | null; CodeDescript: string | null; CountProcs: number | null };
  SystemBackupStatus: { State: "NotSetUp" | "Unknown" | "Failed" | "Late" | "Good"; CanStart: boolean; RecentEnoughHours: number; IsRecentEnough: boolean; Label: string | null; ExpectedEveryHours: number | null; Covers: Array<"PracticeRecords" | "ServerRecords" | "Files">; LastGoodAt: string | null; LastRunAt: string | null; LastRunResult: "Good" | "Failed" | null; LastFailure: "NoSpace" | "NotReachable" | "CheckFailed" | "Other" | null; LastElsewhereAt: string | null; LastTrialAt: string | null; LastTrialResult: "Good" | "Failed" | null; NotedAt: string | null; ServerDateTime: Schemas["ServerDateTime"] };
  SystemCapabilities: { Implementation: string; Version: string; ApiVersion: string; TimeZone: string; SchemaVersion?: string | null; Parts: Array<Schemas["SystemPart"]>; Limits: { MaxPageSize?: number; MaxUploadBytes?: number; EventRetentionDays?: number }; Clinics?: boolean };
  SystemCareCreditLandingPage: "QS" | "AP" | "LU" | "PR" | "RF" | "HM";
  SystemCareCreditMerchant: { ProvNum: number; ClinicNum: number; State: "Usable" | "Closed" | "Invalid" };
  SystemCareCreditMerchantList: { Items: Array<Schemas["SystemCareCreditMerchant"]> };
  SystemCareCreditPage: { CareCreditWebResponseNum: number; CardTransactionNum?: number; PageUrl: string; SessionId?: string; RefNumber?: string };
  SystemCareCreditPageRequest: { LandingPage: Schemas["SystemCareCreditLandingPage"]; ServiceType?: "C" | "L" | "R" | "A"; PatNum?: number | null; ClinicNum: number; ProvNum?: number; IsProvOverride?: boolean; MerchantNumber?: string | null; PayNum?: number; Payment?: Schemas["PaymentDraft"]; Answers?: Record<string, "Yes" | "No">; PurchaseAmount?: number; RefundAmount?: number; EstimatedFeeAmount?: number; InvoiceNumber?: string; NoteMemo?: string; PromoCode?: string; OriginalReferenceId?: string; RefundOfCareCreditWebResponseNum?: number; Source?: "TransactionList" | "Payment" };
  SystemCareCreditResponse: { CareCreditWebResponseNum: number; PatNum: number; PayNum: number; ClinicNum: number; ProcessingStatus: string; ServiceType: "Batch" | "Prefill" | "IndividualQS"; TransType: "None" | "Purchase" | "Refund"; RefNumber?: string; MerchantNumber?: string; Amount?: number; DateTimeEntry?: string; DateTimePending?: string | null; DateTimeCompleted?: string | null; DateTimeExpired?: string | null; DateTimeLastError?: string | null; PaymentNote?: string; MerchantFee?: number; ErrorDescription?: string | null; PulledBack?: boolean };
  SystemCareCreditResponseChanges: { Changed: number; Unchanged: number; SkippedMerchantClosed?: number };
  SystemCareCreditResponseList: { TotalCount: number; Items: Array<Schemas["SystemCareCreditResponseRow"]>; Covers: Schemas["Covers"] };
  SystemCareCreditResponseNums: { CareCreditWebResponseNums: Array<number> };
  SystemCareCreditResponseRow: (Schemas["SystemCareCreditResponse"]) & ({ PatientName: Schemas["SystemPatientName"] | null; DateTimeOfStatus: string | null; IsMerchantClosed: boolean });
  SystemEvent: { EventNum: number; Type: string; Resource?: string; Key?: number | null; PatNum?: number | null; ClinicNum?: number | null; ServerDateTime: Schemas["ServerDateTime"]; Types?: Array<string> | null; Days?: Array<string> | null; TaskListNums?: Array<number> | null; EmailAddressNums?: Array<number> | null; UserNum?: number | null };
  SystemHealth: { Status: "Ok" | "Degraded" | "Down"; Dependencies: Array<{ Name: string; Status: "Ok" | "Degraded" | "Down" | "Disabled"; CheckedAt?: string }>; ServerDateTime: Schemas["ServerDateTime"] };
  SystemPart: { Name: "core" | "scheduling" | "forms" | "patient" | "frontdesk" | "comm" | "clearinghouse" | "workflow" | "speech" | "auth" | "audit" | "payments" | "analytics" | "system" | "reference" | "reports"; Enabled?: boolean; Resources: Array<{ Path: string; Since: string; Operations?: Array<string>; Features?: Array<string> }> };
  SystemPatientName: { LName: string; FName: string; MiddleI: string; Preferred: string };
  SystemPaySimpleAchCheck: { PayNum: number; Checked: boolean; SkipReason?: string | null; SkippedNoCredentials?: boolean; PaymentStatusBefore?: string | null; PaymentStatus?: string | null; Problems?: Array<string> };
  SystemPaySimpleWebhook: { Id: string; Url: string; EventTypes: Array<string>; IsActive: boolean };
  SystemPaySimpleWebhookDelete: { ClinicNum: number; Id: string };
  SystemPaySimpleWebhookList: { Items: Array<Schemas["SystemPaySimpleWebhook"]> };
  SystemPosition: { Series: string; EventNum: number; ServerDateTime: Schemas["ServerDateTime"] };
  SystemProgramLink: { ProgramNum: number; ProgName: string; Enabled: boolean; Usable: boolean; Problems?: Array<string>; CredentialNames: Array<{ Name: string; Scope: Schemas["SystemProgramLinkCredentialScope"]; Description?: string }>; Credentials: Array<Schemas["SystemProgramLinkCredential"]>; Tests: Array<Schemas["SystemProgramLinkTest"]>; LastError?: string | null };
  SystemProgramLinkAccounts: { Names: Array<string>; NameForCharges: string };
  SystemProgramLinkCredential: { Name: string; ClinicNum: number; IsSet: boolean; DateTimeSet?: string | null; SetByUserNum?: number | null };
  SystemProgramLinkCredentialScope: "Practice" | "Clinic";
  SystemProgramLinkCredentialsSet: { ClinicNum: number; Values: Record<string, string | null> };
  SystemProgramLinkMerchant: { MerchantID?: string; Name?: string; Status?: string; Address1?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; Email?: string; DxcGroupID?: string; ReportingEmails?: Array<string>; IsRefundWithoutReferenceEnabled?: boolean };
  SystemProgramLinkRunStarted: { JobNum: number; RunNum: number };
  SystemProgramLinkTest: { ProgramNum: number; ClinicNum: number; Passed: boolean; Message?: string | null; FailureCode?: "host_key_refused" | "credentials_rejected" | "credentials_missing" | "unreachable" | null; DateTimeTested: string; UsedStoredCredentials?: boolean; IsSandbox?: boolean; Merchant?: Schemas["SystemProgramLinkMerchant"]; Accounts?: Schemas["SystemProgramLinkAccounts"] };
  SystemProgramLinkTestRequest: { ClinicNum: number; Values?: Record<string, string>; IsSandbox?: boolean };
  SystemSetting: { Key: string; Part: Schemas["SystemSettingsPart"]; Group: string; Order: number; Label: string; Description?: string; Kind: Schemas["SystemSettingKind"]; Type: Schemas["SystemSettingType"]; Choices?: Array<{ Value: string; Label: string }> | null; ReferenceKind?: Schemas["SystemSettingReferenceKind"] | null; DefinitionCategory?: string | null; Unit?: string | null; Minimum?: number | null; Maximum?: number | null; MaxLength?: number | null; TextFormat?: string | null; MaxItems?: number | null; IsNullable?: boolean; Default?: unknown; Value?: unknown; DerivedFrom?: string | null; Permission?: string | null; ReadPermission?: string | null; Replaces?: string | null };
  SystemSettingKind: "Setting" | "Derived" | "Constant";
  SystemSettingList: { Items: Array<Schemas["SystemSetting"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  SystemSettingReferenceKind: "User" | "Provider" | "Clinic" | "Operatory" | "AppointmentType" | "TaskList" | "Definition" | "Carrier" | "EFormDef" | "DiseaseDef";
  SystemSettingType: "Integer" | "Boolean" | "Duration" | "Text" | "TextList" | "Choice" | "Weekdays" | "Reference" | "ReferenceList" | "ProcedureCodeGroups";
  SystemSettingValues: { Part: Schemas["SystemSettingsPart"]; Values: Record<string, unknown>; DateTimeModified?: string | null };
  SystemSettingValuesUpdate: { Values: Record<string, unknown> };
  SystemSettingsPart: "Analytics" | "Comm" | "Files" | "Forms" | "Frontdesk" | "Maintenance" | "PatientMe" | "Recalls" | "Scheduling" | "Speech" | "Workflow";
  SystemStepWithoutBackup: { Step: "DatabaseMaintenance" | "FamilyBalancer" | "RemoveOldData" | "HideUnusedFeeSchedules" };
  SystemTransworldHistory: { TotalCount: number; Items: Array<Schemas["SystemTransworldHistoryRow"]>; ClientIds: Array<string>; Covers: Schemas["Covers"] };
  SystemTransworldHistoryRow: { TsiTransLogNum: number; PatNum: number; PatientName: Schemas["SystemPatientName"] | null; ClinicNum: number | null; UserNum: number | null; TransType: string; TransDateTime: string | null; ServiceType: string; ServiceCode: string; ClientId: string; TransAmt: number; AccountBalance: number; FKeyType: string; AggTransLogNum: number | null };
  SystemTransworldMessage: { TsiTransLogNum: number; Fields: Array<{ Name: string; Value: string | null; IsHidden: boolean }> };
  SystemTransworldPlacementRequest: { PatNums: Array<number>; ServiceType: "Accelerator" | "ProfitRecovery" | "ProfessionalCollections"; Confirm?: Array<"sent_before"> };
  SystemTransworldSendOutcome: { PatNum: number; Sent: boolean; TransType?: string | null; Reason?: string | null; Note?: string | null };
  SystemTransworldSendResult: { Items: Array<Schemas["SystemTransworldSendOutcome"]>; ClinicProblems?: Array<string> };
  SystemTransworldStatusRequest: { PatNums: Array<number>; TransType: "SS" | "CN"; NewBillingType?: number | null; Source: "ArManager" | "AccountModule" };
  Task: { TaskNum?: number; TaskListNum?: number | null; DateTask?: string | null; KeyNum?: number | null; Descript?: string; TaskStatus?: Schemas["TaskStatusEnum"]; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; FromNum?: number | null; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; UserNum?: number | null; DateTimeFinished?: string | null; PriorityDefNum?: number | null; ReminderGroupId?: string; ReminderType?: Array<Schemas["TaskReminderType"]>; ReminderFrequency?: number; DateTimeOriginal?: string | null; SecDateTEdit?: string | null; DescriptOverride?: string; IsReadOnly?: boolean; Category?: number | null };
  TaskAbout: { IsGone: boolean; PatNum: number | null; LName?: string; FName?: string; Preferred?: string; MiddleI?: string; Appointment?: { AptNum: number; AptStatus: Schemas["ApptStatus"]; AptDateTime: string | null; ProcDescript: string; Note: string } };
  TaskAttachment: { TaskAttachmentNum?: number; TaskNum?: number | null; DocNum?: number | null; TextValue?: string; Description?: string };
  TaskAttachmentCreate: { TaskNum: number | null; DocNum?: number | null; TextValue?: string; Description: string };
  TaskAttachmentList: { Items: Array<Schemas["TaskAttachment"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  TaskAttachmentShown: (Schemas["TaskAttachment"]) & ({ Document?: { Description: string; DateCreated: string | null; DocCategory: number; PatNum: number } | null });
  TaskAttachmentUpdate: { DocNum?: number | null; TextValue?: string; Description?: string };
  TaskChange: (Schemas["TaskUpdate"]) & ({ CopyToTaskListNums?: Array<number>; Notify?: boolean; NotesChanged?: boolean; MarkRead?: boolean; MarkUnread?: boolean; Reason?: "Cut" | "SentToMe" | null });
  TaskCopy: { TaskListNum: number | null; DateTask?: string | null; DateType?: Schemas["TaskDateType"]; IsRepeating?: boolean };
  TaskCreate: { TaskListNum: number | null; DateTask?: string | null; KeyNum?: number | null; Descript: string; TaskStatus?: Schemas["TaskStatusEnum"]; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; UserNum?: number | null; PriorityDefNum?: number | null; ReminderGroupId?: string; ReminderType?: Array<Schemas["TaskReminderType"]>; ReminderFrequency?: number; DescriptOverride?: string; IsReadOnly?: boolean; Category?: number | null };
  TaskDateType: "None" | "Day" | "Week" | "Month";
  TaskEditData: { Task: Schemas["Task"]; TaskETag: string; TaskList: Schemas["TaskList"] | null; InboxUserNum: number | null; PatNum: number | null; Notes: Array<Schemas["TaskNote"]>; Attachments: Array<Schemas["TaskAttachmentShown"]>; IsUnread: boolean; TaskListPath?: Array<string>; About?: Schemas["TaskAbout"] | null; References?: Schemas["TaskReferences"]; ReminderCount?: number | null; Readers?: Array<Schemas["TaskReader"]>; History?: Array<Schemas["TaskHist"]>; TaskListNums?: Array<number>; UserNums?: Array<number> | null; Covers?: Schemas["Covers"]; May: { EditDescription: boolean; Change: boolean; Send: boolean; Finish: boolean; Delete: boolean; AddNote: boolean; EditNotes: boolean; DeleteNotes: boolean; SeeHistory: boolean } };
  TaskHist: { TaskHistNum?: number; UserNumHist?: number | null; DateTStamp?: string | null; IsNoteChange?: boolean; TaskNum?: number; TaskListNum?: number; DateTask?: string | null; KeyNum?: number; Descript?: string; TaskStatus?: Schemas["TaskStatusEnum"]; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; FromNum?: number; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; UserNum?: number; DateTimeFinished?: string | null; PriorityDefNum?: number; ReminderGroupId?: string; ReminderType?: Array<Schemas["TaskReminderType"]>; ReminderFrequency?: number; DateTimeOriginal?: string | null; SecDateTEdit?: string | null; DescriptOverride?: string; IsReadOnly?: boolean; Category?: number };
  TaskHistoryDeleted: { DeletedCount: number };
  TaskList: { TaskListNum?: number; Descript?: string; Parent?: number | null; DateTL?: string | null; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; FromNum?: number | null; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; GlobalTaskFilterType?: Schemas["EnumTaskFilterType"]; TaskListStatus?: Schemas["TaskListStatusEnum"] };
  TaskListCount: { TaskListNum: number; OpenCount: number; UnreadCount: number };
  TaskListCountList: { Items: Array<Schemas["TaskListCount"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  TaskListCreate: { Descript: string; Parent?: number | null; DateTL?: string | null; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; GlobalTaskFilterType?: Schemas["EnumTaskFilterType"] };
  TaskListMove: { Parent: number | null; FromParent?: number | null; DateTL?: string | null; DateType?: Schemas["TaskDateType"]; IsRepeating?: boolean; ClearDates?: boolean };
  TaskListSaved: (Schemas["TaskList"]) & ({ SignalNums?: Array<number> });
  TaskListStatusEnum: "Active" | "Archived";
  TaskListTree: { Items: Array<{ TaskListNum: number; Descript: string; Parent: number | null; DateTL: string | null; DateType: Schemas["TaskDateType"]; IsRepeating: boolean; ObjectType: Schemas["TaskObjectType"]; TaskListStatus: Schemas["TaskListStatusEnum"]; GlobalTaskFilterType: Schemas["EnumTaskFilterType"]; DateTimeEntry: string | null; InboxUserNums: Array<number>; IsArchived: boolean; IsSubscribed: boolean; IsBlocked: boolean }>; ServerDateTime: Schemas["ServerDateTime"] };
  TaskListUpdate: { Descript?: string; Parent?: number | null; DateTL?: string | null; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; GlobalTaskFilterType?: Schemas["EnumTaskFilterType"]; FromNum?: number | null };
  TaskNew: (Schemas["TaskCreate"]) & ({ Notes?: Array<{ Note: string; DateTimeNote?: string | null }>; Attachments?: Array<{ Description: string; DocNum?: number | null; TextValue?: string | null }>; CopyToTaskListNums?: Array<number>; MarkUnread?: boolean; DateTimeFinished?: string | null });
  TaskNote: { TaskNoteNum?: number; TaskNum?: number | null; UserNum?: number | null; DateTimeNote?: string | null; Note?: string };
  TaskNoteChange: (Schemas["TaskNoteUpdate"]) & ({ KeepDone?: boolean });
  TaskNoteCreate: { TaskNum: number | null; UserNum?: number | null; DateTimeNote?: string | null; Note: string };
  TaskNoteNew: (Schemas["TaskNoteCreate"]) & ({ Reason?: "ReturnedCall" | null; KeepDone?: boolean });
  TaskNoteSaved: (Schemas["TaskNote"]) & ({ Task?: Schemas["TaskSaved"]; TaskETag?: string });
  TaskNoteUpdate: { TaskNum?: number | null; UserNum?: number | null; DateTimeNote?: string | null; Note?: string };
  TaskObjectType: "None" | "Patient" | "Appointment";
  TaskPage: { Items: Array<Schemas["Task"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  TaskReader: { UserNum: number; IsUnread: boolean };
  TaskReferences: Array<Schemas["RecordReference"]>;
  TaskReminderType: "NoReminder" | "Daily" | "Weekly" | "Monthly" | "Yearly" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday" | "Once";
  TaskSaved: (Schemas["Task"]) & ({ IsUnread?: boolean; NoteCount?: number; NextTaskNum?: number | null; CopyTaskNums?: Array<number>; OwnInboxTaskNum?: number | null; SignalNums?: Array<number> });
  TaskSearch: { Including?: string | null; Excluding?: string | null; IncludeNotes?: boolean | null; IncludeAttachments?: boolean | null; IncludeDone?: boolean | null; TaskNums?: Array<number> | null; TaskListName?: string | null; UserNum?: number | null; PatNum?: number | null; PriorityDefNum?: number | null; DateCreatedStart?: string | null; DateCreatedEnd?: string | null; DateCompletedStart?: string | null; DateCompletedEnd?: string | null; Offset?: number | null; Limit?: number | null };
  TaskSearchResult: { Items: Array<Schemas["TaskSearchRow"]>; HasMore: boolean; ServerDateTime: Schemas["ServerDateTime"] };
  TaskSearchRow: { TaskNum: number; TaskListNum: number | null; TaskListPath: string; Descript: string; TaskStatus: Schemas["TaskStatusEnum"]; DateTask: string | null; DateTimeOriginal: string | null; DateTimeEntry: string | null; DateTimeFinished: string | null; UserNum: number | null; ObjectType: Schemas["TaskObjectType"]; KeyNum: number | null; PriorityDefNum: number | null; Notes: Array<Schemas["TaskNote"]> };
  TaskStatusEnum: "New" | "Viewed" | "Done";
  TaskSubscription: { TaskSubscriptionNum?: number; UserNum?: number | null; TaskListNum?: number | null; TaskNum?: number | null };
  TaskSubscriptionCreate: { UserNum?: number | null; TaskListNum: number | null; TaskNum?: number | null };
  TaskSubscriptionList: { Items: Array<Schemas["TaskSubscription"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  TaskSubscriptionNew: (Schemas["TaskSubscriptionCreate"]) & ({ ClinicNum?: number | null });
  TaskUpdate: { TaskListNum?: number | null; DateTask?: string | null; KeyNum?: number | null; Descript?: string; TaskStatus?: Schemas["TaskStatusEnum"]; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; ObjectType?: Schemas["TaskObjectType"]; DateTimeEntry?: string | null; UserNum?: number | null; PriorityDefNum?: number | null; ReminderGroupId?: string; ReminderType?: Array<Schemas["TaskReminderType"]>; ReminderFrequency?: number; DescriptOverride?: string; IsReadOnly?: boolean; Category?: number | null; DateTimeFinished?: string | null; FromNum?: number | null };
  TaskView: { Path: Array<{ TaskList: Schemas["TaskList"]; TaskListETag: string; InboxUserNum: number | null; IsArchived: boolean }>; Lists: Array<Schemas["TaskViewList"]>; Tasks: Array<Schemas["TaskViewTask"]>; TaskCount: number; NewCount: number; References: Schemas["TaskReferences"]; Counts: { Open: number; Patient: number | null }; TaskListNums: Array<number> | null; UserNums: Array<number>; Covers: Schemas["Covers"]; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  TaskViewList: { TaskList: Schemas["TaskList"]; TaskListETag: string; Above: Array<string>; InboxUserNum: number | null; NewCount: number; IsSubscribed: boolean; IsBlocked: boolean; IsArchived: boolean };
  TaskViewTab: "User" | "New" | "Open" | "Patient" | "Appointment" | "Main" | "Reminders" | "Repeating" | "Day" | "Week" | "Month";
  TaskViewTask: { Task: Schemas["Task"]; TaskETag: string; IsUnread: boolean; IsNew: boolean; TaskListDescript: string | null; TaskListPath: Array<string>; HasAttachments: boolean; Attachments: Array<{ TaskAttachmentNum: number; DocNum: number | null; Description: string }>; About: Schemas["TaskAbout"] | null; Notes: Array<Schemas["TaskNote"]>; NoteCount: number };
  TasksMaintenanceCheckName: "DatesNoZeros" | "SignalInFuture" | "SigMessageInFuture" | "SmsFromMobilesInvalidClinicNum" | "SpecialCharactersInNotes" | "TablesWithClinicNumNegative" | "TaskListsAbandonedRepeating" | "TaskListsWithCircularParentChild" | "TasksCompletedWithInvalidFinishDateTime" | "TaskSubscriptionsInvalid" | "TaskUnreadsWithoutTasksAttached";
  TasksMaintenanceCheckResult: { Check: Schemas["TasksMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  TasksRefreshed: { TaskListNums: Array<number>; TaskNums: Array<number>; DeletedTaskListNums: Array<number>; DeletedTaskNums: Array<number> };
  TimeAdjust: { TimeAdjustNum?: number; EmployeeNum?: number | null; TimeEntry?: string | null; RegHours?: string; OTimeHours?: string; Note?: string; IsAuto?: boolean; ClinicNum?: number | null; PtoDefNum?: number | null; PtoHours?: string; IsUnpaidProtectedLeave?: boolean; SecuUserNumEntry?: number | null; IsPayPeriodNote?: boolean };
  TimeAdjustCreate: { EmployeeNum: number | null; TimeEntry: string | null; RegHours?: string; OTimeHours?: string; Note?: string; IsAuto?: boolean; ClinicNum?: number | null; PtoDefNum?: number | null; PtoHours?: string; IsUnpaidProtectedLeave?: boolean };
  TimeAdjustShown: (Schemas["TimeAdjust"]) & ({ ETag?: string });
  TimeAdjustUpdate: { EmployeeNum?: number | null; TimeEntry?: string | null; RegHours?: string; OTimeHours?: string; Note?: string; IsAuto?: boolean; ClinicNum?: number | null; PtoDefNum?: number | null; PtoHours?: string; IsUnpaidProtectedLeave?: boolean };
  TimeCardMaintenanceCheckName: "ClockEventInFuture" | "DatesNoZeros" | "EmployeeMissingSupervisor" | "PreferenceTimeCardOvertimeFirstDayOfWeek" | "TablesWithClinicNumNegative" | "TimeCardRuleEmployeeNumInvalid";
  TimeCardMaintenanceCheckResult: { Check: Schemas["TimeCardMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Log: string };
  TimeCardManaged: { EmployeeNum: number; FName: string; LName: string; PayrollID: string; Total: number | null; Rate1: number | null; Rate1Overtime: number | null; Rate2: number | null; Rate2Overtime: number | null; Rate3: number | null; Rate3Overtime: number | null; Pto: number | null; ProtectedLeave: number | null; Errors: Array<{ Date: string; Kind: "NoClockOut" | "SeveralDays" }>; Note: string };
  TimeCardRule: { TimeCardRuleNum?: number; EmployeeNum?: number | null; OverHoursPerDay?: string; AfterTimeOfDay?: string; BeforeTimeOfDay?: string; IsOvertimeExempt?: boolean; MinClockInTime?: string; HasWeekendRate3?: boolean };
  TimeCardRuleCreate: { EmployeeNum?: number | null; OverHoursPerDay?: string; AfterTimeOfDay?: string; BeforeTimeOfDay?: string; IsOvertimeExempt?: boolean; MinClockInTime?: string; HasWeekendRate3?: boolean };
  TimeCardRuleUpdate: { EmployeeNum?: number | null; OverHoursPerDay?: string; AfterTimeOfDay?: string; BeforeTimeOfDay?: string; IsOvertimeExempt?: boolean; MinClockInTime?: string; HasWeekendRate3?: boolean };
  TimeCardRulesSaved: { Items: Array<Schemas["TimeCardRule"]> };
  TimeCardsManaged: { Items: Array<Schemas["TimeCardManaged"]> };
  TimeClockStatus: "Home" | "Lunch" | "Break";
  ToothChartDrawn: { Procedures: Array<{ ProcNum: number; ProcDate: string | null; CodeNum: number; ProcStatus: Schemas["ProcStatOfRow"]; ToothNum: string; ToothRange: string; Surf: string; IsLingualClassV: boolean; ProvNum: number | null; HideGraphics: boolean }>; ToothInitials: Array<Schemas["ToothInitial"]>; OrthoHardwares: Array<Schemas["OrthoHardware"]> };
  ToothInitial: { ToothInitialNum?: number; PatNum?: number | null; ToothNum?: string; InitialType?: Schemas["ToothInitialType"]; Movement?: number; DrawingSegment?: string; ColorDraw?: number; SecDateTEntry?: string | null; SecDateTEdit?: string | null; DrawText?: string };
  ToothInitialCreate: { PatNum: number | null; ToothNum: string; InitialType: Schemas["ToothInitialType"]; Movement?: number; DrawingSegment?: string; ColorDraw?: number; DrawText?: string };
  ToothInitialType: "Missing" | "Hidden" | "Primary" | "ShiftM" | "ShiftO" | "ShiftB" | "Rotate" | "TipM" | "TipB" | "Drawing" | "Text";
  ToothInitialUpdate: { PatNum?: number | null; ToothNum?: string; InitialType?: Schemas["ToothInitialType"]; Movement?: number; DrawingSegment?: string; ColorDraw?: number; DrawText?: string };
  ToothMarkType: "Missing" | "Hidden" | "Primary" | "ShiftM" | "ShiftO" | "ShiftB" | "Rotate" | "TipM" | "TipB";
  ToothMarks: { Items: Array<Schemas["ToothInitial"]> };
  ToothPaintingType: "None" | "Extraction" | "Implant" | "RCT" | "PostBU" | "FillingDark" | "FillingLight" | "CrownDark" | "CrownLight" | "BridgeDark" | "BridgeLight" | "DentureDark" | "DentureLight" | "Sealant" | "Veneer" | "Text" | "RetainedRoot" | "SpaceMaintainer" | "TextBelow";
  Transaction: { TransactionNum?: number; DateTimeEntry?: string | null; UserNum?: number | null; DepositNum?: number | null; PayNum?: number | null; SecUserNumEdit?: number | null; SecDateTEdit?: string | null; TransactionInvoiceNum?: number | null; NeedsReview?: boolean };
  TransactionEditWindow: { Transaction: Schemas["Transaction"]; WholeETag: string; Entries: Array<(Schemas["JournalEntry"]) & ({ AccountDescription: string; AcctType: Schemas["AccountType"] | null })>; UserName: string | null; UserNameEdit: string | null; IsReconciled: boolean; DateReconcile: string | null; Deposit: { DepositNum: number; DateDeposit: string | null; Amount: number } | null; Payment: { PayNum: number; PatNum: number; PayDate: string | null; PayAmt: number; LName: string; FName: string; Preferred: string; MiddleI: string } | null; InvoiceFileName: string | null; Covers: Schemas["Covers"] };
  TransactionInvoice: { TransactionInvoiceNum?: number; FileName?: string; InvoiceData?: string; FilePath?: string };
  TransactionSave: { TransactionNum?: number; AccountNumOrigin?: number | null; DateDisplayed: string; NeedsReview?: boolean; DepositNum?: number | null; PayNum?: null; Invoice?: Schemas["TransactionSaveInvoice"] | null; Entries: Array<Schemas["TransactionSaveEntry"]> };
  TransactionSaveEntry: { JournalEntryNum?: number | null; AccountNum: number; DebitAmt: number; CreditAmt: number; Memo?: string; CheckNumber?: string; Payee?: string; Notes?: string };
  TransactionSaveInvoice: { FileName: string; InvoiceData?: string; FilePath?: string };
  TransactionWhole: { Transaction: Schemas["Transaction"]; Entries: Array<Schemas["JournalEntry"]>; InvoiceFileName: string | null };
  TreatPlan: { TreatPlanNum?: number; PatNum?: number | null; DateTP?: string | null; Heading?: string; Note?: string; Signature?: string; SigIsTopaz?: boolean; ResponsParty?: number | null; DocNum?: number | null; TPStatus?: Schemas["TreatPlanStatus"]; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; UserNumPresenter?: number | null; TPType?: Schemas["TreatPlanType"]; SignaturePractice?: string; DateTSigned?: string | null; DateTPracticeSigned?: string | null; SignatureText?: string; SignaturePracticeText?: string; MobileAppDeviceNum?: number | null; DateTDeclined?: string | null; TreatPlanNumChosen?: number | null; ResponsPartyName?: Schemas["PatientNames"] | null; Document?: { DocNum: number; Description: string; IsFileThere: boolean | null } | null };
  TreatPlanBrief: { TreatPlanNum: number; TPStatus: Schemas["TreatPlanStatus"]; Heading: string; Note: string };
  TreatPlanChange: (Schemas["TreatPlanUpdate"]) & ({ ClearSignatures?: boolean });
  TreatPlanCreate: { PatNum: number | null; DateTP?: string | null; Heading?: string; Note?: string; ResponsParty?: number | null; DocNum?: number | null; UserNumPresenter?: number | null; TPType?: Schemas["TreatPlanType"] };
  TreatPlanEditProcedure: { ProcNum: number; ProcStatus: Schemas["ProcStatOfRow"]; Priority: number | null; CodeNum: number; ToothNum: string; ToothRange: string; Surf: string; IsLingualClassV: boolean; ProcNumLab: number | null; ProcDate: string | null; AptNum: number | null; AptStatus: Schemas["ApptStatus"] | null; PlannedAptNum: number | null; PlannedAptStatus: Schemas["ApptStatus"] | null; TreatPlanNums: Array<number> };
  TreatPlanEditWindow: { PatNum: number; TreatPlan: Schemas["TreatPlan"] | null; TreatPlanETag: string | null; TreatPlanNumUnassigned: number | null; HasDiscountPlan: boolean; Procedures: Array<Schemas["TreatPlanEditProcedure"]>; Covers: Schemas["Covers"] };
  TreatPlanModule: { PatNum: number; Patient: Schemas["Patient"]; AsOf: string; IsSortedByTooth: boolean; IsInStep: boolean; PatPlans: Array<{ PatPlanNum: number; Ordinal: number; InsSubNum: number; PlanNum: number; CarrierNum: number | null; PlanType: string }>; HasInvalidPatPlans: boolean; InvalidPatPlans: Array<Schemas["PatPlanInvalid"]>; DiscountPlanSub: Schemas["DiscountPlanSub"] | null; DiscountPlan: Schemas["DiscountPlan"] | null; TreatPlans: Array<Schemas["TreatPlanModulePlan"]>; Summary?: { Coverages: Array<Schemas["PatPlanBenefitsLeft"]>; DiscountPlanUsed: number | null }; PreAuths?: Array<{ ClaimNum: number; DateSent: string | null; ClaimStatus: string; PlanNum: number | null; CarrierNum: number | null; ClinicNum: number | null; MedType: Schemas["EnumClaimMedType"]; ProcNums: Array<number> }>; PopUps?: Array<Schemas["Popup"]>; ToothChart?: Schemas["ToothChartDrawn"]; ETags: Array<{ Resource: "treatplans" | "proctps"; Key: number; ETag: string }>; Covers: Schemas["Covers"] };
  TreatPlanModuleCoverage: { PlanNum: number; InsSubNum: number; HasEstimate: boolean; NoBillIns: boolean; InsEst: number; BaseEst: number; DeductibleApplied: number; IsZeroForFrequency: boolean; FrequencyNote: string };
  TreatPlanModulePart: "Summary" | "PreAuths" | "SavedRows" | "ToothChart" | "Signatures" | "PopUps";
  TreatPlanModulePlan: (Schemas["TreatPlanBrief"]) & ({ TPType: Schemas["TreatPlanType"]; DateTP: string | null; ResponsParty: number | null; ResponsPartyName: Schemas["PatientNames"] | null; DateTDeclined: string | null; TreatPlanNumChosen: number | null; UserNumPresenter: number | null; DocNum: number | null; IsFileThere: boolean | null; IsSignedByPatient: boolean; IsSignedByPractice: boolean; IsUnassigned: boolean; IsRowsLeftOut: boolean; Rows?: Array<Schemas["TreatPlanModuleRow"]>; SavedRows?: Array<Schemas["TreatPlanModuleSavedRow"]>; Signatures?: { Signature: string; SigIsTopaz: boolean; SignatureText: string; DateTSigned: string | null; SignaturePractice: string; SignaturePracticeText: string; DateTPracticeSigned: string | null } });
  TreatPlanModuleRow: (Schemas["TreatPlanRowBrief"]) & ({ ETag?: string; CodeNum: number; MedicalCode: string; ProcNumLab: number | null; ProcStatus: Schemas["ProcStatOfRow"]; ToothNum: string; ToothRange: string; Surf: string; IsLingualClassV: boolean; Dx: number | null; Prognosis: number | null; ProvNum: number | null; ClinicNum: number | null; DateTP: string | null; ProcDate: string | null; NoBillIns: boolean; AptNum: number | null; AptStatus: Schemas["ApptStatus"] | null; PlannedAptNum: number | null; FeeAmt: number; CatPercUCR: number; TaxAmt: number; ProcDiscount: number; DiscountPlanAmt: number | null; IsOverFrequency: boolean; IsOverAnnualMax: boolean; WriteOff: number; FeeAllowed: number | null; Coverages: Array<Schemas["TreatPlanModuleCoverage"]>; PatAmt: number; PatAmtWithoutMax: number; EstimateDate: string; IsByAppointment: boolean; EstimateNotes: string; HasSubstCode: boolean; PreAuthNeed: "Carrier" | "Practice" | null });
  TreatPlanModuleSavedRow: (Schemas["ProcTP"]) & ({ IsDone: boolean; AptNum: number | null; AptStatus: Schemas["ApptStatus"] | null; PlannedAptNum: number | null; IsLingualClassV: boolean; HasSubstCode: boolean; ProcNumLab: number | null });
  TreatPlanNew: (Schemas["TreatPlanCreate"]) & ({ ProcNums?: Array<number>; MakeActive?: boolean });
  TreatPlanRowBrief: { ProcNum: number; Priority: number | null };
  TreatPlanRowShown: { ProcNum: number; Descript: string; FeeAmt: number; PriInsAmt?: number; SecInsAmt?: number; Discount?: number; PatAmt: number; Prognosis?: string; Dx?: string; ProcAbbr?: string; FeeAllowed?: number; TaxAmt?: number; ProvNum?: number; DateTP?: string; ClinicNum?: number; CatPercUCR?: number };
  TreatPlanSignBox: { SignatureText?: string; Strokes?: Schemas["TreatPlanStrokes"]; BoxWidth?: number; BoxHeight?: number; Digital?: boolean; DigitalAt?: string; SignerByDomain?: boolean; Topaz?: { Signature: string; KeyText: string; StoredAgain?: boolean }; Clear?: boolean };
  TreatPlanSignature: { Signer?: "Patient" | "Practice"; Strokes?: Array<Array<Array<number>>>; BoxWidth?: number; BoxHeight?: number; SignatureText?: string; Patient?: Schemas["TreatPlanSignBox"]; Practice?: Schemas["TreatPlanSignBox"]; ResponsParty?: number | null; ExpectedPatAmt?: number; ExpectedKeyText?: string; ClinicNum?: number; Pdf?: string; PdfFileKey?: string; NoCopy?: boolean };
  TreatPlanSigned: (Schemas["TreatPlan"]) & ({ ArchiveProblem?: string | null; ChoiceProblem?: string | null; DeclinedTreatPlanNums?: Array<number>; ChangedTreatPlanNums?: Array<number>; ActiveTreatPlanNum?: number | null });
  TreatPlanStatus: "Saved" | "Active" | "Inactive";
  TreatPlanStrokes: Array<Array<Array<number>>>;
  TreatPlanType: "Insurance" | "Discount";
  TreatPlanUpdate: { DateTP?: string | null; Heading?: string; Note?: string; ResponsParty?: number | null; DocNum?: number | null; UserNumPresenter?: number | null; TPType?: Schemas["TreatPlanType"] };
  TreatPlansInStep: { Changed: boolean; EstimatesProblem?: string | null; ActiveTreatPlanNum: number | null; UnassignedTreatPlanNum: number | null };
  TreatmentArea: "None" | "Surf" | "Tooth" | "Mouth" | "Quad" | "Sextant" | "Arch" | "ToothRange";
  TreatmentUrgency: "Unknown" | "NoProblems" | "NeedsCare" | "Urgent";
  TrustedEtransTypes: "None" | "RealTimeEligibility";
  USPSAlphaStateCode: "AL" | "AK" | "AZ" | "AR" | "CA" | "CO" | "CT" | "DE" | "DC" | "FL" | "GA" | "HI" | "ID" | "IL" | "IN" | "IA" | "KS" | "KY" | "LA" | "ME" | "MD" | "MA" | "MI" | "MN" | "MS" | "MO" | "MT" | "NE" | "NV" | "NH" | "NJ" | "NM" | "NY" | "NC" | "ND" | "OH" | "OK" | "OR" | "PA" | "RI" | "SC" | "SD" | "TN" | "TX" | "UT" | "VT" | "VA" | "WA" | "WV" | "WI" | "WY" | "AS" | "FM" | "GU" | "MH" | "MP" | "PW" | "PR" | "UM" | "VI";
  Ucum: { UcumNum?: number; UcumCode?: string; Description?: string; IsInUse?: boolean };
  UcumList: { Items: Array<Schemas["Ucum"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  UnallocatedSplit: { PatNum: number; SplitAmt: number; ProcNum?: number | null; AdjNum?: number | null; PayPlanNum?: number | null; PayPlanChargeNum?: number | null };
  UserGroup: { UserGroupNum?: number; Description?: string; IsFromCentralManager?: boolean };
  UserGroupCreate: { Description: string };
  UserGroupList: { Items: Array<Schemas["UserGroup"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  UserGroupUpdate: { Description?: string };
  UserOdFkeyType: "ImageCategoryExpanded" | "ClinicLast" | "WikiHomePage" | "AutoNoteExpandedCats" | "TaskCollapse" | "CommlogPersistClearNote" | "CommlogPersistClearEndDate" | "CommlogPersistUpdateDateTimeWithNewPatient" | "PerioCurrentExamOnly" | "SmsGroupBy" | "TaskListBlock" | "Program" | "SuppressLogOffMessage" | "AcctProcBreakdown" | "ProgramUserName" | "ProgramPassword" | "Dashboard" | "UserTheme" | "DynamicChartLayout" | "PerioAutoAdvanceFacialsFirst" | "LogOffTimerOverride" | "ReceivedSupplyOrders" | "ToothChartUsesDiffColorByProv" | "ShowAutomatedCommlog" | "QueryMonitorHasStackTraces" | "WikiSearchIncludeContent" | "TaskBlockedMakeSound" | "ImageSelectorWidth" | "DefaultMapSetting" | "DefaultTestingTeamJM" | "PerioShowCurrentProbingOnly" | "PatientFormsView";
  UserOdPref: { UserOdPrefNum?: number; UserNum?: number | null; Fkey?: number; FkeyType?: Schemas["UserOdFkeyType"]; ValueString?: string; ClinicNum?: number | null };
  UserOdPrefList: { Items: Array<Schemas["UserOdPref"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  Userod: { UserNum?: number; UserName?: string; EmployeeNum?: number | null; ClinicNum?: number | null; ProvNum?: number | null; IsHidden?: boolean; TaskListInBox?: number | null; AnesthProvType?: number; DefaultHidePopups?: boolean; PasswordIsStrong?: boolean; ClinicIsRestricted?: boolean; InboxHidePopups?: boolean; DateTFail?: string | null; FailedAttempts?: number; DomainUser?: string; IsPasswordResetRequired?: boolean; DateTLastLogin?: string | null; DisplayName?: string; IsFromCentralManager?: boolean };
  UserodApptView: { UserodApptViewNum?: number; UserNum?: number | null; ClinicNum?: number | null; ApptViewNum?: number | null };
  UserodApptViewList: { Items: Array<Schemas["UserodApptView"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  UserodErxId: { ClinicNum: number | null; ValueString: string };
  UserodList: { Items: Array<Schemas["Userod"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  UserodPasswordHash: string;
  UserodSaveRequest: { UserNum?: number | null; UserName?: string; EmployeeNum?: number | null; ClinicNum?: number | null; ProvNum?: number | null; IsHidden?: boolean; DomainUser?: string | null; IsPasswordResetRequired?: boolean; UserGroupNums?: Array<number>; ClinicIsRestricted?: boolean; ClinicNums?: Array<number>; LogOffAfterMinutes?: number | null; ErxUserIds?: Array<Schemas["UserodErxId"]>; AlertCategoryNums?: Array<number>; AlertClinicNums?: Array<number>; BadgeId?: string | null; PasswordHash?: Schemas["UserodPasswordHash"]; IsStrong?: boolean; Confirm?: Array<"erx_ids_in_use" | "acts_for_client"> };
  UserodSaved: { UserNum: number; KeptClinicNums: Array<number> };
  UserodWhole: { Userod: Schemas["Userod"]; UserGroupNums: Array<number>; ClinicIsRestricted: boolean; ClinicNums: Array<number>; LogOffAfterMinutes: number | null; ErxUserIds: Array<Schemas["UserodErxId"]>; AlertCategoryNums: Array<number>; AlertClinicNums: Array<number>; HasPassword: boolean; HasBadge: boolean };
  VaccineAction: "Add" | "Delete" | "Update";
  VaccineAdministrationNote: "NewRecord" | "HistoricalSourceUnknown" | "HistoricalOtherProvider" | "HistoricalParentsWrittenRecord" | "HistoricalParentsRecall" | "HistoricalOtherRegistry" | "HistoricalBirthCertificate" | "HistoricalSchoolRecord" | "HistoricalPublicAgency";
  VaccineAdministrationRoute: "None" | "Intradermal" | "Intramuscular" | "Nasal" | "Intravenous" | "Oral" | "Other" | "Subcutaneous" | "Transdermal";
  VaccineAdministrationSite: "None" | "LeftThigh" | "LeftArm" | "LeftDeltoid" | "LeftGluteousMedius" | "LeftVastusLateralis" | "LeftLowerForearm" | "RightArm" | "RightThigh" | "RightVastusLateralis" | "RightGluteousMedius" | "RightDeltoid" | "RightLowerForearm";
  VaccineCompletionStatus: "Complete" | "Refused" | "NotAdministered" | "PartiallyAdministered";
  VaccineDef: { VaccineDefNum?: number; CVXCode?: string; VaccineName?: string; DrugManufacturerNum?: number | null };
  VaccineDefCreate: { CVXCode: string; VaccineName: string; DrugManufacturerNum: number | null };
  VaccineDefUpdate: { CVXCode?: string; VaccineName?: string; DrugManufacturerNum?: number | null };
  VaccineObs: { VaccineObsNum?: number; VaccinePatNum?: number | null; ValType?: Schemas["VaccineObsType"]; IdentifyingCode?: Schemas["VaccineObsIdentifier"]; ValReported?: string; ValCodeSystem?: Schemas["VaccineObsValCodeSystem"]; VaccineObsNumGroup?: number | null; UcumCode?: string; DateObs?: string | null; MethodCode?: string };
  VaccineObsIdentifier: "DatePublished" | "DatePresented" | "DatePrecautionExpiration" | "Precaution" | "DatePrecautionEffective" | "TypeOf" | "FundsPurchasedWith" | "DoseNumber" | "NextDue" | "DateDue" | "DateEarliestAdminister" | "ReasonForcast" | "Reaction" | "ComponentType" | "TakeResponseType" | "DateTakeResponse" | "ScheduleUsed" | "Series" | "DoseValidity" | "NumDosesPrimary" | "StatusInSeries" | "DiseaseWithImmunity" | "Indication" | "FundPgmEligCat" | "DocumentType";
  VaccineObsSave: { VaccineObsNum?: number | null; ValType?: Schemas["VaccineObsType"]; IdentifyingCode?: Schemas["VaccineObsIdentifier"]; ValReported?: string; ValCodeSystem?: Schemas["VaccineObsValCodeSystem"]; UcumCode?: string; DateObs?: string | null; MethodCode?: string; Group?: number };
  VaccineObsType: "Coded" | "Dated" | "Numeric" | "Text" | "DateAndTime";
  VaccineObsValCodeSystem: "CVX" | "HL70064" | "SCT";
  VaccinePat: { VaccinePatNum?: number; VaccineDefNum?: number | null; DateTimeStart?: string | null; DateTimeEnd?: string | null; AdministeredAmt?: number; DrugUnitNum?: number | null; LotNumber?: string; PatNum?: number | null; Note?: string; FilledCity?: string; FilledST?: string; CompletionStatus?: Schemas["VaccineCompletionStatus"]; AdministrationNoteCode?: Schemas["VaccineAdministrationNote"]; UserNum?: number | null; ProvNumOrdering?: number | null; ProvNumAdminister?: number | null; DateExpire?: string | null; RefusalReason?: Schemas["VaccineRefusalReason"]; ActionCode?: Schemas["VaccineAction"]; AdministrationRoute?: Schemas["VaccineAdministrationRoute"]; AdministrationSite?: Schemas["VaccineAdministrationSite"]; Observations?: Array<Schemas["VaccineObs"]> };
  VaccinePatList: { Items: Array<Schemas["VaccinePat"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  VaccinePatSave: { VaccinePatNum?: number | null; VaccineDefNum?: number | null; DateTimeStart?: string | null; DateTimeEnd?: string | null; AdministeredAmt?: number; DrugUnitNum?: number | null; LotNumber?: string; Note?: string; FilledCity?: string; FilledST?: string; CompletionStatus?: Schemas["VaccineCompletionStatus"]; AdministrationNoteCode?: Schemas["VaccineAdministrationNote"]; ProvNumOrdering?: number | null; ProvNumAdminister?: number | null; DateExpire?: string | null; RefusalReason?: Schemas["VaccineRefusalReason"]; ActionCode?: Schemas["VaccineAction"]; AdministrationRoute?: Schemas["VaccineAdministrationRoute"]; AdministrationSite?: Schemas["VaccineAdministrationSite"]; PatNum?: number; Observations: Array<Schemas["VaccineObsSave"]> };
  VaccinePatWhole: (Schemas["VaccinePat"]) & ({ Observations?: Array<Schemas["VaccineObs"]> });
  VaccineRefusalReason: "None" | "ParentalDecision" | "ReligiousExemption" | "Other" | "PatientDecision";
  VerifyTypes: "None" | "InsuranceBenefit" | "PatientEnrollment";
  Vitalsign: { VitalsignNum?: number; PatNum?: number | null; Height?: number; Weight?: number; BpSystolic?: number; BpDiastolic?: number; DateTaken?: string | null; HasFollowupPlan?: boolean; IsIneligible?: boolean; Documentation?: string; ChildGotNutrition?: boolean; ChildGotPhysCouns?: boolean; WeightCode?: string; HeightExamCode?: string; WeightExamCode?: string; BMIExamCode?: string; EhrNotPerformedNum?: number | null; PregDiseaseNum?: number | null; BMIPercentile?: number; Pulse?: number; AgeYears?: number | null; AgeMonths?: number | null };
  WaitingPatient: { AptNum: number; PatNum: number; LName: string; FName: string; Preferred: string; Op: number | null; AptDateTime: string; DateTimeArrived: string };
  WaitingRoom: { Items: Array<Schemas["WaitingPatient"]>; Covers: Schemas["Covers"] };
  WhenEmailTaken: "Refuse" | "LeaveOut";
  WhiteSpaceColumn: "appointment.Note" | "commlog.Note" | "procnote.Note" | "patient.FamFinUrgNote" | "patient.AddrNote" | "patfield.FieldValue" | "insplan.PlanNote" | "inssub.SubscNote";
  WhiteSpaceResult: { Mode: "Check" | "Breakdown" | "Fix"; NumberFound: number; Columns: Array<{ Column: Schemas["WhiteSpaceColumn"]; Tabs: number; Newlines: number; Spaces: number; Mixed: number; RowsSigned: number; RowsChanged: number }>; Log: string };
  WorkflowAlert: { AlertNum: number; Kind: Schemas["WorkflowAlertKind"]; Severity: Schemas["WorkflowAlertSeverity"]; State: Schemas["WorkflowAlertState"]; Title: string; Detail?: string | null; Code?: string | null; Source?: string | null; JobNum?: number | null; RunNum?: number | null; Resource?: string | null; ClinicNum?: number | null; RecipientUserNum?: number | null; RecipientUserGroupNum?: number | null; RecipientPermission?: string | null; Occurrences: number; DateTimeRaised: string; DateTimeLastOccurred?: string; AcknowledgedByUserNum?: number | null; DateTimeAcknowledged?: string | null; AcknowledgeNote?: string | null; DateTimeResolved?: string | null; ResolvedBy?: "Automatic" | "Person" | null; ResolvedByUserNum?: number | null; ResolveNote?: string | null; TaskNum?: number | null; Action?: "OpenDelivery" | "OpenMailing" | "OpenClaim" | "OpenEra" | "OpenTask" | "CompleteAttachments" | "OpenIntervention" | "OpenPayer" | "OpenSetup" | "OpenAppointment" | "OpenPatient" | "OpenTreatPlan" | "OpenMedLab" | null; ActionKeys?: { DeliveryNum?: number | null; MailingNum?: number | null; ClaimNum?: number | null; EtransNum?: number | null; TaskNum?: number | null; ProcNum?: number | null; PatNum?: number | null; AptNum?: number | null; MedLabNum?: number | null; JobNum?: number | null; CarrierNum?: number | null; EmailAddressNum?: number | null; ClearinghouseNum?: number | null; SetupWindow?: "Clearinghouses" | "Clearinghouse" | "ClearinghousePayers" | "WorkflowSetup" | "ElectronicBilling" | "PreferencesAccount" | "PreferencesFamily" | "PreferencesTreatPlan" | "ScheduledProcesses" | "PaymentTypes" | "PracticeInfo" | "Providers" | "Carrier" | "CommunicationSettings" | "HieSetup" | "FrontDeskDevices" | "EmailAddress" | "TimeSynchronization" | null } | null; References?: Array<Schemas["RecordReference"]>; For?: { ProvNum?: number | null; UserNum?: number | null } | null };
  WorkflowAlertKind: "JobFailed" | "JobFailing" | "ItemsFailing" | "AdapterBroken" | "NeedsPerson" | "ReplyValidationFailed" | "DeliveryFailed" | "ProviderDown" | "SubscriptionFailing" | "SendingStopped" | "UnusualActivity" | "PredeterminationNotSent" | "Reminder" | "Stock";
  WorkflowAlertList: { Items: Array<Schemas["WorkflowAlert"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowAlertSeverity: "Info" | "Warning" | "Error";
  WorkflowAlertState: "Open" | "Acknowledged" | "Resolved";
  WorkflowBillingChargeRun: { RunNum: number; JobNum: number; JobType: "RepeatingCharges" | "PayPlanCharges" | "RecurringCharges" | "FamilyBalancer" | "FinanceCharges" | "LateCharges"; Trigger?: "Schedule" | "Manual"; Tool?: "IncomeTransferFifo" | "IncomeTransferRigorous" | "RecreateSplits" | "InsuranceOverpayments" | null; State: Schemas["WorkflowRunState"]; Waiting?: string | null; DateTimeStart?: string | null; DateTimeEnd?: string | null; Total: number; Done: number; ProceduresAdded?: number; ClaimsAdded?: number; PlansCharged?: number; ChargesIssued?: number; Charged?: number; AmountCharged?: number; Declined?: number; Failed?: number; InDoubt?: number; FailEmailsSent?: number; FailEmailsNotSent?: number; IsUndo?: boolean; Kind?: "Finance" | "Billing" | null; ChargeDate?: string | null; AdjustmentsMade?: number; AdjustmentsTotal?: number; AdjustmentsDeleted?: number; SkippedPatNums?: Array<number>; SkippedPatients?: Array<Schemas["WorkflowSkippedPatient"]>; PaidSince?: number; PaidSincePatNums?: Array<number>; LeftOut?: Array<Schemas["WorkflowLeftOutAccount"]>; CanContinue?: boolean; Failures?: Array<{ PatNum: number; Code: string; Reason: string; LedgerSaveNum?: number | null }>; PaymentsMade?: number; Output?: Array<string>; References?: Array<Schemas["RecordReference"]>; Message?: string | null };
  WorkflowCalendar: { ClinicNum?: number | null; UsePracticeCalendar?: boolean; TimeZone: string; QuietHours: Array<Schemas["WorkflowQuietHours"]>; Channels: Array<Schemas["WorkflowChannel"]>; QuietDates?: Array<string>; DateTimeModified?: string | null };
  WorkflowCalendarUpdate: { UsePracticeCalendar?: boolean; QuietHours?: Array<Schemas["WorkflowQuietHours"]>; Channels?: Array<Schemas["WorkflowChannel"]>; QuietDates?: Array<string> };
  WorkflowChannel: "Text" | "Email" | "Fax" | "Voice" | "Task";
  WorkflowDayOfWeek: "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
  WorkflowFamilyBalancerRequest: { Tool: "IncomeTransferFifo" | "IncomeTransferRigorous" | "RecreateSplits" | "InsuranceOverpayments"; PatNum?: number | null; DateChangedSince?: string | null; DateIncomeTransfer?: string | null; DateAsOf?: string | null; DeleteTransfers?: boolean; DatePay?: string | null; PayTypeDefNum?: number | null; ClinicNum?: number | null };
  WorkflowFinanceChargeRequest: { Kind?: "Finance" | "Billing"; ChargeDate?: string; AgeOfAccount?: "Over30" | "Over60" | "Over90"; BillingTypes?: Array<number>; APR?: number; AtLeast?: number; OnlyIfOver?: number; IsCompound?: boolean; BillingChargeAmount?: number; ExcludeInsPending?: boolean; DaysInsPendingExclude?: number; ExcludeBadAddresses?: boolean; ExcludeInactive?: boolean; ExcludeWithoutTruthInLending?: boolean; ExcludeLessThan?: number; IgnoreInPerson?: boolean; ExcludeNotBilledSince?: string | null; ProvNum?: number | null; ContinueRunNum?: number; Answers?: Record<string, "Yes" | "No"> };
  WorkflowFrequencyCheck: { AptNum: number; PatNum: number; AptDateTime: string; State: "Waiting" | "Read" | "ReadEarlier" | "Unread" | "Missed"; DateTimeAsked?: string | null; DateTimeRead?: string | null; PatientOwes: number; Lines: Array<Schemas["WorkflowFrequencyLine"]>; References?: Array<Schemas["RecordReference"]> };
  WorkflowFrequencyCheckList: { Items: Array<Schemas["WorkflowFrequencyCheck"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowFrequencyLimit: { Quantity: number; Period: "Months" | "Years" | "ServiceYear" | "CalendarYear" | "Last12Months" | "Lifetime" | "Days" | "Other"; Periods: number; Per: "Patient" | "Tooth" | "Quadrant" | "Arch"; AgeMin?: number | null; AgeMax?: number | null; Held: boolean };
  WorkflowFrequencyLine: { ProcNum: number; PlanNum?: number | null; ProcCode: string; ToothNum?: string; Surf?: string; Limit?: Schemas["WorkflowFrequencyLimit"] | null; Services?: Array<Schemas["WorkflowFrequencyService"]>; Remaining?: number | null; Over: boolean; How: "Estimate" | "Override" | "Check" | "None"; InsEst?: number | null; PatientPortion?: number | null; CheckReason?: "NoTooth" | "NoQuadrant" | "NotHeld" | "NotCovered" | null; Reason?: string | null; CheckByHand?: boolean };
  WorkflowFrequencyService: { Date: string; ToothNum?: string; Surf?: string; ProcNum?: number | null };
  WorkflowHieExportFolder: { Usable: boolean; Reason: "None" | "NotValid" | "NotShared" | "NotFound" | "NotWritable"; Message?: string };
  WorkflowHieExportFolderCheck: { PathExportCCD: string };
  WorkflowItemOutcome: "Sent" | "Done" | "Skipped" | "Deferred" | "Failed" | "Pending";
  WorkflowItemReason: "None" | "NoTextConsent" | "NoEmailConsent" | "OptedOut" | "QuietHours" | "AlreadySent" | "NoAddress" | "InvalidAddress" | "NotEligible" | "AppointmentChanged" | "Booked" | "Replied" | "Paid" | "PatientInactive" | "Deceased" | "SendingDisabled" | "NotOnTestAllowlist" | "ClosedDate" | "TooLate" | "LimitReached" | "ChannelUnavailable" | "DoNotContact" | "MessagedRecently" | "InConversation" | "AlreadyKnown" | "NotTextable" | "BookedOnline" | "CheckUnavailable" | "ProviderRejected" | "ProviderUnavailable" | "TemplateMissing" | "RenderFailed" | "PayerUnreachable" | "NeedsPerson" | "ValidationFailed" | "InternalError";
  WorkflowJob: { JobNum: number; JobType: string; Name: string; Description?: string | null; ClinicNum?: number | null; Enabled: boolean; Trigger: Schemas["WorkflowTrigger"]; TriggerFrom?: "Job" | "Practice"; Settings: Record<string, unknown>; StartAt: string; State: Schemas["WorkflowJobState"]; LastRunNum?: number | null; LastRunAt?: string | null; LastRunState?: Schemas["WorkflowRunState"] | null; NextRunAt?: string | null; Availability?: Schemas["WorkflowJobTypeAvailability"]; DateTimeCreated?: string; DateTimeModified?: string; ModifiedByUserNum?: number | null; ActsAsUserNum?: number | null };
  WorkflowJobCategory: "Messaging" | "Scheduling" | "Insurance" | "Claims" | "Billing" | "Patients" | "Practice";
  WorkflowJobCreate: { JobType: string; Name: string; Description?: string; ClinicNum?: number | null; Enabled?: boolean; Trigger: Schemas["WorkflowTrigger"]; Settings?: Record<string, unknown>; StartAt?: string; ActsAsUserNum?: number | null };
  WorkflowJobList: { Items: Array<Schemas["WorkflowJob"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowJobState: "Idle" | "Running" | "Failing" | "Paused";
  WorkflowJobType: { JobType: string; Title: string; Description: string; Category: Schemas["WorkflowJobCategory"]; Availability: Schemas["WorkflowJobTypeAvailability"]; BillingWrite?: boolean; Triggers: Array<Schemas["WorkflowTriggerKind"]>; EventTypes?: Array<string>; Channels?: Array<Schemas["WorkflowChannel"]>; Steps?: Array<{ Step: string; Title: string }>; Variables?: Array<Schemas["WorkflowVariable"]>; SettingsSchema: Record<string, unknown>; DefaultSettings?: Record<string, unknown>; AllowsMultiple?: boolean };
  WorkflowJobTypeAvailability: "Available" | "WaitingForBillingEngine" | "Unconfigured";
  WorkflowJobTypeList: { Items: Array<Schemas["WorkflowJobType"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowJobUpdate: { Name?: string; Description?: string; ClinicNum?: number | null; Enabled?: boolean; Trigger?: Schemas["WorkflowTrigger"]; Settings?: Record<string, unknown>; StartAt?: string; ActsAsUserNum?: number | null };
  WorkflowLateChargeRequest: { ChargeDate?: string; DaysFrom?: number; DaysTo?: number; BillingTypes?: Array<number>; Percent?: number; MinCharge?: number; MaxCharge?: number; ExcludeLessThan?: number; ExcludeWithoutTruthInLending?: boolean; ExcludeExistingLateCharges?: boolean; ProvNum?: number | null; ContinueRunNum?: number };
  WorkflowLeftOutAccount: { PatNum: number; Code: string; Reason: string; References: Array<Schemas["RecordReference"]> };
  WorkflowPatientName: { LName: string; FName: string; MiddleI: string; Preferred: string };
  WorkflowPredetermination: { ProcNum: number; PatNum: number; State: Schemas["WorkflowPredeterminationState"]; Decision: Schemas["WorkflowPredeterminationDecision"] | null; DecidedByUserNum: number | null; DateTDecided: string | null; ClaimNum: number | null; DateSent: string | null; DateExpected: string | null; DateAnswered: string | null; PlanPays: number | null; PatientPays: number | null; DateLapses: string | null; PayerNotes: string | null; MayHaveBeenSent?: boolean };
  WorkflowPredeterminationDecide: { PatNum: number; ProcNums: Array<number>; Decision: Schemas["WorkflowPredeterminationDecision"] };
  WorkflowPredeterminationDecision: "Yes" | "No";
  WorkflowPredeterminationList: { Items: Array<Schemas["WorkflowPredetermination"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowPredeterminationState: "Waiting" | "Declined" | "Sent" | "Answered" | "Lapsed" | "DeclinedOption";
  WorkflowPreview: { JobNum: number; AsOf: string; Counts: Schemas["WorkflowRunCounts"]; Items: Array<Schemas["WorkflowPreviewItem"]>; Next: Schemas["NextLink"] };
  WorkflowPreviewItem: { PatNum?: number | null; PatientName?: string | null; Resource?: string | null; Step?: string | null; Channel?: Schemas["WorkflowChannel"] | null; Recipient?: string | null; TemplateNum?: number | null; Outcome: "WouldSend" | "WouldDo" | "WouldSkip" | "WouldDefer"; Reason?: Schemas["WorkflowItemReason"] | null; ScheduledFor?: string | null; Subject?: string | null; Text?: string | null };
  WorkflowPreviewRequest: { AsOf?: string; Settings?: Record<string, unknown>; IncludeText?: boolean };
  WorkflowQuietHours: { DayOfWeek: Schemas["WorkflowDayOfWeek"]; Start: string; End: string };
  WorkflowRecurringChargeAttempt: { RecurringChargeNum: number; CreditCardNum: number; PatNum: number; Reference: string; ChargeStatus: "NotYetCharged" | "ChargeSuccessful" | "ChargeFailed" | "ChargeDeclined"; InDoubt?: boolean; PayNum?: number; ChargeAmt?: number; DateTimeCharge?: string; DateNextDue?: string | null };
  WorkflowRecurringChargeDue: { CreditCardNum: number; PatNum: number; PatientName?: Schemas["WorkflowPatientName"]; Guarantor: number; ClinicNum: number; PayPlanNum?: number; FamBal?: number; PayPlanDue?: number; TotalDue?: number; RepeatAmt?: number; ChargeAmt: number; CanChargeWhenNoBal: boolean; ChargeDate: string; DateLastCharged?: string | null; CardLast4?: string | null; IsAch?: boolean; IsRecurringActive?: boolean; ProgramNum: number; ProcessorUsable: boolean; InDoubtRecurringChargeNum?: number | null };
  WorkflowRecurringChargeDueList: { Items: Array<Schemas["WorkflowRecurringChargeDue"]>; Covers?: Schemas["Covers"]; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowRecurringChargeHistory: { Items: Array<Schemas["WorkflowRecurringChargeHistoryRow"]>; Count: number; Offset: number; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"]; Covers: Schemas["Covers"] };
  WorkflowRecurringChargeHistoryRow: { RecurringChargeNum: number; CreditCardNum: number; PatNum: number; PatientName: Schemas["WorkflowPatientName"] | null; ClinicNum: number; DateTimeCharge: string | null; ChargeStatus: "NotYetCharged" | "ChargeSuccessful" | "ChargeFailed" | "ChargeDeclined"; InDoubt: boolean; UserNum: number | null; FamBal: number; PayPlanDue: number; TotalDue: number; RepeatAmt: number; ChargeAmt: number; PayNum: number | null; PaymentExists: boolean; ErrorMsg: string };
  WorkflowRun: { RunNum: number; JobNum: number; JobType: string; ClinicNum?: number | null; State: Schemas["WorkflowRunState"]; Trigger: "Schedule" | "Event" | "Manual" | "Retry"; TriggerEventNum?: number | null; StartedByUserNum?: number | null; Note?: string | null; DateTimeQueued?: string; DateTimeStart?: string | null; DateTimeEnd?: string | null; Counts: Schemas["WorkflowRunCounts"]; Errors?: Array<Schemas["WorkflowRunError"]>; AlertNum?: number | null };
  WorkflowRunCounts: { Considered?: number; Sent?: number; Done?: number; Skipped?: number; Deferred?: number; Failed?: number };
  WorkflowRunError: { Code: string; Message: string; DateTimeOccurred?: string };
  WorkflowRunItem: { RunItemNum: number; RunNum: number; JobNum: number; JobType?: string; JobName?: string; PatNum?: number | null; AptNum?: number | null; RecallNum?: number | null; ClaimNum?: number | null; Resource?: string | null; Step?: string | null; Channel?: Schemas["WorkflowChannel"] | null; Recipient?: string | null; Outcome: Schemas["WorkflowItemOutcome"]; Reason: Schemas["WorkflowItemReason"]; ReasonDetail?: string | null; References?: Array<Schemas["RecordReference"]>; DedupKey?: string; TemplateNum?: number | null; MessageResource?: string | null; TaskNum?: number | null; ScheduledFor?: string | null; DateTimeOccurred: string };
  WorkflowRunItemList: { Items: Array<Schemas["WorkflowRunItem"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowRunList: { Items: Array<Schemas["WorkflowRun"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowRunState: "Queued" | "Running" | "Succeeded" | "PartlySucceeded" | "Failed" | "Cancelled";
  WorkflowSchedule: { Kind: "Interval" | "Daily" | "Weekly" | "Monthly"; Every?: string | null; Times?: Array<string>; DaysOfWeek?: Array<Schemas["WorkflowDayOfWeek"]>; DaysOfMonth?: Array<number>; WindowStart?: string | null; WindowEnd?: string | null; SkipClosedDates?: boolean };
  WorkflowSending: { Enabled: boolean; Mode: "Live" | "TestOnly"; StopsManualMessages: boolean; TestRecipients?: Array<string>; Reason?: string | null; DateTimeChanged?: string | null; ChangedByUserNum?: number | null };
  WorkflowSendingUpdate: { Enabled?: boolean; Mode?: "Live" | "TestOnly"; StopsManualMessages?: boolean; TestRecipients?: Array<string>; Reason?: string | null };
  WorkflowSkippedPatient: { PatNum: number; References: Array<Schemas["RecordReference"]> };
  WorkflowStatementBillingOptions: { ClinicNums?: Array<number>; UseClinicDefaults?: boolean; LastStatementBefore?: string | null; AgeOfAccount?: "Any" | "Over30" | "Over60" | "Over90"; BillingTypes?: Array<number>; InsFilingCodes?: "None" | "All" | "Chosen"; InsFilingCodeNums?: Array<number>; ExcludeBadAddresses?: boolean; ExcludeNegative?: boolean; ExcludeLessThan?: number; ExcludeInactive?: boolean; IgnoreInPerson?: boolean; IncludeChanged?: boolean; ExcludeInsPending?: boolean; DaysInsPendingExclude?: number; ExcludeIfUnsentProcs?: boolean; SuperFamily?: boolean; SinglePatient?: boolean; Intermingled?: boolean; DateRangeFrom?: string | null; DateRangeTo?: string | null; ShowTransSinceBalZero?: boolean; IsServiceDateView?: boolean; Note?: string | null };
  WorkflowStatementMailing: { MailingNum: number; RunNum: number; ClinicNum?: number | null; State: Schemas["WorkflowStatementMailingState"]; StatementNums: Array<number>; Pages: number; AlertNum?: number | null; DateTimeCreated: string; PrintedByUserNum?: number | null; DateTimePrinted?: string | null; MailedByUserNum?: number | null; DateMailed?: string | null; CancelReason?: string | null };
  WorkflowStatementMailingList: { Items: Array<Schemas["WorkflowStatementMailing"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowStatementMailingState: "Waiting" | "Printed" | "Mailed" | "Cancelled";
  WorkflowStatementRun: { RunNum: number; JobNum: number; Kind: "Scheduled" | "Create" | "Send"; State: Schemas["WorkflowRunState"]; Waiting?: string | null; Step?: "Aging" | "Create" | "Send" | null; DateTimeStart?: string | null; DateTimeEnd?: string | null; StatementsTotal: number; StatementsDone: number; Created: number; CreatedByClinic?: Array<{ ClinicNum: number; Created: number }>; StatementNumsCreated?: Array<number>; StatementNumsForEmail?: Array<number>; Printed: number; Emailed: number; SentElectronically: number; Skipped: Array<{ StatementNum: number; PatNum: number; Reason: Schemas["WorkflowItemReason"]; Detail?: string | null }>; LeftOut?: Array<Schemas["WorkflowLeftOutAccount"]>; MailingNum?: number | null; Files?: Array<{ FileNum: number; ClinicNum: number; FileName: string; Statements: number }>; Message?: string | null };
  WorkflowTemplate: { TemplateNum: number; JobNum?: number | null; Step?: string | null; Name?: string; Channel: Schemas["WorkflowChannel"]; Language: string; Subject?: string | null; Body: string; BodyHtml?: string | null; Variables?: Array<Schemas["WorkflowVariable"]>; DateTimeModified?: string; ModifiedByUserNum?: number | null };
  WorkflowTemplateCreate: { JobNum?: number | null; Step?: string | null; Name?: string; Channel: Schemas["WorkflowChannel"]; Language?: string; Subject?: string | null; Body: string; BodyHtml?: string | null };
  WorkflowTemplateList: { Items: Array<Schemas["WorkflowTemplate"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] };
  WorkflowTemplatePreview: { Subject?: string | null; Body: string; BodyHtml?: string | null; Length?: number; Segments?: number | null; MissingVariables?: Array<string>; UnknownVariables?: Array<string> };
  WorkflowTemplatePreviewRequest: { PatNum?: number | null; AptNum?: number | null; RecallNum?: number | null; ClaimNum?: number | null; Subject?: string | null; Body?: string | null; BodyHtml?: string | null };
  WorkflowTemplateUpdate: { Name?: string; Language?: string; Subject?: string | null; Body?: string; BodyHtml?: string | null };
  WorkflowTrigger: { Kind: Schemas["WorkflowTriggerKind"]; Schedule?: Schemas["WorkflowSchedule"] | null; EventTypes?: Array<string> };
  WorkflowTriggerKind: "Schedule" | "Event" | "Manual";
  WorkflowVariable: { Name: string; Description: string; Example?: string; Channels?: Array<Schemas["WorkflowChannel"]> };
  X835AutoProcessed: "None" | "SemiAutoIncomplete" | "SemiAutoComplete" | "FullAutoIncomplete" | "FullAutoComplete";
  X835Status: "None" | "Unprocessed" | "Partial" | "NotFinalized" | "FinalizedSomeDetached" | "FinalizedAllDetached" | "Finalized";
  XChargeDifferences: { Rows?: Array<Schemas["XChargeRow"]>; Payments?: Array<Schemas["XChargePayment"]>; RowsWithoutPayment?: Array<Schemas["XChargeRow"]>; PaymentsWithoutRow?: Array<Schemas["XChargePayment"]>; Batches?: Array<{ BatchNum: string; Total: number; Sum: number; Difference: number }>; Patients: Array<Schemas["PatientNames"]>; Covers: Schemas["Covers"] };
  XChargePayment: { PayNum: number; PatNum: number; DateEntry: string | null; PayDate: string | null; PayNote: string; PayAmt: number };
  XChargeReportRow: { TransType: string; Amount: number; CCEntry?: string; PatNum?: number; Result: string; ClerkID?: string; ResultCode?: string; Expiration?: string; CCType?: string; CreditCardNum?: string; BatchNum: string; ItemNum: string; ApprCode?: string; TransactionDateTime: string; BatchTotal?: number };
  XChargeRow: { XChargeTransactionNum: number; TransactionDateTime: string | null; TransType: string; ClerkID: string; ItemNum: string; PatNum: number | null; CreditCardNum: string; Expiration: string; Result: string; Amount: number; BatchTotal: number };
  XChargeRowsImported: { Added: number; Replaced: number; Unchanged: number };
  YN: "Unknown" | "Yes" | "No";
  ZipCode: { ZipCodeNum?: number; ZipCodeDigits?: string; City?: string; State?: string; IsFrequent?: boolean };
  ZipCodeCreate: { ZipCodeDigits: string; City: string; State: string; IsFrequent?: boolean };
  ZipCodeUpdate: { ZipCodeDigits?: string; City?: string; State?: string; IsFrequent?: boolean };
}

/** The operations that the page may use. */
export interface Operations {
  acceptSpeechJob: { Path: { JobNum: number }; Body?: Schemas["SpeechAccept"]; Answer: Schemas["SpeechJob"] };
  acceptSshHostKey: { Path: { SshHostKeyNum: number }; Body: { RefusedKeyType: string; RefusedFingerprintSha256: string }; Answer: Schemas["SshHostKey"] };
  ackSigMessageButton: { Body: { ButtonIndex: number; DateTime: string }; Answer: Schemas["SigMessageList"] };
  ackSigMessages: { Body: { SigMessageNums: Array<number> }; Answer: Schemas["SigMessageList"] };
  acknowledgeCareCreditErrors: { Body: Schemas["SystemCareCreditResponseNums"]; Answer: Schemas["SystemCareCreditResponseChanges"] };
  acknowledgeEras: { Body: { EtransNums: Array<number> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  acknowledgeWorkflowAlert: { Path: { AlertNum: number }; Body?: { Note?: string }; Answer: Schemas["WorkflowAlert"] };
  activateOrthoCase: { Path: { OrthoCaseNum: number }; Answer: Schemas["OrthoCaseActivated"] };
  addFamily: { Body: { Shared?: { HmPhone?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Country?: string; AddrNote?: string }; Members: Array<Record<string, unknown>>; ReferralNum?: number | null; CommlogNum?: number | null; DuplicateOk?: boolean; SavedWithRequiredFieldsMissing?: boolean }; Answer: Schemas["PatientFamily"] };
  addOrthoHardwares: { Body: { PatNum: number; OrthoHardwareSpecNums?: Array<number>; Teeth?: Array<string>; OrthoRxNums?: Array<number>; CopyFrom?: Array<number> }; Answer: Schemas["OrthoHardwareList"] };
  addPatientInsurance: { Body: { PatNum: number; Subscriber?: number | null; InsSubNum?: number | null }; Answer: Schemas["InsPlanEdit"] };
  addRepeatChargeNow: { Path: { RepeatChargeNum: number }; Body: { ChargeAmt?: number; Note?: string; CopyNoteToProc?: boolean; UsePrepay?: boolean; UnearnedTypes?: Array<number> }; Answer: Schemas["RepeatChargeAdded"] };
  addRequiredFields: { Body: { FieldType: Schemas["RequiredFieldType"]; FieldNames: Array<Schemas["RequiredFieldName"]> }; Answer: { Items: Array<Schemas["RequiredField"]> } };
  addSuperFamilyInsurance: { Body: { Guarantor: number }; Answer: Schemas["SuperFamilyInsurance"] };
  addSupplyOrderItems: { Path: { SupplyOrderNum: number }; Body: { SupplyNums: Array<number> }; Answer: Schemas["SupplyOrder"] };
  addToSuperFamily: { Path: { PatNum: number }; Body: { SuperFamily?: number | null; WhenHeadOfAnother?: "MoveAll" | "Disband" }; Answer: Schemas["PatientFamily"] };
  adjustSupplyStock: { Path: { SupplyNum: number }; Body: { SupplyLotNum?: number | null; Quantity: number; Reason: string }; Answer: Schemas["Supply"] };
  adoptPatientFiles: { Body: { PatNum: number }; Answer: Schemas["DocumentsAdopted"] };
  applyNextInsuranceClaims: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number; ClaimNum: number; Answers?: Schemas["ClaimAnswers"] }; Answer: { ClaimNums?: Array<number>; Sent?: Array<number> } };
  applyProcedureCodeImport: { Body: Schemas["ProcedureCodeImport"]; Answer: Schemas["ProcedureCodeImportResult"] };
  applyRecallTypeInterval: { Path: { RecallTypeNum: number }; Body: { IntervalBefore: Schemas["Interval"] }; Answer: { RecallsChanged: number } };
  archiveTaskList: { Path: { TaskListNum: number }; Body: {  }; Answer: Schemas["TaskListSaved"] };
  arriveAppointment: { Path: { AptNum: number }; Body: { DateTime?: string | null }; Answer: Schemas["Appointment"] };
  assignClaimTrackings: { Body: { ClaimNums: Array<number>; UserNum: number }; Answer: Schemas["ClaimTrackingList"] };
  assignCommCallNumber: { Path: { CallNum: number }; Body: { Phone: string }; Answer: Schemas["CommCall"] };
  assignFrontdeskPin: { Body: { UserNum: number }; Answer: Schemas["FrontdeskPinAssigned"] };
  assignFrontdeskPinMe: { Answer: Schemas["FrontdeskPinAssigned"] };
  assignInsVerifies: { Body: { InsVerifyNums: Array<number>; UserNum?: number | null; DefNum?: number | null; Note?: string }; Answer: Schemas["InsVerifyCount"] };
  attachClaimsToClaimPayment: { Path: { ClaimPaymentNum: number }; Body: { ClaimNums: Array<number> }; Answer: Schemas["ClaimPayment"] };
  attachEob: { Body: FormData; Answer: Schemas["EobAttach"] };
  attachEraClaim: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number; ClaimNum: number; ClaimIdentifier?: string | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  attachLabCases: { Body: { LabCaseNums: Array<number>; AptNum?: number | null; PlannedAptNum?: number | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  attachProcedureLab: { Path: { ProcNum: number }; Body: { ProcNums: Array<number> }; Answer: Schemas["ProceduresWritten"] };
  autoProcessEra: { Path: { EtransNum: number }; Answer: { Status?: Schemas["X835Status"]; Note?: string; ClaimPaymentNum?: number | null; DepositNum?: number | null; PaymentFinalizationError?: string | null; Posted: Array<number>; Left: Array<{ ClpSegmentIndex: number; ClaimNum?: number | null; Reason: string }> } };
  breakAppointment: { Path: { AptNum: number }; Body: { Broken?: Schemas["AppointmentBroken"]; Then?: "Stay" | "Unscheduled" | "Pinboard"; Note?: string; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  breakPatientClones: { Path: { PatNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  calculateClockEventOvertime: { Body: { DateStart: string; DateEnd: string; EmployeeNums?: Array<number>; Parts?: Array<"Daily" | "Weekly">; ClearManual?: boolean }; Answer: Schemas["ClockEventTimecardList"] };
  callPhoneNumber: { Path: { ProgramNum: number }; Body: { PhoneNumber: string }; Answer: Schemas["PhoneCallAnswer"] };
  cancelClearinghouseMailing: { Path: { MailingNum: number }; Body?: { Reason?: string }; Answer: Schemas["ClearinghouseMailing"] };
  cancelFeeToolRun: { Path: { RunNum: number }; Answer: Schemas["FeeToolRun"] };
  cancelNewAppointment: { Path: { AptNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  cancelNewClaim: { Path: { ClaimNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  cancelNewInsPlanEdit: { Path: { PatPlanNum: number }; Body: { IsNewPlan?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  cancelNewPatient: { Path: { PatNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  cancelNewProcedure: { Path: { ProcNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  cancelPostcardOrder: { Body: { ClinicNum: number; OrderID: number }; Answer: Schemas["PostcardVendorOrder"] };
  cancelQuickBooksOnlineSignIn: { Body: { State: string }; Answer: undefined };
  cancelReportRun: { Path: { RunId: string }; Answer: undefined };
  cancelUnsavedAppointment: { Body: { PatNum: number; AptDateTime?: string | null }; Answer: undefined };
  cancelWorkflowRun: { Path: { RunNum: number }; Answer: Schemas["WorkflowRun"] };
  changeAppointmentProvider: { Path: { AptNum: number }; Body: { ProvNum: number; Pattern?: string; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["Appointment"] };
  changeInsPlansFeeSched: { Body: { PlanNums: Array<number>; FeeSchedType: Schemas["FeeScheduleType"]; FeeSchedNum?: number | null; IsBlueBookEnabled?: boolean | null }; Answer: Schemas["InsPlanCount"] };
  changeInsPlansPlanType: { Body: { PlanNums: Array<number>; PlanType: "" | "p" | "f" | "c" }; Answer: Schemas["InsPlanCount"] };
  changeProcedureStatuses: { Body: { ProcNums: Array<number>; ProcStatus: "C" | "EC" | "EO"; ProcDate?: string; ProvNum?: number; Source?: "Chart" | "Dictation" | "Screening"; ETags?: Schemas["ProcedureETags"]; Answers?: Schemas["ProcedureAnswers"] }; Answer: Schemas["ProceduresWritten"] };
  checkCardTerminal: { Body: { ClinicNum: number; TerminalID: string; AppId?: string; AppKey?: string; IsSandbox?: boolean }; Answer: { Status: string } };
  checkCommTextRecipient: { Body: Schemas["CommTextRecipient"]; Answer: Schemas["CommSendCheck"] };
  checkCommTextable: { Query?: { ContactNum?: number; PatNum?: number; Phone?: string }; Answer: Schemas["CommSendCheck"] };
  checkEmailRecipients: { Body: { Purpose: Schemas["EmailPurpose"]; Recipients: Array<{ PatNum: number; Address?: string | null }> }; Answer: Schemas["EmailRecipientCheck"] };
  checkEmailTrust: { Body: { Addresses: Array<string> }; Answer: Schemas["EmailTrustList"] };
  checkHieExportFolder: { Body: Schemas["WorkflowHieExportFolderCheck"]; Answer: Schemas["WorkflowHieExportFolder"] };
  checkPaySimpleAchPayment: { Path: { PayNum: number }; Answer: Schemas["SystemPaySimpleAchCheck"] };
  checkPaySimpleAchPayments: { Answer: Schemas["SystemProgramLinkRunStarted"] };
  checkPostalAddress: { Body: { Address: string; Address2?: string; City?: string; State?: string; Zip?: string }; Answer: Schemas["PostalAddressCheck"] };
  checkPostcardRecipients: { Body: (Schemas["PostcardRecipientsRequest"]) & ({ IsAskingVendor?: boolean }); Answer: Schemas["PostcardRecipients"] };
  classifyCommContact: { Path: { ContactNum: number }; Body: Schemas["CommClassifyRequest"]; Answer: Schemas["CommContact"] };
  cleanInvalidCharacters: { Body: { Columns: Array<Schemas["InvalidCharactersColumn"]>; Mode: "Scan" | "Fix"; MaxPreviews?: number }; Answer: Schemas["InvalidCharactersResult"] };
  cleanNotesWhiteSpace: { Body: { Columns: Array<Schemas["WhiteSpaceColumn"]>; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["WhiteSpaceResult"] };
  cleanUpFeeScheds: { Answer: Schemas["FeeSchedCount"] };
  clearBlockouts: { Body: { SchedDate: string; OperatoryNum?: number | null; ClinicNum?: number | null }; Answer: Schemas["ScheduleChangeCount"] };
  clearClockEventCalculations: { Body: { DateStart: string; DateEnd: string; EmployeeNums: Array<number>; Which: "Manual" | "Auto" }; Answer: Schemas["ClockEventsCleared"] };
  clearExpiredInsVerifies: { Answer: Schemas["InsVerifyCount"] };
  clearFrontdeskKiosk: { Path: { KioskNum: number }; Body: { PatNum?: number | null; IsDone?: boolean }; Answer: Schemas["FrontdeskKiosk"] };
  clearOldTransactionTexts: { Body: { Mode: "Check" | "Fix"; NumberExpected?: number | null }; Answer: Schemas["OldTransactionTextsResult"] };
  clearSchedules: { Body: { DateStart: string; DateEnd: string; View?: Schemas["ScheduleWeekView"]; ProvNums?: Array<number>; EmployeeNums?: Array<number>; IncludePracticeNotes?: boolean; IncludeClinicNotes?: boolean; ClinicNum?: number | null }; Answer: Schemas["ScheduleChangeCount"] };
  clearTCodes: { Body?: { IsRunEntered?: boolean }; Answer: { CountDeleted: number; CountMoved: number } };
  closeFrontdeskKiosk: { Path: { KioskNum: number }; Answer: undefined };
  closePaidPayPlans: { Body: { OlderPlans?: boolean; InsurancePlans?: boolean; AfterPayPlanNum?: number }; Answer: Schemas["PayPlansClosed"] };
  closeWorkstationSessions: { Body: { SessionNums: Array<number> }; Answer: undefined };
  combineCarriers: { Path: { CarrierNum: number }; Body: { CarrierNums: Array<number> }; Answer: Schemas["CarrierCombineResult"] };
  combineEmployers: { Body: { EmployerNums: Array<number> }; Answer: Schemas["Employer"] };
  completeAppointment: { Path: { AptNum: number }; Body: { ChangeCompletedProviders?: boolean | null }; Answer: Schemas["AppointmentCompleted"] };
  completeEmailAddressSignIn: { Path: { EmailAddressNum: number }; Body: { State: string; Code?: string | null; Error?: string | null }; Answer: Schemas["EmailSignIn"] };
  completeProcedureAttachments: { Path: { ProcNum: number }; Answer: Schemas["ProcedureAttachments"] };
  completeQuickBooksOnlineSignIn: { Body: Schemas["QuickBooksOnlineSignInResult"]; Answer: Schemas["QuickBooksOnlineConnection"] };
  confirmAppointment: { Path: { AptNum: number }; Body: { Confirmed: number; Source?: Schemas["ConfirmationSource"] }; Answer: Schemas["Appointment"] };
  confirmAppointments: { Body: { AptNums: Array<number>; Confirmed: number; Source?: Schemas["ConfirmationSource"] }; Answer: { Items: Array<Schemas["Appointment"]>; AptNumsGone: Array<number> } };
  confirmSupplyMaterials: { Body: { ProcNums: Array<number>; Lines: Array<{ ProcNum: number; SupplyNum: number; SupplyLotNum?: number | null; LotNumber?: string; DateExpiry?: string | null; Lot?: "Auto" | "None"; Quantity: number }>; ReasonImplantWithoutLot?: string; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["SupplyMaterialsConfirmed"] };
  convertDocumentNote: { Path: { DocNum: number }; Body?: { FileName?: string }; Answer: Schemas["Document"] };
  convertInsPending: { Path: { InsPendingNum: number }; Body: { CarrierNum: number; PlanNum: number; Ordinal?: number; AlsoInsPendingNums?: Array<number> }; Answer: Schemas["InsPendingConvertResult"] };
  convertPatientAllergy: { Path: { AllergyNum: number }; Body: { AllergyDefNum: number; KeepText?: boolean; Merge?: boolean; Reaction?: string; SnomedReaction?: string; DateAdverseReaction?: string | null; StatusIsActive?: boolean }; Answer: Schemas["Allergy"] };
  convertPatientProblem: { Path: { DiseaseNum: number }; Body: { DiseaseDefNum: number; KeepText?: boolean; Merge?: boolean; PatNote?: string; DateStart?: string | null; DateStop?: string | null; ProbStatus?: Schemas["ProblemStatus"]; SnomedProblemType?: string; FunctionStatus?: Schemas["FunctionalStatus"] }; Answer: Schemas["Disease"] };
  copyAlertCategory: { Path: { AlertCategoryNum: number }; Answer: Schemas["AlertCategory"] };
  copyApptView: { Path: { ApptViewNum: number }; Body: { Description?: string; View?: Schemas["ApptViewSave"] }; Answer: Schemas["ApptView"] };
  copyBlockouts: { Body: { ApptViewNum?: number | null; ClinicNum?: number | null; DateStart: string; DateEnd: string; DateTo: string; Repeat?: number; IncludeWeekends?: boolean; ReplaceExisting?: boolean }; Answer: Schemas["ScheduleChangeCount"] };
  copyEvaluationDef: { Path: { EvaluationDefNum: number }; Answer: Schemas["EvaluationDefWhole"] };
  copyImages: { Body: Schemas["ImagesCopy"]; Answer: Schemas["ImagesCopied"] };
  copySchedules: { Body: { DateStart: string; DateEnd: string; DateTo: string; Repeat?: number | null; View?: Schemas["ScheduleWeekView"]; ProvNums?: Array<number>; EmployeeNums?: Array<number>; IncludePracticeNotes?: boolean; IncludeClinicNotes?: boolean; ClinicNum?: number | null; ReplaceExisting?: boolean; WarnOverlap?: boolean; Answers?: Schemas["ScheduleAnswers"] }; Answer: Schemas["ScheduleChangeCount"] };
  copyTask: { Path: { TaskNum: number }; Body: Schemas["TaskCopy"]; Answer: Schemas["TaskSaved"] };
  copyUserod: { Path: { UserNum: number }; Body: { UserName: string; PasswordHash?: Schemas["UserodPasswordHash"]; IsStrong?: boolean; IsPasswordResetRequired?: boolean }; Answer: Schemas["UserodSaved"] };
  correctMaintRecord: { Path: { MaintRecordNum: number }; Body: { Note: string; CorrectiveActions?: string; Values: Array<Schemas["MaintRecordValueCreate"]> }; Answer: Schemas["MaintRecord"] };
  countCodeSystemCodes: { Answer: { Items: Array<{ CodeSystemName: "CDCREC" | "CDT" | "CPT" | "CVX" | "HCPCS" | "ICD9CM" | "ICD10CM" | "LOINC" | "RXNORM" | "SNOMEDCT" | "SOP"; Count: number }> } };
  countCommInbox: { Answer: { Contacts: number; Items: number; NewestItemNum?: number | null; ServerDateTime?: Schemas["ServerDateTime"] } };
  countPatientsBy: { Query: { By: Array<"PriProv" | "SecProv" | "Clinic"> }; Answer: { Items: Array<{ By: "PriProv" | "SecProv" | "Clinic"; Num: number; PatStatus: Schemas["PatientStatus"]; Count: number }> } };
  countProviderUses: { Path: { ProvNum: number }; Answer: { CountPatients: number; CountClaims: number } };
  countUnusedInsPlans: { Answer: Schemas["InsPlanCount"] };
  coverPatients: { Body: { Source: "Sheet" | "AddFamily"; PlanNum?: number | null; NewPlan?: Schemas["CoverNewPlan"] | null; Subscriber: number; InsSubNum?: number | null; SubscriberID?: string; Patients: Array<Schemas["CoverPatient"]> }; Answer: Schemas["CoverResult"] };
  createAccount: { Body: Schemas["AccountCreate"]; Answer: Schemas["Account"] };
  createAdjustment: { Body: Schemas["AdjustmentToCreate"]; Answer: Schemas["Adjustment"] };
  createAdjustments: { Body: { PatNum: number; Items: Array<Schemas["AdjustmentCreate"]>; CountCredits?: "Allocated" | "All"; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["AdjustmentsMade"] };
  createAllergy: { Body: Schemas["AllergyCreate"]; Answer: Schemas["Allergy"] };
  createAllergyDef: { Body: Schemas["AllergyDefCreate"]; Answer: Schemas["AllergyDef"] };
  createAppointmentRule: { Body: Schemas["AppointmentRuleCreate"]; Answer: Schemas["AppointmentRule"] };
  createAppointmentType: { Body: Schemas["AppointmentTypeCreate"]; Answer: Schemas["AppointmentType"] };
  createApptFieldDef: { Body: Schemas["ApptFieldDefCreate"]; Answer: Schemas["ApptFieldDef"] };
  createAutoNote: { Body: Schemas["AutoNoteCreate"]; Answer: Schemas["AutoNote"] };
  createAutoNoteControl: { Body: Schemas["AutoNoteControlCreate"]; Answer: Schemas["AutoNoteControl"] };
  createBillingStatements: { Body: Schemas["WorkflowStatementBillingOptions"]; Answer: Schemas["WorkflowStatementRun"] };
  createBlockout: { Body: { SchedDate: string; StartTime: string; StopTime: string; BlockoutType: number; OperatoryNums: Array<number>; Note?: string; Source?: "Create" | "Paste"; Answers?: Schemas["ScheduleAnswers"] }; Answer: Schemas["ScheduleBlock"] };
  createCarrier: { Body: Schemas["CarrierCreate"]; Answer: Schemas["Carrier"] };
  createCert: { Body: Schemas["CertCreate"]; Answer: Schemas["Cert"] };
  createCertEmployee: { Body: Schemas["CertEmployeeCreate"]; Answer: Schemas["CertEmployee"] };
  createChartLetter: { Body: FormData; Answer: Schemas["ChartLetter"] };
  createClaimPayment: { Body: Schemas["ClaimPaymentToCreate"]; Answer: Schemas["ClaimPayment"] };
  createClaimPaymentBatch: { Body: { FinalizeClaimNum?: number | null; ThisClaimOnly?: boolean; Source?: "EditClaim" | "UnfinalizedInsPay"; ClaimProcs?: Array<{ ClaimProcNum: number; SecDateTEdit: string }>; ClaimNums?: Array<number>; CheckAmt?: number; CheckDate?: string; CheckNum?: string; BankBranch?: string; Note?: string; CarrierName?: string; DateIssued?: string | null; ClinicNum?: number | null; PayType?: number; PayGroup?: number }; Answer: Schemas["ClaimPayment"] };
  createClaimProcEstimate: { Body: { ProcNum: number; PlanNum: number; InsSubNum: number; Procedure?: Schemas["ProcedureUpdate"]; History?: boolean }; Answer: { Created: boolean; ClaimProc: Schemas["ClaimProc"] } };
  createClaimsFromProcedures: { Body: { PatNum: number; ProcNums: Array<number>; ClaimType: "P" | "S" | "PreAuth" | "Med" | "Other"; PlanNum?: number | null; InsSubNum?: number | null; PatRelat?: string | null; HasPriClaim?: boolean; HasSecClaim?: boolean; HasTertiaryClaim?: boolean; Source?: "Account" | "TreatPlan" | "ProcNotBilled" | "OrthoAuto" | "RepeatCharge"; IsTickedByProvider?: boolean; PatPlanNum?: number | null; OrthoDateBanding?: string | null; OrthoMonthsTreat?: number | null; Step?: "Lead" | "Others"; LeadClaimNum?: number | null; PickMedicalClaim?: boolean; Answers?: Schemas["ClaimAnswers"] }; Answer: Schemas["ClaimCreateResult"] };
  createClearinghousePayer: { Body: Schemas["ClearinghousePayerCreate"]; Answer: Schemas["ClearinghousePayer"] };
  createCommContact: { Body: Schemas["CommContactCreate"]; Answer: Schemas["CommContact"] };
  createCommContactPatient: { Path: { ContactNum: number }; Body: { ShownPatNums: Array<number> }; Answer: { PatNum: number; EmailLeftOut?: boolean; Contact: Schemas["CommContact"] } };
  createCommNote: { Body: Schemas["CommNoteCreate"]; Answer: Schemas["CommNote"] };
  createCommOptOut: { Body: Schemas["CommOptOutCreate"]; Answer: Schemas["CommOptOutRecorded"] };
  createCommlog: { Body: Schemas["CommlogNew"]; Answer: Schemas["Commlog"] };
  createCommlogs: { Body: Schemas["CommlogBatch"]; Answer: Schemas["CommlogBatchResult"] };
  createContact: { Body: Schemas["ContactCreate"]; Answer: Schemas["Contact"] };
  createCounty: { Body: Schemas["CountyCreate"]; Answer: Schemas["County"] };
  createCovCat: { Body: Schemas["CovCatCreate"]; Answer: Schemas["CovCat"] };
  createCovSpan: { Body: Schemas["CovSpanCreate"]; Answer: Schemas["CovSpan"] };
  createCreditCard: { Body: Schemas["SavedCardCreate"]; Answer: Schemas["SavedCard"] };
  createDefinition: { Body: Schemas["DefCreate"]; Answer: Schemas["Def"] };
  createDiscountPlan: { Body: Schemas["DiscountPlanCreate"]; Answer: Schemas["DiscountPlan"] };
  createDisease: { Body: Schemas["DiseaseCreate"]; Answer: Schemas["Disease"] };
  createDiseaseDef: { Body: Schemas["DiseaseDefNew"]; Answer: Schemas["DiseaseDef"] };
  createDocument: { Body: Schemas["DocumentRecord"]; Answer: Schemas["Document"] };
  createDrugManufacturer: { Body: Schemas["DrugManufacturerCreate"]; Answer: Schemas["DrugManufacturer"] };
  createDrugUnit: { Body: Schemas["DrugUnitCreate"]; Answer: Schemas["DrugUnit"] };
  createDunning: { Body: Schemas["DunningCreate"]; Answer: Schemas["Dunning"] };
  createEFormDefs: { Body: { OnlyIfNone?: boolean; EFormDefs: Array<{ EFormDef: Schemas["EFormDefUpdate"]; Fields: Array<Schemas["EFormFieldDefSave"]>; FileName?: string }> }; Answer: { Items: Array<{ EFormDefNum: number; Description: string }> } };
  createEbill: { Body: Schemas["EbillCreate"]; Answer: Schemas["Ebill"] };
  createEduResource: { Body: Schemas["EduResourceCreate"]; Answer: Schemas["EduResource"] };
  createEhrAmendment: { Body: Schemas["EhrAmendmentCreate"]; Answer: Schemas["EhrAmendment"] };
  createEhrAptObs: { Body: Schemas["EhrAptObsCreate"]; Answer: Schemas["EhrAptObs"] };
  createEhrCarePlan: { Body: Schemas["EhrCarePlanCreate"]; Answer: Schemas["EhrCarePlan"] };
  createEhrMeasureEvent: { Body: Schemas["EhrMeasureEventCreate"]; Answer: Schemas["EhrMeasureEvent"] };
  createEhrNotPerformed: { Body: Schemas["EhrNotPerformedCreate"]; Answer: Schemas["EhrNotPerformed"] };
  createEhrProvKey: { Body: Schemas["EhrProvKeyCreate"]; Answer: Schemas["EhrProvKey"] };
  createEhrTrigger: { Body: Schemas["EhrTriggerCreate"]; Answer: Schemas["EhrTrigger"] };
  createElectID: { Body: Schemas["ElectIDCreate"]; Answer: Schemas["ElectID"] };
  createEmailAddress: { Body: Schemas["EmailAddressCreate"]; Answer: Schemas["EmailAddress"] };
  createEmailAttach: { Body: Schemas["EmailAttachCreate"]; Answer: Schemas["EmailAttach"] };
  createEmailAutograph: { Body: Schemas["EmailAutographCreate"]; Answer: Schemas["EmailAutograph"] };
  createEmailMessage: { Body: Schemas["EmailMessageWithAttachments"]; Answer: Schemas["EmailMessage"] };
  createEmailTemplate: { Body: Schemas["EmailTemplateCreate"]; Answer: Schemas["EmailTemplate"] };
  createEmployee: { Body: Schemas["EmployeeCreate"]; Answer: Schemas["Employee"] };
  createEmployer: { Body: Schemas["EmployerNew"]; Answer: Schemas["Employer"] };
  createEncounter: { Body: Schemas["EncounterCreate"]; Answer: Schemas["Encounter"] };
  createEncountersFromProcedures: { Body: { DateFrom: string; DateTo: string; CodeValue: string; CodeSystem: string }; Answer: { Count: number } };
  createEquipment: { Body: Schemas["EquipmentCreate"]; Answer: Schemas["Equipment"] };
  createFamilyHealth: { Body: Schemas["FamilyHealthCreate"]; Answer: Schemas["FamilyHealth"] };
  createFamilyRecallAppointments: { Body: { PatNum: number }; Answer: Schemas["FamilyRecallAppointments"] };
  createFee: { Body: Schemas["FeeCreate"]; Answer: Schemas["Fee"] };
  createFeeSched: { Body: Schemas["FeeSchedCreate"]; Answer: Schemas["FeeSched"] };
  createFeeSchedNote: { Body: Schemas["FeeSchedNoteCreate"]; Answer: Schemas["FeeSchedNote"] };
  createFrontdeskEnrollCode: { Body?: { Name?: string | null; ClinicNum?: number | null; Roles?: Array<Schemas["FrontdeskRole"]> }; Answer: { Code: string; ExpiresAt: string; ActiveDevices?: number } };
  createImageAdjustPreset: { Body: Schemas["ImageAdjustPresetCreate"]; Answer: Schemas["ImageAdjustPreset"] };
  createImageDraw: { Body: Schemas["ImageDrawCreate"]; Answer: Schemas["ImageDraw"] };
  createImagingDevice: { Body: Schemas["ImagingDeviceCreate"]; Answer: Schemas["ImagingDevice"] };
  createIncomeTransfer: { Body: { PatNum: number; DateAsOf?: string; ClinicNum?: number; Logic: "Rigorous" | "Fifo" | "ClaimReceived"; ClaimNum?: number; PreviewOnly?: boolean; ExceptPayNum?: number | null; Basis?: string }; Answer: Schemas["IncomeTransferMade"] };
  createInsFilingCode: { Body: Schemas["InsFilingCodeCreate"]; Answer: Schemas["InsFilingCode"] };
  createInsFilingCodeSubtype: { Body: Schemas["InsFilingCodeSubtypeCreate"]; Answer: Schemas["InsFilingCodeSubtype"] };
  createInsPending: { Body: Schemas["InsPendingToCreate"]; Answer: Schemas["InsPending"] };
  createInstallmentPlan: { Body: Schemas["InstallmentPlanCreate"]; Answer: Schemas["InstallmentPlan"] };
  createInsuranceAdjustment: { Body: { PatNum: number; PlanNum: number; InsSubNum: number; InsEditLog?: boolean; ProcDate?: string; InsPayAmt?: number; DedApplied?: number }; Answer: Schemas["ClaimProc"] };
  createIntervention: { Body: Schemas["InterventionCreate"]; Answer: Schemas["Intervention"] };
  createLanguageForeign: { Body: Schemas["LanguageForeignCreate"]; Answer: Schemas["LanguageForeign"] };
  createLimitedStatement: { Body: { PatNum: number; PatNums: Array<number>; ProcNums?: Array<number>; AdjNums?: Array<number>; PayNums?: Array<number>; ClaimNums?: Array<number>; SuperFamily?: number | null; LimitedCustomFamily?: Schemas["EnumLimitedCustomFamily"] }; Answer: Schemas["Statement"] };
  createMaintItemSetup: { Body: Schemas["MaintItemSetupRequest"]; Answer: Schemas["MaintItemSetup"] };
  createMaintRecord: { Body: Schemas["MaintRecordCreateRequest"]; Answer: Schemas["MaintRecord"] };
  createMedication: { Body: Schemas["MedicationCreate"]; Answer: Schemas["Medication"] };
  createMedicationPat: { Body: Schemas["MedicationPatCreate"]; Answer: Schemas["MedicationPat"] };
  createMountFromDef: { Body: { PatNum: number; MountDefNum: number; DocCategory?: number; DateCreated?: string; MountKey?: string }; Answer: Schemas["Mount"] };
  createOperatory: { Body: Schemas["OperatoryCreate"]; Answer: Schemas["Operatory"] };
  createOrthoHardwareSpec: { Body: Schemas["OrthoHardwareSpecCreate"]; Answer: Schemas["OrthoHardwareSpec"] };
  createOrthoRx: { Body: Schemas["OrthoRxCreate"]; Answer: Schemas["OrthoRx"] };
  createPatField: { Body: Schemas["PatFieldCreate"]; Answer: Schemas["PatField"] };
  createPatRestriction: { Body: Schemas["PatRestrictionCreate"]; Answer: Schemas["PatRestriction"] };
  createPatient: { Body: Schemas["PatientNew"]; Answer: Schemas["Patient"] };
  createPatientClone: { Path: { PatNum: number }; Body: { PriProv?: number | null; ClinicNum?: number | null; SpecialtyDefNum?: number | null }; Answer: Schemas["Patient"] };
  createPayPeriod: { Body: Schemas["PayPeriodCreate"]; Answer: Schemas["PayPeriod"] };
  createPayPeriods: { Body: { Items: Array<Schemas["PayPeriodCreate"]>; Settings?: Schemas["PayPeriodSettings"] }; Answer: Schemas["PayPeriodsSaved"] };
  createPayPlanTemplate: { Body: Schemas["PayPlanTemplateCreate"]; Answer: Schemas["PayPlanTemplate"] };
  createPayTerminal: { Body: Schemas["PayTerminalCreate"]; Answer: Schemas["PayTerminal"] };
  createPayorType: { Body: Schemas["PayorTypeCreate"]; Answer: Schemas["PayorType"] };
  createPerioExam: { Body: Schemas["PerioExamNew"]; Answer: Schemas["PerioExamWhole"] };
  createPlannedAppointment: { Body: { PatNum: number; ProcNums?: Array<number>; AppointmentTypeNum?: number | null; Pattern?: string; ProvNum?: number | null; ProvHyg?: number | null; ClinicNum?: number | null; IsHygiene?: boolean; Priority?: Schemas["ApptPriority"]; Note?: string }; Answer: Schemas["Appointment"] };
  createPopup: { Body: Schemas["PopupCreate"]; Answer: Schemas["Popup"] };
  createProcApptColor: { Body: Schemas["ProcApptColorCreate"]; Answer: Schemas["ProcApptColor"] };
  createProcButtonQuick: { Body: Schemas["ProcButtonQuickCreate"]; Answer: Schemas["ProcButtonQuick"] };
  createProcCodeNote: { Body: Schemas["ProcCodeNoteCreate"]; Answer: Schemas["ProcCodeNote"] };
  createProcedureCode: { Body: Schemas["ProcedureCodeCreate"]; Answer: Schemas["ProcedureCode"] };
  createProcedureGroupNote: { Body: Schemas["ProcedureGroupNoteNew"]; Answer: Schemas["ProcedureGroupNote"] };
  createProcedures: { Body: { PatNum: number; Source?: "Chart" | "TreatmentPlan" | "Dictation" | "QuickCharge" | "SalesTax" | "Screening" | "RepeatingCharge" | "Hl7" | "OrthoAuto" | "Appointment"; AptDate?: string | null; SalesTaxProcNums?: Array<number>; TreatPlanNums?: Array<number>; TeethSelected?: Array<string>; MultiVisitGroups?: Array<Array<number>>; IsDraft?: boolean; Entries: Array<Schemas["ProcedureEntry"]>; Edited?: Schemas["ProcedureEntryEdited"]; EditedEntries?: Array<Schemas["ProcedureEntryEdited"]> }; Answer: Schemas["ProceduresWritten"] };
  createProviderUsers: { Body: { UserGroupNums: Array<number>; Items: Array<{ ProvNum: number; PasswordHash?: Schemas["UserodPasswordHash"]; IsStrong?: boolean }> }; Answer: Schemas["ProviderUsersCreated"] };
  createReactivation: { Body: Schemas["ReactivationCreate"]; Answer: Schemas["Reactivation"] };
  createRecall: { Body: Schemas["RecallCreate"]; Answer: Schemas["Recall"] };
  createRecallAppointment: { Body: { PatNum: number; RecallNum?: number | null; AptDateTime?: string | null; Op?: number | null; FitPlace?: boolean; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  createRecallType: { Body: Schemas["RecallTypeCreate"]; Answer: Schemas["RecallType"] };
  createRefAttach: { Body: Schemas["RefAttachCreate"]; Answer: Schemas["RefAttach"] };
  createReferral: { Body: Schemas["ReferralNew"]; Answer: Schemas["Referral"] };
  createReminderRule: { Body: Schemas["ReminderRuleCreate"]; Answer: Schemas["ReminderRule"] };
  createReqNeeded: { Body: Schemas["ReqNeededCreate"]; Answer: Schemas["ReqNeeded"] };
  createRxPat: { Body: Schemas["RxPatNew"]; Answer: Schemas["RxPat"] };
  createSalesTaxAdjustments: { Body: { ProcNums: Array<number> }; Answer: Schemas["AdjustmentsMade"] };
  createScheduledProcess: { Body: Schemas["ScheduledProcessCreate"]; Answer: Schemas["ScheduledProcess"] };
  createSchedulingRelease: { Body: Schemas["SchedulingReleaseCreate"]; Answer: Schemas["SchedulingRelease"] };
  createSchedulingRule: { Body: Schemas["SchedulingRuleCreate"]; Answer: Schemas["SchedulingRule"] };
  createSchoolClass: { Body: Schemas["SchoolClassCreate"]; Answer: Schemas["SchoolClass"] };
  createSchoolCourse: { Body: Schemas["SchoolCourseCreate"]; Answer: Schemas["SchoolCourse"] };
  createScreen: { Body: Schemas["ScreenNew"]; Answer: Schemas["Screen"] };
  createSheets: { Body: { Sheets: Array<{ Sheet: Schemas["SheetUpdate"]; Fields: Array<Schemas["SheetFieldSave"]>; ToKiosk?: boolean }> }; Answer: { SheetNums: Array<number> } };
  createSigButDef: { Body: Schemas["SigButDefCreate"]; Answer: Schemas["SigButDef"] };
  createSigElementDef: { Body: Schemas["SigElementDefCreate"]; Answer: Schemas["SigElementDef"] };
  createSigMessage: { Body: Schemas["SigMessageCreate"]; Answer: Schemas["SigMessage"] };
  createSite: { Body: Schemas["SiteCreate"]; Answer: Schemas["Site"] };
  createSpeechDraft: { Path: { JobNum: number }; Body: Schemas["SpeechDraftRequest"]; Answer: Schemas["SpeechDraft"] };
  createSpeechJob: { Body: Schemas["SpeechJobCreate"]; Answer: Schemas["SpeechJob"] };
  createStateAbbr: { Body: Schemas["StateAbbrCreate"]; Answer: Schemas["StateAbbr"] };
  createStatement: { Body: Schemas["StatementNew"]; Answer: Schemas["Statement"] };
  createStatementDocument: { Path: { StatementNum: number }; Body: { IncludePatientLastName?: boolean; ExcludeTransfers?: boolean }; Answer: Schemas["Statement"] };
  createStatementInvoice: { Body: { PatNum: number; SuperFamily?: number | null; ProcNums?: Array<number>; AdjNums?: Array<number>; PayPlanChargeNums?: Array<number>; IsServiceDateView?: boolean }; Answer: Schemas["Statement"] };
  createSupplier: { Body: Schemas["SupplierNew"]; Answer: Schemas["Supplier"] };
  createSupplyNeeded: { Body: Schemas["SupplyNeededCreate"]; Answer: Schemas["SupplyNeeded"] };
  createSupplyOrder: { Body: Schemas["SupplyOrderCreate"]; Answer: Schemas["SupplyOrder"] };
  createSupplyOrders: { Body: { SupplyNums: Array<number>; FromOrderQty?: boolean }; Answer: Schemas["SupplyOrdersCreated"] };
  createTask: { Body: Schemas["TaskNew"]; Answer: Schemas["TaskSaved"] };
  createTaskAttachment: { Body: Schemas["TaskAttachmentCreate"]; Answer: Schemas["TaskAttachment"] };
  createTaskList: { Body: Schemas["TaskListCreate"]; Answer: Schemas["TaskListSaved"] };
  createTaskNote: { Body: Schemas["TaskNoteNew"]; Answer: Schemas["TaskNoteSaved"] };
  createTaskSubscription: { Body: Schemas["TaskSubscriptionNew"]; Answer: Schemas["TaskSubscription"] };
  createTimeAdjust: { Body: Schemas["TimeAdjustCreate"]; Answer: Schemas["TimeAdjust"] };
  createTimeCardRules: { Body: { EmployeeNums: Array<number>; Rule: Schemas["TimeCardRuleCreate"] }; Answer: Schemas["TimeCardRulesSaved"] };
  createToothInitial: { Body: Schemas["ToothInitialCreate"]; Answer: Schemas["ToothInitial"] };
  createTreatPlan: { Body: Schemas["TreatPlanNew"]; Answer: Schemas["TreatPlan"] };
  createUserGroup: { Body: Schemas["UserGroupCreate"]; Answer: Schemas["UserGroup"] };
  createVaccineDef: { Body: Schemas["VaccineDefCreate"]; Answer: Schemas["VaccineDef"] };
  createWorkflowJob: { Body: Schemas["WorkflowJobCreate"]; Answer: Schemas["WorkflowJob"] };
  createWorkflowTemplate: { Body: Schemas["WorkflowTemplateCreate"]; Answer: Schemas["WorkflowTemplate"] };
  createZipCode: { Body: Schemas["ZipCodeCreate"]; Answer: Schemas["ZipCode"] };
  decideWorkflowPredeterminations: { Body: Schemas["WorkflowPredeterminationDecide"]; Answer: Schemas["WorkflowPredeterminationList"] };
  decryptEmailMessage: { Path: { EmailMessageNum: number }; Body: { TrustSender?: boolean }; Answer: Schemas["EmailMessage"] };
  deleteAccount: { Path: { AccountNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteAdjustment: { Path: { AdjNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteAlertCategory: { Path: { AlertCategoryNum: number }; Answer: undefined };
  deleteAlertItems: { Body: Schemas["AlertItemNumList"]; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteAllergy: { Path: { AllergyNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteAllergyDef: { Path: { AllergyDefNum: number }; Answer: undefined };
  deleteAppointmentRule: { Path: { AppointmentRuleNum: number }; Answer: undefined };
  deleteAppointmentType: { Path: { AppointmentTypeNum: number }; Answer: undefined };
  deleteAppointments: { Body: { AptNums: Array<number>; Source: "Schedule" | "Edit" | "UnscheduledList" | "Chart" | "Pinboard" | "PinboardClear" | "PatientDeceased"; SaveNotesInCommlog?: boolean; Broken?: Schemas["AppointmentBroken"] }; Answer: { AptNums: Array<number>; ProcNumsCompleted: Array<number> } };
  deleteApptFieldDef: { Path: { ApptFieldDefNum: number }; Answer: undefined };
  deleteApptView: { Path: { ApptViewNum: number }; Answer: undefined };
  deleteAutoCode: { Path: { AutoCodeNum: number }; Answer: undefined };
  deleteAutoNote: { Path: { AutoNoteNum: number }; Answer: undefined };
  deleteAutoNoteControl: { Path: { AutoNoteControlNum: number }; Answer: undefined };
  deleteAutomation: { Path: { AutomationNum: number }; Answer: undefined };
  deleteBlockout: { Path: { ScheduleNum: number }; Body: { Source?: "Delete" | "Cut" }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteCarrier: { Path: { CarrierNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteCert: { Path: { CertNum: number }; Answer: undefined };
  deleteCertEmployee: { Path: { CertEmployeeNum: number }; Answer: undefined };
  deleteChartLetter: { Path: { DocNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteChartView: { Path: { ChartViewNum: number }; Answer: undefined };
  deleteClaimForm: { Path: { ClaimFormNum: number }; Answer: undefined };
  deleteClaimPayment: { Path: { ClaimPaymentNum: number }; Query?: { DeleteEobs?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteClaimProc: { Path: { ClaimProcNum: number }; Query?: { Context?: "AddEstimateCancel" | "OverpaidUnderpaid" | "NewClaimIncompleteProcedures" | "InsuranceAdjustment" | "ClaimProcWindow" | "NewProcedureCancel"; Opener?: "ProcEdit" | "EraClaimPay"; InsEditLog?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteClaimWithProcedures: { Path: { ClaimNum: number }; Query?: { Context?: "EditClaim" }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteClearinghouse: { Path: { ClearinghouseNum: number }; Answer: undefined };
  deleteClockEvent: { Path: { ClockEventNum: number }; Answer: undefined };
  deleteCommlog: { Path: { CommlogNum: number }; Query?: { Reason?: "Deleted" | "AutosaveDiscarded" }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteComputer: { Path: { ComputerNum: number }; Answer: undefined };
  deleteContact: { Path: { ContactNum: number }; Answer: undefined };
  deleteCounty: { Path: { CountyNum: number }; Answer: undefined };
  deleteCovSpan: { Path: { CovSpanNum: number }; Answer: undefined };
  deleteCreditCard: { Path: { CreditCardNum: number }; Query?: { XWebResponseNum?: number; AtProcessor?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteDefinition: { Path: { DefNum: number }; Query?: { Confirm?: Array<"auto_notes_uncategorized"> }; Answer: undefined };
  deleteDeposit: { Path: { DepositNum: number }; Query?: { Confirm?: Array<"send_in_doubt"> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteDisease: { Path: { DiseaseNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteDiseaseDef: { Path: { DiseaseDefNum: number }; Answer: undefined };
  deleteDocument: { Path: { DocNum: number }; Query?: { Reason?: "Deleted" | "Cancelled" }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteDrugManufacturer: { Path: { DrugManufacturerNum: number }; Answer: undefined };
  deleteDrugUnit: { Path: { DrugUnitNum: number }; Answer: undefined };
  deleteDunning: { Path: { DunningNum: number }; Answer: undefined };
  deleteEForm: { Path: { EFormNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEFormDef: { Path: { EFormDefNum: number }; Answer: undefined };
  deleteEduResource: { Path: { EduResourceNum: number }; Answer: undefined };
  deleteEhrAmendment: { Path: { EhrAmendmentNum: number }; Answer: undefined };
  deleteEhrAmendmentFile: { Path: { EhrAmendmentNum: number }; Answer: undefined };
  deleteEhrAptObs: { Path: { EhrAptObsNum: number }; Answer: undefined };
  deleteEhrCarePlan: { Path: { EhrCarePlanNum: number }; Answer: undefined };
  deleteEhrLab: { Path: { EhrLabNum: number }; Answer: undefined };
  deleteEhrMeasureEvent: { Path: { EhrMeasureEventNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEhrNotPerformed: { Path: { EhrNotPerformedNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEhrProvKey: { Path: { EhrProvKeyNum: number }; Answer: undefined };
  deleteEhrSummaryCcd: { Path: { EhrSummaryCcdNum: number }; Answer: undefined };
  deleteEhrTrigger: { Path: { EhrTriggerNum: number }; Answer: undefined };
  deleteEligibilityRequest: { Path: { EtransNum: number }; Answer: undefined };
  deleteEmailAddress: { Path: { EmailAddressNum: number }; Answer: undefined };
  deleteEmailAttach: { Path: { EmailAttachNum: number }; Answer: undefined };
  deleteEmailAutograph: { Path: { EmailAutographNum: number }; Answer: undefined };
  deleteEmailMessage: { Path: { EmailMessageNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEmailMessagesBefore: { Body: { DateTime: string }; Answer: { Deleted: number } };
  deleteEmailTemplate: { Path: { EmailTemplateNum: number }; Answer: undefined };
  deleteEmployee: { Path: { EmployeeNum: number }; Answer: undefined };
  deleteEmployer: { Path: { EmployerNum: number }; Answer: undefined };
  deleteEncounter: { Path: { EncounterNum: number }; Answer: undefined };
  deleteEobAttach: { Path: { EobAttachNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEquipment: { Path: { EquipmentNum: number }; Answer: undefined };
  deleteEra: { Path: { EtransNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteEvaluation: { Path: { EvaluationNum: number }; Answer: undefined };
  deleteEvaluationDef: { Path: { EvaluationDefNum: number }; Answer: undefined };
  deleteFamilyHealth: { Path: { FamilyHealthNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteFee: { Path: { FeeNum: number }; Answer: undefined };
  deleteFeeSchedGroup: { Path: { FeeSchedGroupNum: number }; Answer: undefined };
  deleteFeeSchedNote: { Path: { FeeSchedNoteNum: number }; Answer: undefined };
  deleteFormPat: { Path: { FormPatNum: number }; Answer: undefined };
  deleteGradingScale: { Path: { GradingScaleNum: number }; Answer: undefined };
  deleteHL7Def: { Path: { HL7DefNum: number }; Answer: undefined };
  deleteImageAdjustPreset: { Path: { ImageAdjustPresetNum: number }; Answer: undefined };
  deleteImageAnalysis: { Path: { DocNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteImageDraw: { Path: { ImageDrawNum: number }; Answer: undefined };
  deleteImagingDevice: { Path: { ImagingDeviceNum: number }; Answer: undefined };
  deleteInsFilingCode: { Path: { InsFilingCodeNum: number }; Answer: undefined };
  deleteInsFilingCodeSubtype: { Path: { InsFilingCodeSubtypeNum: number }; Answer: undefined };
  deleteInsPending: { Path: { InsPendingNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteInsPlan: { Path: { PlanNum: number }; Query?: { PatNum?: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteInsSub: { Path: { InsSubNum: number }; Query?: { PatNum?: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteInstallmentPlan: { Path: { InstallmentPlanNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteIntervention: { Path: { InterventionNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteLabCase: { Path: { LabCaseNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteLaboratory: { Path: { LaboratoryNum: number }; Answer: undefined };
  deleteLanguageForeign: { Path: { LanguageForeignNum: number }; Answer: undefined };
  deleteLanguages: { Body: { Items: Array<{ ClassType: string; English: string }> }; Answer: undefined };
  deleteLetterMerge: { Path: { LetterMergeNum: number }; Answer: undefined };
  deleteMaintItem: { Path: { MaintItemNum: number }; Answer: undefined };
  deleteMedLabReport: { Path: { MedLabNum: number }; Answer: { Deleted: number; DocumentsLeft: number } };
  deleteMedication: { Path: { MedicationNum: number }; Answer: undefined };
  deleteMedicationPat: { Path: { MedicationPatNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteMount: { Path: { MountNum: number }; Query?: { WithImages?: Array<number> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteMountDef: { Path: { MountDefNum: number }; Answer: undefined };
  deleteOldSecurityLogs: { Body: { DateTo: string }; Answer: Schemas["OldSecurityLogsDeleted"] };
  deleteOrthoCase: { Path: { OrthoCaseNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteOrthoHardwareSpec: { Path: { OrthoHardwareSpecNum: number }; Answer: undefined };
  deleteOrthoHardwares: { Body: { OrthoHardwareNums: Array<number> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteOrthoRx: { Path: { OrthoRxNum: number }; Answer: undefined };
  deletePatField: { Path: { PatFieldNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePatFieldDef: { Path: { PatFieldDefNum: number }; Answer: undefined };
  deletePatPlan: { Path: { PatPlanNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePatRestriction: { Path: { PatRestrictionNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePatient: { Path: { PatNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePayPeriod: { Path: { PayPeriodNum: number }; Answer: undefined };
  deletePayPeriods: { Body: { PayPeriodNums: Array<number> }; Answer: undefined };
  deletePayPlan: { Path: { PayPlanNum: number }; Query?: { Canceled?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePayPlanCharges: { Body: { PayPlanChargeNums: Array<number> }; Answer: Schemas["PayPlanChargesDeleted"] };
  deletePaySimpleWebhook: { Body: Schemas["SystemPaySimpleWebhookDelete"]; Answer: undefined };
  deletePayTerminal: { Path: { PayTerminalNum: number }; Answer: undefined };
  deletePayment: { Path: { PayNum: number }; Query?: { ConfirmedCardKept?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePayorType: { Path: { PayorTypeNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePendingRecurringCharge: { Path: { RecurringChargeNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePerioExam: { Path: { PerioExamNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deletePharmacy: { Path: { PharmacyNum: number }; Answer: undefined };
  deleteProcApptColor: { Path: { ProcApptColorNum: number }; Answer: undefined };
  deleteProcButton: { Path: { ProcButtonNum: number }; Answer: undefined };
  deleteProcButtonQuick: { Path: { ProcButtonQuickNum: number }; Answer: undefined };
  deleteProcCodeNote: { Path: { ProcCodeNoteNum: number }; Answer: undefined };
  deleteProcTP: { Path: { ProcTPNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteProcedure: { Path: { ProcNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteProcedureGroupNote: { Path: { ProcNum: number }; Query?: { Invalidate?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteProcedures: { Body: { ProcNums: Array<number>; Source: "Chart" | "TreatmentPlan" | "Appointment"; AptNum?: number; ETags?: Schemas["ProcedureETags"]; Answers?: Schemas["ProcedureAnswers"] }; Answer: Schemas["ProceduresDeleted"] };
  deleteProgram: { Path: { ProgramNum: number }; Answer: undefined };
  deleteReactivation: { Path: { ReactivationNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteRecall: { Path: { RecallNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteRecallTypeRecalls: { Path: { RecallTypeNum: number }; Answer: { RecallsDeleted: number } };
  deleteReconcile: { Path: { ReconcileNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteRefAttach: { Path: { RefAttachNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteReferral: { Path: { ReferralNum: number }; Answer: undefined };
  deleteReminderRule: { Path: { ReminderRuleNum: number }; Answer: undefined };
  deleteRepeatCharge: { Path: { RepeatChargeNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteReqNeeded: { Path: { ReqNeededNum: number }; Answer: undefined };
  deleteReqStudent: { Path: { ReqStudentNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteRxDef: { Path: { RxDefNum: number }; Answer: undefined };
  deleteRxPat: { Path: { RxNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteScheduledProcess: { Path: { ScheduledProcessNum: number }; Answer: undefined };
  deleteSchedulingRule: { Path: { RuleNum: number }; Answer: undefined };
  deleteSchoolClass: { Path: { SchoolClassNum: number }; Answer: undefined };
  deleteSchoolCourse: { Path: { SchoolCourseNum: number }; Answer: undefined };
  deleteScreen: { Path: { ScreenNum: number }; Answer: undefined };
  deleteScreenGroup: { Path: { ScreenGroupNum: number }; Answer: undefined };
  deleteSheet: { Path: { SheetNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteSheetDef: { Path: { SheetDefNum: number }; Answer: undefined };
  deleteSigButDef: { Path: { SigButDefNum: number }; Answer: undefined };
  deleteSigElementDef: { Path: { SigElementDefNum: number }; Answer: undefined };
  deleteSite: { Path: { SiteNum: number }; Answer: undefined };
  deleteSshHostKey: { Path: { SshHostKeyNum: number }; Answer: undefined };
  deleteStateAbbr: { Path: { StateAbbrNum: number }; Answer: undefined };
  deleteStatementDocument: { Path: { StatementNum: number }; Answer: Schemas["Statement"] };
  deleteStatements: { Body: { StatementNums: Array<number>; Documents?: "WhenPermitted" | "Cancelled" | "Never"; From?: "BillingList" | "StatementWindow" | "AccountModule"; UnsentOnly?: boolean }; Answer: Schemas["StatementDeleteResult"] };
  deleteSupplier: { Path: { SupplierNum: number }; Answer: undefined };
  deleteSupply: { Path: { SupplyNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteSupplyCountLine: { Path: { SupplyCountLineNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteSupplyNeeded: { Path: { SupplyNeededNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteSupplyOrder: { Path: { SupplyOrderNum: number }; Answer: undefined };
  deleteSupplyOrderItem: { Path: { SupplyOrderItemNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTask: { Path: { TaskNum: number }; Query?: { NotesChanged?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTaskAttachment: { Path: { TaskAttachmentNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTaskHistory: { Body: { Through: string }; Answer: Schemas["TaskHistoryDeleted"] };
  deleteTaskList: { Path: { TaskListNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTaskNote: { Path: { TaskNoteNum: number }; Query?: { KeepDone?: boolean }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTaskSubscription: { Path: { TaskSubscriptionNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTimeAdjust: { Path: { TimeAdjustNum: number }; Answer: undefined };
  deleteTimeCardRule: { Path: { TimeCardRuleNum: number }; Answer: undefined };
  deleteTimeCardRules: { Body: { TimeCardRuleNums: Array<number> }; Answer: undefined };
  deleteToothInitial: { Path: { ToothInitialNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTransaction: { Path: { TransactionNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteTreatPlan: { Path: { TreatPlanNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteUnusedEmployees: { Body: { EmployeeNums: Array<number> }; Answer: Schemas["EmployeesDeleted"] };
  deleteUserGroup: { Path: { UserGroupNum: number }; Answer: undefined };
  deleteVaccineDef: { Path: { VaccineDefNum: number }; Answer: undefined };
  deleteVaccinePat: { Path: { VaccinePatNum: number }; Answer: undefined };
  deleteVitalsign: { Path: { VitalsignNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  deleteWorkflowJob: { Path: { JobNum: number }; Answer: undefined };
  deleteWorkflowTemplate: { Path: { TemplateNum: number }; Answer: undefined };
  deleteZipCode: { Path: { ZipCodeNum: number }; Answer: undefined };
  detachClaimsFromClaimPayment: { Path: { ClaimPaymentNum: number }; Body: { ClaimNums: Array<number> }; Answer: Schemas["ClaimPayment"] };
  detachEraClaim: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  detachInvalidPayPlanPayments: { Answer: Schemas["DetachedPlanPayments"] };
  detachProcedureLab: { Path: { ProcNum: number }; Answer: Schemas["Procedure"] };
  disableFrontdeskPin: { Path: { PinNum: number }; Answer: Schemas["FrontdeskPin"] };
  disbandSuperFamily: { Path: { PatNum: number }; Answer: Schemas["PatientFamily"] };
  discardDocumentFile: { Body: { FileKey: string }; Answer: undefined };
  discardSpeechJob: { Path: { JobNum: number }; Answer: Schemas["SpeechJob"] };
  discardSupplyCount: { Path: { SupplyCountNum: number }; Body: { Reason?: string }; Answer: Schemas["SupplyCount"] };
  disconnectQuickBooksOnline: { Answer: Schemas["QuickBooksOnlineDisconnected"] };
  discountProcedures: { Body: { ProcNums: Array<number>; Percent: number; ETags?: Schemas["ProcedureETags"]; Answers?: Schemas["ProcedureAnswers"] }; Answer: Schemas["ProceduresWritten"] };
  dropDiscountPlanSub: { Path: { DiscountSubNum: number }; Body: { SaveNote?: boolean; ForInsurance?: boolean; SubNote?: string | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  dropImageIntoMount: { Path: { MountNum: number }; Body: { Document: Schemas["ImageSeen"]; MountItemNum?: number | null; InSlot?: Schemas["ImageSeen"] | null }; Answer: Schemas["MountImagesPlaced"] };
  ensureProgramLinks: { Body: { ProgNames?: Array<string> }; Answer: Schemas["ProgramLinksEnsured"] };
  estimatePostcards: { Body: (Schemas["PostcardRecipientsRequest"]) & ({ DesignID: number; MailClass: "FirstClass" | "Standard"; MailDate: string }); Answer: Schemas["PostcardEstimate"] };
  fileCapture: { Body: Schemas["ImageCapture"]; Answer: Schemas["ImageCaptureFiled"] };
  fillDiseaseDefSnomedCodes: { Answer: { Count: number } };
  fillEForm: { Body: { EFormDefNum?: number; BuiltIn?: "PatientRegistration" | "MedicalHist" | "Consent" | "DentalHist" | "HIPPA"; PatNum: number; ClinicNum?: number | null }; Answer: Schemas["EFormFilled"] };
  fillSheet: { Body: Schemas["SheetFill"]; Answer: Schemas["SheetFilled"] };
  fillSheets: { Body: Schemas["SheetsFill"]; Answer: Schemas["SheetsFilled"] };
  finalizeClaimPaymentDates: { Path: { ClaimPaymentNum: number }; Body: { OnlyClaimNum?: number | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  finalizeEraPayment: { Path: { EtransNum: number }; Body: { PayType?: number | null; Note?: string; Partial?: boolean; Answers?: Schemas["ClaimAnswers"] }; Answer: { ClaimPaymentNum: number; DepositNum?: number | null } };
  findCommPhoneNumber: { Body: Schemas["CommPhoneLookup"]; Answer: Schemas["CommPhoneMatch"] };
  findOrCreateMedication: { Body: { RxCui?: number; Name?: string }; Answer: Schemas["Medication"] };
  finishTask: { Path: { TaskNum: number }; Body: {  }; Answer: Schemas["TaskSaved"] };
  fixInsurancePayments: { Answer: { PaymentsCreated: number; FutureDated?: Array<{ ClaimNum: number; PatNum: number; PatName: string; DateService: string | null }> } };
  getAccountCharges: { Path: { PatNum: number }; Query?: { Scope?: "Patient" | "Family" | "SuperFamily"; Transfer?: boolean; AsOf?: string; Planned?: boolean; ExceptPayNum?: number; Offsetting?: boolean; InsuranceOverpaid?: boolean; Invoices?: boolean; Unattached?: boolean }; Answer: Schemas["AccountCharges"] };
  getAccountModule: { Path: { PatNum: number }; Query?: { IsFamily?: boolean; DateFrom?: string; DateTo?: string; EntriesBefore?: string; CommLogBefore?: string; Entries?: boolean; Parts?: Array<Schemas["AccountModulePart"]> }; Answer: Schemas["AccountModule"] };
  getAccountRegister: { Path: { AccountNum: number }; Query?: { DateFrom?: string; DateTo?: string; Last?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["AccountRegister"] };
  getAccountingSetup: { Answer: Schemas["AccountingSetup"] };
  getAdjustment: { Path: { AdjNum: number }; Answer: Schemas["Adjustment"] };
  getAdjustmentEdit: { Path: { AdjNum: number }; Query?: { ProcNum?: number }; Answer: Schemas["AdjustmentEditWindow"] };
  getAgingRunProgress: { Answer: Schemas["AccountModuleAgingRun"] };
  getAlertCategory: { Path: { AlertCategoryNum: number }; Answer: Schemas["AlertCategory"] };
  getAllAppointmentTypes: { Answer: Schemas["AppointmentTypeWholeList"] };
  getAllCodeGroups: { Answer: Schemas["CodeGroupWholeList"] };
  getAllDiseaseDefs: { Answer: Schemas["DiseaseDefWholeList"] };
  getAllDisplayReports: { Answer: Schemas["DisplayReportWholeList"] };
  getAllFieldDefLinks: { Answer: Schemas["FieldDefLinkWholeList"] };
  getAllHieClinics: { Answer: Schemas["HieClinicWholeList"] };
  getAllOperatorys: { Answer: Schemas["OperatoryWholeList"] };
  getAllQuickPasteNotes: { Answer: Schemas["QuickPasteWholeList"] };
  getAllReqNeededs: { Answer: Schemas["ReqNeededWholeList"] };
  getAllergy: { Path: { AllergyNum: number }; Answer: Schemas["Allergy"] };
  getAllergyDef: { Path: { AllergyDefNum: number }; Answer: Schemas["AllergyDef"] };
  getAppointment: { Path: { AptNum: number }; Answer: Schemas["Appointment"] };
  getAppointmentEdit: { Path: { AptNum: number }; Query?: { Parts?: Array<"Comms" | "LabCases" | "Requirements" | "Balances" | "EstPatientPortion" | "Prepaid"> }; Answer: Schemas["AppointmentEditWindow"] };
  getAppointmentPeriod: { Query: { DateFrom: string; DateTo: string; ApptViewNum?: number; ClinicNum?: number; OperatoryNums?: Array<number>; ProvNums?: Array<number>; PinnedAptNums?: Array<number>; Parts?: Array<"Appointments" | "Schedules" | "Employees" | "Providers" | "LabCases" | "ProductionGoal" | "VerifyInsurance" | "WaitingRoom" | "PatientPictures" | "MedicalAlerts"> }; Answer: Schemas["AppointmentPeriod"] };
  getAppointmentRule: { Path: { AppointmentRuleNum: number }; Answer: Schemas["AppointmentRule"] };
  getAppointmentType: { Path: { AppointmentTypeNum: number }; Answer: Schemas["AppointmentType"] };
  getApptFieldDef: { Path: { ApptFieldDefNum: number }; Answer: Schemas["ApptFieldDef"] };
  getApptViewWhole: { Path: { ApptViewNum: number }; Answer: Schemas["ApptViewWhole"] };
  getAuditTrail: { Query?: { DateFrom?: string; DateTo?: string; DatePreviousFrom?: string; DatePreviousTo?: string; PatNum?: number; PermType?: string; UserNum?: number; LogSource?: string; After?: string; Limit?: number }; Answer: Schemas["AuditTrailLines"] };
  getAuthMe: { Answer: Schemas["AuthMe"] };
  getAutoCodeWhole: { Path: { AutoCodeNum: number }; Answer: Schemas["AutoCodeWhole"] };
  getAutoNote: { Path: { AutoNoteNum: number }; Answer: Schemas["AutoNote"] };
  getAutoNoteControl: { Path: { AutoNoteControlNum: number }; Answer: Schemas["AutoNoteControl"] };
  getAutomationWhole: { Path: { AutomationNum: number }; Answer: Schemas["AutomationWhole"] };
  getBackupStatus: { Answer: Schemas["SystemBackupStatus"] };
  getBillingChargeRun: { Path: { RunNum: number }; Answer: Schemas["WorkflowBillingChargeRun"] };
  getBillingList: { Query?: { IsSent?: boolean; DateFrom?: string; DateTo?: string; ClinicNums?: Array<number>; Order?: "BillingType" | "Name"; StatementNums?: Array<number>; Parts?: Array<"Options">; Offset?: number; Limit?: number }; Answer: Schemas["BillingList"] };
  getCapabilities: { Answer: Schemas["SystemCapabilities"] };
  getCardTransaction: { Path: { CardTransactionNum: number }; Query?: { Watching?: boolean }; Answer: Schemas["CardTransaction"] };
  getCarrier: { Path: { CarrierNum: number }; Answer: Schemas["Carrier"] };
  getCert: { Path: { CertNum: number }; Answer: Schemas["Cert"] };
  getCertEmployee: { Path: { CertEmployeeNum: number }; Answer: Schemas["CertEmployee"] };
  getChartHealthHistory: { Path: { PatNum: number }; Query?: { IncludeInactive?: boolean }; Answer: Schemas["ChartModuleHealthHistory"] };
  getChartLetter: { Path: { DocNum: number }; Answer: Schemas["ChartLetterState"] };
  getChartModule: { Path: { PatNum: number }; Query?: { Parts?: Array<Schemas["ChartModulePart"]>; Audit?: boolean; SuperFamilyCommlogs?: boolean; NotesBefore?: string }; Answer: Schemas["ChartModule"] };
  getChartViewWhole: { Path: { ChartViewNum: number }; Answer: Schemas["ChartViewWhole"] };
  getClaimAttachFile: { Path: { ClaimAttachNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getClaimEdit: { Path: { ClaimNum: number }; Query?: { Parts?: Array<Schemas["ClaimEditPart"]> }; Answer: Schemas["ClaimEditData"] };
  getClaimEditLock: { Path: { ClaimNum: number }; Answer: Schemas["ClaimEditLock"] };
  getClaimForm: { Path: { ClaimFormNum: number }; Answer: Schemas["ClaimForm"] };
  getClaimFormWhole: { Path: { ClaimFormNum: number }; Answer: Schemas["ClaimFormWhole"] };
  getClaimHistory: { Query: { DateFrom: string; DateTo: string; Types?: Array<Schemas["EtransType"]>; ItemsBefore?: string }; Answer: Schemas["ClaimHistory"] };
  getClaimPaymentEdit: { Path: { ClaimPaymentNum: number }; Query?: { Parts?: Array<Schemas["ClaimPaymentEditPart"]> }; Answer: Schemas["ClaimPaymentEditData"] };
  getClaimProc: { Path: { ClaimProcNum: number }; Answer: Schemas["ClaimProc"] };
  getClaimProcEditData: { Path: { ClaimProcNum: number }; Answer: Schemas["ClaimProcEditData"] };
  getClaimTracking: { Path: { ClaimTrackingNum: number }; Answer: Schemas["ClaimTracking"] };
  getClaimsOwner: { Answer: Schemas["ClaimsOwner"] };
  getClaimsToSend: { Query?: { ClaimNums?: Array<number>; Parts?: Array<"Validation"> }; Answer: Schemas["ClaimsToSend"] };
  getClearinghouse: { Path: { ClearinghouseNum: number }; Answer: Schemas["Clearinghouse"] };
  getClearinghouseDelivery: { Path: { DeliveryNum: number }; Answer: Schemas["ClearinghouseDelivery"] };
  getClearinghouseEdit: { Path: { ClearinghouseNum: number }; Answer: Schemas["ClearinghouseEdit"] };
  getClearinghouseIntervention: { Path: { InterventionNum: number }; Answer: Schemas["ClearinghouseIntervention"] };
  getClearinghouseMailingDocument: { Path: { MailingNum: number }; Query?: { Part?: "Packet" | "ClaimForm" | "Attachments" | "Label" }; Answer: Blob };
  getClearinghousePayer: { Path: { PayerNum: number }; Answer: Schemas["ClearinghousePayer"] };
  getClinicWhole: { Path: { ClinicNum: number }; Answer: Schemas["ClinicWhole"] };
  getClockEventTimecard: { Query?: { EmployeeNum?: number; PayPeriodNum?: number; DateStart?: string; DateEnd?: string }; Answer: Schemas["ClockEventTimecard"] };
  getCodeGroupsReset: { Answer: { Items: Array<{ CodeGroupNum: number; CountBenefits: number }> } };
  getCommCall: { Path: { CallNum: number }; Answer: Schemas["CommCall"] };
  getCommCallRecording: { Path: { CallNum: number }; Answer: Blob };
  getCommContact: { Path: { ContactNum: number }; Answer: Schemas["CommContact"] };
  getCommNote: { Path: { NoteNum: number }; Answer: Schemas["CommNote"] };
  getCommSettings: { Answer: Schemas["CommSettings"] };
  getCommStatus: { Answer: { Sources: Array<Schemas["CommSourceStatus"]>; ServerDateTime: Schemas["ServerDateTime"] } };
  getCommTextMedia: { Path: { TextNum: number; MediaIndex: number }; Answer: Blob };
  getCommVoicemailAudio: { Path: { VoicemailNum: number }; Answer: Blob };
  getCommlog: { Path: { CommlogNum: number }; Answer: Schemas["Commlog"] };
  getComputer: { Path: { ComputerNum: number }; Answer: Schemas["Computer"] };
  getContact: { Path: { ContactNum: number }; Answer: Schemas["Contact"] };
  getCounty: { Path: { CountyNum: number }; Answer: Schemas["County"] };
  getCovCat: { Path: { CovCatNum: number }; Answer: Schemas["CovCat"] };
  getCovSpan: { Path: { CovSpanNum: number }; Answer: Schemas["CovSpan"] };
  getCreditCard: { Path: { CreditCardNum: number }; Answer: Schemas["SavedCard"] };
  getDashboardGroup: { Path: { DashboardGroupName: string }; Answer: Schemas["DashboardGroup"] };
  getDefinition: { Path: { DefNum: number }; Answer: Schemas["Def"] };
  getDepositList: { Query?: { ClinicNums?: Array<number>; Unattached?: boolean; ItemsBefore?: string }; Answer: Schemas["DepositListData"] };
  getDepositQuickBooksOnlineSend: { Path: { DepositNum: number }; Query?: { Look?: boolean }; Answer: Schemas["DepositQuickBooksOnlineSend"] };
  getDepositWhole: { Path: { DepositNum: number }; Answer: Schemas["DepositWhole"] };
  getDiscountPlan: { Path: { DiscountPlanNum: number }; Answer: Schemas["DiscountPlan"] };
  getDisease: { Path: { DiseaseNum: number }; Answer: Schemas["Disease"] };
  getDiseaseDef: { Path: { DiseaseDefNum: number }; Answer: Schemas["DiseaseDef"] };
  getDisplayFieldsOfCategory: { Path: { Category: Schemas["DisplayFieldCategory"] }; Answer: Schemas["DisplayFieldWholeList"] };
  getDocumentFile: { Path: { DocNum: number }; Query?: { Attachment?: boolean; SheetNum?: number; SheetDefNum?: number; PatNum?: number; For?: Schemas["ImageChosenFor"]; TaskNum?: number; ClaimNum?: number }; Answer: Blob };
  getDocumentSignature: { Path: { DocNum: number }; Answer: Schemas["DocumentSignatureState"] };
  getDocumentStore: { Answer: Schemas["DocumentStore"] };
  getDocumentThumbnail: { Path: { DocNum: number }; Query?: { For?: Schemas["ImageChosenFor"]; PatNum?: number; SheetNum?: number; TaskNum?: number; ClaimNum?: number }; Answer: Blob };
  getDocumentView: { Path: { DocNum: number }; Query?: { SheetNum?: number; SheetDefNum?: number; PatNum?: number; For?: Schemas["ImageChosenFor"]; TaskNum?: number; ClaimNum?: number }; Answer: Schemas["DocumentView"] };
  getDrugManufacturer: { Path: { DrugManufacturerNum: number }; Answer: Schemas["DrugManufacturer"] };
  getDrugUnit: { Path: { DrugUnitNum: number }; Answer: Schemas["DrugUnit"] };
  getDunning: { Path: { DunningNum: number }; Answer: Schemas["Dunning"] };
  getEForm: { Path: { EFormNum: number }; Answer: Schemas["EForm"] };
  getEFormDefWhole: { Path: { EFormDefNum: number }; Answer: Schemas["EFormDefWhole"] };
  getEFormWhole: { Path: { EFormNum: number }; Answer: Schemas["EFormWhole"] };
  getEbill: { Path: { EbillNum: number }; Answer: Schemas["Ebill"] };
  getEduResource: { Path: { EduResourceNum: number }; Answer: Schemas["EduResource"] };
  getEhrAmendment: { Path: { EhrAmendmentNum: number }; Answer: Schemas["EhrAmendment"] };
  getEhrAmendmentFile: { Path: { EhrAmendmentNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getEhrAptObs: { Path: { EhrAptObsNum: number }; Answer: Schemas["EhrAptObs"] };
  getEhrCarePlan: { Path: { EhrCarePlanNum: number }; Answer: Schemas["EhrCarePlan"] };
  getEhrLabWhole: { Path: { EhrLabNum: number }; Answer: Schemas["EhrLabWhole"] };
  getEhrMeasureEvent: { Path: { EhrMeasureEventNum: number }; Answer: Schemas["EhrMeasureEvent"] };
  getEhrNotPerformed: { Path: { EhrNotPerformedNum: number }; Answer: Schemas["EhrNotPerformed"] };
  getEhrPatient: { Path: { PatNum: number }; Answer: Schemas["EhrPatient"] };
  getEhrProvKey: { Path: { EhrProvKeyNum: number }; Answer: Schemas["EhrProvKey"] };
  getEhrSummaryCcd: { Path: { EhrSummaryCcdNum: number }; Answer: Schemas["EhrSummaryCcd"] };
  getEhrTrigger: { Path: { EhrTriggerNum: number }; Answer: Schemas["EhrTrigger"] };
  getElectID: { Path: { ElectIDNum: number }; Answer: Schemas["ElectID"] };
  getEmailAddress: { Path: { EmailAddressNum: number }; Answer: Schemas["EmailAddress"] };
  getEmailAddressSignIn: { Path: { EmailAddressNum: number }; Answer: Schemas["EmailSignIn"] };
  getEmailAttach: { Path: { EmailAttachNum: number }; Answer: Schemas["EmailAttach"] };
  getEmailAttachFile: { Path: { EmailAttachNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getEmailAutograph: { Path: { EmailAutographNum: number }; Answer: Schemas["EmailAutograph"] };
  getEmailMessage: { Path: { EmailMessageNum: number }; Query?: { WithRaw?: boolean }; Answer: Schemas["EmailMessage"] };
  getEmailTemplate: { Path: { EmailTemplateNum: number }; Answer: Schemas["EmailTemplate"] };
  getEmployee: { Path: { EmployeeNum: number }; Answer: Schemas["Employee"] };
  getEmployer: { Path: { EmployerNum: number }; Answer: Schemas["Employer"] };
  getEncounter: { Path: { EncounterNum: number }; Answer: Schemas["Encounter"] };
  getEobAttach: { Path: { EobAttachNum: number }; Answer: Schemas["EobAttach"] };
  getEobFile: { Path: { EobAttachNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getEquipment: { Path: { EquipmentNum: number }; Answer: Schemas["Equipment"] };
  getEraAutoProcessedReport: { Query: { DateFrom: string; DateTo: string; Status?: Array<Schemas["X835Status"]>; CarrierName?: string; TransRefNum?: string; AmountFrom?: number; AmountTo?: number; ClinicNums?: Array<number>; AutomatableOnly?: boolean; AutoProcessed?: Array<Schemas["X835AutoProcessed"]>; Acknowledged?: boolean; Preauths?: boolean; ZeroPayments?: boolean; ItemsBefore?: string; Opened?: boolean }; Answer: Schemas["EraAutoProcessedReport"] };
  getEraClaimChoices: { Path: { EtransNum: number }; Query: { ClpSegmentIndex: number; TransactionSet?: string; PatNum?: number }; Answer: Schemas["EraClaimChoices"] };
  getEraEdit: { Path: { EtransNum: number }; Query?: { TransactionSet?: string; Opened?: boolean; FindFor?: Array<number>; Parts?: Array<"Sums" | "Print"> }; Answer: Schemas["EraEditData"] };
  getEraList: { Query: { DateFrom: string; DateTo: string; Status?: Array<Schemas["X835Status"]>; CarrierName?: string; TransRefNum?: string; AmountFrom?: number; AmountTo?: number; ControlId?: string; ClinicNums?: Array<number>; AutomatableOnly?: boolean; ItemsBefore?: string; Opened?: boolean }; Answer: Schemas["EraListData"] };
  getEtransEdit: { Path: { EtransNum: number }; Query?: { ForPrint?: boolean }; Answer: Schemas["EtransEdit"] };
  getEtransMessageText: { Path: { EtransMessageTextNum: number }; Query?: { ForPrint?: boolean }; Answer: Schemas["EtransMessageText"] };
  getEvaluationDefWhole: { Path: { EvaluationDefNum: number }; Answer: Schemas["EvaluationDefWhole"] };
  getEvaluationWhole: { Path: { EvaluationNum: number }; Answer: Schemas["EvaluationWhole"] };
  getFamilyModule: { Path: { PatNum: number }; Query?: { Parts?: Array<Schemas["FamilyModulePart"]> }; Answer: Schemas["FamilyModule"] };
  getFee: { Path: { FeeNum: number }; Answer: Schemas["Fee"] };
  getFeeSched: { Path: { FeeSchedNum: number }; Answer: Schemas["FeeSched"] };
  getFeeSchedGroup: { Path: { FeeSchedGroupNum: number }; Answer: Schemas["FeeSchedGroup"] };
  getFeeSchedNote: { Path: { FeeSchedNoteNum: number }; Answer: Schemas["FeeSchedNote"] };
  getFeeToolRun: { Path: { RunNum: number }; Answer: Schemas["FeeToolRun"] };
  getFormPat: { Path: { FormPatNum: number }; Answer: Schemas["FormPat"] };
  getFrontdeskDevice: { Path: { DeviceNum: number }; Answer: Schemas["FrontdeskDevice"] };
  getFrontdeskPinMe: { Answer: { HasPin: boolean; DateTimeSet?: string | null } };
  getGradingScaleWhole: { Path: { GradingScaleNum: number }; Answer: Schemas["GradingScaleWhole"] };
  getHL7DefWhole: { Path: { HL7DefNum: number }; Answer: Schemas["HL7DefWhole"] };
  getHL7Msg: { Path: { HL7MsgNum: number }; Answer: Schemas["HL7Msg"] };
  getHealth: { Answer: Schemas["SystemHealth"] };
  getImageAdjustPreset: { Path: { ImageAdjustPresetNum: number }; Answer: Schemas["ImageAdjustPreset"] };
  getImageDraw: { Path: { ImageDrawNum: number }; Answer: Schemas["ImageDraw"] };
  getImagesModule: { Path: { PatNum: number }; Query?: { Parts?: Array<Schemas["ImagesModulePart"]>; DocNum?: number; MountNum?: number }; Answer: Schemas["ImagesModule"] };
  getImagesToChoose: { Path: { PatNum: number }; Query: { For: Schemas["ImageChosenFor"]; SheetNum?: number; TaskNum?: number; ClaimNum?: number }; Answer: Schemas["ImagesToChoose"] };
  getImagingDevice: { Path: { ImagingDeviceNum: number }; Answer: Schemas["ImagingDevice"] };
  getInsFilingCode: { Path: { InsFilingCodeNum: number }; Answer: Schemas["InsFilingCode"] };
  getInsFilingCodeSubtype: { Path: { InsFilingCodeSubtypeNum: number }; Answer: Schemas["InsFilingCodeSubtype"] };
  getInsPending: { Path: { InsPendingNum: number }; Answer: Schemas["InsPending"] };
  getInsPlan: { Path: { PlanNum: number }; Answer: Schemas["InsPlan"] };
  getInsPlanBenefitNotes: { Path: { PlanNum: number }; Query?: { ExceptInsSubNum?: number }; Answer: Schemas["InsPlanBenefitNotes"] };
  getInsPlanEdit: { Path: { PlanNum: number }; Query?: { PatPlanNum?: number; InsSubNum?: number }; Answer: Schemas["InsPlanEdit"] };
  getInsPlanMoveRun: { Path: { RunNum: number }; Answer: Schemas["InsPlanMoveRun"] };
  getInsPlansToChoose: { Path: { PatNum: number }; Query?: { ForForm?: boolean }; Answer: Schemas["InsPlansToChoose"] };
  getInsSub: { Path: { InsSubNum: number }; Answer: Schemas["InsSub"] };
  getInsSubUse: { Path: { InsSubNum: number }; Answer: Schemas["InsSubUse"] };
  getInstallmentPlan: { Path: { InstallmentPlanNum: number }; Answer: Schemas["InstallmentPlan"] };
  getIntervention: { Path: { InterventionNum: number }; Answer: Schemas["Intervention"] };
  getLabCaseEdit: { Path: { LabCaseNum: number }; Answer: Schemas["LabCaseEditWindow"] };
  getLabTurnaroundDueDate: { Path: { LabTurnaroundNum: number }; Query?: { DateSent?: string; ClinicNum?: number }; Answer: { DateTimeDue: string } };
  getLaboratoryWhole: { Path: { LaboratoryNum: number }; Answer: Schemas["LaboratoryWhole"] };
  getLanguageForeign: { Path: { LanguageForeignNum: number }; Answer: Schemas["LanguageForeign"] };
  getLetterMergeData: { Path: { LetterMergeNum: number }; Query: { PatNum: number }; Answer: Schemas["LetterMergeData"] };
  getLetterMergeWhole: { Path: { LetterMergeNum: number }; Answer: Schemas["LetterMergeWhole"] };
  getMaintBoard: { Answer: Schemas["MaintBoard"] };
  getMaintItemWhole: { Path: { MaintItemNum: number }; Answer: Schemas["MaintItemWhole"] };
  getMaintRecord: { Path: { MaintRecordNum: number }; Answer: Schemas["MaintRecord"] };
  getMaintRecordValueFile: { Path: { MaintRecordValueNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getMaintStepPicture: { Path: { MaintStepNum: number }; Query?: { Attachment?: boolean }; Answer: Blob };
  getMedLabMessage: { Path: { MedLabNum: number }; Answer: Schemas["MedLabMessage"] };
  getMedLabReport: { Path: { MedLabNum: number }; Answer: Schemas["MedLabReport"] };
  getMedLabResultHistory: { Path: { MedLabResultNum: number }; Answer: Schemas["MedLabResultList"] };
  getMedicalHistory: { Path: { PatNum: number }; Query?: { Parts?: Array<Schemas["MedicalHistoryPart"]> }; Answer: Schemas["MedicalHistory"] };
  getMedication: { Path: { MedicationNum: number }; Answer: Schemas["Medication"] };
  getMountDefWhole: { Path: { MountDefNum: number }; Answer: Schemas["MountDefWhole"] };
  getMountThumbnail: { Path: { MountNum: number }; Query?: { For?: Schemas["ImageChosenFor"]; PatNum?: number; SheetNum?: number; TaskNum?: number; ClaimNum?: number }; Answer: Blob };
  getMountView: { Path: { MountNum: number }; Query?: { SheetNum?: number; SheetDefNum?: number; PatNum?: number; For?: Schemas["ImageChosenFor"]; TaskNum?: number; ClaimNum?: number }; Answer: Schemas["MountView"] };
  getMyAlertItems: { Query?: { ClinicNum?: number }; Answer: Schemas["MyAlertItemList"] };
  getMyTasks: { Query?: { TaskNums?: Array<number>; ClinicNum?: number }; Answer: Schemas["MyTaskList"] };
  getNewAdjustmentEdit: { Query: { PatNum: number; ProcNum?: number }; Answer: Schemas["AdjustmentEditWindow"] };
  getNewAppointmentEdit: { Query: { PatNum: number; AptStatus: Schemas["ApptStatus"]; AptDate?: string; Parts?: Array<"Comms" | "Balances" | "EstPatientPortion"> }; Answer: Schemas["AppointmentEditWindow"] };
  getNewClaimProcEditData: { Query: { PatNum: number; InsSubNum: number; PlanNum: number; ProcNum?: number; ClaimNum?: number }; Answer: Schemas["NewClaimProcEditData"] };
  getNewDepositEdit: { Query: { DateFrom: string; ClinicNum?: number; DepositNum?: number; PayTypes?: Array<number>; InsPayTypes?: Array<number> }; Answer: Schemas["NewDepositEdit"] };
  getNewPayPlanEdit: { Query: { PatNum: number }; Answer: Schemas["PayPlanEditWindow"] };
  getNewPaymentEdit: { Query: { PatNum: number; Scope?: "Family" | "SuperFamily"; IsTransfer?: boolean }; Answer: Schemas["PaymentEditWindow"] };
  getNewRxPatEdit: { Query: { PatNum: number }; Answer: Schemas["RxPatEditWindow"] };
  getNextChartNumber: { Answer: { ChartNumber: string } };
  getNextCheckNumber: { Query: { AccountNum: number; TransactionNumExclude?: number }; Answer: { CheckNumber: string } };
  getOperatory: { Path: { OperatoryNum: number }; Answer: Schemas["Operatory"] };
  getOrthoCaseEdit: { Path: { OrthoCaseNum: number }; Answer: Schemas["OrthoCaseEditWindow"] };
  getOrthoChartLock: { Path: { PatNum: number }; Answer: Schemas["OrthoChartLock"] };
  getOrthoChartWindow: { Path: { PatNum: number }; Query?: { Parts?: Array<"Ortho"> }; Answer: Schemas["OrthoChartWindow"] };
  getOrthoHardware: { Path: { OrthoHardwareNum: number }; Answer: Schemas["OrthoHardware"] };
  getOrthoHardwareSpec: { Path: { OrthoHardwareSpecNum: number }; Answer: Schemas["OrthoHardwareSpec"] };
  getOrthoRx: { Path: { OrthoRxNum: number }; Answer: Schemas["OrthoRx"] };
  getPatField: { Path: { PatFieldNum: number }; Answer: Schemas["PatField"] };
  getPatFieldDefWhole: { Path: { PatFieldDefNum: number }; Answer: Schemas["PatFieldDefWhole"] };
  getPatPlan: { Path: { PatPlanNum: number }; Answer: Schemas["PatPlan"] };
  getPatRestriction: { Path: { PatRestrictionNum: number }; Answer: Schemas["PatRestriction"] };
  getPatient: { Path: { PatNum: number }; Query?: { Parts?: Array<"MessageFacts">; ForPrint?: boolean }; Answer: Schemas["Patient"] };
  getPatientAppointments: { Path: { PatNum: number }; Query?: { WithOpenTasks?: boolean }; Answer: Schemas["PatientAppointments"] };
  getPatientDashboard: { Path: { PatNum: number }; Query: { SheetDefNum: number; ClinicNum?: number }; Answer: Schemas["PatientDashboard"] };
  getPatientEdit: { Path: { PatNum: number }; Answer: Schemas["PatientEditWindow"] };
  getPatientFamily: { Path: { PatNum: number }; Answer: Schemas["PatientFamily"] };
  getPatientFormImport: { Path: { PatNum: number }; Query?: { SheetNum?: number; EFormNum?: number }; Answer: Schemas["PatientFormImportWindow"] };
  getPatientForms: { Path: { PatNum: number }; Answer: Schemas["PatientForms"] };
  getPatientInsuranceSummary: { Query: { PatNum: number; AsOf?: string }; Answer: Schemas["PatPlanSummary"] };
  getPatientKioskForms: { Path: { PatNum: number }; Answer: Schemas["PatientKioskForms"] };
  getPatientMergedInto: { Path: { PatNum: number }; Answer: Schemas["PatientMergedInto"] };
  getPatientNote: { Path: { PatNum: number }; Answer: Schemas["PatientNote"] };
  getPatientReferrals: { Path: { PatNum: number }; Answer: Schemas["PatientReferrals"] };
  getPatientsToMerge: { Query: { PatNums: Array<number> }; Answer: Schemas["PatientsToMerge"] };
  getPayPeriod: { Path: { PayPeriodNum: number }; Answer: Schemas["PayPeriod"] };
  getPayPlanCharge: { Path: { PayPlanChargeNum: number }; Answer: Schemas["PayPlanCharge"] };
  getPayPlanEdit: { Path: { PayPlanNum: number }; Answer: Schemas["PayPlanEditWindow"] };
  getPayPlanTemplate: { Path: { PayPlanTemplateNum: number }; Answer: Schemas["PayPlanTemplate"] };
  getPayTerminal: { Path: { PayTerminalNum: number }; Answer: Schemas["PayTerminal"] };
  getPaymentEdit: { Path: { PayNum: number }; Query?: { PatNum?: number; Scope?: "Family" | "SuperFamily" }; Answer: Schemas["PaymentEditWindow"] };
  getPayorType: { Path: { PayorTypeNum: number }; Answer: Schemas["PayorType"] };
  getPerioChart: { Path: { PatNum: number }; Answer: Schemas["PerioChart"] };
  getPharmacyWhole: { Path: { PharmacyNum: number }; Answer: Schemas["PharmacyWhole"] };
  getPostcardCheck: { Query: { CheckID: string }; Answer: Schemas["PostcardAddressCheck"] };
  getPostcards: { Query: { ClinicNum: number }; Answer: Schemas["PostcardsState"] };
  getPracticeFile: { Query: { Folder: Schemas["PracticeFolder"]; Name: string; ClinicNum?: number; Attachment?: boolean }; Answer: Blob };
  getProcApptColor: { Path: { ProcApptColorNum: number }; Answer: Schemas["ProcApptColor"] };
  getProcButtonQuick: { Path: { ProcButtonQuickNum: number }; Answer: Schemas["ProcButtonQuick"] };
  getProcButtonWhole: { Path: { ProcButtonNum: number }; Answer: Schemas["ProcButtonWhole"] };
  getProcCodeNote: { Path: { ProcCodeNoteNum: number }; Answer: Schemas["ProcCodeNote"] };
  getProcedure: { Path: { ProcNum: number }; Answer: Schemas["Procedure"] };
  getProcedureAmounts: { Query: { PatNum: number; ProcNums?: Array<number>; AptNum?: number; TreatPlanNum?: number; ProcStatuses?: Array<Schemas["ProcStat"]> }; Answer: Schemas["ProcedureAmounts"] };
  getProcedureAttachments: { Path: { ProcNum: number }; Answer: Schemas["ProcedureAttachments"] };
  getProcedureCode: { Path: { CodeNum: number }; Answer: Schemas["ProcedureCode"] };
  getProcedureCodeWhole: { Path: { CodeNum: number }; Answer: Schemas["ProcedureCodeWhole"] };
  getProcedureEditData: { Path: { ProcNum: number }; Answer: Schemas["ProcedureEditData"] };
  getProcedureGroupNote: { Path: { ProcNum: number }; Answer: Schemas["ProcedureGroupNoteWindow"] };
  getProcedureInsuranceHistoryEdit: { Query: { PatNum: number; InsSubNum: number }; Answer: Schemas["ProcedureInsuranceHistoryEdit"] };
  getProgramWhole: { Path: { ProgramNum: number }; Answer: Schemas["ProgramWhole"] };
  getProviderWhole: { Path: { ProvNum: number }; Answer: Schemas["ProviderWhole"] };
  getQuestion: { Path: { QuestionNum: number }; Answer: Schemas["Question"] };
  getQuickBooksOnline: { Answer: Schemas["QuickBooksOnlineConnection"] };
  getQuickBooksOnlineLists: { Answer: Schemas["QuickBooksOnlineLists"] };
  getReactivation: { Path: { ReactivationNum: number }; Answer: Schemas["Reactivation"] };
  getRecall: { Path: { RecallNum: number }; Answer: Schemas["Recall"] };
  getRecallSynchProgress: { Answer: Schemas["RecallSynchProgress"] };
  getRecallType: { Path: { RecallTypeNum: number }; Answer: Schemas["RecallType"] };
  getRecallUndoCount: { Query: { Date: string }; Answer: Schemas["CommlogUndoCount"] };
  getReconcileEdit: { Query?: { ReconcileNum?: number; AccountNum?: number; Unlocked?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["ReconcileEditWindow"] };
  getRecordAuditTrail: { Query: { Kind: "Appointment" | "Prescription" | "ChartLetter" | "OrthoChart" | "Document" | "ProcedureCode" | "EhrMeasureEvent"; PatNum?: number; Key?: number; After?: string; Limit?: number }; Answer: Schemas["AuditTrailLines"] };
  getRecordNames: { Body: Schemas["ReferenceRecordNameRequest"]; Answer: Schemas["ReferenceRecordNames"] };
  getRecordsForSheet: { Path: { PatNum: number }; Query?: { Parts?: Array<"Procedures" | "Appointments"> }; Answer: Schemas["RecordsForSheet"] };
  getReferenceData: { Query?: { Lists?: Array<Schemas["ReferenceListName"]>; Have?: Array<string> }; Answer: Schemas["ReferenceLists"] };
  getReferral: { Path: { ReferralNum: number }; Answer: Schemas["Referral"] };
  getReferralWhole: { Path: { ReferralNum: number }; Answer: Schemas["ReferralWhole"] };
  getReminderRule: { Path: { ReminderRuleNum: number }; Answer: Schemas["ReminderRule"] };
  getRepeatCharge: { Path: { RepeatChargeNum: number }; Answer: Schemas["RepeatCharge"] };
  getReportRun: { Path: { RunId: string }; Query?: { Wait?: number }; Answer: Schemas["ReportRun"] };
  getReqNeeded: { Path: { ReqNeededNum: number }; Answer: Schemas["ReqNeeded"] };
  getReqStudent: { Path: { ReqStudentNum: number }; Answer: Schemas["ReqStudent"] };
  getRequiredFieldConditions: { Path: { RequiredFieldNum: number; ConditionType: Schemas["RequiredFieldName"] }; Answer: { Items: Array<Schemas["RequiredFieldCondition"]> } };
  getRxDefWhole: { Path: { RxDefNum: number }; Answer: Schemas["RxDefWhole"] };
  getRxPat: { Path: { RxNum: number }; Answer: Schemas["RxPat"] };
  getRxPatEdit: { Path: { RxNum: number }; Answer: Schemas["RxPatEditWindow"] };
  getScheduleBlock: { Path: { ScheduleNum: number }; Answer: Schemas["ScheduleBlock"] };
  getScheduleDay: { Query?: { SchedDate?: string; ProvNums?: Array<number>; EmployeeNums?: Array<number>; ClinicNum?: number }; Answer: Schemas["ScheduleDay"] };
  getScheduleMonth: { Query: { DateFrom: string; DateTo: string; ProvNums?: Array<number>; EmployeeNums?: Array<number>; WithPracticeNotes?: boolean; WithClinicNotes?: boolean; ClinicNum?: number; InClinicOnly?: boolean }; Answer: Schemas["ScheduleMonth"] };
  getScheduledProcess: { Path: { ScheduledProcessNum: number }; Answer: Schemas["ScheduledProcess"] };
  getSchedulingRelease: { Path: { ReleaseNum: number }; Answer: Schemas["SchedulingRelease"] };
  getSchedulingRule: { Path: { RuleNum: number }; Answer: Schemas["SchedulingRule"] };
  getSchoolClass: { Path: { SchoolClassNum: number }; Answer: Schemas["SchoolClass"] };
  getSchoolCourse: { Path: { SchoolCourseNum: number }; Answer: Schemas["SchoolCourse"] };
  getScreen: { Path: { ScreenNum: number }; Answer: Schemas["Screen"] };
  getScreenGroupEdit: { Path: { ScreenGroupNum: number }; Answer: Schemas["ScreenGroupEditWindow"] };
  getServerInfo: { Answer: { HostName: string; Version: string; VersionComment: string; DatabaseName: string; DatabaseBytes: number } };
  getSettingValues: { Query: { Part: Schemas["SystemSettingsPart"] }; Answer: Schemas["SystemSettingValues"] };
  getSettingsCatalog: { Query?: { Part?: Schemas["SystemSettingsPart"] }; Answer: Schemas["SystemSettingList"] };
  getSheet: { Path: { SheetNum: number }; Answer: Schemas["Sheet"] };
  getSheetDefWhole: { Path: { SheetDefNum: number }; Answer: Schemas["SheetDefWhole"] };
  getSheetWhole: { Path: { SheetNum: number }; Answer: Schemas["SheetWhole"] };
  getSigButDef: { Path: { SigButDefNum: number }; Answer: Schemas["SigButDef"] };
  getSigElementDef: { Path: { SigElementDefNum: number }; Answer: Schemas["SigElementDef"] };
  getSigMessage: { Path: { SigMessageNum: number }; Answer: Schemas["SigMessage"] };
  getSite: { Path: { SiteNum: number }; Answer: Schemas["Site"] };
  getSpeechJob: { Path: { JobNum: number }; Answer: Schemas["SpeechJob"] };
  getSpeechQueue: { Answer: Schemas["SpeechQueue"] };
  getSpeechTranscriber: { Query?: { PracticeTerms?: boolean }; Answer: Schemas["SpeechTranscriber"] };
  getSshHostKey: { Path: { SshHostKeyNum: number }; Answer: Schemas["SshHostKey"] };
  getStateAbbr: { Path: { StateAbbrNum: number }; Answer: Schemas["StateAbbr"] };
  getStatement: { Path: { StatementNum: number }; Answer: Schemas["Statement"] };
  getStatementCsv: { Path: { StatementNum: number }; Query?: { ExcludeTransfers?: boolean }; Answer: Blob };
  getStatementEdit: { Path: { StatementNum: number }; Answer: Schemas["StatementEditWindow"] };
  getStatementMailingDocument: { Path: { MailingNum: number }; Query?: { StatementNums?: Array<number> }; Answer: Blob };
  getStatementPdf: { Path: { StatementNum: number }; Query?: { Fresh?: boolean; IncludePatientLastName?: boolean; ExcludeTransfers?: boolean }; Answer: Blob };
  getStatementRun: { Path: { RunNum: number }; Answer: Schemas["WorkflowStatementRun"] };
  getStatementRunFile: { Path: { RunNum: number; FileNum: number }; Answer: Blob };
  getSupplyCountLine: { Path: { SupplyCountLineNum: number }; Answer: Schemas["SupplyCountLine"] };
  getSupplyCountOpen: { Query?: { Parts?: Array<"Lines">; SupplyNums?: Array<number> }; Answer: Schemas["SupplyCountOpen"] };
  getSupplyMaterials: { Query: { ProcNums: Array<number> }; Answer: Schemas["SupplyMaterials"] };
  getSupplyOrderWhole: { Path: { SupplyOrderNum: number }; Answer: Schemas["SupplyOrderWhole"] };
  getSupplyStock: { Path: { SupplyNum: number }; Query?: { Last?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["SupplyStock"] };
  getSupplyUsageReport: { Query: { DateFrom: string; DateTo: string; GroupBy?: "Supply" | "ProcCode"; Offset?: number; Limit?: number }; Answer: Schemas["SupplyUsageReport"] };
  getSystemProgramLink: { Path: { ProgramNum: number }; Answer: Schemas["SystemProgramLink"] };
  getTaskAttachment: { Path: { TaskAttachmentNum: number }; Answer: Schemas["TaskAttachment"] };
  getTaskEdit: { Path: { TaskNum: number }; Query?: { Parts?: Array<"Readers" | "History"> }; Answer: Schemas["TaskEditData"] };
  getTaskList: { Path: { TaskListNum: number }; Answer: Schemas["TaskList"] };
  getTaskListTree: { Answer: Schemas["TaskListTree"] };
  getTaskNote: { Path: { TaskNoteNum: number }; Answer: Schemas["TaskNote"] };
  getTaskSubscription: { Path: { TaskSubscriptionNum: number }; Answer: Schemas["TaskSubscription"] };
  getTaskView: { Query: { Tab: Schemas["TaskViewTab"]; TaskListNum?: number; TopTaskListNum?: number; PatNum?: number; AptNum?: number; Date?: string; FinishedSince?: string; IncludeArchived?: boolean; SortByAppointment?: boolean; ClinicNum?: number; Filter?: "None" | "Clinic" | "Region"; FilterClinicNums?: Array<number>; FilterRegions?: Array<number>; FilterPatNum?: number; FilterDateFrom?: string; FilterDateTo?: string; Limit?: number; Offset?: number }; Answer: Schemas["TaskView"] };
  getTimeCardRule: { Path: { TimeCardRuleNum: number }; Answer: Schemas["TimeCardRule"] };
  getToothInitial: { Path: { ToothInitialNum: number }; Answer: Schemas["ToothInitial"] };
  getTransactionEdit: { Path: { TransactionNum: number }; Answer: Schemas["TransactionEditWindow"] };
  getTransactionInvoice: { Path: { TransactionInvoiceNum: number }; Answer: Schemas["TransactionInvoice"] };
  getTransworldMessage: { Path: { TsiTransLogNum: number }; Answer: Schemas["SystemTransworldMessage"] };
  getTreatPlan: { Path: { TreatPlanNum: number }; Answer: Schemas["TreatPlan"] };
  getTreatPlanEdit: { Path: { PatNum: number }; Query?: { TreatPlanNum?: number }; Answer: Schemas["TreatPlanEditWindow"] };
  getTreatPlanModule: { Path: { PatNum: number }; Query?: { AsOf?: string; SortByTooth?: boolean; TreatPlanNum?: number; Parts?: Array<Schemas["TreatPlanModulePart"]> }; Answer: Schemas["TreatPlanModule"] };
  getUserGroup: { Path: { UserGroupNum: number }; Answer: Schemas["UserGroup"] };
  getUserodWhole: { Path: { UserNum: number }; Answer: Schemas["UserodWhole"] };
  getVaccineDef: { Path: { VaccineDefNum: number }; Answer: Schemas["VaccineDef"] };
  getVaccinePatWhole: { Path: { VaccinePatNum: number }; Answer: Schemas["VaccinePatWhole"] };
  getWaitingRoom: { Answer: Schemas["WaitingRoom"] };
  getWorkflowCalendar: { Query?: { ClinicNum?: number }; Answer: Schemas["WorkflowCalendar"] };
  getWorkflowJob: { Path: { JobNum: number }; Answer: Schemas["WorkflowJob"] };
  getWorkflowSending: { Answer: Schemas["WorkflowSending"] };
  getWorkflowTemplate: { Path: { TemplateNum: number }; Answer: Schemas["WorkflowTemplate"] };
  getZipCode: { Path: { ZipCodeNum: number }; Answer: Schemas["ZipCode"] };
  giveBackClaimEditLock: { Path: { ClaimNum: number }; Body: Omit<Schemas["ClaimEditLockRequest"], "ComputerName">; Answer: Schemas["ClaimEditLockAnswer"] };
  groupImagesIntoMount: { Body: { PatNum: number; MountDefNum?: number | null; GridColumns?: number | null; DocCategory: number; DateCreated: string; Description?: string; Slots: Array<Schemas["ImageSeen"] | null>; Unmounted?: Array<Schemas["ImageSeen"]> }; Answer: Schemas["Mount"] };
  groupProcMultiVisits: { Body: Schemas["ProcMultiVisitProcs"]; Answer: Schemas["ProcMultiVisitGroup"] };
  handleCommInboxContact: { Path: { ContactNum: number }; Body: { InboxItemNums: Array<number>; Note: string; SeenAt: string; ReadAt?: string }; Answer: Schemas["CommInboxItemList"] };
  hideUnusedFeeScheds: { Answer: Schemas["FeeSchedCount"] };
  hideUnusedInsPlans: { Answer: Schemas["InsPlanCount"] };
  importAutoNotes: { Body: { AutoNotes: Array<{ AutoNoteName: string; MainText: string }>; AutoNoteControls: Array<{ Descript: string; ControlType: string; ControlLabel?: string; ControlOptions?: string }> }; Answer: { AutoNotes: number; AutoNoteControls: number } };
  importCpts: { Body: { Version: string; Rows: Array<{ CptCode: string; Description: string }> }; Answer: { Added: number; Updated: number; Skipped: number; VersionCur: string } };
  importEmailAddressCertificate: { Path: { EmailAddressNum: number }; Body: { Pkcs12: string; Password: string; DryRun?: boolean; ReplaceThumbprints?: Array<string> }; Answer: Schemas["EmailCertificateImport"] };
  importEmailTrustAnchor: { Body: { Certificate: string; DryRun?: boolean }; Answer: Schemas["EmailCertificateImport"] };
  importHealthHistory: { Path: { PatNum: number }; Body: { Source: "Sheet" | "EForm" | "EFormAuto" | "Hl7" | "Bridge"; SheetNum?: number | null; EFormNum?: number | null; Allergies?: Array<Schemas["HealthImportAllergy"]>; Problems?: Array<Schemas["HealthImportProblem"]>; Medications?: Array<Schemas["HealthImportMedication"]>; Vitals?: Schemas["HealthImportVitals"] }; Answer: Schemas["HealthImportResult"] };
  importInsPlanMember: { Body: { PatNum: number; CarrierName: string; TIN?: string; SubscriberID: string; GroupNum?: string; Relationship: Schemas["Relat"]; ReleaseInfo?: boolean; MedicarePart?: "A" | "B" | null; EmployerNum?: number | null; Coverages: Array<{ DateEffective?: string | null; DateTerm?: string | null; IsDropped?: boolean }>; DropOthers?: boolean }; Answer: Schemas["InsPlanMemberImport"] };
  importLegacyReport: { Body: { ClearinghouseNum: number; MessageText: string; DateTimeReport: string }; Answer: { EtransNums: Array<number>; Etype: string; AlreadyImported: boolean; SettledSendNums: Array<number>; Eras: Array<{ EtransNum: number; Status?: Schemas["X835Status"]; Posted: Array<number>; Left: Array<{ ClpSegmentIndex: number; ClaimNum?: number | null; Reason: string }> }> } };
  importMedications: { Body: { Rows: Array<{ MedName: string; GenericName?: string; Notes?: string; RxCui?: number | null }> }; Answer: { Added: number; Skipped: number } };
  importPatientForm: { Path: { PatNum: number }; Body: Schemas["PatientFormImport"]; Answer: Schemas["PatientFormImported"] };
  importPdmpCertificate: { Body: { ClinicNum: number; Pkcs12: string; Password: string }; Answer: Schemas["ProgramClientCertificate"] };
  importXChargeTransactions: { Body: { Rows: Array<Schemas["XChargeReportRow"]> }; Answer: Schemas["XChargeRowsImported"] };
  invalidateProcedure: { Path: { ProcNum: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  issueDynamicPayPlanCharges: { Path: { PayPlanNum: number }; Answer: Schemas["PayPlan"] };
  issueNextPayPlanCharge: { Path: { PayPlanNum: number }; Body: { ChargeDate?: string; Principal?: number; Interest?: number; Note?: string; ProvNum?: number; ClinicNum?: number }; Answer: Schemas["PayPlanWhole"] };
  keepClaimEditLock: { Path: { ClaimNum: number }; Body: Omit<Schemas["ClaimEditLockRequest"], "ComputerName">; Answer: Schemas["ClaimEditLockAnswer"] };
  leaveCardTransaction: { Path: { CardTransactionNum: number }; Body: { How: "StoppedWaiting" | "Closed" | "NotShown" | "InBrowser"; IfApproved?: "Keep" | "Void" }; Answer: Schemas["CardTransaction"] };
  linkCommContactPatient: { Path: { ContactNum: number }; Body: { PatNum: number; SetGuarantor?: boolean }; Answer: Schemas["CommContact"] };
  listAccountChoices: { Query?: { DateAsOf?: string; IncludeInactive?: boolean }; Answer: Schemas["AccountChoices"] };
  listAdjustments: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PatNum?: number; AdjType?: number; ProcNum?: number; ProvNum?: number; StatementNum?: number; SecDateTEdit?: string; AdjDateFrom?: string; AdjDateTo?: string; AdjNums?: Array<number>; PatNums?: Array<number>; ProcNums?: Array<number>; Unattached?: boolean }; Answer: Schemas["AdjustmentList"] };
  listAlertSubs: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; UserNum?: number; AlertCategoryNum?: number }; Answer: Schemas["AlertSubList"] };
  listAllergyDefs: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; Description?: string; IsHidden?: boolean; MedicationNum?: number }; Answer: Schemas["AllergyDefList"] };
  listAppointmentRules: { Query?: { Offset?: number; Limit?: number; IsEnabled?: boolean }; Answer: Schemas["AppointmentRuleList"] };
  listAppointmentWorklist: { Query: { List: "Unscheduled" | "Planned" | "Asap"; IncludeBroken?: boolean; AptStatuses?: Array<"Scheduled" | "UnschedList" | "Broken" | "Planned">; DateFrom?: string; DateTo?: string; ProvNum?: number; SiteNum?: number; ClinicNum?: number; CodeFrom?: string; CodeTo?: string; HasOpenRelease?: boolean; Order?: "Date" | "Status" | "Name"; Offset?: number; Limit?: number }; Answer: Schemas["AppointmentWorklist"] };
  listAppointments: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; ClinicNum?: number; PatNum?: number; AptStatus?: Schemas["ApptStatus"]; Op?: number; ProvNum?: number; ProvHyg?: number; AppointmentTypeNum?: number; Confirmed?: number; Priority?: Schemas["ApptPriority"]; IsHygiene?: boolean; IsNewPatient?: boolean; NextAptNum?: number; SecUserNumEntry?: number; AptStatuses?: Array<Schemas["ApptStatus"]>; DateStart?: string; DateEnd?: string; Ops?: Array<number>; PatNums?: Array<number>; AptNums?: Array<number>; SecDateTEntryFrom?: string; NoteContains?: string; ClinicNums?: Array<number> }; Answer: Schemas["AppointmentList"] };
  listAuthSessions: { Query?: { UserNum?: number; Kind?: Schemas["AuthSessionKind"]; ClientNum?: number; PatNum?: number; State?: "Active" | "Ended"; Offset?: number; Limit?: number }; Answer: Schemas["AuthSessionList"] };
  listAutomationsToRun: { Query: { PatNum: number; Trigger: Schemas["EnumAutomationTrigger"]; ProcCodes?: Array<string>; RxNums?: Array<number>; HasControlledWithoutRx?: boolean; ClaimNum?: number }; Answer: Schemas["AutomationsToRun"] };
  listBenefits: { Query?: { Offset?: number; Limit?: number; PlanNum?: number; PatPlanNum?: number; CovCatNum?: number; CodeNum?: number; CodeGroupNum?: number; BenefitType?: Schemas["InsBenefitType"]; SecDateTEdit?: string; PlanNums?: Array<number>; PatPlanNums?: Array<number> }; Answer: Schemas["BenefitList"] };
  listCDSPermissions: { Query?: { Offset?: number; Limit?: number; UserNum?: number }; Answer: Schemas["CDSPermissionList"] };
  listCardTerminals: { Body: { ClinicNum: number; ApiKey?: string; Secret?: string; IsSandbox?: boolean }; Answer: Schemas["CardTerminalList"] };
  listCardTransactions: { Query?: { NeedsAction?: boolean; ClinicNums?: Array<number>; Sources?: Array<Schemas["CardTransactionSource"]>; PatNum?: number; PayNum?: number; State?: Schemas["CardTransactionState"]; AccountState?: Schemas["CardTransactionAccountState"]; DateFrom?: string; DateTo?: string; ComputerName?: string; AfterNum?: number; Limit?: number }; Answer: Schemas["CardTransactionList"] };
  listCareCreditMerchants: { Answer: Schemas["SystemCareCreditMerchantList"] };
  listCareCreditResponses: { Query: { View: "Approved" | "BatchScreens" | "BatchErrors"; DateFrom: string; DateTo: string; ClinicNums?: Array<number>; PatNum?: number; Statuses?: Array<string>; IncludeAcknowledged?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["SystemCareCreditResponseList"] };
  listCarriersShown: { Query?: { CarrierName?: string; ElectID?: string; Phone?: string; WithHidden?: boolean; IsCDA?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["CarriersShown"] };
  listCdcrecs: { Query?: { Offset?: number; Limit?: number; CdcrecCode?: string }; Answer: Schemas["CdcrecList"] };
  listCertEmployees: { Query?: { Offset?: number; Limit?: number; CertNum?: number; EmployeeNum?: number }; Answer: Schemas["CertEmployeeList"] };
  listCerts: { Query?: { Offset?: number; Limit?: number; CertCategoryNum?: number; IsHidden?: boolean }; Answer: Schemas["CertList"] };
  listChartLetters: { Query: { PatNum: number; History?: boolean }; Answer: { Items: Array<Schemas["ChartLetter"]> } };
  listClaimPayments: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; DepositNum?: number; PayType?: number; PayGroup?: number; CheckNum?: string; IsPartial?: boolean; SecDateTEdit?: string; CheckDateFrom?: string; CheckDateTo?: string; ClaimPaymentNums?: Array<number> }; Answer: Schemas["ClaimPaymentList"] };
  listClaimProcs: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PatNum?: number; ProcNum?: number; ClaimNum?: number; ClaimPaymentNum?: number; PlanNum?: number; InsSubNum?: number; Status?: Schemas["ClaimProcStatus"]; PayPlanNum?: number; SecDateTEdit?: string; ProcDateFrom?: string; ProcDateTo?: string; PatNums?: Array<number>; ProcNums?: Array<number>; ClaimNums?: Array<number>; PayPlanNums?: Array<number>; Statuses?: Array<Schemas["ClaimProcStatus"]> }; Answer: Schemas["ClaimProcList"] };
  listClaimSeatHolds: { Query?: { State?: "Waiting" | "Released"; PatNum?: number; ClinicNum?: number }; Answer: Schemas["ClaimSeatHoldList"] };
  listClaims: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PatNum?: number; ClaimStatus?: string; ClaimStatuses?: Array<"U" | "H" | "W" | "S" | "R" | "I">; ClaimType?: string; PlanNum?: number; PlanNum2?: number; InsSubNum?: number; ProvTreat?: number; ClaimIdentifier?: string; CustomTracking?: number; SecDateTEdit?: string; DateServiceFrom?: string; DateServiceTo?: string; DateSentBefore?: string; Outstanding?: boolean; ClaimNums?: Array<number>; ProvNum?: number }; Answer: Schemas["ClaimList"] };
  listClaimsWithUnattachedPayments: { Answer: Schemas["ClaimPaySplitList"] };
  listClassRequirements: { Query: { SchoolClassNum: number; SchoolCourseNum: number }; Answer: Schemas["ClassRequirements"] };
  listClearinghouseDeliveries: { Query?: { ClaimIdentifier?: string; ClaimNum?: number; BatchNum?: number; PayerNum?: number; Channel?: Schemas["ClearinghouseChannel"]; State?: Schemas["ClearinghouseDeliveryState"]; Latest?: boolean; WaitingFor?: "Person" | "Attachments" | "Site" | "WorkflowFix" | "WorkerRestart" | "RecentClaimsCheck"; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["ClearinghouseDeliveryList"] };
  listClearinghouseInterventions: { Query?: { State?: Schemas["ClearinghouseInterventionState"]; PayerNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["ClearinghouseInterventionList"] };
  listClearinghouseMailings: { Query?: { State?: Schemas["ClearinghouseMailingState"]; PayerNum?: number; ClinicNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["ClearinghouseMailingList"] };
  listClearinghousePayers: { Query?: { Q?: string; PayerId?: string; CarrierNum?: number; Channel?: Schemas["ClearinghouseChannel"]; Transaction?: Schemas["ClearinghouseTransactionKind"]; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["ClearinghousePayerList"] };
  listClockStates: { Query?: { EmployeeNums?: Array<number>; ClinicNum?: number }; Answer: Schemas["ClockStates"] };
  listCodeSystems: { Query?: { Offset?: number; Limit?: number; CodeSystemName?: string }; Answer: Schemas["CodeSystemList"] };
  listCommCalls: { Query?: { ContactNum?: number; PatNum?: number; Direction?: Schemas["CommDirection"]; Outcome?: Schemas["CommCallOutcome"]; State?: Schemas["CommCallState"]; LineNum?: number; AnsweredByUserNum?: number; From?: string; To?: string; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommCallList"] };
  listCommContactPatientMatches: { Path: { ContactNum: number }; Answer: { Items: Array<Schemas["CommPatientCandidate"]> } };
  listCommContactTimeline: { Path: { ContactNum: number }; Query?: { Kinds?: Array<Schemas["CommTimelineKind"]>; Before?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommTimelineList"] };
  listCommContacts: { Query?: { Q?: string; Phone?: string; Stage?: Schemas["CommContactStage"]; Category?: Schemas["CommContactCategory"]; ProspectStatus?: Schemas["CommProspectStatus"]; AssignedUserNum?: number; FollowUpDue?: boolean; Contacted?: Schemas["CommContactedState"]; Booking?: Schemas["CommBookingState"]; ReferralSource?: string; PatNum?: number; Sort?: "Heard" | "Name" | "Added" | "FollowUp" | "Status" | "Source"; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommContactList"] };
  listCommFaxes: { Query?: { Direction?: Schemas["CommDirection"]; State?: Schemas["CommFaxState"]; PatNum?: number; IsFiled?: boolean; ClaimNum?: number; From?: string; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommFaxList"] };
  listCommInbox: { Query?: { State?: "Open" | "Closed"; ClosedDays?: number; Reason?: Schemas["CommInboxReason"]; AssignedUserNum?: number; Sort?: "Waiting" | "Newest"; Offset?: number; Limit?: number }; Answer: Schemas["CommInboxList"] };
  listCommLines: { Query?: { ClinicNum?: number }; Answer: Schemas["CommLineList"] };
  listCommLiveCalls: { Query?: { LineNum?: number }; Answer: Schemas["CommLiveCallList"] };
  listCommNoteRevisions: { Path: { NoteNum: number }; Answer: { Items: Array<Schemas["CommNoteRevision"]> } };
  listCommNotes: { Query?: { ContactNum?: number; CallNum?: number; TextNum?: number; AuthorUserNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommNoteList"] };
  listCommTexts: { Query?: { ContactNum?: number; PatNum?: number; Direction?: Schemas["CommDirection"]; State?: Schemas["CommTextState"]; SentBy?: Schemas["CommSentBy"]; LineNum?: number; From?: string; To?: string; ClinicNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommTextList"] };
  listCommVoicemails: { Query?: { ContactNum?: number; PatNum?: number; LineNum?: number; From?: string; To?: string; Offset?: number; Limit?: number }; Answer: Schemas["CommVoicemailList"] };
  listCommlogHists: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; CommlogNum?: number; HistSource?: Schemas["CommlogHistSource"] }; Answer: Schemas["CommlogHistList"] };
  listCommlogs: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; CommType?: number; Mode_?: Schemas["CommItemMode"]; SentOrReceived?: Schemas["CommSentOrReceived"]; UserNum?: number; ReferralNum?: number; CommSource?: Schemas["CommItemSource"]; DateStart?: string; DateEnd?: string; PatNums?: Array<number> }; Answer: Schemas["CommlogList"] };
  listComputerPrefs: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; ComputerName?: string }; Answer: Schemas["ComputerPrefList"] };
  listConfirmations: { Query?: { DateFrom?: string; DateTo?: string; ProvNum?: number; ClinicNum?: number; Confirmed?: number; Kind?: "All" | "Recall" | "NotRecall" | "HygienePrescheduled"; IsGroupedByFamily?: boolean; AptNums?: Array<number>; Parts?: Array<"Addresses">; Offset?: number; Limit?: number }; Answer: Schemas["ConfirmationList"] };
  listContacts: { Query?: { Offset?: number; Limit?: number; Category?: number; LName?: string }; Answer: Schemas["ContactList"] };
  listConversionIncomeTransfers: { Query: { DateConversion: string }; Answer: Schemas["ConversionTransferList"] };
  listCpts: { Query?: { Offset?: number; Limit?: number; CptCode?: string; Search?: string }; Answer: Schemas["CptList"] };
  listCreditCards: { Query: { PatNum: number; WithPayPlans?: boolean }; Answer: Schemas["SavedCardList"] };
  listCvxs: { Query?: { Offset?: number; Limit?: number; CvxCode?: string; Search?: string; CvxCodes?: Array<string> }; Answer: Schemas["CvxList"] };
  listDefLinks: { Query?: { Offset?: number; Limit?: number; DefNum?: number; FKey?: number; LinkType?: Schemas["DefLinkType"]; FKeys?: Array<number> }; Answer: Schemas["DefLinkList"] };
  listDiscountPlanPatients: { Path: { DiscountPlanNum: number }; Answer: Schemas["DiscountPlanPatients"] };
  listDiscountPlanSubs: { Query?: { Offset?: number; Limit?: number; PatNum?: number; DiscountPlanNum?: number }; Answer: Schemas["DiscountPlanSubList"] };
  listDiscountPlans: { Query?: { Offset?: number; Limit?: number; IsHidden?: boolean; FeeSchedNum?: number }; Answer: Schemas["DiscountPlanList"] };
  listDispSuppliesShown: { Query: { ProvNum: number; Offset?: number; Limit?: number }; Answer: Schemas["DispSuppliesShown"] };
  listDocumentPairs: { Query?: { Offset?: number; Limit?: number; DocNumOriginal?: number; DocNumDisplay?: number; DocNums?: Array<number> }; Answer: Schemas["DocumentPairList"] };
  listDocuments: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; DocCategory?: number; ImgType?: Schemas["ImageType"]; MountItemNum?: number; ProvNum?: number; ExternalGUID?: string; FileName?: string; FileNamePrefix?: string; Extensions?: Array<string>; DateCreatedFrom?: string; DateCreatedTo?: string; HasFile?: boolean; DocNums?: Array<number>; MountItemNums?: Array<number> }; Answer: Schemas["DocumentList"] };
  listDueRecurringCharges: { Query?: { ClinicNums?: Array<number>; IncludeInactive?: boolean }; Answer: Schemas["WorkflowRecurringChargeDueList"] };
  listDunnings: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; BillingType?: number; AgeAccount?: number }; Answer: Schemas["DunningList"] };
  listEbills: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number }; Answer: Schemas["EbillList"] };
  listEduResources: { Query?: { Offset?: number; Limit?: number; DiseaseDefNum?: number; MedicationNum?: number }; Answer: Schemas["EduResourceList"] };
  listEhrAmendments: { Query?: { Offset?: number; Limit?: number; PatNum?: number }; Answer: Schemas["EhrAmendmentList"] };
  listEhrAptObses: { Query?: { Offset?: number; Limit?: number; AptNum?: number }; Answer: Schemas["EhrAptObsList"] };
  listEhrCarePlans: { Query?: { Offset?: number; Limit?: number; PatNum?: number }; Answer: Schemas["EhrCarePlanList"] };
  listEhrLabImages: { Query?: { Offset?: number; Limit?: number; EhrLabNum?: number; DocNum?: number }; Answer: Schemas["EhrLabImageList"] };
  listEhrLabResults: { Query?: { Offset?: number; Limit?: number; EhrLabNum?: number; PatNum?: number }; Answer: Schemas["EhrLabResultList"] };
  listEhrLabs: { Query?: { Offset?: number; Limit?: number; PatNum?: number; ResultStatus?: Schemas["HL70123"] | null; OrderNumber?: string; OrderUniversalID?: string }; Answer: Schemas["EhrLabList"] };
  listEhrMeasureEvents: { Query?: { Offset?: number; Limit?: number; PatNum?: number; EventType?: Schemas["EhrMeasureEventType"]; FKey?: number; DateStart?: string; DateEnd?: string }; Answer: Schemas["EhrMeasureEventList"] };
  listEhrNotPerformeds: { Query?: { Offset?: number; Limit?: number; PatNum?: number; ProvNum?: number; CodeValue?: string }; Answer: Schemas["EhrNotPerformedList"] };
  listEhrProvKeys: { Query?: { Offset?: number; Limit?: number; PatNum?: number; LName?: string; FName?: string; YearValue?: number }; Answer: Schemas["EhrProvKeyList"] };
  listEhrSummaryCcds: { Query?: { Offset?: number; Limit?: number; PatNum?: number; EmailAttachNum?: number }; Answer: Schemas["EhrSummaryCcdList"] };
  listEhrTriggers: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["EhrTriggerList"] };
  listEmailAddressCertificates: { Path: { EmailAddressNum: number }; Answer: Schemas["EmailCertificateList"] };
  listEmailAddresses: { Query?: { Offset?: number; Limit?: number; UserNum?: number; SenderAddress?: string; DownloadInbox?: boolean; AuthenticationType?: Schemas["OAuthType"] }; Answer: Schemas["EmailAddressList"] };
  listEmailAttaches: { Query?: { Offset?: number; Limit?: number; EmailMessageNum?: number; EmailTemplateNum?: number; EmailMessageNums?: Array<number> }; Answer: Schemas["EmailAttachList"] };
  listEmailContacts: { Body: Schemas["EmailContactsQuery"]; Answer: Schemas["EmailContacts"] };
  listEmailMessages: { Query?: { Offset?: number; Limit?: number; PatNum?: number; SentOrReceived?: Schemas["EmailSentOrReceived"]; RecipientAddress?: string; FromAddress?: string; AptNum?: number; UserNum?: number; MsgType?: Schemas["EmailMessageSource"]; DateStart?: string; DateEnd?: string; Search?: string; PatNumSubj?: number }; Answer: Schemas["EmailMessageList"] };
  listEmailTrustAnchors: { Answer: Schemas["EmailCertificateList"] };
  listEmployees: { Query?: { Offset?: number; Limit?: number; IsHidden?: boolean; ReportsTo?: number; IsFurloughed?: boolean; IsWorkingHome?: boolean; Title?: number }; Answer: Schemas["EmployeeList"] };
  listEmployers: { Query?: { Offset?: number; Limit?: number; EmpName?: string }; Answer: Schemas["EmployerList"] };
  listEncounters: { Query?: { Offset?: number; Limit?: number; PatNum?: number; ProvNum?: number; DateStart?: string; DateEnd?: string }; Answer: Schemas["EncounterList"] };
  listEobAttaches: { Query?: { Offset?: number; Limit?: number; ClaimPaymentNum?: number; ClaimNumPreAuth?: number }; Answer: Schemas["EobAttachList"] };
  listEquipments: { Query?: { Offset?: number; Limit?: number; SerialNumber?: string; Status?: string; ProvNumCheckedOut?: number }; Answer: Schemas["EquipmentList"] };
  listEtrans: { Query?: { Offset?: number; Limit?: number; PatNum?: number; ClaimNum?: number; CarrierNum?: number; PlanNum?: number; InsSubNum?: number; Etype?: Schemas["EtransType"]; BatchNumber?: number; ClearingHouseNum?: number; AckEtransNum?: number; DateFrom?: string; DateTo?: string; ClaimNums?: Array<number>; EtransNums?: Array<number>; OfficeSequenceNumber?: number }; Answer: Schemas["EtransList"] };
  listEvaluationDefs: { Query?: { Offset?: number; Limit?: number; SchoolCourseNum?: number }; Answer: Schemas["EvaluationDefList"] };
  listEvaluations: { Query?: { Offset?: number; Limit?: number; StudentNum?: number; InstructNum?: number; SchoolCourseNum?: number; InstructNums?: Array<number>; SchoolCourseNums?: Array<number>; DateStart?: string; DateEnd?: string }; Answer: Schemas["EvaluationList"] };
  listFamilyPopups: { Query: { PatNum: number; WithArchived?: boolean }; Answer: Schemas["FamilyPopups"] };
  listFeeSchedGroups: { Query?: { Offset?: number; Limit?: number; FeeSchedNum?: number }; Answer: Schemas["FeeSchedGroupList"] };
  listFeeSchedNotes: { Query?: { Offset?: number; Limit?: number; FeeSchedNum?: number }; Answer: Schemas["FeeSchedNoteList"] };
  listFees: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; FeeSched?: number; CodeNum?: number; ProvNum?: number; SecDateTEdit?: string; EffectiveOn?: string; FeeScheds?: Array<number>; CodeNums?: Array<number>; ClinicNums?: Array<number> }; Answer: Schemas["FeeList"] };
  listFormsDue: { Query?: { PatNum?: number; AptNum?: number; IncludeNotDue?: boolean; Language?: string }; Answer: { PatNum: number; GuardianRequired?: boolean; Items: Array<Schemas["FormsDueItem"]>; ServerDateTime: Schemas["ServerDateTime"] } };
  listFormsRules: { Query?: { EFormDefNum?: number; Trigger?: Schemas["FormsTrigger"]; ClinicNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["FormsRuleList"] };
  listFrontdeskDevices: { Query?: { State?: "Active" | "Locked" | "Revoked"; ClinicNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["FrontdeskDeviceList"] };
  listFrontdeskKiosks: { Answer: Schemas["FrontdeskKioskList"] };
  listFrontdeskPins: { Query?: { Kind?: "Staff" | "Employee"; Offset?: number; Limit?: number }; Answer: { Items: Array<Schemas["FrontdeskPin"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] } };
  listFrontdeskSessions: { Query?: { DeviceNum?: number; Kind?: Schemas["FrontdeskSessionKind"]; Offset?: number; Limit?: number }; Answer: { Items: Array<Schemas["FrontdeskSession"]>; Next: Schemas["NextLink"]; ServerDateTime: Schemas["ServerDateTime"] } };
  listGradingScales: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["GradingScaleList"] };
  listGroupPermissions: { Query?: { Offset?: number; Limit?: number; UserGroupNum?: number; PermType?: Schemas["EnumPermType"]; FKey?: number; UserGroupNums?: Array<number> }; Answer: Schemas["GroupPermissionList"] };
  listHL7Defs: { Query?: { Offset?: number; Limit?: number; IsEnabled?: boolean; IsInternal?: boolean }; Answer: Schemas["HL7DefList"] };
  listHL7Msgs: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; HL7Status?: Schemas["HL7MessageStatus"]; AptNum?: number; DateStart?: string; DateEnd?: string }; Answer: Schemas["HL7MsgList"] };
  listHcpcses: { Query?: { Offset?: number; Limit?: number; HcpcsCode?: string; Search?: string }; Answer: Schemas["HcpcsList"] };
  listICD9s: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; ICD9Code?: string; Search?: string }; Answer: Schemas["ICD9List"] };
  listIcd10s: { Query?: { Offset?: number; Limit?: number; Icd10Code?: string; Search?: string; Icd10Codes?: Array<string> }; Answer: Schemas["Icd10List"] };
  listImageAdjustPresets: { Query?: { Offset?: number; Limit?: number; IsHidden?: boolean }; Answer: Schemas["ImageAdjustPresetList"] };
  listInsBlueBookRules: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["InsBlueBookRuleList"] };
  listInsPlanBenefitRequests: { Path: { PlanNum: number }; Query: { InsSubNum: number }; Answer: Schemas["InsPlanBenefitRequests"] };
  listInsPlanChanges: { Path: { PlanNum: number }; Query?: { DateFrom?: string; DateTo?: string; Offset?: number; Limit?: number }; Answer: Schemas["InsPlanChanges"] };
  listInsPlanSubscribers: { Path: { PlanNum: number }; Query?: { ExceptInsSubNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["InsPlanSubscriberPage"] };
  listInsPlans: { Query?: { Offset?: number; Limit?: number; CarrierNum?: number; EmployerNum?: number; GroupNum?: string; PlanType?: string; IsHidden?: boolean; FeeSched?: number; SecDateTEdit?: string; PlanNums?: Array<number>; CopayFeeSched?: number; TrojanID?: string }; Answer: Schemas["InsPlanList"] };
  listInsPlansShown: { Query?: { CarrierName?: string; CarrierNameNot?: string; EmpName?: string; GroupName?: string; GroupNum?: string; PlanNumHas?: string; TrojanID?: string; WithHidden?: boolean; PlanType?: "CategoryPercentage" | "PpoPercentage" | "FlatCopay" | "Capitation"; FeeSchedType?: Schemas["FeeScheduleType"]; FeeSchedNum?: number; FeeSchedNumNot?: number; CodeNum?: number; OrderBy?: "Carrier" | "Employer"; Offset?: number; Limit?: number }; Answer: Schemas["InsPlansShown"] };
  listInsSubs: { Query?: { Offset?: number; Limit?: number; PlanNum?: number; Subscriber?: number; SubscriberID?: string; SecDateTEdit?: string; InsSubNums?: Array<number>; Subscribers?: Array<number> }; Answer: Schemas["InsSubList"] };
  listInsVerifyHists: { Query?: { Offset?: number; Limit?: number; InsVerifyNum?: number; VerifyType?: Schemas["VerifyTypes"]; FKey?: number; VerifyUserNum?: number; DateFrom?: string; DateTo?: string }; Answer: Schemas["InsVerifyHistList"] };
  listInsVerifyWorklist: { Query?: { DateFrom?: string; DateTo?: string; ClinicNum?: number; UserNum?: number; VerifyType?: Schemas["VerifyTypes"]; DefNum?: number; ClinicNums?: Array<number>; Regions?: Array<number>; CarrierNums?: Array<number>; Filing?: "Standard" | "Medicaid"; PastDue?: boolean; DateFromMedicaid?: string; DateToMedicaid?: string; PatientEnrollmentDays?: number; BenefitEligibilityDays?: number; PatientEnrollmentDaysMedicaid?: number; BenefitEligibilityDaysMedicaid?: number }; Answer: Schemas["InsVerifyWorklist"] };
  listInstallmentPlans: { Query?: { Offset?: number; Limit?: number; PatNum?: number; PatNums?: Array<number> }; Answer: Schemas["InstallmentPlanList"] };
  listInsurancePayments: { Query: { DateFrom: string; DateTo: string; ClinicNum?: number; PayGroup?: number; ItemsBefore?: string }; Answer: Schemas["InsurancePaymentList"] };
  listInterventions: { Query?: { Offset?: number; Limit?: number; PatNum?: number; CodeSet?: Schemas["InterventionCodeSet"]; ProvNum?: number; CodeValue?: string; DateFrom?: string; DateTo?: string }; Answer: Schemas["InterventionList"] };
  listInvoiceChoices: { Query: { SuperFamily: number; Offset?: number; Limit?: number }; Answer: Schemas["InvoiceChoiceList"] };
  listLabCases: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; LaboratoryNum?: number; AptNum?: number; PlannedAptNum?: number; ProvNum?: number; DueFrom?: string; DueTo?: string; Open?: boolean }; Answer: Schemas["LabCaseList"] };
  listLabCasesShown: { Query?: { DateFrom?: string; DateTo?: string; WithCompleted?: boolean; WithUnattached?: boolean; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["LabCasesShown"] };
  listLabPanels: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; PatNum?: number; MedicalOrderNum?: number }; Answer: Schemas["LabPanelList"] };
  listLabResults: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; LabPanelNum?: number; TestID?: string; AbnormalFlag?: Schemas["LabAbnormalFlag"]; PatNum?: number }; Answer: Schemas["LabResultList"] };
  listLabTurnarounds: { Query?: { Offset?: number; Limit?: number; LaboratoryNum?: number }; Answer: Schemas["LabTurnaroundList"] };
  listLaboratories: { Query?: { Offset?: number; Limit?: number; IsHidden?: boolean }; Answer: Schemas["LaboratoryList"] };
  listLanguageForeigns: { Query?: { Offset?: number; Limit?: number; Culture?: string; ClassType?: string }; Answer: Schemas["LanguageForeignList"] };
  listLanguages: { Query?: { Offset?: number; Limit?: number; ClassType?: string; IsObsolete?: boolean }; Answer: Schemas["LanguageList"] };
  listLedgerSaves: { Query?: { PatNum?: number }; Answer: Schemas["LedgerSaveList"] };
  listLoincs: { Query?: { Offset?: number; Limit?: number; LoincCode?: string; ClassType?: string; Search?: string; LoincCodes?: Array<string> }; Answer: Schemas["LoincList"] };
  listMaintRecordValues: { Query?: { Offset?: number; Limit?: number; MaintRecordNum?: number; MaintStepNum?: number; MaintFieldNum?: number; IsFlagged?: boolean; MaintRecordNums?: Array<number> }; Answer: Schemas["MaintRecordValueList"] };
  listMaintRecords: { Query?: { Offset?: number; Limit?: number; MaintItemNum?: number; UserNum?: number; IsFlagged?: boolean; DateFrom?: string; DateTo?: string; MaintItemNums?: Array<number> }; Answer: Schemas["MaintRecordList"] };
  listMaintenanceChecks: { Answer: Schemas["MaintenanceCheckList"] };
  listMaintenanceRuns: { Query?: { From?: string; To?: string; Check?: string; Mode?: Schemas["MaintenanceRunMode"]; UserNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["MaintenanceRunList"] };
  listMedLabOrders: { Query?: { PatNum?: number; Unmatched?: "Also" | "Only"; DateFrom?: string; DateTo?: string; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["MedLabOrders"] };
  listMedicalOrders: { Query?: { Offset?: number; Limit?: number; PatNum?: number; MedOrderType?: Schemas["MedicalOrderType"]; ProvNum?: number; IsDiscontinued?: boolean; DateFrom?: string; DateTo?: string }; Answer: Schemas["MedicalOrderList"] };
  listMedicationsInUse: { Answer: { MedicationNums: Array<number> } };
  listOIDInternals: { Query?: { Offset?: number; Limit?: number; IDType?: Schemas["IdentifierType"] }; Answer: Schemas["OIDInternalList"] };
  listOnlinePayments: { Query: { DateFrom: string; DateTo?: string; ProcessStatuses?: Array<Schemas["ProcessStat"]>; Sources?: Array<Schemas["CreditCardSource"]>; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["OnlinePaymentList"] };
  listOpenCardApprovals: { Query: { PatNum: number }; Answer: Schemas["OpenCardApprovals"] };
  listOrthoAutoClaims: { Query?: { ClinicNums?: Array<number>; PatPlanNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["OrthoAutoClaims"] };
  listOutstandingClaims: { Query?: { CarrierName?: string; PatName?: string; ClaimIdentifier?: string; ItemsBefore?: string }; Answer: Schemas["OutstandingClaimList"] };
  listPatPlanChanges: { Path: { PatPlanNum: number }; Query?: { DateFrom?: string; DateTo?: string; Offset?: number; Limit?: number }; Answer: Schemas["PatPlanChanges"] };
  listPatRestrictions: { Query?: { Offset?: number; Limit?: number; PatNum?: number; PatRestrictType?: Schemas["PatRestrict"] }; Answer: Schemas["PatRestrictionList"] };
  listPatientsForLabels: { Body: Schemas["PatientsForLabelsQuery"]; Answer: Schemas["PatientsForLabels"] };
  listPatientsForMailing: { Query: { PatStatuses: Array<Schemas["PatientStatus"]>; BillingTypes?: Array<number>; PreferContactMethod?: Schemas["ContactMethod"]; AgeFrom?: number; AgeTo?: number; SeenSince?: string; NotSeenSince?: string; WithoutNextAppointment?: boolean; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["PatientsForMailing"] };
  listPatientsForStatus: { Query: { PatStatus: Schemas["PatientStatus"]; Since: string; Without: Array<"TreatmentPlanned" | "Completed" | "Appointments">; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["PatientsForStatus"] };
  listPayPeriods: { Query?: { Offset?: number; Limit?: number; Date?: string }; Answer: Schemas["PayPeriodList"] };
  listPayPlanTemplates: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; IsHidden?: boolean }; Answer: Schemas["PayPlanTemplateList"] };
  listPayPlans: { Query?: { Offset?: number; Limit?: number; PatNum?: number; Guarantor?: number; PlanNum?: number; InsSubNum?: number; IsClosed?: boolean; IsDynamic?: boolean; PlanCategory?: number; ConcernsPatNums?: Array<number>; PayPlanNums?: Array<number>; PatNums?: Array<number>; IsInsurance?: boolean }; Answer: Schemas["PayPlanList"] };
  listPaySimpleWebhooks: { Query: { ClinicNum: number }; Answer: Schemas["SystemPaySimpleWebhookList"] };
  listPayTerminals: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number }; Answer: Schemas["PayTerminalList"] };
  listPayments: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PatNum?: number; PayType?: number; DepositNum?: number; PaymentSource?: Schemas["CreditCardSource"]; ProcessStatus?: Schemas["ProcessStat"]; ExternalId?: string; SecDateTEdit?: string; PayDateFrom?: string; PayDateTo?: string; DateEntryFrom?: string; Unattached?: boolean; PayNums?: Array<number>; PatNums?: Array<number>; ClinicNums?: Array<number>; PayTypes?: Array<number>; ProcessStatuses?: Array<Schemas["ProcessStat"]> }; Answer: Schemas["PaymentList"] };
  listPayorTypes: { Query?: { Offset?: number; Limit?: number; PatNum?: number; SopCode?: string }; Answer: Schemas["PayorTypeList"] };
  listPharmClinics: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PharmacyNum?: number }; Answer: Schemas["PharmClinicList"] };
  listPopups: { Query?: { Offset?: number; Limit?: number; PatNum?: number; IsArchived?: boolean; PopupNumArchive?: number; IncludeFamily?: boolean; ActiveOnly?: boolean }; Answer: Schemas["PopupList"] };
  listPortalPayments: { Query: { DateFrom: string; DateTo: string; PatNum?: number; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["PortalPaymentList"] };
  listPostcardDesigns: { Query: { ClinicNum: number }; Answer: Schemas["PostcardDesigns"] };
  listPostcardOrders: { Query: { ClinicNum: number; IsAllClinics?: boolean }; Answer: Schemas["PostcardVendorOrders"] };
  listPracticeFiles: { Query: { Folder: Schemas["PracticeFolder"] }; Answer: Schemas["PracticeFileList"] };
  listPreferences: { Query?: { Offset?: number; Limit?: number; PrefName?: string; PrefNames?: Array<string> }; Answer: Schemas["PrefList"] };
  listProcButtonQuicks: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["ProcButtonQuickList"] };
  listProcedures: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; ClinicNum?: number; PatNum?: number; AptNum?: number; PlannedAptNum?: number; ProcStatus?: Schemas["ProcStat"]; ProcStatuses?: Array<Schemas["ProcStat"]>; CodeNum?: number; ProvNum?: number; ProcDate?: string; ToothNum?: string; ProcDateFrom?: string; ProcDateTo?: string; DateTPFrom?: string; DateCompleteFrom?: string; DateCompleteTo?: string; Scheduled?: boolean; HasNote?: boolean; ProcNums?: Array<number>; ProcNumLabs?: Array<number>; ClinicNums?: Array<number>; AptNums?: Array<number> }; Answer: Schemas["ProcedureList"] };
  listProceduresReferred: { Query: { DateFrom: string; DateTo: string; WithCompleted?: boolean; Offset?: number; Limit?: number; Opened?: boolean }; Answer: Schemas["ProceduresReferred"] };
  listProviderClinics: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; ProvNum?: number; ClinicNums?: Array<number>; ProvNums?: Array<number> }; Answer: Schemas["ProviderClinicList"] };
  listProviderOpenClaims: { Path: { ProvNum: number }; Query?: { Offset?: number; Limit?: number }; Answer: Schemas["ProviderOpenClaims"] };
  listRadiologyOrders: { Answer: Schemas["RadiologyOrders"] };
  listReactivationList: { Query?: { DateLastSeenFrom?: string; DateLastSeenBefore?: string; ProvNum?: number; ClinicNum?: number; SiteNum?: number; BillingType?: number; NumContacts?: number; IncludeInactive?: boolean; IncludeDoNotContact?: boolean; GroupByFamily?: boolean; Order?: "LastSeen" | "Name" | "BillingType" | "LastContact"; PatNums?: Array<number>; Parts?: Array<"Addresses">; Offset?: number; Limit?: number }; Answer: Schemas["ReactivationListRowList"] };
  listRecallList: { Query?: { DateStart?: string; DateEnd?: string; ProvNum?: number; ClinicNum?: number; SiteNum?: number; RecallTypeNums?: Array<number>; Priority?: Schemas["RecallPriority"]; NumReminders?: number; CodeFrom?: string; CodeTo?: string; IncludeReminded?: boolean; IncludeScheduled?: boolean; ConflictingTypesOnly?: boolean; GroupByFamily?: boolean; Order?: "DueDate" | "Name" | "BillingType"; RecallNums?: Array<number>; Parts?: Array<"Addresses">; Offset?: number; Limit?: number }; Answer: Schemas["RecallListRowList"] };
  listRecallReminders: { Query?: { DateFrom?: string; DateTo?: string; ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["RecallReminderList"] };
  listRecallTypes: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["RecallTypeList"] };
  listReceivableAccounts: { Query?: { ClinicNums?: Array<number>; Offset?: number; Limit?: number }; Answer: Schemas["ReceivableAccounts"] };
  listReconcilesShown: { Query: { AccountNum: number; Last?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["ReconcilesShown"] };
  listRecordUses: { Query: { Kind: "Medication" | "Carrier" | "Employer" | "Referral" | "FeeSched" | "RecallType" | "OrthoChartField" | "Operatory"; Num?: number; FieldName?: string; Use?: Schemas["RecordUseKind"]; Offset?: number; Limit?: number }; Answer: Schemas["RecordUses"] };
  listRecurringChargeHistory: { Query: { DateFrom: string; DateTo: string; ClinicNums?: Array<number>; Statuses?: Array<"NotYetCharged" | "ChargeSuccessful" | "ChargeFailed" | "ChargeDeclined">; IsAutomated?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowRecurringChargeHistory"] };
  listReferralClinicLinks: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; ReferralNum?: number }; Answer: Schemas["ReferralClinicLinkList"] };
  listReminderRules: { Query?: { Offset?: number; Limit?: number; ReminderCriterion?: Schemas["EhrCriterion"] }; Answer: Schemas["ReminderRuleList"] };
  listReminderRulesForPatient: { Query: { PatNum: number }; Answer: Schemas["ReminderRuleList"] };
  listReportDefinitions: { Answer: Schemas["ReportDefinitionList"] };
  listReportRunRows: { Path: { RunId: string }; Query: { Table: string; After: number }; Answer: Schemas["ReportRows"] };
  listReqStudents: { Query?: { Offset?: number; Limit?: number; PatNum?: number; ReqNeededNum?: number; SchoolCourseNum?: number; ProvNum?: number; AptNum?: number; InstructorNum?: number }; Answer: Schemas["ReqStudentPage"] };
  listRxAlertMatches: { Path: { RxDefNum: number }; Query: { PatNum: number }; Answer: Schemas["RxAlertMatches"] };
  listRxDefs: { Query?: { Offset?: number; Limit?: number; IsControlled?: boolean; RxCui?: number }; Answer: Schemas["RxDefList"] };
  listRxNorms: { Query?: { Offset?: number; Limit?: number; RxCui?: string; RxCuis?: Array<string>; Search?: string; SearchBy?: "Text" | "Words" | "Exact"; HasMmslCode?: boolean; HasDigits?: boolean }; Answer: Schemas["RxNormList"] };
  listRxPats: { Query?: { Offset?: number; Limit?: number; DateTStamp?: string; ClinicNum?: number; PatNum?: number; ProvNum?: number; PharmacyNum?: number; SendStatus?: Schemas["RxSendStatus"]; ProcNum?: number; IsControlled?: boolean; RxType?: Schemas["RxTypes"]; RxDateFrom?: string; RxDateTo?: string }; Answer: Schemas["RxPatList"] };
  listScheduledProcesses: { Query?: { Offset?: number; Limit?: number; ScheduledAction?: Schemas["ScheduledActionEnum"] }; Answer: Schemas["ScheduledProcessList"] };
  listSchedulingReleases: { Query?: { PatNum?: number; ProvNum?: number; Mode?: Schemas["SchedulingReleaseMode"]; State?: Schemas["SchedulingReleaseState"]; PlannedAptNum?: number; ClinicNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["SchedulingReleaseList"] };
  listSchedulingRules: { Query?: { ClinicNum?: number; IsEnabled?: boolean; Offset?: number; Limit?: number }; Answer: Schemas["SchedulingRuleList"] };
  listScreenGroups: { Query?: { Offset?: number; Limit?: number; ProvNum?: number; DateFrom?: string; DateTo?: string }; Answer: Schemas["ScreenGroupList"] };
  listSheets: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; PatNum?: number; SheetType?: Schemas["SheetTypeEnum"]; SheetDefNum?: number; DocNum?: number; IsWebForm?: boolean; IsDeleted?: boolean; ShowInTerminal?: number; DateFrom?: string; DateTo?: string; SheetNums?: Array<number>; ImageDocNum?: number; ImageMountNum?: number; LabCaseNum?: number; ReferralNum?: number; RxNum?: number }; Answer: Schemas["SheetList"] };
  listSigMessages: { Query?: { Offset?: number; Limit?: number; ButtonIndex?: number; Acknowledged?: boolean; SentSince?: string; OpenOrSince?: string; SigMessageNums?: Array<number> }; Answer: Schemas["SigMessageList"] };
  listSites: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["SiteList"] };
  listSnomeds: { Query?: { Offset?: number; Limit?: number; SnomedCode?: string; Search?: string; SnomedCodes?: Array<string> }; Answer: Schemas["SnomedList"] };
  listSops: { Query?: { Offset?: number; Limit?: number; SopCode?: string }; Answer: Schemas["SopList"] };
  listSpeechConsents: { Query: { PatNum: number; Offset?: number; Limit?: number }; Answer: Schemas["SpeechConsentList"] };
  listSpeechDevices: { Answer: Schemas["SpeechDeviceList"] };
  listSpeechJobs: { Query?: { State?: string; AuthorUserNum?: number; PatNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["SpeechJobList"] };
  listSpeechReviewAssistants: { Answer: Schemas["SpeechReviewAssistantList"] };
  listSshHostKeys: { Query?: { Offset?: number; Limit?: number; Host?: string; Port?: number }; Answer: Schemas["SshHostKeyList"] };
  listStatementMailings: { Query?: { State?: Schemas["WorkflowStatementMailingState"]; ClinicNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowStatementMailingList"] };
  listStudentRequirements: { Query: { ProvNum: number }; Answer: Schemas["StudentRequirements"] };
  listSuppliersShown: { Answer: Schemas["SuppliersShown"] };
  listSupplies: { Query?: { Offset?: number; Limit?: number; SupplierNum?: number; Category?: number; IsHidden?: boolean; BarCodeOrID?: string; Search?: string; Scan?: string; SupplyNums?: Array<number> }; Answer: Schemas["SupplyList"] };
  listSuppliesShown: { Query?: { SupplierNums?: Array<number>; Categories?: Array<number>; IncludeHidden?: boolean; Search?: string; Parts?: Array<"Suppliers">; Offset?: number; Limit?: number }; Answer: Schemas["SuppliesShown"] };
  listSupplyLots: { Query?: { Offset?: number; Limit?: number; SupplyNum?: number; SupplyOrderItemNum?: number; InStock?: boolean; ExpiresBefore?: string; SupplyLotNums?: Array<number>; SupplyNums?: Array<number> }; Answer: Schemas["SupplyLotList"] };
  listSupplyNeededsShown: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["SupplyNeededsShown"] };
  listSupplyOrders: { Query?: { Offset?: number; Limit?: number; SupplierNum?: number; Received?: boolean }; Answer: Schemas["SupplyOrderList"] };
  listSupplyProcCodes: { Query?: { Offset?: number; Limit?: number; CodeNum?: number; SupplyNum?: number; CodeNums?: Array<number> }; Answer: Schemas["SupplyProcCodeList"] };
  listSupplyProcPendingsShown: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["SupplyProcPendingsShown"] };
  listTaskAttachments: { Query?: { Offset?: number; Limit?: number; TaskNum?: number; DocNum?: number; TaskNums?: Array<number> }; Answer: Schemas["TaskAttachmentList"] };
  listTaskListCounts: { Query?: { Parent?: number; Trunk?: "Main" | "Subscribed" | "Repeating" | "Day" | "Week" | "Month"; Date?: string; TaskType?: "Normal" | "Reminder" | "All"; UserNum?: number; TopTaskListNum?: number; ClinicNum?: number; IncludeArchived?: boolean }; Answer: Schemas["TaskListCountList"] };
  listTaskSubscriptions: { Query?: { Offset?: number; Limit?: number; UserNum?: number; TaskListNum?: number; TaskNum?: number }; Answer: Schemas["TaskSubscriptionList"] };
  listTasks: { Query?: { Offset?: number; Limit?: number; TaskListNum?: number; TaskStatus?: Schemas["TaskStatusEnum"]; ObjectType?: Schemas["TaskObjectType"]; KeyNum?: number; UserNum?: number; IsRepeating?: boolean; DateType?: Schemas["TaskDateType"]; PriorityDefNum?: number; Category?: number; ReminderGroupId?: string; IncludeSubLists?: boolean; ExcludeDone?: boolean; DateStart?: string; DateEnd?: string; KeyNums?: Array<number>; DateTaskStart?: string; DateTaskEnd?: string; DateTimeFinishedStart?: string; DescriptContains?: string; HasNotes?: boolean; TaskNums?: Array<number> }; Answer: Schemas["TaskPage"] };
  listTimeCardsManaged: { Query: { DateStart: string; DateEnd: string; ClinicNum?: number }; Answer: Schemas["TimeCardsManaged"] };
  listTransworldHistory: { Query: { DateFrom: string; DateTo: string; ClinicNums?: Array<number>; FamilyOf?: number; ClientIds?: Array<string>; TransTypes?: Array<string>; AccountStatuses?: Array<"Active" | "Suspended" | "Inactive">; Offset?: number; Limit?: number }; Answer: Schemas["SystemTransworldHistory"] };
  listUcums: { Query?: { Offset?: number; Limit?: number; UcumCode?: string; IsInUse?: boolean; Search?: string }; Answer: Schemas["UcumList"] };
  listUserGroups: { Query?: { Offset?: number; Limit?: number }; Answer: Schemas["UserGroupList"] };
  listUserOdPrefs: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; UserNum?: number; FkeyType?: Schemas["UserOdFkeyType"]; Fkey?: number }; Answer: Schemas["UserOdPrefList"] };
  listUserodApptViews: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; UserNum?: number; ApptViewNum?: number }; Answer: Schemas["UserodApptViewList"] };
  listUserods: { Query?: { Offset?: number; Limit?: number; ClinicNum?: number; UserName?: string; IsHidden?: boolean; EmployeeNum?: number; ProvNum?: number; UserGroupNum?: number }; Answer: Schemas["UserodList"] };
  listVaccinePats: { Query?: { Offset?: number; Limit?: number; PatNum?: number; VaccineDefNum?: number; CompletionStatus?: Schemas["VaccineCompletionStatus"]; DateFrom?: string; DateTo?: string; Parts?: Array<"Observations"> }; Answer: Schemas["VaccinePatList"] };
  listWorkflowAlerts: { Query?: { State?: Schemas["WorkflowAlertState"]; ForCaller?: boolean; Kind?: Schemas["WorkflowAlertKind"]; Severity?: Schemas["WorkflowAlertSeverity"]; JobNum?: number; ProvNum?: number; ClinicNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowAlertList"] };
  listWorkflowFrequencyChecks: { Query?: { PatNum?: number; AptNum?: number; DateFrom?: string; DateTo?: string; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowFrequencyCheckList"] };
  listWorkflowHistory: { Query: { PatNum: number; JobNum?: number; Outcome?: Schemas["WorkflowItemOutcome"]; From?: string; To?: string; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowRunItemList"] };
  listWorkflowJobTypes: { Query?: { Category?: Schemas["WorkflowJobCategory"]; Availability?: Schemas["WorkflowJobTypeAvailability"] }; Answer: Schemas["WorkflowJobTypeList"] };
  listWorkflowJobs: { Query?: { JobType?: string; Enabled?: boolean; State?: Schemas["WorkflowJobState"]; ClinicNum?: number; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowJobList"] };
  listWorkflowPredeterminations: { Query: { PatNum: number; ProcNum?: Array<number> }; Answer: Schemas["WorkflowPredeterminationList"] };
  listWorkflowRunItems: { Path: { RunNum: number }; Query?: { Outcome?: Schemas["WorkflowItemOutcome"]; Reason?: Schemas["WorkflowItemReason"]; Step?: string; PatNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowRunItemList"] };
  listWorkflowRuns: { Query?: { JobNum?: number; JobType?: string; State?: Schemas["WorkflowRunState"]; From?: string; To?: string; ClinicNum?: number; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowRunList"] };
  listWorkflowTemplates: { Query?: { JobNum?: number; Channel?: Schemas["WorkflowChannel"]; Language?: string; DateTStamp?: string; Offset?: number; Limit?: number }; Answer: Schemas["WorkflowTemplateList"] };
  listXChargeDifferences: { Query: { DateFrom: string; DateTo: string; Parts: Array<"Rows" | "Payments" | "RowsWithoutPayment" | "PaymentsWithoutRow" | "Batches"> }; Answer: Schemas["XChargeDifferences"] };
  loadFrontdeskKiosk: { Path: { KioskNum: number }; Body: { PatNum: number }; Answer: Schemas["FrontdeskKiosk"] };
  lockAllAppointmentTimes: { Answer: Schemas["AppointmentsCounted"] };
  lockProcedures: { Body: { DateFrom: string; DateTo: string }; Answer: Schemas["ProceduresLocked"] };
  logAuditLines: { Body: Schemas["AuditLines"]; Answer: undefined };
  logBlockoutCopied: { Path: { ScheduleNum: number }; Answer: undefined };
  logChartLetterMismatch: { Path: { DocNum: number }; Answer: { Logged: boolean } };
  logClaimFormOutput: { Path: { ClaimNum: number }; Body: { Kind: "Previewed" | "Printed" | "PrintedFromPreview"; SecDateTEdit?: string | null }; Answer: undefined };
  logFeeWindowOpened: { Body: { CodeNum: number; FeeSched: number; ClinicNum?: number; ProvNum?: number }; Answer: Schemas["FeeWindowOpened"] };
  logPrinting: { Body: Schemas["AuditPrinting"]; Answer: undefined };
  logSheetOutput: { Body: { Kind: "PdfCreated" | "KioskCopyFailed"; SheetNum?: number | null; PatNum?: number | null; Description?: string; DateTimeSheet?: string }; Answer: undefined };
  logStepWithoutBackup: { Body: Schemas["SystemStepWithoutBackup"]; Answer: undefined };
  logTaskAction: { Path: { TaskNum: number }; Body: { Action: "ReminderShown" | "Copied" }; Answer: undefined };
  lookupFee: { Query?: { CodeNum?: number; ProcCode?: string; PatNum?: number; ProvNum?: number; ClinicNum?: number; FeeSched?: number; AsOf?: string; ToothNum?: string; ToothRange?: string }; Answer: Schemas["FeeLookupResult"] };
  markAlertItemsRead: { Body: Schemas["AlertItemNumList"]; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  markClaimsPrinted: { Body: { ClaimNums: Array<number>; DateSent?: string; AskNextInsurance?: boolean; Answers?: Schemas["ClaimAnswers"] }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  markClearinghouseMailingMailed: { Path: { MailingNum: number }; Body?: { DateMailed?: string; TrackingNumber?: string | null }; Answer: Schemas["ClearinghouseMailing"] };
  markClearinghouseMailingPrinted: { Path: { MailingNum: number }; Answer: Schemas["ClearinghouseMailing"] };
  markCommContactNotAFit: { Path: { ContactNum: number }; Body: { LostReason: Schemas["CommLostReason"]; Note?: string }; Answer: Schemas["CommContact"] };
  markElectIDsMedicaid: { Body: { PayerNum: number; PayerIds: Array<string>; PayerName: string; IsMedicaid: boolean }; Answer: Schemas["ElectIDsUpserted"] };
  markStatementMailingPrinted: { Path: { MailingNum: number }; Answer: Schemas["WorkflowStatementMailing"] };
  markTaskRead: { Path: { TaskNum: number }; Body: { Only?: "Mark" | "Status" | null }; Answer: Schemas["TaskSaved"] };
  markTaskUnread: { Path: { TaskNum: number }; Body: {  }; Answer: Schemas["TaskSaved"] };
  matchEhrTriggers: { Body: { PatNum: number; Items: Array<Schemas["EnteredForRules"]> }; Answer: Schemas["MatchedRules"] };
  mergeAllergyDefs: { Body: { IntoNum: number; FromNums: Array<number> }; Answer: Schemas["AllergyDef"] };
  mergeCommContacts: { Path: { ContactNum: number }; Body: { FromContactNum: number }; Answer: Schemas["CommContact"] };
  mergeDefinitions: { Query?: { Confirm?: Array<"task_attachment_category"> }; Body: { DefNumFrom: number; DefNumInto: number }; Answer: undefined };
  mergeDiscountPlans: { Path: { DiscountPlanNum: number }; Body: { FromDiscountPlanNum: number }; Answer: Schemas["DiscountPlan"] };
  mergeDiseaseDefs: { Body: { IntoNum: number; FromNum: number }; Answer: Schemas["DiseaseDefMergeResult"] };
  mergeInsPlans: { Path: { PlanNum: number }; Body: { PlanNums: Array<number>; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["InsPlanMergeResult"] };
  mergeMedications: { Body: { IntoNum: number; FromNum: number }; Answer: { RowsChanged: number } };
  mergeOperatories: { Body: { OperatoryNumInto: number; OperatoryNums: Array<number>; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["OperatoriesMerged"] };
  mergePatFieldPickItems: { Path: { PatFieldDefNum: number }; Body: { PatFieldPickItemNumInto: number; PatFieldPickItemNumFrom: number }; Answer: Schemas["PatFieldDefWhole"] };
  mergePatients: { Body: { PatNumFrom: number; PatNumInto: number; PatFieldsKeep?: "Into" | "From"; PatFieldsFromMerged?: Array<string> }; Answer: Schemas["PatientMerged"] };
  mergeProviders: { Body: { ProvNumFrom: number; ProvNumInto: number }; Answer: Schemas["Provider"] };
  mergeReferrals: { Body: { ReferralNumFrom: number; ReferralNumInto: number }; Answer: Schemas["Referral"] };
  mergeRxDefs: { Body: { RxDefNumFrom?: number; RxDefNumsFrom?: Array<number>; RxDefNumInto: number }; Answer: Schemas["RxDef"] };
  moveAppointment: { Path: { AptNum: number }; Body: { AptDateTime: string; Op: number; ProvNum?: number | null; ProvHyg?: number | null; Pattern?: string; DateTimeAskedToArrive?: string | null; Source?: "Schedule" | "Pinboard"; FitPlace?: boolean; Broken?: Schemas["AppointmentBroken"]; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  moveBlockout: { Path: { ScheduleNum: number }; Body: { Kind: "Move" | "Resize"; SchedDate?: string; StartTime?: string; StopTime?: string; OperatoryNumFrom?: number | null; OperatoryNumTo?: number | null; Answers?: Schemas["ScheduleAnswers"] }; Answer: Schemas["ScheduleBlock"] };
  moveConversionIncomeTransfers: { Body: { DateConversion: string; PayNums: Array<number> }; Answer: Schemas["ConversionTransfersMoved"] };
  moveCreditCard: { Path: { CreditCardNum: number }; Body: { PatNum: number }; Answer: Schemas["SavedCard"] };
  moveImagesToPatient: { Body: Schemas["ImagesMove"]; Answer: Schemas["ImagesMoved"] };
  moveInsPlanSubscribers: { Path: { PlanNum: number }; Body: { IntoPlanNum: number }; Answer: Schemas["InsPlanMoveRun"] };
  moveMedLabsToPatient: { Path: { MedLabNum: number }; Body: { PatNum: number }; Answer: { Items: Array<Schemas["MedLab"]>; FilesNotMoved: number } };
  movePatient: { Path: { PatNum: number }; Body: { Guarantor: number | null; ConfirmedCollections?: boolean }; Answer: Schemas["Patient"] };
  movePatientsToClinic: { Body: { From: Array<number>; To: number }; Answer: Schemas["PatientsChanged"] };
  movePatientsToProvider: { Body: { From: Array<number>; To: number | null; Kind: "Primary" | "Secondary" }; Answer: Schemas["PatientsChanged"] };
  moveRefAttach: { Path: { RefAttachNum: number }; Body: { Direction: "Up" | "Down"; ProcNum?: number | null }; Answer: Schemas["RefAttach"] };
  moveSupplies: { Body: { SupplyNums: Array<number>; Direction: "Up" | "Down"; SupplyNumPast: number }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  moveTaskList: { Path: { TaskListNum: number }; Body: Schemas["TaskListMove"]; Answer: Schemas["TaskListSaved"] };
  offsetOverchargedPayPlans: { Body: { Items: Array<Schemas["PayPlanItem"]> }; Answer: Schemas["PayPlansOffset"] };
  openCareCreditPage: { Body: Schemas["SystemCareCreditPageRequest"]; Answer: Schemas["SystemCareCreditPage"] };
  openErxPage: { Body: { PatNum: number; ClinicNum: number; Page: "Patient" | "RefillsErrors"; ProvNum?: number }; Answer: Schemas["ErxPageAddress"] };
  openPdmpReport: { Body: { QueryID: string }; Answer: Schemas["PdmpReport"] };
  openPostcardDesign: { Body: { ClinicNum: number; DesignID?: number; Name?: string; Size?: "46" | "57" | "58" | "68" | "69" | "611" }; Answer: Schemas["PostcardDesignEditor"] };
  orderPostcards: { Body: { EstimateID: string; Confirm?: Array<"order_in_doubt"> }; Answer: Schemas["PostcardOrder"] };
  placeMountImage: { Path: { MountNum: number }; Body: Schemas["MountImagePlace"]; Answer: Schemas["MountImagesPlaced"] };
  postSupplyCount: { Path: { SupplyCountNum: number }; Body: { Reason?: string }; Answer: Schemas["SupplyCountPosted"] };
  prepareDocumentImage: { Path: { DocNum: number }; Body: { Size?: { PixelWidth: number; PixelHeight: number }; Window?: { WindowingMin: number; WindowingMax: number }; Crop?: { CropX: number; CropY: number; CropW: number; CropH: number } }; Answer: Schemas["Document"] };
  previewClaimEstimates: { Body: Schemas["ClaimEstimatePreviewRequest"]; Answer: Schemas["ClaimEstimatePreview"] };
  previewEraClaim: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number; ClaimNum: number; Answers?: Schemas["ClaimAnswers"] }; Answer: Schemas["EraClaimPreview"] };
  previewSchedulingReleaseSlots: { Query: { From: string; Days?: number }; Body: Schemas["SchedulingReleaseCreate"]; Answer: Schemas["SchedulingReleasePreview"] };
  previewStatementEmail: { Path: { StatementNum: number }; Query?: { ExcludeTransfers?: boolean; IncludeAutograph?: boolean }; Answer: Schemas["StatementEmailPreview"] };
  previewWorkflowJob: { Path: { JobNum: number }; Query?: { Offset?: number; Limit?: number }; Body?: Schemas["WorkflowPreviewRequest"]; Answer: Schemas["WorkflowPreview"] };
  previewWorkflowTemplate: { Path: { TemplateNum: number }; Body?: Schemas["WorkflowTemplatePreviewRequest"]; Answer: Schemas["WorkflowTemplatePreview"] };
  printClearinghouseMailings: { Query?: { MailingNums?: Array<number>; Labels?: "Packet" | "Sheet" | "None" }; Answer: Blob };
  printRxPats: { Body: { RxNums: Array<number> }; Answer: { Items: Array<Schemas["RxPat"]>; Skipped: Array<number> } };
  pullbackCareCreditResponse: { Path: { CareCreditWebResponseNum: number }; Body?: { ApplyResults?: boolean }; Answer: Schemas["SystemCareCreditResponse"] };
  punchClockEvent: { Body: { PunchKey: string; EmployeeNum: number; Punch: "In" | "Break" | "Lunch" | "Home"; IsWorkingHome?: boolean; ClinicNum?: number | null; DateTime?: string; IsLate?: boolean; PressedByUserNum?: number; GiveUp?: boolean }; Answer: Schemas["ClockEventPunched"] };
  putCommContactInInbox: { Body: { ContactNum: number; Note: string }; Answer: Schemas["CommInboxItem"] };
  putProcedureAttachments: { Path: { ProcNum: number }; Body: { DocNums: Array<number>; Narrative: string | null }; Answer: Schemas["ProcedureAttachments"] };
  readWorkflowFrequencyCheck: { Path: { AptNum: number }; Body?: { PlanNum?: number | null }; Answer: Schemas["WorkflowFrequencyCheck"] };
  reassignClaimForm: { Path: { ClaimFormNum: number }; Body: { ToClaimFormNum: number }; Answer: Schemas["ClaimFormReassigned"] };
  reassignPrimaryProviders: { Body: { From: Array<number>; Run?: boolean; Patients?: Array<{ PatNum: number; PriProv: number; SeenMost: number }> }; Answer: Schemas["PatientProviderChanges"] };
  rebuildPatientPhoneIndex: { Answer: undefined };
  recalculateDroppedPlanEstimates: { Body: { Mode: "Check" | "Fix"; NumberExpected?: number | null }; Answer: Schemas["DroppedPlanEstimatesResult"] };
  receiveClaimPayment: { Path: { ClaimNum: number }; Body: Schemas["ClaimPaymentEntry"]; Answer: Schemas["Claim"] };
  receiveEmailMessages: { Body: { EmailAddressNum: number; WaitSeconds?: number }; Answer: Schemas["EmailReceiveResult"] };
  receiveEraClaim: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number; ClaimNum: number; Payment: Schemas["ClaimPaymentEntry"]; InsPayPlanNum?: number | null; IncludeWriteOffPercCoPay?: boolean | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  receiveSupplies: { Body: { Lines: Array<{ SupplyOrderItemNum: number; Quantity: number; LotNumber?: string; DateExpiry?: string | null }>; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["SupplyLedgerList"] };
  reconcileMedLabs: { Answer: { OrdersRead: number; OrdersMade: number; MessagesFailed: number; MessagesDiffering: number; FilesNotDeleted: number; FilesNotStored: number } };
  recordSpeechConsent: { Body: Schemas["SpeechConsentCreate"]; Answer: Schemas["SpeechConsent"] };
  reformatPhoneNumbers: { Answer: Schemas["PhoneNumbersReformatted"] };
  refreshAppointmentDescriptions: { Body: { AptNums?: Array<number>; DateStart?: string }; Answer: Schemas["AppointmentsCounted"] };
  refreshDatedTasks: { Body: { Date: string; DateType: "Day" | "Week" | "Month" }; Answer: Schemas["TasksRefreshed"] };
  refreshErx: { Body: { PatNum: number; ClinicNum: number; IsForced?: boolean }; Answer: Schemas["ErxRefreshed"] };
  refundPayment: { Path: { PayNum: number }; Body: { PayAmt?: number; PayType?: number; PayDate?: string; CheckNum?: string; BankBranch?: string; MerchantFee?: number; PayNote?: string; Splits?: Array<Schemas["PaymentDraftSplit"]>; DepositAccountNum?: number | null; Adjustments?: Array<Schemas["AdjustmentCreate"]>; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["Payment"] };
  registerErxClinic: { Body: { ClinicNum: number }; Answer: undefined };
  releaseClaimEditLock: { Path: { ClaimNum: number }; Answer: { Released: Schemas["ClaimEditLockHolder"] | null } };
  releaseClaimSeatHold: { Path: { ClaimNum: number }; Body: { On: "Seat" | "PrepDate"; SeatProcNum?: number | null; ProcNums?: Array<number> | null }; Answer: Schemas["ClaimSeatHoldReleaseResult"] };
  removeFromSuperFamily: { Path: { PatNum: number }; Answer: Schemas["PatientFamily"] };
  removePayPlanProduction: { Path: { PayPlanNum: number }; Body: { PayPlanLinkNums: Array<number> }; Answer: Schemas["PayPlanProductionRemoved"] };
  removeRequiredFields: { Body: { RequiredFieldNums: Array<number> }; Answer: undefined };
  reopenCommInboxItem: { Path: { InboxItemNum: number }; Answer: Schemas["CommInboxItem"] };
  reopenTask: { Path: { TaskNum: number }; Body: {  }; Answer: Schemas["TaskSaved"] };
  reorderApptFieldDefs: { Body: { Items: Array<{ ApptFieldDefNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderApptViews: { Body: { Items: Array<{ ApptViewNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderCerts: { Body: { Items: Array<{ CertNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderClinics: { Body: { ClinicNums: Array<number> }; Answer: undefined };
  reorderCovCats: { Body: { Items: Array<{ CovCatNum: number; CovOrder: number }> }; Answer: undefined };
  reorderFeeScheds: { Body: { Items: Array<{ FeeSchedNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderImagingDevices: { Body: { Items: Array<{ ImagingDeviceNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderInsFilingCodes: { Body: { Items: Array<{ InsFilingCodeNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderMountDefs: { Body: { Items: Array<{ MountDefNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderOrthoHardwareSpecs: { Body: { OrthoHardwareSpecNums: Array<number> }; Answer: undefined };
  reorderOrthoRxs: { Body: { OrthoRxNums: Array<number> }; Answer: undefined };
  reorderPatFieldDefs: { Body: { Items: Array<{ PatFieldDefNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderPlannedAppointments: { Body: { PatNum: number; AptNums: Array<number> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  reorderProcButtons: { Body: { Items: Array<{ ProcButtonNum: number; ItemOrder: number }> }; Answer: undefined };
  reorderProviders: { Body: { ProvNums?: Array<number>; IsAlphabetized?: boolean }; Answer: undefined };
  reorderSigButDefs: { Body: { Items: Array<{ SigButDefNum: number; ButtonIndex: number }> }; Answer: undefined };
  reorderSigElementDefs: { Body: { Items: Array<{ SigElementDefNum: number; ItemOrder: number }> }; Answer: undefined };
  repairRecallTriggersWithBadCode: { Body: { Mode: "Check" | "Fix" }; Answer: { TriggersFound: number; TriggersDeleted: number } };
  repairRecallsWithMissingType: { Body: { Mode: "Check" | "Fix" }; Answer: { RecallsFound: number; RecallTypesAdded: number } };
  repairSupplyStock: { Answer: Schemas["SupplyStockRepaired"] };
  replaceAppointmentTypes: { Body: Schemas["AppointmentTypeWholeListUpdate"]; Answer: Schemas["AppointmentTypeWholeList"] };
  replaceCodeGroups: { Body: Schemas["CodeGroupWholeListUpdate"]; Answer: Schemas["CodeGroupWholeList"] };
  replaceDiseaseDefs: { Body: Schemas["DiseaseDefWholeListUpdate"]; Answer: Schemas["DiseaseDefWholeList"] };
  replaceFieldDefLinks: { Body: Schemas["FieldDefLinkWholeListUpdate"]; Answer: Schemas["FieldDefLinkWholeList"] };
  replaceHieClinics: { Body: Schemas["HieClinicWholeListUpdate"]; Answer: Schemas["HieClinicWholeList"] };
  replaceNullTexts: { Body: { Mode: "Check" | "Fix" }; Answer: Schemas["NullTextsResult"] };
  replaceOperatorys: { Body: Schemas["OperatoryWholeListUpdate"]; Answer: Schemas["OperatoryWholeList"] };
  replaceOrthoChartTabs: { Body: { Known: Array<number>; Items: Array<{ OrthoChartTabNum?: number | null; TabName: string; IsHidden?: boolean }> }; Answer: Schemas["OrthoChartTabList"] };
  replacePatientRaces: { Body: { PatNum: number; CdcrecCodes: Array<string> }; Answer: Schemas["PatientRaceList"] };
  replaceReqNeededs: { Body: Schemas["ReqNeededWholeListUpdate"]; Answer: Schemas["ReqNeededWholeList"] };
  replaceSupplyProcCodes: { Body: { CodeNum: number; Items: Array<{ SupplyNum: number; Quantity: number }> }; Answer: Schemas["SupplyProcCodesSaved"] };
  replaceTreatPlanNotes: { Body: { NoteOld: string; NoteNew?: string; CountOnly?: boolean }; Answer: { Count: number } };
  reprocessCareCreditBatches: { Body: Schemas["SystemCareCreditResponseNums"]; Answer: Schemas["SystemCareCreditResponseChanges"] };
  reprocessEmailMessage: { Path: { EmailMessageNum: number }; Answer: Schemas["EmailMessage"] };
  requestEligibility: { Body: { PatNum: number; PlanNum: number; InsSubNum: number; ClinicNum?: number | null; GroupNum?: string | null; SubscriberID?: string | null; CarrierNum?: number | null }; Answer: { EtransNum: number; AckEtransNum?: number | null; AckEtype?: string | null; Note?: string; Error?: string | null; Pending: boolean; X12?: string | null } };
  requestPdmpReport: { Body: { PatNum: number; ProgName: "PDMP" | "Bamboo"; ClinicNum: number }; Answer: Schemas["PdmpReport"] };
  resendClaim: { Path: { ClaimNum: number }; Body: { AsReplacement?: boolean; Answers?: Schemas["ClaimAnswers"] }; Answer: Schemas["Claim"] };
  resetAccountsReceivableMonths: { Answer: undefined };
  resetAutoCodes: { Body: { CodeSystem: "CDT" | "CDA" }; Answer: undefined };
  resetCodeGroups: { Body: { CodeSystem: "CDT" | "CDA"; KeepUnmatched?: boolean; IsRunEntered?: boolean }; Answer: { CountCreated: number; CountDeleted: number; CountKeptRetired: number; CountBenefitsRepointed: number; CountProcCodesKept: number } };
  resetComputerZoom: { Path: { ComputerPrefNum: number }; Answer: Schemas["ComputerPref"] };
  resetCovCats: { Answer: undefined };
  resetProcButtons: { Body: { CodeSystem: "CDT" | "CDA" }; Answer: undefined };
  resizeAppointment: { Path: { AptNum: number }; Body: { Pattern: string }; Answer: Schemas["Appointment"] };
  resolveDepositQuickBooksOnlineSend: { Path: { DepositNum: number }; Body: { Outcome: "Created" | "NotCreated"; QuickBooksID?: string | null }; Answer: Schemas["DepositQuickBooksOnlineSend"] };
  resolvePostcardOrder: { Body: { PostcardOrderNum: number; Outcome: "Look" | "SendAgain" | "NotPlaced" }; Answer: Schemas["PostcardOrder"] };
  resolveRecurringChargeInDoubt: { Path: { RecurringChargeNum: number }; Body: { Outcome: "Charged" | "NotCharged"; TransactionId?: string | null }; Answer: Schemas["WorkflowRecurringChargeAttempt"] };
  resolveWorkflowAlert: { Path: { AlertNum: number }; Body?: { Note?: string }; Answer: Schemas["WorkflowAlert"] };
  respondClearinghouseIntervention: { Path: { InterventionNum: number }; Body: { Response?: string; Done?: boolean; Dismiss?: boolean }; Answer: Schemas["ClearinghouseIntervention"] };
  restrictFamilySchedules: { Body: { Guarantors: Array<number> }; Answer: Schemas["PatientsChanged"] };
  resumeSupplyCount: { Path: { SupplyCountNum: number }; Answer: Schemas["SupplyCount"] };
  retakeMountImage: { Path: { MountNum: number }; Body: { Document: Schemas["ImageSeen"]; Session: "Xray" | "Camera" | "Module"; SessionKey?: string; CheckOnly?: boolean }; Answer: Schemas["MountImagesPlaced"] };
  retryClaim: { Path: { ClaimNum: number }; Body: { Channel?: "Electronic" | "Fax" | "Mail"; DeliveryNum?: number | null }; Answer: Schemas["Claim"] };
  retrySpeechJob: { Path: { JobNum: number }; Answer: Schemas["SpeechJob"] };
  revokeFrontdeskDevice: { Path: { DeviceNum: number }; Answer: Schemas["FrontdeskDevice"] };
  runAccountingMaintenanceCheck: { Body: { Check: Schemas["AccountingMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["AccountingMaintenanceCheckResult"] };
  runAging: { Body: { Force?: boolean }; Answer: Schemas["AccountModuleAgingRun"] };
  runAppointmentsMaintenanceCheck: { Body: { Check: Schemas["AppointmentsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["AppointmentsMaintenanceCheckResult"] };
  runCardTransaction: { Path: { CardTransactionNum: number }; Body?: { AdjustmentNotes?: Array<string>; ReturnUrl?: string; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["CardTransaction"] };
  runClaimsMaintenanceCheck: { Body: { Check: Schemas["ClaimsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; PatNum?: number | null; Verbose?: boolean }; Answer: Schemas["ClaimsMaintenanceCheckResult"] };
  runClinicalMaintenanceCheck: { Body: { Check: Schemas["ClinicalMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean; PatNum?: number | null }; Answer: { Check: Schemas["ClinicalMaintenanceCheckName"]; Mode: string; NumberFound: number; Log: string } };
  runEmailMaintenance: { Body: { Name: "EmailAttachWithTemplateNumAndMessageNum" | "EmailmessageInvalidCharactersInBodyText" | "CleanUpRawEmails" | "CleanUpAttachmentsRootDirectory" | "CleanUpDuplicateEmails" | "CleanUpUnattachedAttachments" | "DatesNoZeros"; Mode: "Check" | "Breakdown" | "Fix" }; Answer: { Count: number; Log: string; References?: Array<Schemas["RecordReference"]> } };
  runFamilyBalancer: { Body: Schemas["WorkflowFamilyBalancerRequest"]; Answer: Schemas["WorkflowBillingChargeRun"] };
  runFinanceCharges: { Body: Schemas["WorkflowFinanceChargeRequest"]; Answer: Schemas["WorkflowBillingChargeRun"] };
  runImagesMaintenanceCheck: { Body: { Check: Schemas["ImagesMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["ImagesMaintenanceCheckResult"] };
  runInsuranceMaintenanceCheck: { Body: { Check: Schemas["InsuranceMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["InsuranceMaintenanceCheckResult"] };
  runLateCharges: { Body: Schemas["WorkflowLateChargeRequest"]; Answer: Schemas["WorkflowBillingChargeRun"] };
  runLedgerMaintenanceCheck: { Body: { Check: Schemas["LedgerMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; PatNum?: number | null; Verbose?: boolean }; Answer: Schemas["LedgerMaintenanceCheckResult"] };
  runPatientsMaintenanceCheck: { Body: { Check: Schemas["PatientsMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["PatientsMaintenanceCheckResult"] };
  runProceduresMaintenanceCheck: { Body: { Check: Schemas["ProceduresMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; PatNum?: number | null; Verbose?: boolean }; Answer: Schemas["ProceduresMaintenanceCheckResult"] };
  runProgramLinksMaintenanceCheck: { Body: { Check: Schemas["ProgramLinksMaintenanceCheckName"]; Mode: "Check" | "Fix"; Verbose?: boolean }; Answer: Schemas["ProgramLinksMaintenanceCheckResult"] };
  runRecurringCharges: { Body: { CreditCardNums: Array<number>; ForceDuplicates?: boolean | null }; Answer: Schemas["WorkflowBillingChargeRun"] };
  runRepeatingCharges: { Body: { RunAging: boolean }; Answer: Schemas["WorkflowBillingChargeRun"] };
  runReport: { Path: { Report: string }; Body: Schemas["ReportRunRequest"]; Answer: Schemas["ReportRun"] };
  runSecurityMaintenanceCheck: { Body: { Check: Schemas["SecurityMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["SecurityMaintenanceCheckResult"] };
  runSetupMaintenanceCheck: { Body: { Check: Schemas["SetupMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["SetupMaintenanceCheckResult"] };
  runSuppliesMaintenanceCheck: { Body: { Check: Schemas["SuppliesMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["SuppliesMaintenanceCheckResult"] };
  runTasksMaintenanceCheck: { Body: { Check: Schemas["TasksMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["TasksMaintenanceCheckResult"] };
  runTimeCardMaintenanceCheck: { Body: { Check: Schemas["TimeCardMaintenanceCheckName"]; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: Schemas["TimeCardMaintenanceCheckResult"] };
  runTreatPlansMaintenanceCheck: { Body: { Check: "TreatPlansInvalid" | "TreatPlanAttachDuplicateProc" | "TreatPlanOrphanedProcTps" | "CreateMissingActiveTPs" | "DatesNoZeros"; Mode: "Check" | "Breakdown" | "Fix"; Verbose?: boolean }; Answer: { Check: string; Mode: string; NumberFound: number; Log: string } };
  runWorkflowJob: { Path: { JobNum: number }; Body?: { Note?: string }; Answer: Schemas["WorkflowRun"] };
  saveAccountingSetup: { Body: Schemas["AccountingSetup"]; Answer: Schemas["AccountingSetup"] };
  saveAlertCategory: { Path: { AlertCategoryNum: number }; Body: { Description: string; AlertTypes: Array<Schemas["AlertType"]>; ShownAlertTypes: Array<Schemas["AlertType"]> }; Answer: Schemas["AlertCategory"] };
  saveAppointmentEdit: { Body: { AptNum?: number | null; Appointment: Schemas["AppointmentUpdate"]; ProcNums: Array<number>; InsPlan1?: number | null; InsPlan2?: number | null; LabCaseNums?: Array<number>; Broken?: Schemas["AppointmentBroken"]; Then?: "Stay" | "Unscheduled" | "Pinboard"; FitPlace?: boolean; FitFrom?: "Schedule" | "Chart"; IsDraft?: boolean; IsPinned?: boolean; IsNew?: boolean; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  saveAppointmentRequirements: { Body: { AptNum: number; Items: Array<{ ReqStudentNum?: number; ReqNeededNum?: number; ProvNum?: number; InstructorNum?: number | null }>; Removed?: Array<number> }; Answer: Schemas["ReqStudentList"] };
  saveApptView: { Body: Schemas["ApptViewSave"]; Answer: Schemas["ApptViewWhole"] };
  saveAutoCode: { Body: Schemas["AutoCodeSave"]; Answer: Schemas["AutoCodeWhole"] };
  saveAutomation: { Body: Schemas["AutomationSave"]; Answer: Schemas["AutomationWhole"] };
  saveCdsPermissions: { Body: { Items: Array<{ UserNum: number; SetupCDS?: boolean; ShowCDS?: boolean; ShowInfobutton?: boolean; EditBibliography?: boolean; ProblemCDS?: boolean; MedicationCDS?: boolean; AllergyCDS?: boolean; DemographicCDS?: boolean; LabTestCDS?: boolean; VitalCDS?: boolean }> }; Answer: Schemas["CdsPermissionRows"] };
  saveChartLetterVersion: { Path: { DocNum: number }; Body: FormData; Answer: Schemas["ChartLetter"] };
  saveChartView: { Body: Schemas["ChartViewSave"]; Answer: Schemas["ChartViewWhole"] };
  saveClaimEdit: { Path: { ClaimNum: number }; Query?: { Context?: "NextInsuranceRecalc" }; Body: Schemas["ClaimEditSave"]; Answer: Schemas["Claim"] };
  saveClaimForm: { Body: Schemas["ClaimFormSave"]; Answer: Schemas["ClaimFormWhole"] };
  saveClaimProc: { Path: { ClaimProcNum: number }; Query?: { Context?: "ProcEdit" }; Body: (Schemas["ClaimProcUpdate"]) & ({ Answers?: Schemas["ClaimAnswers"] }); Answer: Schemas["ClaimProc"] };
  saveClearinghouse: { Body: Schemas["ClearinghouseSave"]; Answer: Schemas["ClearinghouseEdit"] };
  saveClinic: { Body: Schemas["ClinicSaveRequest"]; Answer: { ClinicNum: number } };
  saveDeposit: { Body: Schemas["DepositSave"]; Answer: Schemas["DepositSaved"] };
  saveDiscountPlanSub: { Body: { PatNum: number; DiscountPlanNum: number; DateEffective?: string | null; DateTerm?: string | null; SubNote?: string; PlanNote?: string | null }; Answer: Schemas["DiscountPlanSub"] };
  saveDocumentThumbnail: { Path: { DocNum: number }; Body: { Picture: string }; Answer: undefined };
  saveDynamicPayPlan: { Body: Schemas["PayPlanDynamicSave"]; Answer: Schemas["PayPlanSaved"] };
  saveEForm: { Body: Schemas["EFormSaveWhole"]; Answer: Schemas["EFormWhole"] };
  saveEFormDef: { Body: Schemas["EFormDefSave"]; Answer: Schemas["EFormDefWhole"] };
  saveEhrAmendmentFile: { Path: { EhrAmendmentNum: number }; Body: FormData; Answer: Schemas["EhrAmendment"] };
  saveEhrLab: { Body: Schemas["EhrLabSave"]; Answer: Schemas["EhrLabSaved"] };
  saveEvaluation: { Body: Schemas["EvaluationSave"]; Answer: Schemas["EvaluationWhole"] };
  saveEvaluationDef: { Body: Schemas["EvaluationDefSave"]; Answer: Schemas["EvaluationDefWhole"] };
  saveFeeSchedGroup: { Body: { FeeSchedGroupNum?: number | null; Description: string; FeeSchedNum: number; ClinicNums: Array<number>; CopyFromClinicNum?: number | null }; Answer: Schemas["FeeSchedGroup"] };
  saveFees: { Body: { Fees: Array<{ FeeNum?: number | null; SecDateTEdit?: string | null; Amount: number | null; FeeSched?: number; CodeNum?: number; ClinicNum?: number; ProvNum?: number; DateEffective?: string | null }> }; Answer: Schemas["FeesSaved"] };
  saveGradingScale: { Body: Schemas["GradingScaleSave"]; Answer: Schemas["GradingScaleWhole"] };
  saveHL7Def: { Body: Schemas["HL7DefSave"]; Answer: Schemas["HL7DefWhole"] };
  saveImageAdjustments: { Body: { Items: Array<Schemas["ImageAdjustment"]> }; Answer: Schemas["ImageAdjustmentsSaved"] };
  saveInsBlueBookRules: { Body: { Rules: Array<{ InsBlueBookRuleNum: number; LimitType: Schemas["InsBlueBookRuleLimitType"]; LimitValue: number }>; AllowedFeeSchedsAutomate: "None" | "LegacyBlueBook" | "BlueBook"; InsBlueBookUcrFeePercent: number; InsBlueBookUsePlanNumOverride?: boolean; InsBlueBookAllowedFeeMethod?: number; InsBlueBookAnonShareEnable?: "Off" | "OffNoPrompt" | "On"; GenerateAllowedFeeScheds?: boolean }; Answer: Schemas["InsBlueBookSaved"] };
  saveInsPlanEdit: { Body: { PlanNum: number; PatPlanNum?: number | null; InsSubNum?: number | null; IsNewPlan?: boolean; IsBlankPlan?: boolean; IsNewPatPlan?: boolean; CoverageLogged?: boolean; ForAll?: boolean; Plan?: Schemas["InsPlanUpdate"]; Carrier?: Schemas["InsPlanEditCarrier"] | null; EmployerName?: string | null; Benefits?: Array<Schemas["InsPlanEditBenefit"]> | null; SubstitutionLinks?: Array<Schemas["InsPlanSubstitution"]> | null; InsSub?: Schemas["InsSubUpdate"]; PatPlan?: Schemas["PatPlanUpdate"]; DateBenefitsVerified?: string | null; DateEligibilityVerified?: string | null; HasInsHist?: boolean; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["InsPlanEditSaved"] };
  saveLabCase: { Body: Schemas["LabCaseSave"]; Answer: Schemas["LabCaseWhole"] };
  saveLaboratory: { Body: Schemas["LaboratorySave"]; Answer: Schemas["LaboratoryWhole"] };
  saveLetterMerge: { Body: Schemas["LetterMergeSave"]; Answer: Schemas["LetterMergeWhole"] };
  saveMaintItemSetup: { Path: { MaintItemNum: number }; Body: Schemas["MaintItemSetupRequest"]; Answer: Schemas["MaintItemSetup"] };
  saveMedicalHistory: { Path: { PatNum: number }; Body: { SmokingSnoMed?: string; Premed?: boolean; MedUrgNote?: string; Medical?: string; Service?: string; MedicalComp?: string; MedsDocumented?: boolean | null }; Answer: { EhrMeasureEventNum?: number | null; MedsNotRecorded: boolean } };
  saveMountDef: { Body: Schemas["MountDefSave"]; Answer: Schemas["MountDefWhole"] };
  saveMountThumbnail: { Path: { MountNum: number }; Body: { Picture: string }; Answer: undefined };
  saveOidInternals: { Body: { Items: Array<{ IDType: Schemas["IdentifierType"]; IDRoot: string }> }; Answer: Schemas["OidInternalRows"] };
  saveOrthoCase: { Body: { PatNum: number; OrthoCaseNum?: number | null; Fee: number; FeeInsPrimary: number; FeeInsSecondary?: number; FeePat: number; BandingDate: string; DebondDateExpected: string; IsTransfer?: boolean; BandingAmount?: number; AllVisitsAmount: number; VisitAmount: number; DebondAmount: number; BandingProcNum?: number | null; DetachedProcNums?: Array<number>; PayPlanNum?: number | null; IsClosed?: boolean }; Answer: Schemas["OrthoCase"] };
  saveOrthoChart: { Body: { PatNum: number; Rows: Array<Schemas["OrthoChartRowSave"]>; DeletedRows?: Array<number>; TakenOver?: boolean; ReleaseLock?: boolean }; Answer: Schemas["OrthoChartWhole"] };
  saveOrthoChartColumns: { Body: { Fields: Array<{ DisplayFieldNum?: number | null; InternalName?: "" | "Signature" | "Provider"; Description: string; DescriptionOverride?: string; ColumnWidth?: number; ItemOrder?: number; PickList?: string }>; DeletedFields?: Array<number>; Tabs: Array<{ OrthoChartTabNum: number; Columns: Array<{ Description: string; ColumnWidthOverride?: number }> }> }; Answer: { Fields: Array<Schemas["DisplayField"]>; Links: Array<Schemas["OrthoChartTabLink"]> } };
  savePatFieldDef: { Body: Schemas["PatFieldDefSave"]; Answer: Schemas["PatFieldDefWhole"] };
  savePatientEdit: { Path: { PatNum: number }; Body: Schemas["PatientEditSave"]; Answer: Schemas["PatientEdit"] };
  savePayment: { Body: Schemas["PaymentSave"]; Answer: Schemas["PaymentSaved"] };
  savePerioExam: { Path: { PerioExamNum: number }; Body: { Measures: Array<Schemas["PerioReading"]>; Note?: string }; Answer: Schemas["PerioExamWhole"] };
  savePharmacy: { Body: Schemas["PharmacySave"]; Answer: Schemas["PharmacyWhole"] };
  savePreferences: { Body: { Items?: Array<{ PrefName: string; ValueString: string; ValueOld?: string | null }>; ProgramSettings?: Array<{ SettingKey: string; SettingValue: string; ValueOld?: string | null }>; EbillSignIns?: Array<{ EbillNum: number; UserName: string | null; Password: string | null }> }; Answer: Schemas["PreferencesSaved"] };
  saveProcButton: { Body: Schemas["ProcButtonSave"]; Answer: Schemas["ProcButtonWhole"] };
  saveProcedure: { Path: { ProcNum: number }; Body: { Procedure?: Schemas["ProcedureUpdate"]; Note?: string; ProcNoteNumSeen?: number; MergeChoice?: Schemas["ProcNoteMergeChoice"]; ProcNoteNumMerged?: number; NoteMerged?: string; ConfirmSignaturesCleared?: boolean; Signature?: Schemas["ProcNoteSignature"]; IsLocked?: boolean; NoBillIns?: boolean; IsNoBillInsOwnOnly?: boolean; LabFees?: Array<number>; IsQuickAdd?: boolean; IsFeeTyped?: boolean; ClaimNumsSeen?: Array<number>; Answers?: Schemas["ProcedureAnswers"] }; Answer: Schemas["Procedure"] };
  saveProcedureInsuranceHistory: { Body: { PatNum: number; InsSubNum: number; EtransNum?: number; Items: Array<{ CodeGroupNum: number; Quadrant?: "" | "UL" | "UR" | "LL" | "LR"; ProcNum?: number; ProcDate: string | null }>; Answers?: Schemas["ProcedureAnswers"] }; Answer: { ProcNumsCreated: Array<number>; ProcNumsUpdated: Array<number>; ProcNumsDeleted: Array<number>; Warnings: Array<string> } };
  saveProcedureNote: { Path: { ProcNum: number }; Body: { Note: string; AppendNote?: boolean; ProcNoteNumSeen?: number; MergeChoice?: Schemas["ProcNoteMergeChoice"]; ProcNoteNumMerged?: number; NoteMerged?: string; ConfirmSignaturesCleared?: boolean; Signature?: Schemas["ProcNoteSignature"]; DeviceSignature?: Schemas["ProcNoteDeviceSignature"]; AppendedAt?: string }; Answer: Schemas["ProcNoteSaved"] };
  saveProgramLink: { Body: { ProgramNum?: number | null; ProgDesc?: string; Enabled?: boolean; Path?: string; CommandLine?: string; Note?: string; PluginDllName?: string; ButtonImage?: string; FileTemplate?: string; FilePath?: string; ButtonText?: string; ToolBars?: Array<Schemas["EnumToolBar"]>; PathOverride?: { ComputerName: string; Path: string }; Properties?: Array<Schemas["ProgramSettingSave"]>; Preferences?: Schemas["ProgramLinkPreferences"]; Secrets?: Array<Schemas["ProgramSettingSave"]>; RemoveClinicNums?: Array<number>; TurnOffOnlinePayments?: Array<{ ProgramNum: number; ClinicNum: number }> }; Answer: Schemas["ProgramWhole"] };
  saveProvider: { Body: Schemas["ProviderSaveRequest"]; Answer: Schemas["ProviderSaved"] };
  saveReconcile: { Body: Schemas["ReconcileSave"]; Answer: Schemas["ReconcileWhole"] };
  saveRepeatCharge: { Body: Schemas["RepeatChargeSave"]; Answer: Schemas["RepeatCharge"] };
  saveRxDef: { Body: Schemas["RxDefSave"]; Answer: Schemas["RxDefWhole"] };
  saveScheduleDay: { Body: { SchedDate: string; ProvNums?: Array<number>; EmployeeNums?: Array<number>; ClinicNum?: number | null; Items: Array<Schemas["ScheduleDayItem"]>; Answers?: Schemas["ScheduleAnswers"] }; Answer: Schemas["ScheduleDay"] };
  saveScreenFromSheet: { Body: { SheetNum: number; ScreenPatNum?: number | null; BirthdateFromPatient?: boolean }; Answer: Schemas["Screen"] };
  saveScreenGroup: { Body: Schemas["ScreenGroupSave"]; Answer: Schemas["ScreenGroupWhole"] };
  saveSheet: { Body: Schemas["SheetSave"]; Answer: Schemas["SheetWhole"] };
  saveSheetDef: { Body: Schemas["SheetDefSave"]; Answer: Schemas["SheetDefWhole"] };
  saveStaticPayPlan: { Body: Schemas["PayPlanStaticSave"]; Answer: Schemas["PayPlanSaved"] };
  saveSupply: { Body: Schemas["SupplySave"]; Answer: Schemas["SupplySaved"] };
  saveSupplyCountLine: { Body: { SupplyCountNum?: number | null; SupplyNum: number; SupplyLotNum?: number | null; LotNumber?: string; DateExpiry?: string | null; QtyCounted: number; IsAdded?: boolean }; Answer: Schemas["SupplyCountLine"] };
  saveTransaction: { Body: Schemas["TransactionSave"]; Answer: Schemas["TransactionWhole"] };
  saveTreatPlan: { Path: { TreatPlanNum: number }; Body: { Heading?: string; UserNumPresenter?: number | null; ProcNums?: Array<number>; Rows?: Array<Schemas["TreatPlanRowShown"]>; ExpectedPatAmt?: number; DocNum?: number | null; DateTP?: string }; Answer: Schemas["TreatPlan"] };
  saveTreatPlanEdit: { Path: { TreatPlanNum: number }; Body: { Heading?: string; Note?: string; TPType?: Schemas["TreatPlanType"]; MakeActive?: boolean; ProcNums: Array<number> }; Answer: Schemas["TreatPlan"] };
  saveUserod: { Body: Schemas["UserodSaveRequest"]; Answer: Schemas["UserodSaved"] };
  saveVaccinePat: { Body: Schemas["VaccinePatSave"]; Answer: Schemas["VaccinePatWhole"] };
  saveVitalsign: { Body: { VitalsignNum?: number | null; PatNum: number; DateTaken: string; Height?: number; Weight?: number; BpSystolic?: number; BpDiastolic?: number; Pulse?: number; HeightExamCode?: string; WeightExamCode?: string; Documentation?: string; IsPregnant?: boolean; DiseaseDefNum?: number | null; EhrNotPerformedNum?: number | null; KeepNotPerformed?: boolean }; Answer: Schemas["Vitalsign"] };
  schedulePlannedAppointment: { Path: { AptNum: number }; Body: { AptDateTime: string; Op: number; ProvNum?: number | null; ProvHyg?: number | null; Pattern?: string; DateTimeAskedToArrive?: string | null; Confirmed?: number | null; Note?: string; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  searchAppointmentOpenings: { Body: Schemas["AppointmentOpeningSearch"]; Answer: Schemas["AppointmentOpenings"] };
  searchCommContacts: { Body: Schemas["CommContactSearch"]; Answer: Schemas["CommContactSearchResult"] };
  searchEmailMessages: { Body: Schemas["EmailMessageSearch"]; Answer: Schemas["EmailMessageSearchResult"] };
  searchPatients: { Body: Schemas["PatientSearch"]; Answer: Schemas["PatientSearchResult"] };
  searchTasks: { Body: Schemas["TaskSearch"]; Answer: Schemas["TaskSearchResult"] };
  sendClaims: { Body: { ClaimNums: Array<number>; Answers?: Schemas["ClaimAnswers"]; Context?: "SendClaims" | "EditClaim" }; Answer: Schemas["ClaimSendResult"] };
  sendClearinghouseDelivery: { Path: { DeliveryNum: number }; Body?: { Channel?: Schemas["ClearinghouseChannel"] }; Answer: Schemas["ClearinghouseDelivery"] };
  sendCommText: { Body: Schemas["CommTextSend"]; Answer: Schemas["CommText"] };
  sendDepositToQuickBooksOnline: { Path: { DepositNum: number }; Body: Schemas["DepositQuickBooksOnlineRequest"]; Answer: Schemas["DepositQuickBooksOnlineSend"] };
  sendEmailMessage: { Body: Schemas["EmailMessageSend"]; Answer: Schemas["EmailMessage"] };
  sendStatements: { Body: { StatementNums: Array<number> }; Answer: Schemas["WorkflowStatementRun"] };
  sendTransworldPlacements: { Body: Schemas["SystemTransworldPlacementRequest"]; Answer: Schemas["SystemTransworldSendResult"] };
  setAccountingLockDate: { Body: { DateLock: string | null }; Answer: undefined };
  setAllInsPlans: { Body: { ClaimsUseUCR?: boolean; CobRule?: "Basic" | "Standard" | "CarveOut" | "SecondaryMedicaid"; PlanType?: "" | "p" }; Answer: Schemas["InsPlanCount"] };
  setAllInsSubsAssignBen: { Body: { AssignBen: boolean }; Answer: Schemas["InsPlanCount"] };
  setAppointmentField: { Path: { AptNum: number }; Body: { FieldName: string; FieldValue: string }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  setAppointmentsPriority: { Body: { AptNums: Array<number>; Priority: Schemas["ApptPriority"]; Source?: "Schedule" | "AsapList" | "Automation"; AutomationNum?: number | null }; Answer: { AptNums: Array<number> } };
  setChartViewOrder: { Body: { ChartViewNums: Array<number>; MovedChartViewNum?: number | null }; Answer: undefined };
  setClaimPaymentRowOrder: { Path: { ClaimPaymentNum: number }; Body: { Rows: Array<{ ClaimNum: number; PaymentRow: number }> }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  setClaimsOwner: { Body: { LegacyProgram: boolean }; Answer: Schemas["ClaimsOwner"] };
  setClinicPrefs: { Body: { ClinicNum: number; Items: Array<{ PrefName: string; ValueString: string | null; ValueOld: string | null }> }; Answer: Schemas["ClinicPrefsSaved"] };
  setCreditCardOrder: { Body: { PatNum: number; CreditCardNums: Array<number> }; Answer: Schemas["SavedCardList"] };
  setDashboardGroup: { Path: { DashboardGroupName: string }; Body: Schemas["DashboardGroupUpdate"]; Answer: Schemas["DashboardGroup"] };
  setDefLinks: { Body: { LinkType: Schemas["DefLinkType"]; FKey: number; DefNums: Array<number> }; Answer: { Items: Array<Schemas["DefLink"]> } };
  setDefaultCardProcedures: { Body: { ProcCodes: Array<string> }; Answer: { Changed: number } };
  setDefinitionOrder: { Body: { Category: Schemas["DefCat"]; DefNums: Array<number>; LogEach?: boolean }; Answer: undefined };
  setDentalSchoolUserGroup: { Body: { IsInstructor: boolean; UserGroupNum: number; MoveUsers?: boolean; IsDryRun?: boolean }; Answer: Schemas["DentalSchoolUserGroupSet"] };
  setDisplayFields: { Path: { Category: Schemas["DisplayFieldCategory"] }; Body: Schemas["DisplayFieldWholeListUpdate"]; Answer: Schemas["DisplayFieldWholeList"] };
  setDisplayReports: { Body: { Items: Array<{ DisplayReportNum: number; Description?: string; ItemOrder?: number; IsHidden?: boolean; IsVisibleInSubMenu?: boolean }> }; Answer: Schemas["DisplayReportWholeList"] };
  setEbillCredentials: { Path: { EbillNum: number }; Body: { UserName: string | null; Password: string | null }; Answer: Schemas["Ebill"] };
  setEhrLabImages: { Path: { EhrLabNum: number }; Body: { IsWaiting?: boolean; DocNums: Array<number> }; Answer: { EhrLabNum: number; IsWaiting: boolean; DocNums: Array<number> } };
  setEmailAddressPassword: { Path: { EmailAddressNum: number }; Body: { Password: string }; Answer: Schemas["EmailAddress"] };
  setEmailMessageAttachments: { Path: { EmailMessageNum: number }; Body: { Attachments: Array<Schemas["EmailAttachSource"]> }; Answer: Schemas["EmailMessage"] };
  setEmailMessagePatient: { Path: { EmailMessageNum: number }; Body: { PatNum: number }; Answer: Schemas["EmailMessage"] };
  setEmailMessageRead: { Path: { EmailMessageNum: number }; Body: { Read: boolean }; Answer: Schemas["EmailMessage"] };
  setFamilyBillingType: { Path: { PatNum: number }; Body: { BillingType: number; Reason: "MarkedExcluded" | "MarkedNotExcluded" }; Answer: Schemas["PatientsChanged"] };
  setHL7MsgNote: { Path: { HL7MsgNum: number }; Body: { Note: string }; Answer: Schemas["HL7Msg"] };
  setImageCategoryShownForClaimAttach: { Path: { DefNum: number }; Body: { IsShown: boolean }; Answer: undefined };
  setInsPlanPreferences: { Body: { PlanNums: Array<number>; FKeyType: Schemas["InsPlanPrefFKeyType"]; FKey: number; ValueString: string | null }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  setItemPermissions: { Body: Schemas["GroupPermissionItemsSet"]; Answer: undefined };
  setLanguagePat: { Body: { PrefName?: string | null; EFormFieldDefNum?: number | null; Language: string; Translation: string }; Answer: undefined };
  setMedLabProvider: { Path: { MedLabNum: number }; Body: { ProvNum: number }; Answer: { Items: Array<Schemas["MedLab"]> } };
  setOrthoChartLock: { Path: { PatNum: number }; Body: { Holder: "User" | "Free" | "SameUserTakeover" | "LocalSwitch" }; Answer: Schemas["OrthoChartLock"] };
  setOrthoHardwaresHidden: { Body: { OrthoHardwareNums: Array<number>; IsHidden: boolean }; Answer: Schemas["OrthoHardwareList"] };
  setPatientGuarantor: { Path: { PatNum: number }; Body: {  }; Answer: Schemas["PatientFamily"] };
  setPatientNoteFamilyFinancial: { Path: { PatNum: number }; Body: { FamFinancial: string }; Answer: Schemas["PatientNote"] };
  setPatientStatus: { Path: { PatNum: number }; Body: { PatStatus: Schemas["PatientStatus"]; Reason: "OtherAppointments" | "NewAppointment" | "AppointmentMoved" | "Automation" | "AppointmentForDeleted"; DeleteFutureAppointments?: boolean }; Answer: Schemas["Patient"] };
  setPatientStatuses: { Body: { PatNums: Array<number>; StatusBefore: Schemas["PatientStatus"]; PatStatus: Schemas["PatientStatus"] }; Answer: Schemas["PatientStatusesResult"] };
  setPayPeriodNote: { Path: { PayPeriodNum: number }; Body: { EmployeeNum: number; Note: string }; Answer: Schemas["PayPeriodNote"] };
  setPendingSupplementalClaimProc: { Path: { ClaimProcNum: number }; Body: { InsOverpay?: number; InsUnderpay?: number; ToSupplemental?: boolean; Context?: "OverpaidUnderpaid" }; Answer: Schemas["ClaimProc"] };
  setPerioExamSkippedTeeth: { Path: { PerioExamNum: number }; Body: { ToothNums: Array<number> }; Answer: Schemas["PerioExamWhole"] };
  setPlannedAppointmentsDone: { Body: { PatNum: number; IsDone: boolean }; Answer: { AptNums: Array<number> } };
  setProceduresCpoe: { Body: { ProcNums: Array<number>; Source?: "RadiologyOrders" | "EditProcedure" }; Answer: Schemas["ProceduresApproved"] };
  setProgramLinkHiddenClinics: { Path: { ProgramNum: number }; Body: { ClinicNums: Array<number> }; Answer: undefined };
  setProviderColors: { Body: { ProvNums: Array<number>; ProvColor: number; OutlineColor: number }; Answer: undefined };
  setProviderErxEnabled: { Body: { NationalProviderID: string; IsEnabled: boolean; ErxType: Schemas["ErxOption"] }; Answer: Schemas["ProviderErx"] };
  setQuickPasteNotes: { Query?: { Confirm?: Array<"abbreviation_in_use"> }; Body: Schemas["QuickPasteWholeListUpdate"]; Answer: Schemas["QuickPasteWholeList"] };
  setReactivationStatus: { Body: { PatNums: Array<number>; ReactivationStatus: number | null }; Answer: Schemas["ReactivationList"] };
  setRecallStatuses: { Body: { RecallNums: Array<number>; RecallStatus: number | null }; Answer: Schemas["RecallStatusResult"] };
  setRecallTypeTriggers: { Path: { RecallTypeNum: number }; Body: { CodeNums: Array<number> }; Answer: Schemas["RecallTriggerList"] };
  setRequiredFieldConditions: { Path: { RequiredFieldNum: number; ConditionType: Schemas["RequiredFieldName"] }; Body: { Items: Array<{ Operator: Schemas["ConditionOperator"]; ConditionValue: string; ConditionRelationship?: Schemas["LogicalOperator"] }> }; Answer: { Items: Array<Schemas["RequiredFieldCondition"]> } };
  setSlotRotation: { Path: { MountItemNum: number }; Body: { MountDefNum: number; DegreesRotated: 0 | 90 | 180 | 270 }; Answer: Schemas["MountItem"] };
  setSpeechDevices: { Body: Schemas["SpeechDevicesUpdate"]; Answer: Schemas["SpeechDeviceList"] };
  setSpeechReviewAssistants: { Body: Schemas["SpeechReviewAssistantsUpdate"]; Answer: Schemas["SpeechReviewAssistantList"] };
  setSupplyOnHand: { Path: { SupplyNum: number }; Body: { LevelOnHand: number }; Answer: Schemas["Supply"] };
  setSystemProgramLinkCredentials: { Path: { ProgramNum: number }; Body: Schemas["SystemProgramLinkCredentialsSet"]; Answer: Schemas["SystemProgramLink"] };
  setToothMarks: { Body: { PatNum: number; IsDictated?: boolean; ClearTypes?: Array<Schemas["ToothMarkType"]>; Changes?: Array<{ ToothNum: string; InitialType: Schemas["ToothMarkType"]; Do: "Set" | "Add" | "Clear"; Movement?: number }> }; Answer: Schemas["ToothMarks"] };
  setTreatPlanPriorities: { Body: { PatNum: number; Priority?: number | null; Plans: Array<{ TreatPlanNum: number; ProcNums: Array<number> }> }; Answer: Schemas["TreatPlansInStep"] };
  setUserApptView: { Body: { ApptViewNum: number | null; ClinicNum?: number | null }; Answer: Schemas["UserodApptView"] };
  setUserGroupPermissions: { Path: { UserGroupNum: number }; Body: Schemas["GroupPermissionChange"]; Answer: Schemas["GroupPermissionsOfGroup"] };
  setUserOdPrefs: { Body: { UserNum?: number | null; Items: Array<{ FkeyType: Schemas["UserOdFkeyType"]; Fkey?: number; ClinicNum?: number | null; ValueString: string | null }> }; Answer: undefined };
  setUserodBadgeId: { Path: { UserNum: number }; Body: { BadgeId: string | null }; Answer: Schemas["Userod"] };
  setUserodInboxes: { Body: { Items: Array<{ UserNum: number; TaskListInBox: number | null; TaskListInBoxOld: number | null }> }; Answer: undefined };
  settleCardTransaction: { Path: { CardTransactionNum: number }; Body: { Action: "Charged" | "NotCharged" | "Link" | "Write" | "Close" | "NoPayment"; TransactionID?: string; Amount?: number; PayNum?: number; Answers?: Record<string, "Yes" | "No"> }; Answer: Schemas["CardTransaction"] };
  settleLedgerSave: { Path: { LedgerSaveNum: number }; Body: { Action: "Finish" | "Close" }; Answer: Schemas["LedgerSave"] };
  settleLegacyClaimSend: { Path: { LegacySendNum: number }; Body: Omit<{ Outcome: "Sent" | "NotSent"; ClaimNums?: Array<number>; ComputerName?: string | null; Answers?: Schemas["ClaimAnswers"] }, "ComputerName">; Answer: Schemas["LegacyClaimSend"] };
  shareErxMedicationHistory: { Body: { PatNum: number; ClinicNum: number }; Answer: undefined };
  showPatientField: { Path: { PatNum: number }; Body: { Field: "SSN" | "Birthdate"; Place: "PatientEdit" | "FamilyModule" | "ChartModule" | "PatientSelect" | "AppointmentEdit" | "InsVerificationList" | "FormImport" | "OutstandingInsClaims" | "AdvertisingPatientList" | "MedLabEdit" | "Infobutton" | "ScreeningEdit" | "CloneAdd" | "ReferralEdit" | "PatientEmailShared" | "PatientStatusTool" | "EhrPatientList"; ReferralNum?: number; ScreenNum?: number }; Answer: Schemas["PatientFieldShown"] };
  showSupplierPassword: { Path: { SupplierNum: number }; Answer: Schemas["SupplierPassword"] };
  signCardTransaction: { Path: { CardTransactionNum: number }; Body: { Signature: string }; Answer: Schemas["CardTransaction"] };
  signDocument: { Path: { DocNum: number }; Body: Schemas["DocumentSignature"]; Answer: Schemas["Document"] };
  signOutEmailAddress: { Path: { EmailAddressNum: number }; Answer: Schemas["EmailAddress"] };
  signProcedureNotes: { Body: { ProcNums: Array<number>; Box?: 1 | 2; IsLocked?: boolean; IsSameSave?: boolean; Signature?: Schemas["ProcNoteSignature"]; Signatures?: Array<{ ProcNum: number; ProcNoteNum?: number; Signature: string; SigIsTopaz?: boolean }> }; Answer: Schemas["ProcNotesSigned"] };
  signTreatPlan: { Path: { TreatPlanNum: number }; Body: Schemas["TreatPlanSignature"]; Answer: Schemas["TreatPlanSigned"] };
  simplifyComputerGraphics: { Path: { ComputerPrefNum: number }; Answer: Schemas["ComputerPref"] };
  splitClaim: { Path: { ClaimNum: number }; Body: { ProcNums: Array<number> }; Answer: Schemas["ClaimSplitResult"] };
  splitEraClaim: { Path: { EtransNum: number }; Body: { ClpSegmentIndex: number; ClaimNum: number; Split: Array<{ ClaimProcNum: number; RowKey?: string | null }>; Payment?: Schemas["ClaimPaymentEntry"]; Answers?: Schemas["ClaimAnswers"] }; Answer: Schemas["ClaimSplitResult"] };
  splitMount: { Path: { MountNum: number }; Body: { Documents: Array<Schemas["ImageSeen"]> }; Answer: { DocNums: Array<number>; MountDeleted: boolean; KeptFor?: "Note" | "Drawings" | null } };
  startBackup: { Answer: Schemas["SystemBackupStatus"] };
  startCardTransaction: { Body: Omit<Schemas["CardTransactionStart"], "ComputerName">; Answer: Schemas["CardTransactionStarted"] };
  startEmailAddressSignIn: { Path: { EmailAddressNum: number }; Body: Schemas["EmailSignInRequest"]; Answer: Schemas["EmailSignIn"] };
  startFeeToolRun: { Body: Schemas["FeeToolRunStart"]; Answer: Schemas["FeeToolRun"] };
  startPatient: { Body: { From: "SelectPatient" | "FamilyModule"; JoinPatNum?: number; LName?: string; FName?: string; Birthdate?: string | null; ClinicNum?: number | null; PriProv?: number | null }; Answer: Schemas["Patient"] };
  startQuickBooksOnlineSignIn: { Answer: Schemas["QuickBooksOnlineSignIn"] };
  switchRecallType: { Path: { RecallNum: number }; Body: { RecallTypeNum?: number | null }; Answer: Schemas["Recall"] };
  syncPatientClones: { Path: { PatNum: number }; Answer: Schemas["PatientCloneSync"] };
  synchAllRecalls: { Answer: Schemas["RecallSynchProgress"] };
  synchRecalls: { Body: { PatNum: number }; Answer: Schemas["RecallList"] };
  synchronizeTreatPlans: { Body: { PatNum: number; StoreEstimates?: boolean; SortByTooth?: boolean | null }; Answer: Schemas["TreatPlansInStep"] };
  takeClaimEditLock: { Path: { ClaimNum: number }; Body: Omit<Schemas["ClaimEditLockRequest"], "ComputerName">; Answer: Schemas["ClaimEditLockAnswer"] };
  takeImageOutOfMount: { Path: { MountNum: number }; Body: { Document: Schemas["ImageSeen"] }; Answer: Schemas["MountImagesPlaced"] };
  testErxClinic: { Body: { ClinicNum: number; Environment?: "Production" | "Staging"; SubscriptionKey?: string; ClinicId?: string; ClinicKey?: string }; Answer: Schemas["ErxClinicTested"] };
  testPdmpSetup: { Body: { ProgName: "PDMP" | "Bamboo"; ClinicNum: number }; Answer: Schemas["PdmpSetupTested"] };
  testPostalAddressCheck: { Body: { ConsumerKey?: string; ConsumerSecret?: string; Environment?: "Production" | "Testing" }; Answer: Schemas["PostalAddressCheckTested"] };
  testPostcardAccount: { Body: { ClinicNum: number; ApiKey?: string; ApiSecret?: string; Environment?: "Sandbox" | "Production"; ChildReference?: string }; Answer: Schemas["PostcardAccountTested"] };
  testSystemProgramLink: { Path: { ProgramNum: number }; Body: Schemas["SystemProgramLinkTestRequest"]; Answer: Schemas["SystemProgramLinkTest"] };
  transferClaimsPayAsTotal: { Body: { PatNum: number; LogText?: string; ClinicNum?: number | null }; Answer: { Inserted: Array<Schemas["ClaimProc"]>; ProcNumsMade?: Array<number>; PaymentNums?: Array<number>; PaySplitNums?: Array<number> } };
  unarchiveTaskList: { Path: { TaskListNum: number }; Body: {  }; Answer: Schemas["TaskListSaved"] };
  undoClaimSends: { Body: { EtransNums: Array<number> }; Answer: { ClaimNums: Array<number> } };
  undoFinanceCharges: { Body: { Kind: "Finance" | "Billing"; ChargeDate: string }; Answer: Schemas["WorkflowBillingChargeRun"] };
  undoLateCharges: { Body: { ChargeDate: string }; Answer: Schemas["WorkflowBillingChargeRun"] };
  undoRecallCommlogs: { Body: { Date: string; ExpectedCount: number }; Answer: Schemas["CommlogUndoResult"] };
  ungroupProcMultiVisits: { Body: Schemas["ProcMultiVisitProcs"]; Answer: Schemas["ProcMultiVisitGroup"] };
  unlinkCommContactPatient: { Path: { ContactNum: number }; Answer: Schemas["CommContact"] };
  unlockFrontdeskDevice: { Path: { DeviceNum: number }; Answer: Schemas["FrontdeskDevice"] };
  unlockUserod: { Path: { UserNum: number }; Body: {  }; Answer: Schemas["Userod"] };
  unscheduleAppointment: { Path: { AptNum: number }; Body: { UnschedStatus?: number | null; Broken?: Schemas["AppointmentBroken"]; Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["AppointmentPlaced"] };
  updateAccount: { Path: { AccountNum: number }; Body: Schemas["AccountUpdate"]; Answer: Schemas["Account"] };
  updateAdjustment: { Path: { AdjNum: number }; Body: Schemas["AdjustmentToUpdate"]; Answer: Schemas["Adjustment"] };
  updateAllergy: { Path: { AllergyNum: number }; Body: Schemas["AllergyUpdate"]; Answer: Schemas["Allergy"] };
  updateAllergyDef: { Path: { AllergyDefNum: number }; Body: Schemas["AllergyDefUpdate"]; Answer: Schemas["AllergyDef"] };
  updateAppointmentRule: { Path: { AppointmentRuleNum: number }; Body: Schemas["AppointmentRuleUpdate"]; Answer: Schemas["AppointmentRule"] };
  updateAppointmentType: { Path: { AppointmentTypeNum: number }; Body: Schemas["AppointmentTypeUpdate"]; Answer: Schemas["AppointmentType"] };
  updateApptFieldDef: { Path: { ApptFieldDefNum: number }; Body: Schemas["ApptFieldDefUpdate"]; Answer: Schemas["ApptFieldDef"] };
  updateAutoNote: { Path: { AutoNoteNum: number }; Body: Schemas["AutoNoteUpdate"]; Answer: Schemas["AutoNote"] };
  updateAutoNoteControl: { Path: { AutoNoteControlNum: number }; Body: Schemas["AutoNoteControlUpdate"]; Answer: Schemas["AutoNoteControl"] };
  updateBlockout: { Path: { ScheduleNum: number }; Body: { StartTime?: string; StopTime?: string; BlockoutType?: number; OperatoryNums?: Array<number>; Note?: string; Answers?: Schemas["ScheduleAnswers"] }; Answer: Schemas["ScheduleBlock"] };
  updateCarrier: { Path: { CarrierNum: number }; Body: Schemas["CarrierUpdate"]; Answer: Schemas["Carrier"] };
  updateCert: { Path: { CertNum: number }; Body: Schemas["CertUpdate"]; Answer: Schemas["Cert"] };
  updateCertEmployee: { Path: { CertEmployeeNum: number }; Body: Schemas["CertEmployeeUpdate"]; Answer: Schemas["CertEmployee"] };
  updateChartLetter: { Path: { DocNum: number }; Body: Schemas["ChartLetterChange"]; Answer: Schemas["ChartLetter"] };
  updateClaimPayment: { Path: { ClaimPaymentNum: number }; Query?: { Context?: "DepositEdit" }; Body: Schemas["ClaimPaymentToUpdate"]; Answer: Schemas["ClaimPayment"] };
  updateClaimProc: { Path: { ClaimProcNum: number }; Query?: { Context?: "PreauthClaimCheck" | "MarkAllReceived" | "OrthoAutoZero" | "ProcEditNoBillIns" | "ProcFieldsToRows"; InsEditLog?: boolean }; Body: Schemas["ClaimProcUpdate"]; Answer: Schemas["ClaimProc"] };
  updateClaimTracking: { Path: { ClaimTrackingNum: number }; Body: Schemas["ClaimTrackingUpdate"]; Answer: Schemas["ClaimTracking"] };
  updateClaimsCustomTracking: { Body: { ClaimNums: Array<number>; TrackingDefNum?: number; TrackingErrorDefNum?: number; Note?: string }; Answer: { Screen: Schemas["ScreenResult"] } | undefined };
  updateClearinghousePayer: { Path: { PayerNum: number }; Body: Schemas["ClearinghousePayerUpdate"]; Answer: Schemas["ClearinghousePayer"] };
  updateClockEvent: { Path: { ClockEventNum: number }; Body: Schemas["ClockEventChange"]; Answer: Schemas["ClockEvent"] };
  updateCommContact: { Path: { ContactNum: number }; Body: Schemas["CommContactUpdate"]; Answer: Schemas["CommContact"] };
  updateCommNote: { Path: { NoteNum: number }; Body: { Body: string }; Answer: Schemas["CommNote"] };
  updateCommlog: { Path: { CommlogNum: number }; Body: Schemas["CommlogChange"]; Answer: Schemas["Commlog"] };
  updateContact: { Path: { ContactNum: number }; Body: Schemas["ContactUpdate"]; Answer: Schemas["Contact"] };
  updateCounty: { Path: { CountyNum: number }; Body: Schemas["CountyUpdate"]; Answer: Schemas["County"] };
  updateCovCat: { Path: { CovCatNum: number }; Body: Schemas["CovCatUpdate"]; Answer: Schemas["CovCat"] };
  updateCovSpan: { Path: { CovSpanNum: number }; Body: Schemas["CovSpanUpdate"]; Answer: Schemas["CovSpan"] };
  updateCreditCard: { Path: { CreditCardNum: number }; Query?: { AtProcessor?: boolean }; Body: Schemas["SavedCardUpdate"]; Answer: Schemas["SavedCard"] };
  updateDefinition: { Path: { DefNum: number }; Query?: { Confirm?: Array<"definition_in_use" | "billing_type_in_use" | "task_attachment_category"> }; Body: Schemas["DefUpdate"]; Answer: Schemas["Def"] };
  updateDiscountPlan: { Path: { DiscountPlanNum: number }; Body: Schemas["DiscountPlanUpdate"]; Answer: Schemas["DiscountPlan"] };
  updateDisease: { Path: { DiseaseNum: number }; Body: Schemas["DiseaseUpdate"]; Answer: Schemas["Disease"] };
  updateDiseaseDef: { Path: { DiseaseDefNum: number }; Body: Schemas["DiseaseDefUpdate"]; Answer: Schemas["DiseaseDef"] };
  updateDocument: { Path: { DocNum: number }; Body: Schemas["DocumentChange"]; Answer: Schemas["Document"] };
  updateDrugManufacturer: { Path: { DrugManufacturerNum: number }; Body: Schemas["DrugManufacturerUpdate"]; Answer: Schemas["DrugManufacturer"] };
  updateDrugUnit: { Path: { DrugUnitNum: number }; Body: Schemas["DrugUnitUpdate"]; Answer: Schemas["DrugUnit"] };
  updateDunning: { Path: { DunningNum: number }; Body: Schemas["DunningUpdate"]; Answer: Schemas["Dunning"] };
  updateEbill: { Path: { EbillNum: number }; Body: Schemas["EbillUpdate"]; Answer: Schemas["Ebill"] };
  updateEduResource: { Path: { EduResourceNum: number }; Body: Schemas["EduResourceUpdate"]; Answer: Schemas["EduResource"] };
  updateEhrAmendment: { Path: { EhrAmendmentNum: number }; Body: Schemas["EhrAmendmentUpdate"]; Answer: Schemas["EhrAmendment"] };
  updateEhrAptObs: { Path: { EhrAptObsNum: number }; Body: Schemas["EhrAptObsUpdate"]; Answer: Schemas["EhrAptObs"] };
  updateEhrCarePlan: { Path: { EhrCarePlanNum: number }; Body: Schemas["EhrCarePlanUpdate"]; Answer: Schemas["EhrCarePlan"] };
  updateEhrMeasureEvent: { Path: { EhrMeasureEventNum: number }; Body: Schemas["EhrMeasureEventUpdate"]; Answer: Schemas["EhrMeasureEvent"] };
  updateEhrPatient: { Path: { PatNum: number }; Body: Schemas["EhrPatientUpdate"]; Answer: Schemas["EhrPatient"] };
  updateEhrProvKey: { Path: { EhrProvKeyNum: number }; Body: Schemas["EhrProvKeyUpdate"]; Answer: Schemas["EhrProvKey"] };
  updateEhrTrigger: { Path: { EhrTriggerNum: number }; Body: Schemas["EhrTriggerUpdate"]; Answer: Schemas["EhrTrigger"] };
  updateElectID: { Path: { ElectIDNum: number }; Body: Schemas["ElectIDUpdate"]; Answer: Schemas["ElectID"] };
  updateEmailAddress: { Path: { EmailAddressNum: number }; Body: Schemas["EmailAddressUpdate"]; Answer: Schemas["EmailAddress"] };
  updateEmailAutograph: { Path: { EmailAutographNum: number }; Body: Schemas["EmailAutographUpdate"]; Answer: Schemas["EmailAutograph"] };
  updateEmailMessage: { Path: { EmailMessageNum: number }; Body: Schemas["EmailMessageUpdate"]; Answer: Schemas["EmailMessage"] };
  updateEmailTemplate: { Path: { EmailTemplateNum: number }; Body: Schemas["EmailTemplateUpdate"]; Answer: Schemas["EmailTemplate"] };
  updateEmployee: { Path: { EmployeeNum: number }; Body: Schemas["EmployeeUpdate"]; Answer: Schemas["Employee"] };
  updateEmployer: { Path: { EmployerNum: number }; Body: Schemas["EmployerUpdate"]; Answer: Schemas["Employer"] };
  updateEncounter: { Path: { EncounterNum: number }; Body: Schemas["EncounterUpdate"]; Answer: Schemas["Encounter"] };
  updateEquipment: { Path: { EquipmentNum: number }; Body: Schemas["EquipmentUpdate"]; Answer: Schemas["Equipment"] };
  updateEtransNote: { Path: { EtransNum: number }; Body: { Note?: string; EraWindowClosed?: boolean }; Answer: Schemas["Etrans"] };
  updateFamiliesAging: { Body: { PatNums: Array<number> }; Answer: Schemas["AccountModuleAgingUpdate"] };
  updateFamilyHealth: { Path: { FamilyHealthNum: number }; Body: Schemas["FamilyHealthUpdate"]; Answer: Schemas["FamilyHealth"] };
  updateFee: { Path: { FeeNum: number }; Body: Schemas["FeeUpdate"]; Answer: Schemas["Fee"] };
  updateFeeSched: { Path: { FeeSchedNum: number }; Body: Schemas["FeeSchedUpdate"]; Answer: Schemas["FeeSched"] };
  updateFeeSchedNote: { Path: { FeeSchedNoteNum: number }; Body: Schemas["FeeSchedNoteUpdate"]; Answer: Schemas["FeeSchedNote"] };
  updateFrontdeskDevice: { Path: { DeviceNum: number }; Body: { Name?: string; ClinicNum?: number | null; Roles?: Array<Schemas["FrontdeskRole"]> }; Answer: Schemas["FrontdeskDevice"] };
  updateImageAdjustPreset: { Path: { ImageAdjustPresetNum: number }; Body: Schemas["ImageAdjustPresetUpdate"]; Answer: Schemas["ImageAdjustPreset"] };
  updateImageDraw: { Path: { ImageDrawNum: number }; Body: Schemas["ImageDrawUpdate"]; Answer: Schemas["ImageDraw"] };
  updateImagingDevice: { Path: { ImagingDeviceNum: number }; Body: Schemas["ImagingDeviceUpdate"]; Answer: Schemas["ImagingDevice"] };
  updateInsFilingCode: { Path: { InsFilingCodeNum: number }; Body: Schemas["InsFilingCodeUpdate"]; Answer: Schemas["InsFilingCode"] };
  updateInsFilingCodeSubtype: { Path: { InsFilingCodeSubtypeNum: number }; Body: Schemas["InsFilingCodeSubtypeUpdate"]; Answer: Schemas["InsFilingCodeSubtype"] };
  updateInsPending: { Path: { InsPendingNum: number }; Body: Schemas["InsPendingUpdate"]; Answer: Schemas["InsPending"] };
  updateInstallmentPlan: { Path: { InstallmentPlanNum: number }; Body: Schemas["InstallmentPlanUpdate"]; Answer: Schemas["InstallmentPlan"] };
  updateIntervention: { Path: { InterventionNum: number }; Body: Schemas["InterventionUpdate"]; Answer: Schemas["Intervention"] };
  updateLanguageForeign: { Path: { LanguageForeignNum: number }; Body: Schemas["LanguageForeignUpdate"]; Answer: Schemas["LanguageForeign"] };
  updateMaintenanceChecks: { Body: { Checks: Array<string>; IsHidden: boolean }; Answer: Schemas["MaintenanceCheckList"] };
  updateMedication: { Path: { MedicationNum: number }; Body: Schemas["MedicationUpdate"]; Answer: Schemas["Medication"] };
  updateMedicationPat: { Path: { MedicationPatNum: number }; Body: Schemas["MedicationPatUpdate"]; Answer: Schemas["MedicationPat"] };
  updateMount: { Path: { MountNum: number }; Body: Schemas["MountChange"]; Answer: Schemas["Mount"] };
  updateOperatory: { Path: { OperatoryNum: number }; Body: Schemas["OperatoryUpdate"]; Answer: Schemas["Operatory"] };
  updateOperatoryAppointmentProviders: { Path: { OperatoryNum: number }; Body: { Answers?: Schemas["AppointmentAnswers"] }; Answer: Schemas["OperatoryProvidersUpdated"] };
  updateOrthoHardware: { Path: { OrthoHardwareNum: number }; Body: Schemas["OrthoHardwareUpdate"]; Answer: Schemas["OrthoHardware"] };
  updateOrthoHardwareSpec: { Path: { OrthoHardwareSpecNum: number }; Body: Schemas["OrthoHardwareSpecUpdate"]; Answer: Schemas["OrthoHardwareSpec"] };
  updateOrthoRx: { Path: { OrthoRxNum: number }; Body: Schemas["OrthoRxUpdate"]; Answer: Schemas["OrthoRx"] };
  updatePatField: { Path: { PatFieldNum: number }; Body: Schemas["PatFieldUpdate"]; Answer: Schemas["PatField"] };
  updatePatPlan: { Path: { PatPlanNum: number }; Body: Schemas["PatPlanUpdate"]; Answer: Schemas["PatPlan"] };
  updatePatient: { Path: { PatNum: number }; Body: Schemas["PatientChange"]; Answer: Schemas["PatientSaved"] };
  updatePatientNote: { Path: { PatNum: number }; Body: Schemas["PatientNoteUpdate"]; Answer: Schemas["PatientNote"] };
  updatePayPeriod: { Path: { PayPeriodNum: number }; Body: Schemas["PayPeriodUpdate"]; Answer: Schemas["PayPeriod"] };
  updatePayPlanCharge: { Path: { PayPlanChargeNum: number }; Body: Schemas["PayPlanChargeUpdate"]; Answer: Schemas["PayPlanCharge"] };
  updatePayPlanTemplate: { Path: { PayPlanTemplateNum: number }; Body: Schemas["PayPlanTemplateUpdate"]; Answer: Schemas["PayPlanTemplate"] };
  updatePayTerminal: { Path: { PayTerminalNum: number }; Body: Schemas["PayTerminalUpdate"]; Answer: Schemas["PayTerminal"] };
  updatePayorType: { Path: { PayorTypeNum: number }; Body: Schemas["PayorTypeUpdate"]; Answer: Schemas["PayorType"] };
  updatePerioExam: { Path: { PerioExamNum: number }; Body: Schemas["PerioExamUpdate"]; Answer: Schemas["PerioExam"] };
  updatePopup: { Path: { PopupNum: number }; Body: Schemas["PopupUpdate"]; Answer: Schemas["Popup"] };
  updateProcApptColor: { Path: { ProcApptColorNum: number }; Body: Schemas["ProcApptColorUpdate"]; Answer: Schemas["ProcApptColor"] };
  updateProcButtonQuick: { Path: { ProcButtonQuickNum: number }; Body: Schemas["ProcButtonQuickUpdate"]; Answer: Schemas["ProcButtonQuick"] };
  updateProcCodeNote: { Path: { ProcCodeNoteNum: number }; Body: Schemas["ProcCodeNoteUpdate"]; Answer: Schemas["ProcCodeNote"] };
  updateProcTP: { Path: { ProcTPNum: number }; Body: Schemas["ProcTPUpdate"]; Answer: Schemas["ProcTP"] };
  updateProcedureCode: { Path: { CodeNum: number }; Body: Schemas["ProcedureCodeUpdate"]; Answer: Schemas["ProcedureCode"] };
  updateProcedureGroupNote: { Path: { ProcNum: number }; Body: Schemas["ProcedureGroupNoteSave"]; Answer: Schemas["ProcedureGroupNote"] };
  updateProcedures: { Body: { ProcNums: Array<number>; ProcDate?: string; ProvNum?: number; ClinicNum?: number; Source?: "EditAll" | "EditClaim"; PlaceService?: Schemas["PlaceOfService"]; Prosthesis?: "I" | "R"; DateOriginalProsth?: string | null; ETags?: Schemas["ProcedureETags"]; Answers?: Schemas["ProcedureAnswers"] }; Answer: Schemas["ProceduresWritten"] };
  updateProgramSettings: { Body: { Items: Array<{ SettingKey: string; SettingValue: string; ValueOld?: string | null; LogText?: string }> }; Answer: Schemas["ProgramSettingsChanged"] };
  updateQuestion: { Path: { QuestionNum: number }; Body: Schemas["QuestionUpdate"]; Answer: Schemas["Question"] };
  updateReactivation: { Path: { ReactivationNum: number }; Body: Schemas["ReactivationUpdate"]; Answer: Schemas["Reactivation"] };
  updateRecall: { Path: { RecallNum: number }; Body: Schemas["RecallUpdate"]; Answer: Schemas["Recall"] };
  updateRecallType: { Path: { RecallTypeNum: number }; Body: Schemas["RecallTypeUpdate"]; Answer: Schemas["RecallType"] };
  updateRefAttach: { Path: { RefAttachNum: number }; Body: Schemas["RefAttachUpdate"]; Answer: Schemas["RefAttach"] };
  updateReferral: { Path: { ReferralNum: number }; Body: Schemas["ReferralChange"]; Answer: Schemas["Referral"] };
  updateReminderRule: { Path: { ReminderRuleNum: number }; Body: Schemas["ReminderRuleUpdate"]; Answer: Schemas["ReminderRule"] };
  updateRepeatChargeAmounts: { Body: { ProcCode: string; ChargeAmt: number; NewChargeAmt: number; SuperFamilyHead?: number | null; DateStartFrom?: string | null; Which?: "Enabled" | "Disabled" | "Both"; PreviewOnly?: boolean }; Answer: Schemas["RepeatChargeAmountsChanged"] };
  updateReqNeeded: { Path: { ReqNeededNum: number }; Body: Schemas["ReqNeededUpdate"]; Answer: Schemas["ReqNeeded"] };
  updateReqStudent: { Path: { ReqStudentNum: number }; Body: Schemas["ReqStudentUpdate"]; Answer: Schemas["ReqStudent"] };
  updateRxPat: { Path: { RxNum: number }; Body: Schemas["RxPatUpdate"]; Answer: Schemas["RxPat"] };
  updateScheduledProcess: { Path: { ScheduledProcessNum: number }; Body: Schemas["ScheduledProcessUpdate"]; Answer: Schemas["ScheduledProcess"] };
  updateSchedulingRelease: { Path: { ReleaseNum: number }; Body: Schemas["SchedulingReleaseUpdate"]; Answer: Schemas["SchedulingRelease"] };
  updateSchedulingRule: { Path: { RuleNum: number }; Body: Schemas["SchedulingRuleUpdate"]; Answer: Schemas["SchedulingRule"] };
  updateSchoolClass: { Path: { SchoolClassNum: number }; Body: Schemas["SchoolClassUpdate"]; Answer: Schemas["SchoolClass"] };
  updateSchoolCourse: { Path: { SchoolCourseNum: number }; Body: Schemas["SchoolCourseUpdate"]; Answer: Schemas["SchoolCourse"] };
  updateScreen: { Path: { ScreenNum: number }; Body: Schemas["ScreenChange"]; Answer: Schemas["Screen"] };
  updateSettingValues: { Query: { Part: Schemas["SystemSettingsPart"] }; Body: Schemas["SystemSettingValuesUpdate"]; Answer: Schemas["SystemSettingValues"] };
  updateSigButDef: { Path: { SigButDefNum: number }; Body: Schemas["SigButDefUpdate"]; Answer: Schemas["SigButDef"] };
  updateSigElementDef: { Path: { SigElementDefNum: number }; Body: Schemas["SigElementDefUpdate"]; Answer: Schemas["SigElementDef"] };
  updateSite: { Path: { SiteNum: number }; Body: Schemas["SiteUpdate"]; Answer: Schemas["Site"] };
  updateStateAbbr: { Path: { StateAbbrNum: number }; Body: Schemas["StateAbbrUpdate"]; Answer: Schemas["StateAbbr"] };
  updateStatement: { Path: { StatementNum: number }; Body: Schemas["StatementChange"]; Answer: Schemas["Statement"] };
  updateStatements: { Body: { StatementNums: Array<number>; Changes: Schemas["StatementsChange"] }; Answer: Schemas["StatementsUpdated"] };
  updateSupplier: { Path: { SupplierNum: number }; Body: Schemas["SupplierChange"]; Answer: Schemas["Supplier"] };
  updateSupply: { Path: { SupplyNum: number }; Body: Schemas["SupplyUpdate"]; Answer: Schemas["Supply"] };
  updateSupplyLot: { Path: { SupplyLotNum: number }; Body: Schemas["SupplyLotUpdate"]; Answer: Schemas["SupplyLot"] };
  updateSupplyNeeded: { Path: { SupplyNeededNum: number }; Body: Schemas["SupplyNeededUpdate"]; Answer: Schemas["SupplyNeeded"] };
  updateSupplyOrder: { Path: { SupplyOrderNum: number }; Body: Schemas["SupplyOrderChange"]; Answer: Schemas["SupplyOrder"] };
  updateSupplyOrderItem: { Path: { SupplyOrderItemNum: number }; Body: Schemas["SupplyOrderItemUpdate"]; Answer: Schemas["SupplyOrderItem"] };
  updateTask: { Path: { TaskNum: number }; Body: Schemas["TaskChange"]; Answer: Schemas["TaskSaved"] };
  updateTaskAttachment: { Path: { TaskAttachmentNum: number }; Body: Schemas["TaskAttachmentUpdate"]; Answer: Schemas["TaskAttachment"] };
  updateTaskList: { Path: { TaskListNum: number }; Body: Schemas["TaskListUpdate"]; Answer: Schemas["TaskListSaved"] };
  updateTaskNote: { Path: { TaskNoteNum: number }; Body: Schemas["TaskNoteChange"]; Answer: Schemas["TaskNoteSaved"] };
  updateTimeAdjust: { Path: { TimeAdjustNum: number }; Body: Schemas["TimeAdjustUpdate"]; Answer: Schemas["TimeAdjust"] };
  updateTimeCardRule: { Path: { TimeCardRuleNum: number }; Body: Schemas["TimeCardRuleUpdate"]; Answer: Schemas["TimeCardRule"] };
  updateToothInitial: { Path: { ToothInitialNum: number }; Body: Schemas["ToothInitialUpdate"]; Answer: Schemas["ToothInitial"] };
  updateTransworldAccountStatus: { Body: Schemas["SystemTransworldStatusRequest"]; Answer: Schemas["SystemTransworldSendResult"] };
  updateTreatPlan: { Path: { TreatPlanNum: number }; Body: Schemas["TreatPlanChange"]; Answer: Schemas["TreatPlan"] };
  updateTreatPlanFees: { Body: { PatNum: number; TreatPlanNum?: number | null }; Answer: Schemas["ProceduresWritten"] };
  updateUserGroup: { Path: { UserGroupNum: number }; Body: Schemas["UserGroupUpdate"]; Answer: Schemas["UserGroup"] };
  updateUserProgramSetting: { Body: { Setting: "DictationHoldToTalk" | "DictationShowFirst" | "DictationTemplate"; SettingValue: string; ValueOld?: string | null }; Answer: Schemas["ProgramSettingsChanged"] };
  updateVaccineDef: { Path: { VaccineDefNum: number }; Body: Schemas["VaccineDefUpdate"]; Answer: Schemas["VaccineDef"] };
  updateWorkflowCalendar: { Query?: { ClinicNum?: number }; Body: Schemas["WorkflowCalendarUpdate"]; Answer: Schemas["WorkflowCalendar"] };
  updateWorkflowJob: { Path: { JobNum: number }; Body: Schemas["WorkflowJobUpdate"]; Answer: Schemas["WorkflowJob"] };
  updateWorkflowSending: { Body: Schemas["WorkflowSendingUpdate"]; Answer: Schemas["WorkflowSending"] };
  updateWorkflowTemplate: { Path: { TemplateNum: number }; Body: Schemas["WorkflowTemplateUpdate"]; Answer: Schemas["WorkflowTemplate"] };
  updateZipCode: { Path: { ZipCodeNum: number }; Body: Schemas["ZipCodeUpdate"]; Answer: Schemas["ZipCode"] };
  uploadClaimAttach: { Body: FormData; Answer: Schemas["EmailAttachFileStored"] };
  uploadDocumentFile: { Body: FormData; Answer: Schemas["DocumentFileStored"] };
  uploadEmailAttach: { Body: FormData; Answer: Schemas["EmailAttachFileStored"] };
  uploadMaintFile: { Path: { MaintItemNum: number }; Body: FormData; Answer: Schemas["PracticeFile"] };
  uploadPracticeFile: { Body: FormData; Answer: Schemas["PracticeFile"] };
  useSimplePrinterSetup: { Body: { IsSimple: boolean; CompName: string; PrinterName?: string; IsVirtualPrinter?: boolean; FileExtension?: string }; Answer: undefined };
  validateClaims: { Body: { ClaimNums: Array<number>; ClearinghouseNum?: number }; Answer: Schemas["ClaimValidationList"] };
  verifyInsVerify: { Path: { InsVerifyNum: number }; Body: { DateLastVerified?: string; DefNum?: number | null; Note?: string; AptNum?: number | null; AppointmentScheduledDays?: number | null; PatientEnrollmentDays?: number | null; BenefitEligibilityDays?: number | null }; Answer: Schemas["InsVerify"] };
  waitClaimSeatHold: { Path: { ClaimNum: number }; Answer: Schemas["Claim"] };
  withdrawSchedulingRelease: { Path: { ReleaseNum: number }; Body?: { HandToStaff?: boolean; Preferences?: Schemas["SchedulingReleasePreferences"]; NoteStaff?: string | null; Notify?: boolean }; Answer: Schemas["SchedulingRelease"] };
  zeroOutClaims: { Body: { ClaimNums: Array<number> }; Answer: undefined };
}

/** Method and path of each. */
export const PATHS: { readonly [Name in keyof Operations]: readonly [method: string, path: string] } = {
  acceptSpeechJob: ["POST", "/speech/jobs/{JobNum}/Accept"],
  acceptSshHostKey: ["POST", "/sshhostkeys/{SshHostKeyNum}/Accept"],
  ackSigMessageButton: ["POST", "/sigmessages/AckButton"],
  ackSigMessages: ["POST", "/sigmessages/AckMany"],
  acknowledgeCareCreditErrors: ["POST", "/carecredit/responses/Acknowledge"],
  acknowledgeEras: ["POST", "/etranss/AcknowledgeEras"],
  acknowledgeWorkflowAlert: ["POST", "/workflow/alerts/{AlertNum}/Acknowledge"],
  activateOrthoCase: ["POST", "/orthocases/{OrthoCaseNum}/Activate"],
  addFamily: ["POST", "/patients/AddFamily"],
  addOrthoHardwares: ["POST", "/orthohardwares/Add"],
  addPatientInsurance: ["POST", "/patplans/Add"],
  addRepeatChargeNow: ["POST", "/repeatcharges/{RepeatChargeNum}/AddNow"],
  addRequiredFields: ["POST", "/requiredfields/Add"],
  addSuperFamilyInsurance: ["POST", "/patplans/AddSuperFamilyPlan"],
  addSupplyOrderItems: ["POST", "/supplyorders/{SupplyOrderNum}/AddItems"],
  addToSuperFamily: ["POST", "/patients/{PatNum}/AddToSuperFamily"],
  adjustSupplyStock: ["POST", "/supplies/{SupplyNum}/Adjust"],
  adoptPatientFiles: ["POST", "/documents/Adopt"],
  applyNextInsuranceClaims: ["POST", "/etranss/{EtransNum}/NextInsuranceClaims"],
  applyProcedureCodeImport: ["POST", "/procedurecodes/ApplyImport"],
  applyRecallTypeInterval: ["POST", "/recalltypes/{RecallTypeNum}/ApplyInterval"],
  archiveTaskList: ["POST", "/tasklists/{TaskListNum}/Archive"],
  arriveAppointment: ["POST", "/appointments/{AptNum}/Arrive"],
  assignClaimTrackings: ["POST", "/claimtrackings/Assign"],
  assignCommCallNumber: ["POST", "/comm/calls/{CallNum}/AssignNumber"],
  assignFrontdeskPin: ["POST", "/frontdesk/pins"],
  assignFrontdeskPinMe: ["POST", "/frontdesk/pins/Me/New"],
  assignInsVerifies: ["POST", "/insverifies/Assign"],
  attachClaimsToClaimPayment: ["POST", "/claimpayments/{ClaimPaymentNum}/Attach"],
  attachEob: ["POST", "/eobattaches/Files"],
  attachEraClaim: ["POST", "/etranss/{EtransNum}/AttachClaim"],
  attachLabCases: ["POST", "/labcases/Attach"],
  attachProcedureLab: ["POST", "/procedurelogs/{ProcNum}/AttachLab"],
  autoProcessEra: ["POST", "/etranss/{EtransNum}/AutoProcess"],
  breakAppointment: ["POST", "/appointments/{AptNum}/Break"],
  breakPatientClones: ["POST", "/patients/{PatNum}/BreakClones"],
  calculateClockEventOvertime: ["POST", "/clockevents/Calculate"],
  callPhoneNumber: ["POST", "/programs/{ProgramNum}/PhoneCall"],
  cancelClearinghouseMailing: ["POST", "/clearinghouse/mailings/{MailingNum}/Cancel"],
  cancelFeeToolRun: ["POST", "/fees/ToolRuns/{RunNum}/Cancel"],
  cancelNewAppointment: ["POST", "/appointments/{AptNum}/CancelNew"],
  cancelNewClaim: ["POST", "/claims/{ClaimNum}/CancelNew"],
  cancelNewInsPlanEdit: ["POST", "/patplans/{PatPlanNum}/CancelNew"],
  cancelNewPatient: ["POST", "/patients/{PatNum}/CancelNew"],
  cancelNewProcedure: ["POST", "/procedurelogs/{ProcNum}/CancelNew"],
  cancelPostcardOrder: ["POST", "/postcards/OrderCancel"],
  cancelReportRun: ["POST", "/reportruns/{RunId}/Cancel"],
  cancelUnsavedAppointment: ["POST", "/appointments/CancelUnsaved"],
  cancelWorkflowRun: ["POST", "/workflow/runs/{RunNum}/Cancel"],
  changeAppointmentProvider: ["POST", "/appointments/{AptNum}/ChangeProvider"],
  changeInsPlansFeeSched: ["POST", "/insplans/ChangeFeeSched"],
  changeInsPlansPlanType: ["POST", "/insplans/ChangePlanType"],
  changeProcedureStatuses: ["POST", "/procedurelogs/ChangeStatus"],
  checkCardTerminal: ["POST", "/cardtransactions/CheckTerminal"],
  checkCommTextRecipient: ["POST", "/comm/texts/Check"],
  checkCommTextable: ["GET", "/comm/texts/Check"],
  checkEmailRecipients: ["POST", "/emailmessages/CheckRecipients"],
  checkHieExportFolder: ["POST", "/workflow/hieexport/CheckFolder"],
  checkPaySimpleAchPayment: ["POST", "/paysimple/achpayments/{PayNum}/Check"],
  checkPaySimpleAchPayments: ["POST", "/paysimple/achpayments/Check"],
  checkPostalAddress: ["POST", "/programs/AddressCheck"],
  checkPostcardRecipients: ["POST", "/postcards/Recipients"],
  classifyCommContact: ["POST", "/comm/contacts/{ContactNum}/Classify"],
  cleanInvalidCharacters: ["POST", "/databasemaintenances/InvalidCharacters"],
  cleanNotesWhiteSpace: ["POST", "/databasemaintenances/NotesWhiteSpace"],
  cleanUpFeeScheds: ["POST", "/feescheds/CleanUp"],
  clearBlockouts: ["POST", "/schedules/ClearBlockouts"],
  clearClockEventCalculations: ["POST", "/clockevents/ClearCalculations"],
  clearExpiredInsVerifies: ["POST", "/insverifies/ClearExpired"],
  clearFrontdeskKiosk: ["POST", "/frontdesk/kiosks/{KioskNum}/Clear"],
  clearOldTransactionTexts: ["POST", "/databasemaintenances/OldTransactionTexts"],
  clearSchedules: ["POST", "/schedules/Clear"],
  clearTCodes: ["POST", "/procedurecodes/ClearTCodes"],
  closeFrontdeskKiosk: ["DELETE", "/frontdesk/kiosks/{KioskNum}"],
  closePaidPayPlans: ["POST", "/payplans/ClosePaid"],
  closeWorkstationSessions: ["POST", "/computers/CloseSessions"],
  combineCarriers: ["POST", "/carriers/{CarrierNum}/Combine"],
  combineEmployers: ["POST", "/employers/Combine"],
  completeAppointment: ["POST", "/appointments/{AptNum}/Complete"],
  completeEmailAddressSignIn: ["POST", "/emailaddresses/{EmailAddressNum}/CompleteSignIn"],
  completeProcedureAttachments: ["POST", "/procedurelogs/{ProcNum}/Attachments/Complete"],
  confirmAppointment: ["POST", "/appointments/{AptNum}/Confirm"],
  confirmAppointments: ["POST", "/appointments/ConfirmMany"],
  confirmSupplyMaterials: ["POST", "/supplyprocpendings/Confirm"],
  convertDocumentNote: ["POST", "/documents/{DocNum}/ConvertNote"],
  convertInsPending: ["POST", "/inspendings/{InsPendingNum}/Convert"],
  convertPatientAllergy: ["POST", "/allergies/{AllergyNum}/Convert"],
  convertPatientProblem: ["POST", "/diseases/{DiseaseNum}/Convert"],
  copyAlertCategory: ["POST", "/alertcategories/{AlertCategoryNum}/Copy"],
  copyApptView: ["POST", "/apptviews/{ApptViewNum}/Copy"],
  copyBlockouts: ["POST", "/schedules/CopyBlockouts"],
  copyEvaluationDef: ["POST", "/evaluationdefs/{EvaluationDefNum}/Copy"],
  copyImages: ["POST", "/documents/Copy"],
  copySchedules: ["POST", "/schedules/Copy"],
  copyTask: ["POST", "/tasks/{TaskNum}/Copy"],
  copyUserod: ["POST", "/userods/{UserNum}/Copy"],
  correctMaintRecord: ["POST", "/maintrecords/{MaintRecordNum}/Correct"],
  countCodeSystemCodes: ["GET", "/codesystems/Counts"],
  countCommInbox: ["GET", "/comm/inbox/Count"],
  countPatientsBy: ["GET", "/patients/Counts"],
  countProviderUses: ["GET", "/providers/{ProvNum}/Uses"],
  countUnusedInsPlans: ["GET", "/insplans/Unused"],
  coverPatients: ["POST", "/patplans/Cover"],
  createAccount: ["POST", "/accounts"],
  createAdjustment: ["POST", "/adjustments"],
  createAdjustments: ["POST", "/adjustments/Many"],
  createAllergy: ["POST", "/allergies"],
  createAllergyDef: ["POST", "/allergydefs"],
  createAppointmentRule: ["POST", "/appointmentrules"],
  createAppointmentType: ["POST", "/appointmenttypes"],
  createApptFieldDef: ["POST", "/apptfielddefs"],
  createAutoNote: ["POST", "/autonotes"],
  createAutoNoteControl: ["POST", "/autonotecontrols"],
  createBillingStatements: ["POST", "/workflow/statements/Create"],
  createBlockout: ["POST", "/schedules/Blockout"],
  createCarrier: ["POST", "/carriers"],
  createCert: ["POST", "/certs"],
  createCertEmployee: ["POST", "/certemployees"],
  createChartLetter: ["POST", "/documents/ChartLetters"],
  createClaimPayment: ["POST", "/claimpayments"],
  createClaimPaymentBatch: ["POST", "/claimpayments/Batch"],
  createClaimProcEstimate: ["POST", "/claimprocs/Estimate"],
  createClaimsFromProcedures: ["POST", "/claims/FromProcedures"],
  createClearinghousePayer: ["POST", "/clearinghouse/payers"],
  createCommContact: ["POST", "/comm/contacts"],
  createCommContactPatient: ["POST", "/comm/contacts/{ContactNum}/CreatePatient"],
  createCommNote: ["POST", "/comm/notes"],
  createCommOptOut: ["POST", "/comm/optouts"],
  createCommlog: ["POST", "/commlogs"],
  createCommlogs: ["POST", "/commlogs/Batch"],
  createContact: ["POST", "/contacts"],
  createCounty: ["POST", "/counties"],
  createCovCat: ["POST", "/covcats"],
  createCovSpan: ["POST", "/covspans"],
  createCreditCard: ["POST", "/creditcards"],
  createDefinition: ["POST", "/definitions"],
  createDiscountPlan: ["POST", "/discountplans"],
  createDisease: ["POST", "/diseases"],
  createDiseaseDef: ["POST", "/diseasedefs"],
  createDocument: ["POST", "/documents"],
  createDrugManufacturer: ["POST", "/drugmanufacturers"],
  createDrugUnit: ["POST", "/drugunits"],
  createDunning: ["POST", "/dunnings"],
  createEFormDefs: ["POST", "/eformdefs/SaveNew"],
  createEbill: ["POST", "/ebills"],
  createEduResource: ["POST", "/eduresources"],
  createEhrAmendment: ["POST", "/ehramendments"],
  createEhrAptObs: ["POST", "/ehraptobses"],
  createEhrCarePlan: ["POST", "/ehrcareplans"],
  createEhrMeasureEvent: ["POST", "/ehrmeasureevents"],
  createEhrNotPerformed: ["POST", "/ehrnotperformeds"],
  createEhrProvKey: ["POST", "/ehrprovkeys"],
  createEhrTrigger: ["POST", "/ehrtriggers"],
  createElectID: ["POST", "/electids"],
  createEmailAddress: ["POST", "/emailaddresses"],
  createEmailAttach: ["POST", "/emailattaches"],
  createEmailAutograph: ["POST", "/emailautographs"],
  createEmailMessage: ["POST", "/emailmessages"],
  createEmailTemplate: ["POST", "/emailtemplates"],
  createEmployee: ["POST", "/employees"],
  createEmployer: ["POST", "/employers"],
  createEncounter: ["POST", "/encounters"],
  createEncountersFromProcedures: ["POST", "/encounters/CreateFromProcedures"],
  createEquipment: ["POST", "/equipments"],
  createFamilyHealth: ["POST", "/familyhealths"],
  createFamilyRecallAppointments: ["POST", "/appointments/RecallFamily"],
  createFee: ["POST", "/fees"],
  createFeeSched: ["POST", "/feescheds"],
  createFeeSchedNote: ["POST", "/feeschednotes"],
  createFrontdeskEnrollCode: ["POST", "/frontdesk/devices/EnrollCodes"],
  createImageAdjustPreset: ["POST", "/imageadjustpresets"],
  createImageDraw: ["POST", "/imagedraws"],
  createImagingDevice: ["POST", "/imagingdevices"],
  createIncomeTransfer: ["POST", "/payments/IncomeTransfer"],
  createInsFilingCode: ["POST", "/insfilingcodes"],
  createInsFilingCodeSubtype: ["POST", "/insfilingcodesubtypes"],
  createInsPending: ["POST", "/inspendings"],
  createInstallmentPlan: ["POST", "/installmentplans"],
  createInsuranceAdjustment: ["POST", "/claimprocs/Adjustment"],
  createIntervention: ["POST", "/interventions"],
  createLanguageForeign: ["POST", "/languageforeigns"],
  createLimitedStatement: ["POST", "/statements/Limited"],
  createMaintItemSetup: ["POST", "/maintitems/Setup"],
  createMaintRecord: ["POST", "/maintrecords"],
  createMedication: ["POST", "/medications"],
  createMedicationPat: ["POST", "/medicationpats"],
  createMountFromDef: ["POST", "/mounts/FromDef"],
  createOperatory: ["POST", "/operatories"],
  createOrthoHardwareSpec: ["POST", "/orthohardwarespecs"],
  createOrthoRx: ["POST", "/orthorxs"],
  createPatField: ["POST", "/patfields"],
  createPatRestriction: ["POST", "/patrestrictions"],
  createPatient: ["POST", "/patients"],
  createPatientClone: ["POST", "/patients/{PatNum}/Clone"],
  createPayPeriod: ["POST", "/payperiods"],
  createPayPeriods: ["POST", "/payperiods/CreateMany"],
  createPayPlanTemplate: ["POST", "/payplantemplates"],
  createPayTerminal: ["POST", "/payterminals"],
  createPayorType: ["POST", "/payortypes"],
  createPerioExam: ["POST", "/perioexams"],
  createPlannedAppointment: ["POST", "/appointments/Planned"],
  createPopup: ["POST", "/popups"],
  createProcApptColor: ["POST", "/procapptcolors"],
  createProcButtonQuick: ["POST", "/procbuttonquicks"],
  createProcCodeNote: ["POST", "/proccodenotes"],
  createProcedureCode: ["POST", "/procedurecodes"],
  createProcedureGroupNote: ["POST", "/procedurelogs/GroupNote"],
  createProcedures: ["POST", "/procedurelogs/Batch"],
  createProviderUsers: ["POST", "/userods/CreateForProviders"],
  createReactivation: ["POST", "/reactivations"],
  createRecall: ["POST", "/recalls"],
  createRecallAppointment: ["POST", "/appointments/Recall"],
  createRecallType: ["POST", "/recalltypes"],
  createRefAttach: ["POST", "/refattaches"],
  createReferral: ["POST", "/referrals"],
  createReminderRule: ["POST", "/reminderrules"],
  createReqNeeded: ["POST", "/reqneededs"],
  createRxPat: ["POST", "/rxpats"],
  createSalesTaxAdjustments: ["POST", "/adjustments/SalesTax"],
  createScheduledProcess: ["POST", "/scheduledprocesses"],
  createSchedulingRelease: ["POST", "/scheduling/releases"],
  createSchedulingRule: ["POST", "/scheduling/rules"],
  createSchoolClass: ["POST", "/schoolclasses"],
  createSchoolCourse: ["POST", "/schoolcourses"],
  createScreen: ["POST", "/screens"],
  createSheets: ["POST", "/sheets/SaveNew"],
  createSigButDef: ["POST", "/sigbutdefs"],
  createSigElementDef: ["POST", "/sigelementdefs"],
  createSigMessage: ["POST", "/sigmessages"],
  createSite: ["POST", "/sites"],
  createSpeechDraft: ["POST", "/speech/jobs/{JobNum}/Drafts"],
  createSpeechJob: ["POST", "/speech/jobs"],
  createStateAbbr: ["POST", "/stateabbrs"],
  createStatement: ["POST", "/statements"],
  createStatementDocument: ["POST", "/statements/{StatementNum}/Document"],
  createStatementInvoice: ["POST", "/statements/Invoice"],
  createSupplier: ["POST", "/suppliers"],
  createSupplyNeeded: ["POST", "/supplyneededs"],
  createSupplyOrder: ["POST", "/supplyorders"],
  createSupplyOrders: ["POST", "/supplyorders/CreateMany"],
  createTask: ["POST", "/tasks"],
  createTaskAttachment: ["POST", "/taskattachments"],
  createTaskList: ["POST", "/tasklists"],
  createTaskNote: ["POST", "/tasknotes"],
  createTaskSubscription: ["POST", "/tasksubscriptions"],
  createTimeAdjust: ["POST", "/timeadjusts"],
  createTimeCardRules: ["POST", "/timecardrules/CreateMany"],
  createToothInitial: ["POST", "/toothinitials"],
  createTreatPlan: ["POST", "/treatplans"],
  createUserGroup: ["POST", "/usergroups"],
  createVaccineDef: ["POST", "/vaccinedefs"],
  createWorkflowJob: ["POST", "/workflow/jobs"],
  createWorkflowTemplate: ["POST", "/workflow/templates"],
  createZipCode: ["POST", "/zipcodes"],
  decideWorkflowPredeterminations: ["POST", "/workflow/predeterminations/Decide"],
  decryptEmailMessage: ["POST", "/emailmessages/{EmailMessageNum}/Decrypt"],
  deleteAccount: ["DELETE", "/accounts/{AccountNum}"],
  deleteAdjustment: ["DELETE", "/adjustments/{AdjNum}"],
  deleteAlertCategory: ["DELETE", "/alertcategories/{AlertCategoryNum}"],
  deleteAlertItems: ["POST", "/alertitems/DeleteMany"],
  deleteAllergy: ["DELETE", "/allergies/{AllergyNum}"],
  deleteAllergyDef: ["DELETE", "/allergydefs/{AllergyDefNum}"],
  deleteAppointmentRule: ["DELETE", "/appointmentrules/{AppointmentRuleNum}"],
  deleteAppointmentType: ["DELETE", "/appointmenttypes/{AppointmentTypeNum}"],
  deleteAppointments: ["POST", "/appointments/Remove"],
  deleteApptFieldDef: ["DELETE", "/apptfielddefs/{ApptFieldDefNum}"],
  deleteApptView: ["DELETE", "/apptviews/{ApptViewNum}"],
  deleteAutoCode: ["DELETE", "/autocodes/{AutoCodeNum}"],
  deleteAutoNote: ["DELETE", "/autonotes/{AutoNoteNum}"],
  deleteAutoNoteControl: ["DELETE", "/autonotecontrols/{AutoNoteControlNum}"],
  deleteAutomation: ["DELETE", "/automations/{AutomationNum}"],
  deleteBlockout: ["POST", "/schedules/{ScheduleNum}/DeleteBlockout"],
  deleteCarrier: ["DELETE", "/carriers/{CarrierNum}"],
  deleteCert: ["DELETE", "/certs/{CertNum}"],
  deleteCertEmployee: ["DELETE", "/certemployees/{CertEmployeeNum}"],
  deleteChartLetter: ["DELETE", "/documents/{DocNum}/ChartLetter"],
  deleteChartView: ["DELETE", "/chartviews/{ChartViewNum}"],
  deleteClaimForm: ["DELETE", "/claimforms/{ClaimFormNum}"],
  deleteClaimPayment: ["DELETE", "/claimpayments/{ClaimPaymentNum}"],
  deleteClaimProc: ["DELETE", "/claimprocs/{ClaimProcNum}"],
  deleteClaimWithProcedures: ["POST", "/claims/{ClaimNum}/Delete"],
  deleteClearinghouse: ["DELETE", "/clearinghouses/{ClearinghouseNum}"],
  deleteClockEvent: ["DELETE", "/clockevents/{ClockEventNum}"],
  deleteCommlog: ["DELETE", "/commlogs/{CommlogNum}"],
  deleteComputer: ["DELETE", "/computers/{ComputerNum}"],
  deleteContact: ["DELETE", "/contacts/{ContactNum}"],
  deleteCounty: ["DELETE", "/counties/{CountyNum}"],
  deleteCovSpan: ["DELETE", "/covspans/{CovSpanNum}"],
  deleteCreditCard: ["DELETE", "/creditcards/{CreditCardNum}"],
  deleteDefinition: ["DELETE", "/definitions/{DefNum}"],
  deleteDeposit: ["DELETE", "/deposits/{DepositNum}"],
  deleteDisease: ["DELETE", "/diseases/{DiseaseNum}"],
  deleteDiseaseDef: ["DELETE", "/diseasedefs/{DiseaseDefNum}"],
  deleteDocument: ["DELETE", "/documents/{DocNum}"],
  deleteDrugManufacturer: ["DELETE", "/drugmanufacturers/{DrugManufacturerNum}"],
  deleteDrugUnit: ["DELETE", "/drugunits/{DrugUnitNum}"],
  deleteDunning: ["DELETE", "/dunnings/{DunningNum}"],
  deleteEForm: ["DELETE", "/eforms/{EFormNum}"],
  deleteEFormDef: ["DELETE", "/eformdefs/{EFormDefNum}"],
  deleteEduResource: ["DELETE", "/eduresources/{EduResourceNum}"],
  deleteEhrAmendment: ["DELETE", "/ehramendments/{EhrAmendmentNum}"],
  deleteEhrAmendmentFile: ["DELETE", "/ehramendments/{EhrAmendmentNum}/File"],
  deleteEhrAptObs: ["DELETE", "/ehraptobses/{EhrAptObsNum}"],
  deleteEhrCarePlan: ["DELETE", "/ehrcareplans/{EhrCarePlanNum}"],
  deleteEhrLab: ["DELETE", "/ehrlabs/{EhrLabNum}"],
  deleteEhrMeasureEvent: ["DELETE", "/ehrmeasureevents/{EhrMeasureEventNum}"],
  deleteEhrNotPerformed: ["DELETE", "/ehrnotperformeds/{EhrNotPerformedNum}"],
  deleteEhrProvKey: ["DELETE", "/ehrprovkeys/{EhrProvKeyNum}"],
  deleteEhrSummaryCcd: ["DELETE", "/ehrsummaryccds/{EhrSummaryCcdNum}"],
  deleteEhrTrigger: ["DELETE", "/ehrtriggers/{EhrTriggerNum}"],
  deleteEligibilityRequest: ["POST", "/etranss/{EtransNum}/DeleteEligibility"],
  deleteEmailAddress: ["DELETE", "/emailaddresses/{EmailAddressNum}"],
  deleteEmailAttach: ["DELETE", "/emailattaches/{EmailAttachNum}"],
  deleteEmailAutograph: ["DELETE", "/emailautographs/{EmailAutographNum}"],
  deleteEmailMessage: ["DELETE", "/emailmessages/{EmailMessageNum}"],
  deleteEmailMessagesBefore: ["POST", "/emailmessages/DeleteBefore"],
  deleteEmailTemplate: ["DELETE", "/emailtemplates/{EmailTemplateNum}"],
  deleteEmployee: ["DELETE", "/employees/{EmployeeNum}"],
  deleteEmployer: ["DELETE", "/employers/{EmployerNum}"],
  deleteEncounter: ["DELETE", "/encounters/{EncounterNum}"],
  deleteEobAttach: ["DELETE", "/eobattaches/{EobAttachNum}"],
  deleteEquipment: ["DELETE", "/equipments/{EquipmentNum}"],
  deleteEra: ["POST", "/etranss/{EtransNum}/DeleteEra"],
  deleteEvaluation: ["DELETE", "/evaluations/{EvaluationNum}"],
  deleteEvaluationDef: ["DELETE", "/evaluationdefs/{EvaluationDefNum}"],
  deleteFamilyHealth: ["DELETE", "/familyhealths/{FamilyHealthNum}"],
  deleteFee: ["DELETE", "/fees/{FeeNum}"],
  deleteFeeSchedGroup: ["DELETE", "/feeschedgroups/{FeeSchedGroupNum}"],
  deleteFeeSchedNote: ["DELETE", "/feeschednotes/{FeeSchedNoteNum}"],
  deleteGradingScale: ["DELETE", "/gradingscales/{GradingScaleNum}"],
  deleteHL7Def: ["DELETE", "/hl7defs/{HL7DefNum}"],
  deleteImageAdjustPreset: ["DELETE", "/imageadjustpresets/{ImageAdjustPresetNum}"],
  deleteImageAnalysis: ["DELETE", "/documents/{DocNum}/Analysis"],
  deleteImageDraw: ["DELETE", "/imagedraws/{ImageDrawNum}"],
  deleteImagingDevice: ["DELETE", "/imagingdevices/{ImagingDeviceNum}"],
  deleteInsFilingCode: ["DELETE", "/insfilingcodes/{InsFilingCodeNum}"],
  deleteInsFilingCodeSubtype: ["DELETE", "/insfilingcodesubtypes/{InsFilingCodeSubtypeNum}"],
  deleteInsPending: ["DELETE", "/inspendings/{InsPendingNum}"],
  deleteInsPlan: ["DELETE", "/insplans/{PlanNum}"],
  deleteInsSub: ["DELETE", "/inssubs/{InsSubNum}"],
  deleteInstallmentPlan: ["DELETE", "/installmentplans/{InstallmentPlanNum}"],
  deleteIntervention: ["DELETE", "/interventions/{InterventionNum}"],
  deleteLabCase: ["DELETE", "/labcases/{LabCaseNum}"],
  deleteLaboratory: ["DELETE", "/laboratories/{LaboratoryNum}"],
  deleteLanguageForeign: ["DELETE", "/languageforeigns/{LanguageForeignNum}"],
  deleteLanguages: ["POST", "/languages/Delete"],
  deleteLetterMerge: ["DELETE", "/lettermerges/{LetterMergeNum}"],
  deleteMaintItem: ["DELETE", "/maintitems/{MaintItemNum}"],
  deleteMedLabReport: ["POST", "/medlabs/{MedLabNum}/DeleteReport"],
  deleteMedication: ["DELETE", "/medications/{MedicationNum}"],
  deleteMedicationPat: ["DELETE", "/medicationpats/{MedicationPatNum}"],
  deleteMount: ["DELETE", "/mounts/{MountNum}"],
  deleteMountDef: ["DELETE", "/mountdefs/{MountDefNum}"],
  deleteOldSecurityLogs: ["POST", "/securitylogs/DeleteOld"],
  deleteOrthoCase: ["DELETE", "/orthocases/{OrthoCaseNum}"],
  deleteOrthoHardwareSpec: ["DELETE", "/orthohardwarespecs/{OrthoHardwareSpecNum}"],
  deleteOrthoHardwares: ["POST", "/orthohardwares/Delete"],
  deleteOrthoRx: ["DELETE", "/orthorxs/{OrthoRxNum}"],
  deletePatField: ["DELETE", "/patfields/{PatFieldNum}"],
  deletePatFieldDef: ["DELETE", "/patfielddefs/{PatFieldDefNum}"],
  deletePatPlan: ["DELETE", "/patplans/{PatPlanNum}"],
  deletePatRestriction: ["DELETE", "/patrestrictions/{PatRestrictionNum}"],
  deletePatient: ["DELETE", "/patients/{PatNum}"],
  deletePayPeriod: ["DELETE", "/payperiods/{PayPeriodNum}"],
  deletePayPeriods: ["POST", "/payperiods/DeleteMany"],
  deletePayPlan: ["DELETE", "/payplans/{PayPlanNum}"],
  deletePayPlanCharges: ["POST", "/payplancharges/Delete"],
  deletePaySimpleWebhook: ["POST", "/paysimple/webhooks/Delete"],
  deletePayTerminal: ["DELETE", "/payterminals/{PayTerminalNum}"],
  deletePayment: ["DELETE", "/payments/{PayNum}"],
  deletePayorType: ["DELETE", "/payortypes/{PayorTypeNum}"],
  deletePendingRecurringCharge: ["POST", "/workflow/billingcharges/recurringcharges/{RecurringChargeNum}/DeletePending"],
  deletePerioExam: ["DELETE", "/perioexams/{PerioExamNum}"],
  deletePharmacy: ["DELETE", "/pharmacies/{PharmacyNum}"],
  deleteProcApptColor: ["DELETE", "/procapptcolors/{ProcApptColorNum}"],
  deleteProcButton: ["DELETE", "/procbuttons/{ProcButtonNum}"],
  deleteProcButtonQuick: ["DELETE", "/procbuttonquicks/{ProcButtonQuickNum}"],
  deleteProcCodeNote: ["DELETE", "/proccodenotes/{ProcCodeNoteNum}"],
  deleteProcTP: ["DELETE", "/proctps/{ProcTPNum}"],
  deleteProcedure: ["DELETE", "/procedurelogs/{ProcNum}"],
  deleteProcedureGroupNote: ["DELETE", "/procedurelogs/{ProcNum}/GroupNote"],
  deleteProcedures: ["POST", "/procedurelogs/Remove"],
  deleteProgram: ["DELETE", "/programs/{ProgramNum}"],
  deleteReactivation: ["DELETE", "/reactivations/{ReactivationNum}"],
  deleteRecall: ["DELETE", "/recalls/{RecallNum}"],
  deleteRecallTypeRecalls: ["POST", "/recalltypes/{RecallTypeNum}/DeleteRecalls"],
  deleteReconcile: ["DELETE", "/reconciles/{ReconcileNum}"],
  deleteRefAttach: ["DELETE", "/refattaches/{RefAttachNum}"],
  deleteReferral: ["DELETE", "/referrals/{ReferralNum}"],
  deleteReminderRule: ["DELETE", "/reminderrules/{ReminderRuleNum}"],
  deleteRepeatCharge: ["DELETE", "/repeatcharges/{RepeatChargeNum}"],
  deleteReqNeeded: ["DELETE", "/reqneededs/{ReqNeededNum}"],
  deleteReqStudent: ["DELETE", "/reqstudents/{ReqStudentNum}"],
  deleteRxDef: ["DELETE", "/rxdefs/{RxDefNum}"],
  deleteRxPat: ["DELETE", "/rxpats/{RxNum}"],
  deleteScheduledProcess: ["DELETE", "/scheduledprocesses/{ScheduledProcessNum}"],
  deleteSchedulingRule: ["DELETE", "/scheduling/rules/{RuleNum}"],
  deleteSchoolClass: ["DELETE", "/schoolclasses/{SchoolClassNum}"],
  deleteSchoolCourse: ["DELETE", "/schoolcourses/{SchoolCourseNum}"],
  deleteScreen: ["DELETE", "/screens/{ScreenNum}"],
  deleteScreenGroup: ["DELETE", "/screengroups/{ScreenGroupNum}"],
  deleteSheet: ["DELETE", "/sheets/{SheetNum}"],
  deleteSheetDef: ["DELETE", "/sheetdefs/{SheetDefNum}"],
  deleteSigButDef: ["DELETE", "/sigbutdefs/{SigButDefNum}"],
  deleteSigElementDef: ["DELETE", "/sigelementdefs/{SigElementDefNum}"],
  deleteSite: ["DELETE", "/sites/{SiteNum}"],
  deleteSshHostKey: ["DELETE", "/sshhostkeys/{SshHostKeyNum}"],
  deleteStateAbbr: ["DELETE", "/stateabbrs/{StateAbbrNum}"],
  deleteStatementDocument: ["POST", "/statements/{StatementNum}/DeleteDocument"],
  deleteStatements: ["POST", "/statements/Delete"],
  deleteSupplier: ["DELETE", "/suppliers/{SupplierNum}"],
  deleteSupply: ["DELETE", "/supplies/{SupplyNum}"],
  deleteSupplyCountLine: ["DELETE", "/supplycountlines/{SupplyCountLineNum}"],
  deleteSupplyNeeded: ["DELETE", "/supplyneededs/{SupplyNeededNum}"],
  deleteSupplyOrder: ["DELETE", "/supplyorders/{SupplyOrderNum}"],
  deleteSupplyOrderItem: ["DELETE", "/supplyorderitems/{SupplyOrderItemNum}"],
  deleteTask: ["DELETE", "/tasks/{TaskNum}"],
  deleteTaskAttachment: ["DELETE", "/taskattachments/{TaskAttachmentNum}"],
  deleteTaskHistory: ["POST", "/taskhists/DeleteBefore"],
  deleteTaskList: ["DELETE", "/tasklists/{TaskListNum}"],
  deleteTaskNote: ["DELETE", "/tasknotes/{TaskNoteNum}"],
  deleteTaskSubscription: ["DELETE", "/tasksubscriptions/{TaskSubscriptionNum}"],
  deleteTimeAdjust: ["DELETE", "/timeadjusts/{TimeAdjustNum}"],
  deleteTimeCardRule: ["DELETE", "/timecardrules/{TimeCardRuleNum}"],
  deleteToothInitial: ["DELETE", "/toothinitials/{ToothInitialNum}"],
  deleteTransaction: ["DELETE", "/transactions/{TransactionNum}"],
  deleteTreatPlan: ["DELETE", "/treatplans/{TreatPlanNum}"],
  deleteUnusedEmployees: ["POST", "/employees/DeleteUnused"],
  deleteUserGroup: ["DELETE", "/usergroups/{UserGroupNum}"],
  deleteVaccineDef: ["DELETE", "/vaccinedefs/{VaccineDefNum}"],
  deleteVaccinePat: ["DELETE", "/vaccinepats/{VaccinePatNum}"],
  deleteVitalsign: ["DELETE", "/vitalsigns/{VitalsignNum}"],
  deleteWorkflowJob: ["DELETE", "/workflow/jobs/{JobNum}"],
  deleteWorkflowTemplate: ["DELETE", "/workflow/templates/{TemplateNum}"],
  deleteZipCode: ["DELETE", "/zipcodes/{ZipCodeNum}"],
  detachClaimsFromClaimPayment: ["POST", "/claimpayments/{ClaimPaymentNum}/Detach"],
  detachEraClaim: ["POST", "/etranss/{EtransNum}/DetachClaim"],
  detachInvalidPayPlanPayments: ["POST", "/payments/DetachInvalidPayPlans"],
  detachProcedureLab: ["POST", "/procedurelogs/{ProcNum}/DetachLab"],
  disableFrontdeskPin: ["POST", "/frontdesk/pins/{PinNum}/Disable"],
  disbandSuperFamily: ["POST", "/patients/{PatNum}/DisbandSuperFamily"],
  discardDocumentFile: ["POST", "/documents/Files/Discard"],
  discardSpeechJob: ["POST", "/speech/jobs/{JobNum}/Discard"],
  discardSupplyCount: ["POST", "/supplycounts/{SupplyCountNum}/Discard"],
  discountProcedures: ["POST", "/procedurelogs/Discount"],
  dropDiscountPlanSub: ["POST", "/discountplansubs/{DiscountSubNum}/Drop"],
  dropImageIntoMount: ["POST", "/mounts/{MountNum}/Drop"],
  ensureProgramLinks: ["POST", "/programs/Ensure"],
  estimatePostcards: ["POST", "/postcards/Estimate"],
  fileCapture: ["POST", "/documents/Captures"],
  fillDiseaseDefSnomedCodes: ["POST", "/diseasedefs/FillSnomedCodes"],
  fillEForm: ["POST", "/eforms/Fill"],
  fillSheet: ["POST", "/sheets/Fill"],
  fillSheets: ["POST", "/sheets/FillMany"],
  finalizeClaimPaymentDates: ["POST", "/claimpayments/{ClaimPaymentNum}/FinalizeDates"],
  finalizeEraPayment: ["POST", "/etranss/{EtransNum}/Finalize"],
  findCommPhoneNumber: ["POST", "/comm/contacts/Match"],
  findOrCreateMedication: ["POST", "/medications/FindOrCreate"],
  finishTask: ["POST", "/tasks/{TaskNum}/Done"],
  fixInsurancePayments: ["POST", "/claimpayments/Fix"],
  getAccountCharges: ["GET", "/accountmodules/{PatNum}/Charges"],
  getAccountModule: ["GET", "/accountmodules/{PatNum}"],
  getAccountRegister: ["GET", "/accounts/{AccountNum}/Register"],
  getAccountingSetup: ["GET", "/accountingautopays/Setup"],
  getAdjustment: ["GET", "/adjustments/{AdjNum}"],
  getAdjustmentEdit: ["GET", "/adjustments/{AdjNum}/Edit"],
  getAgingRunProgress: ["GET", "/accountmodules/RunAging"],
  getAlertCategory: ["GET", "/alertcategories/{AlertCategoryNum}"],
  getAllAppointmentTypes: ["GET", "/appointmenttypes/All"],
  getAllCodeGroups: ["GET", "/codegroups/All"],
  getAllDiseaseDefs: ["GET", "/diseasedefs/All"],
  getAllDisplayReports: ["GET", "/displayreports/All"],
  getAllFieldDefLinks: ["GET", "/fielddeflinks/All"],
  getAllHieClinics: ["GET", "/hieclinics/All"],
  getAllOperatorys: ["GET", "/operatories/All"],
  getAllQuickPasteNotes: ["GET", "/quickpastecats/All"],
  getAllReqNeededs: ["GET", "/reqneededs/All"],
  getAllergy: ["GET", "/allergies/{AllergyNum}"],
  getAllergyDef: ["GET", "/allergydefs/{AllergyDefNum}"],
  getAppointment: ["GET", "/appointments/{AptNum}"],
  getAppointmentEdit: ["GET", "/appointments/{AptNum}/Edit"],
  getAppointmentPeriod: ["GET", "/appointments/Period"],
  getAppointmentRule: ["GET", "/appointmentrules/{AppointmentRuleNum}"],
  getAppointmentType: ["GET", "/appointmenttypes/{AppointmentTypeNum}"],
  getApptFieldDef: ["GET", "/apptfielddefs/{ApptFieldDefNum}"],
  getApptViewWhole: ["GET", "/apptviews/{ApptViewNum}/Whole"],
  getAuditTrail: ["GET", "/audit/trail"],
  getAuthMe: ["GET", "/auth/me"],
  getAutoCodeWhole: ["GET", "/autocodes/{AutoCodeNum}/Whole"],
  getAutoNote: ["GET", "/autonotes/{AutoNoteNum}"],
  getAutoNoteControl: ["GET", "/autonotecontrols/{AutoNoteControlNum}"],
  getAutomationWhole: ["GET", "/automations/{AutomationNum}/Whole"],
  getBackupStatus: ["GET", "/backups/Status"],
  getBillingChargeRun: ["GET", "/workflow/billingchargeruns/{RunNum}"],
  getBillingList: ["GET", "/statements/BillingList"],
  getCapabilities: ["GET", "/capabilities"],
  getCardTransaction: ["GET", "/cardtransactions/{CardTransactionNum}"],
  getCarrier: ["GET", "/carriers/{CarrierNum}"],
  getCert: ["GET", "/certs/{CertNum}"],
  getCertEmployee: ["GET", "/certemployees/{CertEmployeeNum}"],
  getChartHealthHistory: ["GET", "/chartmodules/{PatNum}/HealthHistory"],
  getChartLetter: ["GET", "/documents/{DocNum}/ChartLetter"],
  getChartModule: ["GET", "/chartmodules/{PatNum}"],
  getChartViewWhole: ["GET", "/chartviews/{ChartViewNum}/Whole"],
  getClaimAttachFile: ["GET", "/claimattaches/{ClaimAttachNum}/File"],
  getClaimEdit: ["GET", "/claims/{ClaimNum}/Edit"],
  getClaimEditLock: ["GET", "/claims/{ClaimNum}/EditLock"],
  getClaimForm: ["GET", "/claimforms/{ClaimFormNum}"],
  getClaimFormWhole: ["GET", "/claimforms/{ClaimFormNum}/Whole"],
  getClaimHistory: ["GET", "/claims/History"],
  getClaimPaymentEdit: ["GET", "/claimpayments/{ClaimPaymentNum}/Edit"],
  getClaimProc: ["GET", "/claimprocs/{ClaimProcNum}"],
  getClaimProcEditData: ["GET", "/claimprocs/{ClaimProcNum}/EditData"],
  getClaimTracking: ["GET", "/claimtrackings/{ClaimTrackingNum}"],
  getClaimsOwner: ["GET", "/claims/Owner"],
  getClaimsToSend: ["GET", "/claims/ToSend"],
  getClearinghouse: ["GET", "/clearinghouses/{ClearinghouseNum}"],
  getClearinghouseDelivery: ["GET", "/clearinghouse/deliveries/{DeliveryNum}"],
  getClearinghouseEdit: ["GET", "/clearinghouses/{ClearinghouseNum}/Edit"],
  getClearinghouseIntervention: ["GET", "/clearinghouse/interventions/{InterventionNum}"],
  getClearinghouseMailingDocument: ["GET", "/clearinghouse/mailings/{MailingNum}/document"],
  getClearinghousePayer: ["GET", "/clearinghouse/payers/{PayerNum}"],
  getClinicWhole: ["GET", "/clinics/{ClinicNum}/Whole"],
  getClockEventTimecard: ["GET", "/clockevents/Timecard"],
  getCodeGroupsReset: ["GET", "/codegroups/Reset"],
  getCommCall: ["GET", "/comm/calls/{CallNum}"],
  getCommCallRecording: ["GET", "/comm/calls/{CallNum}/recording"],
  getCommContact: ["GET", "/comm/contacts/{ContactNum}"],
  getCommNote: ["GET", "/comm/notes/{NoteNum}"],
  getCommSettings: ["GET", "/comm/settings"],
  getCommStatus: ["GET", "/comm/status"],
  getCommTextMedia: ["GET", "/comm/texts/{TextNum}/media/{MediaIndex}"],
  getCommVoicemailAudio: ["GET", "/comm/voicemails/{VoicemailNum}/audio"],
  getCommlog: ["GET", "/commlogs/{CommlogNum}"],
  getComputer: ["GET", "/computers/{ComputerNum}"],
  getContact: ["GET", "/contacts/{ContactNum}"],
  getCounty: ["GET", "/counties/{CountyNum}"],
  getCovCat: ["GET", "/covcats/{CovCatNum}"],
  getCovSpan: ["GET", "/covspans/{CovSpanNum}"],
  getCreditCard: ["GET", "/creditcards/{CreditCardNum}"],
  getDashboardGroup: ["GET", "/dashboardlayouts/Groups/{DashboardGroupName}"],
  getDefinition: ["GET", "/definitions/{DefNum}"],
  getDepositList: ["GET", "/deposits/List"],
  getDepositWhole: ["GET", "/deposits/{DepositNum}/Whole"],
  getDiscountPlan: ["GET", "/discountplans/{DiscountPlanNum}"],
  getDisease: ["GET", "/diseases/{DiseaseNum}"],
  getDiseaseDef: ["GET", "/diseasedefs/{DiseaseDefNum}"],
  getDisplayFieldsOfCategory: ["GET", "/displayfields/Categories/{Category}"],
  getDocumentFile: ["GET", "/documents/{DocNum}/File"],
  getDocumentSignature: ["GET", "/documents/{DocNum}/Signature"],
  getDocumentStore: ["GET", "/documents/Store"],
  getDocumentThumbnail: ["GET", "/documents/{DocNum}/Thumbnail"],
  getDocumentView: ["GET", "/documents/{DocNum}/View"],
  getDrugManufacturer: ["GET", "/drugmanufacturers/{DrugManufacturerNum}"],
  getDrugUnit: ["GET", "/drugunits/{DrugUnitNum}"],
  getDunning: ["GET", "/dunnings/{DunningNum}"],
  getEForm: ["GET", "/eforms/{EFormNum}"],
  getEFormDefWhole: ["GET", "/eformdefs/{EFormDefNum}/Whole"],
  getEFormWhole: ["GET", "/eforms/{EFormNum}/Whole"],
  getEbill: ["GET", "/ebills/{EbillNum}"],
  getEduResource: ["GET", "/eduresources/{EduResourceNum}"],
  getEhrAmendment: ["GET", "/ehramendments/{EhrAmendmentNum}"],
  getEhrAmendmentFile: ["GET", "/ehramendments/{EhrAmendmentNum}/File"],
  getEhrAptObs: ["GET", "/ehraptobses/{EhrAptObsNum}"],
  getEhrCarePlan: ["GET", "/ehrcareplans/{EhrCarePlanNum}"],
  getEhrLabWhole: ["GET", "/ehrlabs/{EhrLabNum}/Whole"],
  getEhrMeasureEvent: ["GET", "/ehrmeasureevents/{EhrMeasureEventNum}"],
  getEhrNotPerformed: ["GET", "/ehrnotperformeds/{EhrNotPerformedNum}"],
  getEhrPatient: ["GET", "/ehrpatients/{PatNum}"],
  getEhrProvKey: ["GET", "/ehrprovkeys/{EhrProvKeyNum}"],
  getEhrSummaryCcd: ["GET", "/ehrsummaryccds/{EhrSummaryCcdNum}"],
  getEhrTrigger: ["GET", "/ehrtriggers/{EhrTriggerNum}"],
  getElectID: ["GET", "/electids/{ElectIDNum}"],
  getEmailAddress: ["GET", "/emailaddresses/{EmailAddressNum}"],
  getEmailAddressSignIn: ["GET", "/emailaddresses/{EmailAddressNum}/SignIn"],
  getEmailAttach: ["GET", "/emailattaches/{EmailAttachNum}"],
  getEmailAttachFile: ["GET", "/emailattaches/{EmailAttachNum}/File"],
  getEmailAutograph: ["GET", "/emailautographs/{EmailAutographNum}"],
  getEmailMessage: ["GET", "/emailmessages/{EmailMessageNum}"],
  getEmailTemplate: ["GET", "/emailtemplates/{EmailTemplateNum}"],
  getEmployee: ["GET", "/employees/{EmployeeNum}"],
  getEmployer: ["GET", "/employers/{EmployerNum}"],
  getEncounter: ["GET", "/encounters/{EncounterNum}"],
  getEobAttach: ["GET", "/eobattaches/{EobAttachNum}"],
  getEobFile: ["GET", "/eobattaches/{EobAttachNum}/File"],
  getEquipment: ["GET", "/equipments/{EquipmentNum}"],
  getEraAutoProcessedReport: ["GET", "/etrans835s/AutoProcessed"],
  getEraClaimChoices: ["GET", "/etranss/{EtransNum}/ClaimChoices"],
  getEraEdit: ["GET", "/etranss/{EtransNum}/Era"],
  getEraList: ["GET", "/etrans835s/List"],
  getEtransEdit: ["GET", "/etranss/{EtransNum}/Edit"],
  getEtransMessageText: ["GET", "/etransmessagetexts/{EtransMessageTextNum}"],
  getEvaluationDefWhole: ["GET", "/evaluationdefs/{EvaluationDefNum}/Whole"],
  getEvaluationWhole: ["GET", "/evaluations/{EvaluationNum}/Whole"],
  getFamilyModule: ["GET", "/familymodules/{PatNum}"],
  getFee: ["GET", "/fees/{FeeNum}"],
  getFeeSched: ["GET", "/feescheds/{FeeSchedNum}"],
  getFeeSchedGroup: ["GET", "/feeschedgroups/{FeeSchedGroupNum}"],
  getFeeSchedNote: ["GET", "/feeschednotes/{FeeSchedNoteNum}"],
  getFeeToolRun: ["GET", "/fees/ToolRuns/{RunNum}"],
  getFrontdeskDevice: ["GET", "/frontdesk/devices/{DeviceNum}"],
  getFrontdeskPinMe: ["GET", "/frontdesk/pins/Me"],
  getGradingScaleWhole: ["GET", "/gradingscales/{GradingScaleNum}/Whole"],
  getHL7DefWhole: ["GET", "/hl7defs/{HL7DefNum}/Whole"],
  getHL7Msg: ["GET", "/hl7msgs/{HL7MsgNum}"],
  getHealth: ["GET", "/health"],
  getImageAdjustPreset: ["GET", "/imageadjustpresets/{ImageAdjustPresetNum}"],
  getImageDraw: ["GET", "/imagedraws/{ImageDrawNum}"],
  getImagesModule: ["GET", "/imagesmodules/{PatNum}"],
  getImagesToChoose: ["GET", "/patients/{PatNum}/ImagesToChoose"],
  getImagingDevice: ["GET", "/imagingdevices/{ImagingDeviceNum}"],
  getInsFilingCode: ["GET", "/insfilingcodes/{InsFilingCodeNum}"],
  getInsFilingCodeSubtype: ["GET", "/insfilingcodesubtypes/{InsFilingCodeSubtypeNum}"],
  getInsPending: ["GET", "/inspendings/{InsPendingNum}"],
  getInsPlan: ["GET", "/insplans/{PlanNum}"],
  getInsPlanBenefitNotes: ["GET", "/insplans/{PlanNum}/BenefitNotes"],
  getInsPlanEdit: ["GET", "/insplans/{PlanNum}/Edit"],
  getInsPlanMoveRun: ["GET", "/insplans/MoveRuns/{RunNum}"],
  getInsPlansToChoose: ["GET", "/patients/{PatNum}/InsPlansToChoose"],
  getInsSub: ["GET", "/inssubs/{InsSubNum}"],
  getInsSubUse: ["GET", "/inssubs/{InsSubNum}/Use"],
  getInstallmentPlan: ["GET", "/installmentplans/{InstallmentPlanNum}"],
  getIntervention: ["GET", "/interventions/{InterventionNum}"],
  getLabCaseEdit: ["GET", "/labcases/{LabCaseNum}/Edit"],
  getLabTurnaroundDueDate: ["GET", "/labturnarounds/{LabTurnaroundNum}/DueDate"],
  getLaboratoryWhole: ["GET", "/laboratories/{LaboratoryNum}/Whole"],
  getLanguageForeign: ["GET", "/languageforeigns/{LanguageForeignNum}"],
  getLetterMergeData: ["GET", "/lettermerges/{LetterMergeNum}/Data"],
  getLetterMergeWhole: ["GET", "/lettermerges/{LetterMergeNum}/Whole"],
  getMaintBoard: ["GET", "/maintitems/Board"],
  getMaintItemWhole: ["GET", "/maintitems/{MaintItemNum}/Whole"],
  getMaintRecord: ["GET", "/maintrecords/{MaintRecordNum}"],
  getMaintRecordValueFile: ["GET", "/maintrecordvalues/{MaintRecordValueNum}/File"],
  getMaintStepPicture: ["GET", "/maintsteps/{MaintStepNum}/Picture"],
  getMedLabMessage: ["GET", "/medlabs/{MedLabNum}/Message"],
  getMedLabReport: ["GET", "/medlabs/{MedLabNum}/Report"],
  getMedLabResultHistory: ["GET", "/medlabresults/{MedLabResultNum}/History"],
  getMedicalHistory: ["GET", "/chartmodules/{PatNum}/MedicalHistory"],
  getMedication: ["GET", "/medications/{MedicationNum}"],
  getMountDefWhole: ["GET", "/mountdefs/{MountDefNum}/Whole"],
  getMountThumbnail: ["GET", "/mounts/{MountNum}/Thumbnail"],
  getMountView: ["GET", "/mounts/{MountNum}/View"],
  getMyAlertItems: ["GET", "/alertitems/Mine"],
  getMyTasks: ["GET", "/tasks/Mine"],
  getNewAdjustmentEdit: ["GET", "/adjustments/NewEdit"],
  getNewAppointmentEdit: ["GET", "/appointments/NewEdit"],
  getNewDepositEdit: ["GET", "/deposits/NewEdit"],
  getNewPayPlanEdit: ["GET", "/payplans/NewEdit"],
  getNewPaymentEdit: ["GET", "/payments/NewEdit"],
  getNewRxPatEdit: ["GET", "/rxpats/NewEditData"],
  getNextChartNumber: ["GET", "/patients/NextChartNumber"],
  getNextCheckNumber: ["GET", "/journalentries/NextCheckNumber"],
  getOperatory: ["GET", "/operatories/{OperatoryNum}"],
  getOrthoCaseEdit: ["GET", "/orthocases/{OrthoCaseNum}/Edit"],
  getOrthoChartLock: ["GET", "/patientnotes/{PatNum}/OrthoLock"],
  getOrthoChartWindow: ["GET", "/patients/{PatNum}/OrthoChart"],
  getOrthoHardware: ["GET", "/orthohardwares/{OrthoHardwareNum}"],
  getOrthoHardwareSpec: ["GET", "/orthohardwarespecs/{OrthoHardwareSpecNum}"],
  getOrthoRx: ["GET", "/orthorxs/{OrthoRxNum}"],
  getPatField: ["GET", "/patfields/{PatFieldNum}"],
  getPatFieldDefWhole: ["GET", "/patfielddefs/{PatFieldDefNum}/Whole"],
  getPatPlan: ["GET", "/patplans/{PatPlanNum}"],
  getPatRestriction: ["GET", "/patrestrictions/{PatRestrictionNum}"],
  getPatient: ["GET", "/patients/{PatNum}"],
  getPatientAppointments: ["GET", "/patients/{PatNum}/AppointmentsShown"],
  getPatientDashboard: ["GET", "/patients/{PatNum}/Dashboard"],
  getPatientEdit: ["GET", "/patients/{PatNum}/Edit"],
  getPatientFamily: ["GET", "/patients/{PatNum}/Family"],
  getPatientFormImport: ["GET", "/patients/{PatNum}/FormImport"],
  getPatientForms: ["GET", "/patients/{PatNum}/Forms"],
  getPatientInsuranceSummary: ["GET", "/patplans/Summary"],
  getPatientKioskForms: ["GET", "/patients/{PatNum}/KioskForms"],
  getPatientMergedInto: ["GET", "/patients/{PatNum}/MergedInto"],
  getPatientNote: ["GET", "/patientnotes/{PatNum}"],
  getPatientReferrals: ["GET", "/patients/{PatNum}/Referrals"],
  getPatientsToMerge: ["GET", "/patients/Merge"],
  getPayPeriod: ["GET", "/payperiods/{PayPeriodNum}"],
  getPayPlanCharge: ["GET", "/payplancharges/{PayPlanChargeNum}"],
  getPayPlanEdit: ["GET", "/payplans/{PayPlanNum}/Edit"],
  getPayPlanTemplate: ["GET", "/payplantemplates/{PayPlanTemplateNum}"],
  getPayTerminal: ["GET", "/payterminals/{PayTerminalNum}"],
  getPaymentEdit: ["GET", "/payments/{PayNum}/Edit"],
  getPayorType: ["GET", "/payortypes/{PayorTypeNum}"],
  getPerioChart: ["GET", "/patients/{PatNum}/PerioChart"],
  getPharmacyWhole: ["GET", "/pharmacies/{PharmacyNum}/Whole"],
  getPostcardCheck: ["GET", "/postcards/RecipientCheck"],
  getPostcards: ["GET", "/postcards"],
  getPracticeFile: ["GET", "/practicefiles/File"],
  getProcApptColor: ["GET", "/procapptcolors/{ProcApptColorNum}"],
  getProcButtonQuick: ["GET", "/procbuttonquicks/{ProcButtonQuickNum}"],
  getProcButtonWhole: ["GET", "/procbuttons/{ProcButtonNum}/Whole"],
  getProcCodeNote: ["GET", "/proccodenotes/{ProcCodeNoteNum}"],
  getProcedure: ["GET", "/procedurelogs/{ProcNum}"],
  getProcedureAmounts: ["GET", "/procedurelogs/Amounts"],
  getProcedureAttachments: ["GET", "/procedurelogs/{ProcNum}/Attachments"],
  getProcedureCode: ["GET", "/procedurecodes/{CodeNum}"],
  getProcedureCodeWhole: ["GET", "/procedurecodes/{CodeNum}/Whole"],
  getProcedureEditData: ["GET", "/procedurelogs/{ProcNum}/EditData"],
  getProcedureGroupNote: ["GET", "/procedurelogs/{ProcNum}/GroupNote"],
  getProcedureInsuranceHistoryEdit: ["GET", "/procedurelogs/InsuranceHistory/Edit"],
  getProgramWhole: ["GET", "/programs/{ProgramNum}/Whole"],
  getProviderWhole: ["GET", "/providers/{ProvNum}/Whole"],
  getReactivation: ["GET", "/reactivations/{ReactivationNum}"],
  getRecall: ["GET", "/recalls/{RecallNum}"],
  getRecallSynchProgress: ["GET", "/recalls/SynchAll"],
  getRecallType: ["GET", "/recalltypes/{RecallTypeNum}"],
  getRecallUndoCount: ["GET", "/commlogs/RecallUndoCount"],
  getReconcileEdit: ["GET", "/reconciles/Edit"],
  getRecordAuditTrail: ["GET", "/audit/trail/Record"],
  getRecordNames: ["POST", "/records/Names"],
  getRecordsForSheet: ["GET", "/patients/{PatNum}/RecordsForSheet"],
  getReferenceData: ["GET", "/referencedata"],
  getReferral: ["GET", "/referrals/{ReferralNum}"],
  getReferralWhole: ["GET", "/referrals/{ReferralNum}/Whole"],
  getReminderRule: ["GET", "/reminderrules/{ReminderRuleNum}"],
  getRepeatCharge: ["GET", "/repeatcharges/{RepeatChargeNum}"],
  getReportRun: ["GET", "/reportruns/{RunId}"],
  getReqNeeded: ["GET", "/reqneededs/{ReqNeededNum}"],
  getReqStudent: ["GET", "/reqstudents/{ReqStudentNum}"],
  getRequiredFieldConditions: ["GET", "/requiredfields/{RequiredFieldNum}/Conditions/{ConditionType}"],
  getRxDefWhole: ["GET", "/rxdefs/{RxDefNum}/Whole"],
  getRxPat: ["GET", "/rxpats/{RxNum}"],
  getRxPatEdit: ["GET", "/rxpats/{RxNum}/EditData"],
  getScheduleBlock: ["GET", "/schedules/{ScheduleNum}/Block"],
  getScheduleDay: ["GET", "/schedules/Day"],
  getScheduleMonth: ["GET", "/schedules/Period"],
  getScheduledProcess: ["GET", "/scheduledprocesses/{ScheduledProcessNum}"],
  getSchedulingRelease: ["GET", "/scheduling/releases/{ReleaseNum}"],
  getSchedulingRule: ["GET", "/scheduling/rules/{RuleNum}"],
  getSchoolClass: ["GET", "/schoolclasses/{SchoolClassNum}"],
  getSchoolCourse: ["GET", "/schoolcourses/{SchoolCourseNum}"],
  getScreen: ["GET", "/screens/{ScreenNum}"],
  getScreenGroupEdit: ["GET", "/screengroups/{ScreenGroupNum}/Edit"],
  getServerInfo: ["GET", "/computers/Server"],
  getSettingValues: ["GET", "/settings/values"],
  getSettingsCatalog: ["GET", "/settings/catalog"],
  getSheet: ["GET", "/sheets/{SheetNum}"],
  getSheetDefWhole: ["GET", "/sheetdefs/{SheetDefNum}/Whole"],
  getSheetWhole: ["GET", "/sheets/{SheetNum}/Whole"],
  getSigButDef: ["GET", "/sigbutdefs/{SigButDefNum}"],
  getSigElementDef: ["GET", "/sigelementdefs/{SigElementDefNum}"],
  getSigMessage: ["GET", "/sigmessages/{SigMessageNum}"],
  getSite: ["GET", "/sites/{SiteNum}"],
  getSpeechJob: ["GET", "/speech/jobs/{JobNum}"],
  getSpeechQueue: ["GET", "/speech/jobs/Queue"],
  getSpeechTranscriber: ["GET", "/speech/transcriber"],
  getSshHostKey: ["GET", "/sshhostkeys/{SshHostKeyNum}"],
  getStateAbbr: ["GET", "/stateabbrs/{StateAbbrNum}"],
  getStatement: ["GET", "/statements/{StatementNum}"],
  getStatementCsv: ["GET", "/workflow/statements/{StatementNum}/csv"],
  getStatementEdit: ["GET", "/statements/{StatementNum}/Edit"],
  getStatementMailingDocument: ["GET", "/workflow/statementmailings/{MailingNum}/document"],
  getStatementPdf: ["GET", "/workflow/statements/{StatementNum}/pdf"],
  getStatementRun: ["GET", "/workflow/statementruns/{RunNum}"],
  getStatementRunFile: ["GET", "/workflow/statementruns/{RunNum}/files/{FileNum}"],
  getSupplyCountLine: ["GET", "/supplycountlines/{SupplyCountLineNum}"],
  getSupplyCountOpen: ["GET", "/supplycounts/Open"],
  getSupplyMaterials: ["GET", "/supplyprocpendings/Materials"],
  getSupplyOrderWhole: ["GET", "/supplyorders/{SupplyOrderNum}/Whole"],
  getSupplyStock: ["GET", "/supplies/{SupplyNum}/Stock"],
  getSupplyUsageReport: ["GET", "/supplyledgers/UsageReport"],
  getSystemProgramLink: ["GET", "/programlinks/{ProgramNum}"],
  getTaskAttachment: ["GET", "/taskattachments/{TaskAttachmentNum}"],
  getTaskEdit: ["GET", "/tasks/{TaskNum}/Edit"],
  getTaskList: ["GET", "/tasklists/{TaskListNum}"],
  getTaskListTree: ["GET", "/tasklists/Tree"],
  getTaskNote: ["GET", "/tasknotes/{TaskNoteNum}"],
  getTaskSubscription: ["GET", "/tasksubscriptions/{TaskSubscriptionNum}"],
  getTaskView: ["GET", "/tasks/View"],
  getTimeCardRule: ["GET", "/timecardrules/{TimeCardRuleNum}"],
  getToothInitial: ["GET", "/toothinitials/{ToothInitialNum}"],
  getTransactionEdit: ["GET", "/transactions/{TransactionNum}/Edit"],
  getTransactionInvoice: ["GET", "/transactioninvoices/{TransactionInvoiceNum}"],
  getTransworldMessage: ["GET", "/transworld/history/{TsiTransLogNum}/Message"],
  getTreatPlan: ["GET", "/treatplans/{TreatPlanNum}"],
  getTreatPlanEdit: ["GET", "/patients/{PatNum}/TreatPlanEdit"],
  getTreatPlanModule: ["GET", "/treatplanmodules/{PatNum}"],
  getUserGroup: ["GET", "/usergroups/{UserGroupNum}"],
  getUserodWhole: ["GET", "/userods/{UserNum}/Whole"],
  getVaccineDef: ["GET", "/vaccinedefs/{VaccineDefNum}"],
  getVaccinePatWhole: ["GET", "/vaccinepats/{VaccinePatNum}/Whole"],
  getWaitingRoom: ["GET", "/appointments/WaitingRoom"],
  getWorkflowCalendar: ["GET", "/workflow/calendar"],
  getWorkflowJob: ["GET", "/workflow/jobs/{JobNum}"],
  getWorkflowSending: ["GET", "/workflow/sending"],
  getWorkflowTemplate: ["GET", "/workflow/templates/{TemplateNum}"],
  getZipCode: ["GET", "/zipcodes/{ZipCodeNum}"],
  giveBackClaimEditLock: ["POST", "/claims/{ClaimNum}/GiveBackEditLock"],
  groupImagesIntoMount: ["POST", "/mounts/Group"],
  groupProcMultiVisits: ["POST", "/procmultivisits/Group"],
  handleCommInboxContact: ["POST", "/comm/inbox/{ContactNum}/Handle"],
  hideUnusedFeeScheds: ["POST", "/feescheds/HideUnused"],
  hideUnusedInsPlans: ["POST", "/insplans/HideUnused"],
  importAutoNotes: ["POST", "/autonotes/Import"],
  importCpts: ["POST", "/cpts/Import"],
  importEmailAddressCertificate: ["POST", "/emailaddresses/{EmailAddressNum}/Certificates"],
  importEmailTrustAnchor: ["POST", "/emailaddresses/TrustAnchors"],
  importHealthHistory: ["POST", "/chartmodules/{PatNum}/HealthHistory/Import"],
  importInsPlanMember: ["POST", "/insplans/ImportMember"],
  importMedications: ["POST", "/medications/Import"],
  importPatientForm: ["POST", "/patients/{PatNum}/ImportForm"],
  importPdmpCertificate: ["POST", "/programs/PdmpCertificate"],
  importXChargeTransactions: ["POST", "/xchargetransactions/Import"],
  invalidateProcedure: ["POST", "/procedurelogs/{ProcNum}/Invalidate"],
  issueDynamicPayPlanCharges: ["POST", "/payplans/{PayPlanNum}/IssueCharges"],
  issueNextPayPlanCharge: ["POST", "/payplans/{PayPlanNum}/IssueNextCharge"],
  keepClaimEditLock: ["POST", "/claims/{ClaimNum}/KeepEditLock"],
  leaveCardTransaction: ["POST", "/cardtransactions/{CardTransactionNum}/Leave"],
  linkCommContactPatient: ["POST", "/comm/contacts/{ContactNum}/LinkPatient"],
  listAccountChoices: ["GET", "/accounts/Choices"],
  listAdjustments: ["GET", "/adjustments"],
  listAllergyDefs: ["GET", "/allergydefs"],
  listAppointmentRules: ["GET", "/appointmentrules"],
  listAppointmentWorklist: ["GET", "/appointments/Worklist"],
  listAppointments: ["GET", "/appointments"],
  listAuthSessions: ["GET", "/auth/sessions"],
  listAutomationsToRun: ["GET", "/automations/ToRun"],
  listBenefits: ["GET", "/benefits"],
  listCDSPermissions: ["GET", "/cdspermissions"],
  listCardTerminals: ["POST", "/cardtransactions/Terminals"],
  listCardTransactions: ["GET", "/cardtransactions"],
  listCareCreditResponses: ["GET", "/carecredit/responses"],
  listCarriersShown: ["GET", "/carriers/Shown"],
  listCdcrecs: ["GET", "/cdcrecs"],
  listCertEmployees: ["GET", "/certemployees"],
  listCerts: ["GET", "/certs"],
  listChartLetters: ["GET", "/documents/ChartLetters"],
  listClaimPayments: ["GET", "/claimpayments"],
  listClaimProcs: ["GET", "/claimprocs"],
  listClaimSeatHolds: ["GET", "/claims/SeatHolds"],
  listClaims: ["GET", "/claims"],
  listClaimsWithUnattachedPayments: ["GET", "/claims/UnattachedPayments"],
  listClassRequirements: ["GET", "/reqstudents/ClassCounts"],
  listClearinghouseDeliveries: ["GET", "/clearinghouse/deliveries"],
  listClearinghouseInterventions: ["GET", "/clearinghouse/interventions"],
  listClearinghouseMailings: ["GET", "/clearinghouse/mailings"],
  listClearinghousePayers: ["GET", "/clearinghouse/payers"],
  listClockStates: ["GET", "/clockevents/States"],
  listCodeSystems: ["GET", "/codesystems"],
  listCommCalls: ["GET", "/comm/calls"],
  listCommContactPatientMatches: ["GET", "/comm/contacts/{ContactNum}/PatientMatches"],
  listCommContactTimeline: ["GET", "/comm/contacts/{ContactNum}/timeline"],
  listCommContacts: ["GET", "/comm/contacts"],
  listCommFaxes: ["GET", "/comm/faxes"],
  listCommInbox: ["GET", "/comm/inbox"],
  listCommLines: ["GET", "/comm/lines"],
  listCommLiveCalls: ["GET", "/comm/calls/Live"],
  listCommNoteRevisions: ["GET", "/comm/notes/{NoteNum}/revisions"],
  listCommNotes: ["GET", "/comm/notes"],
  listCommTexts: ["GET", "/comm/texts"],
  listCommVoicemails: ["GET", "/comm/voicemails"],
  listCommlogHists: ["GET", "/commloghists"],
  listCommlogs: ["GET", "/commlogs"],
  listComputerPrefs: ["GET", "/computerprefs"],
  listConfirmations: ["GET", "/appointments/Confirmations"],
  listContacts: ["GET", "/contacts"],
  listConversionIncomeTransfers: ["GET", "/payments/ConversionTransfers"],
  listCpts: ["GET", "/cpts"],
  listCreditCards: ["GET", "/creditcards"],
  listCvxs: ["GET", "/cvxs"],
  listDefLinks: ["GET", "/deflinks"],
  listDiscountPlanPatients: ["GET", "/discountplans/{DiscountPlanNum}/Patients"],
  listDiscountPlanSubs: ["GET", "/discountplansubs"],
  listDiscountPlans: ["GET", "/discountplans"],
  listDispSuppliesShown: ["GET", "/dispsupplies/Shown"],
  listDocumentPairs: ["GET", "/documentpairs"],
  listDocuments: ["GET", "/documents"],
  listDueRecurringCharges: ["GET", "/workflow/billingcharges/DueRecurringCharges"],
  listDunnings: ["GET", "/dunnings"],
  listEbills: ["GET", "/ebills"],
  listEduResources: ["GET", "/eduresources"],
  listEhrAmendments: ["GET", "/ehramendments"],
  listEhrAptObses: ["GET", "/ehraptobses"],
  listEhrCarePlans: ["GET", "/ehrcareplans"],
  listEhrLabImages: ["GET", "/ehrlabimages"],
  listEhrLabResults: ["GET", "/ehrlabresults"],
  listEhrLabs: ["GET", "/ehrlabs"],
  listEhrMeasureEvents: ["GET", "/ehrmeasureevents"],
  listEhrNotPerformeds: ["GET", "/ehrnotperformeds"],
  listEhrProvKeys: ["GET", "/ehrprovkeys"],
  listEhrSummaryCcds: ["GET", "/ehrsummaryccds"],
  listEhrTriggers: ["GET", "/ehrtriggers"],
  listEmailAddressCertificates: ["GET", "/emailaddresses/{EmailAddressNum}/Certificates"],
  listEmailAddresses: ["GET", "/emailaddresses"],
  listEmailAttaches: ["GET", "/emailattaches"],
  listEmailContacts: ["POST", "/emailmessages/Contacts"],
  listEmailMessages: ["GET", "/emailmessages"],
  listEmployees: ["GET", "/employees"],
  listEmployers: ["GET", "/employers"],
  listEncounters: ["GET", "/encounters"],
  listEobAttaches: ["GET", "/eobattaches"],
  listEquipments: ["GET", "/equipments"],
  listEtrans: ["GET", "/etranss"],
  listEvaluationDefs: ["GET", "/evaluationdefs"],
  listEvaluations: ["GET", "/evaluations"],
  listFamilyPopups: ["GET", "/popups/ByFamily"],
  listFeeSchedGroups: ["GET", "/feeschedgroups"],
  listFeeSchedNotes: ["GET", "/feeschednotes"],
  listFees: ["GET", "/fees"],
  listFormsDue: ["GET", "/forms/due"],
  listFormsRules: ["GET", "/forms/rules"],
  listFrontdeskDevices: ["GET", "/frontdesk/devices"],
  listFrontdeskKiosks: ["GET", "/frontdesk/kiosks"],
  listFrontdeskPins: ["GET", "/frontdesk/pins"],
  listFrontdeskSessions: ["GET", "/frontdesk/sessions"],
  listGradingScales: ["GET", "/gradingscales"],
  listGroupPermissions: ["GET", "/grouppermissions"],
  listHL7Defs: ["GET", "/hl7defs"],
  listHL7Msgs: ["GET", "/hl7msgs"],
  listHcpcses: ["GET", "/hcpcses"],
  listICD9s: ["GET", "/icd9s"],
  listIcd10s: ["GET", "/icd10s"],
  listImageAdjustPresets: ["GET", "/imageadjustpresets"],
  listInsBlueBookRules: ["GET", "/insbluebookrules"],
  listInsPlanBenefitRequests: ["GET", "/insplans/{PlanNum}/BenefitRequests"],
  listInsPlanChanges: ["GET", "/insplans/{PlanNum}/Changes"],
  listInsPlanSubscribers: ["GET", "/insplans/{PlanNum}/Subscribers"],
  listInsPlans: ["GET", "/insplans"],
  listInsPlansShown: ["GET", "/insplans/Shown"],
  listInsSubs: ["GET", "/inssubs"],
  listInsVerifyHists: ["GET", "/insverifyhists"],
  listInsVerifyWorklist: ["GET", "/insverifies/Worklist"],
  listInstallmentPlans: ["GET", "/installmentplans"],
  listInsurancePayments: ["GET", "/claimpayments/List"],
  listInterventions: ["GET", "/interventions"],
  listInvoiceChoices: ["GET", "/statements/InvoiceChoices"],
  listLabCases: ["GET", "/labcases"],
  listLabCasesShown: ["GET", "/labcases/ByAppointment"],
  listLabPanels: ["GET", "/labpanels"],
  listLabResults: ["GET", "/labresults"],
  listLabTurnarounds: ["GET", "/labturnarounds"],
  listLaboratories: ["GET", "/laboratories"],
  listLanguageForeigns: ["GET", "/languageforeigns"],
  listLanguages: ["GET", "/languages"],
  listLedgerSaves: ["GET", "/ledgersaves"],
  listLoincs: ["GET", "/loincs"],
  listMaintRecordValues: ["GET", "/maintrecordvalues"],
  listMaintRecords: ["GET", "/maintrecords"],
  listMaintenanceChecks: ["GET", "/databasemaintenances/Checks"],
  listMaintenanceRuns: ["GET", "/databasemaintenances/Runs"],
  listMedLabOrders: ["GET", "/medlabs/Orders"],
  listMedicalOrders: ["GET", "/medicalorders"],
  listMedicationsInUse: ["GET", "/medications/InUse"],
  listOIDInternals: ["GET", "/oidinternals"],
  listOnlinePayments: ["GET", "/payments/Online"],
  listOpenCardApprovals: ["GET", "/cardtransactions/OpenApprovals"],
  listOrthoAutoClaims: ["GET", "/patplans/OrthoDue"],
  listOutstandingClaims: ["GET", "/claims/Outstanding"],
  listPatPlanChanges: ["GET", "/patplans/{PatPlanNum}/Changes"],
  listPatRestrictions: ["GET", "/patrestrictions"],
  listPatientsForLabels: ["POST", "/patients/ForLabels"],
  listPatientsForMailing: ["GET", "/patients/ForMailing"],
  listPatientsForStatus: ["GET", "/patients/ForStatus"],
  listPayPeriods: ["GET", "/payperiods"],
  listPayPlanTemplates: ["GET", "/payplantemplates"],
  listPayPlans: ["GET", "/payplans"],
  listPaySimpleWebhooks: ["GET", "/paysimple/webhooks"],
  listPayTerminals: ["GET", "/payterminals"],
  listPayments: ["GET", "/payments"],
  listPayorTypes: ["GET", "/payortypes"],
  listPharmClinics: ["GET", "/pharmclinics"],
  listPopups: ["GET", "/popups"],
  listPortalPayments: ["GET", "/cardtransactions/Portal"],
  listPostcardDesigns: ["GET", "/postcards/Designs"],
  listPostcardOrders: ["GET", "/postcards/Orders"],
  listPracticeFiles: ["GET", "/practicefiles"],
  listPreferences: ["GET", "/preferences"],
  listProcButtonQuicks: ["GET", "/procbuttonquicks"],
  listProcedures: ["GET", "/procedurelogs"],
  listProceduresReferred: ["GET", "/refattaches/ProcTrack"],
  listProviderClinics: ["GET", "/providerclinics"],
  listProviderOpenClaims: ["GET", "/providers/{ProvNum}/OpenClaims"],
  listRadiologyOrders: ["GET", "/procedurelogs/RadiologyOrders"],
  listReactivationList: ["GET", "/reactivations/List"],
  listRecallList: ["GET", "/recalls/List"],
  listRecallReminders: ["GET", "/recalls/Reminders"],
  listRecallTypes: ["GET", "/recalltypes"],
  listReceivableAccounts: ["GET", "/accountmodules/Receivables"],
  listReconcilesShown: ["GET", "/reconciles/Shown"],
  listRecordUses: ["GET", "/patients/RecordUses"],
  listRecurringChargeHistory: ["GET", "/workflow/billingcharges/RecurringChargeHistory"],
  listReferralClinicLinks: ["GET", "/referralcliniclinks"],
  listReminderRules: ["GET", "/reminderrules"],
  listReminderRulesForPatient: ["GET", "/reminderrules/ForPatient"],
  listReportDefinitions: ["GET", "/reports"],
  listReportRunRows: ["GET", "/reportruns/{RunId}/Rows"],
  listReqStudents: ["GET", "/reqstudents"],
  listRxAlertMatches: ["GET", "/rxdefs/{RxDefNum}/AlertMatches"],
  listRxDefs: ["GET", "/rxdefs"],
  listRxNorms: ["GET", "/rxnorms"],
  listRxPats: ["GET", "/rxpats"],
  listScheduledProcesses: ["GET", "/scheduledprocesses"],
  listSchedulingReleases: ["GET", "/scheduling/releases"],
  listSchedulingRules: ["GET", "/scheduling/rules"],
  listScreenGroups: ["GET", "/screengroups"],
  listSheets: ["GET", "/sheets"],
  listSigMessages: ["GET", "/sigmessages"],
  listSites: ["GET", "/sites"],
  listSnomeds: ["GET", "/snomeds"],
  listSops: ["GET", "/sops"],
  listSpeechConsents: ["GET", "/speech/consents"],
  listSpeechDevices: ["GET", "/speech/devices"],
  listSpeechJobs: ["GET", "/speech/jobs"],
  listSpeechReviewAssistants: ["GET", "/speech/reviewassistants"],
  listSshHostKeys: ["GET", "/sshhostkeys"],
  listStatementMailings: ["GET", "/workflow/statementmailings"],
  listStudentRequirements: ["GET", "/reqstudents/OfStudent"],
  listSuppliersShown: ["GET", "/suppliers/Shown"],
  listSupplies: ["GET", "/supplies"],
  listSuppliesShown: ["GET", "/supplies/Shown"],
  listSupplyLots: ["GET", "/supplylots"],
  listSupplyNeededsShown: ["GET", "/supplyneededs/Shown"],
  listSupplyOrders: ["GET", "/supplyorders"],
  listSupplyProcCodes: ["GET", "/supplyproccodes"],
  listSupplyProcPendingsShown: ["GET", "/supplyprocpendings/Shown"],
  listTaskAttachments: ["GET", "/taskattachments"],
  listTaskListCounts: ["GET", "/tasklists/Counts"],
  listTaskSubscriptions: ["GET", "/tasksubscriptions"],
  listTasks: ["GET", "/tasks"],
  listTimeCardsManaged: ["GET", "/clockevents/Manage"],
  listTransworldHistory: ["GET", "/transworld/history"],
  listUcums: ["GET", "/ucums"],
  listUserGroups: ["GET", "/usergroups"],
  listUserOdPrefs: ["GET", "/userodprefs"],
  listUserodApptViews: ["GET", "/userodapptviews"],
  listUserods: ["GET", "/userods"],
  listVaccinePats: ["GET", "/vaccinepats"],
  listWorkflowAlerts: ["GET", "/workflow/alerts"],
  listWorkflowFrequencyChecks: ["GET", "/workflow/frequencychecks"],
  listWorkflowHistory: ["GET", "/workflow/history"],
  listWorkflowJobTypes: ["GET", "/workflow/jobtypes"],
  listWorkflowJobs: ["GET", "/workflow/jobs"],
  listWorkflowPredeterminations: ["GET", "/workflow/predeterminations"],
  listWorkflowRunItems: ["GET", "/workflow/runs/{RunNum}/items"],
  listWorkflowRuns: ["GET", "/workflow/runs"],
  listWorkflowTemplates: ["GET", "/workflow/templates"],
  listXChargeDifferences: ["GET", "/xchargetransactions/Differences"],
  loadFrontdeskKiosk: ["POST", "/frontdesk/kiosks/{KioskNum}/Load"],
  lockAllAppointmentTimes: ["POST", "/appointments/LockTimes"],
  lockProcedures: ["POST", "/procedurelogs/Lock"],
  logAuditLines: ["POST", "/audit/trail/Lines"],
  logBlockoutCopied: ["POST", "/schedules/{ScheduleNum}/LogBlockoutCopied"],
  logChartLetterMismatch: ["POST", "/documents/{DocNum}/ChartLetter/LogMismatch"],
  logClaimFormOutput: ["POST", "/claims/{ClaimNum}/LogForm"],
  logFeeWindowOpened: ["POST", "/fees/WindowOpened"],
  logPrinting: ["POST", "/audit/trail/Printing"],
  logSheetOutput: ["POST", "/sheets/Log"],
  logStepWithoutBackup: ["POST", "/backups/StepsWithout"],
  logTaskAction: ["POST", "/tasks/{TaskNum}/Log"],
  lookupFee: ["GET", "/fees/Lookup"],
  markAlertItemsRead: ["POST", "/alertitems/MarkRead"],
  markClaimsPrinted: ["POST", "/claims/Printed"],
  markClearinghouseMailingMailed: ["POST", "/clearinghouse/mailings/{MailingNum}/MarkMailed"],
  markClearinghouseMailingPrinted: ["POST", "/clearinghouse/mailings/{MailingNum}/MarkPrinted"],
  markCommContactNotAFit: ["POST", "/comm/inbox/{ContactNum}/NotAFit"],
  markElectIDsMedicaid: ["POST", "/electids/MarkMedicaid"],
  markStatementMailingPrinted: ["POST", "/workflow/statementmailings/{MailingNum}/MarkPrinted"],
  markTaskRead: ["POST", "/tasks/{TaskNum}/MarkRead"],
  markTaskUnread: ["POST", "/tasks/{TaskNum}/MarkUnread"],
  matchEhrTriggers: ["POST", "/ehrtriggers/Match"],
  mergeAllergyDefs: ["POST", "/allergydefs/Merge"],
  mergeCommContacts: ["POST", "/comm/contacts/{ContactNum}/Merge"],
  mergeDefinitions: ["POST", "/definitions/Merge"],
  mergeDiscountPlans: ["POST", "/discountplans/{DiscountPlanNum}/Merge"],
  mergeDiseaseDefs: ["POST", "/diseasedefs/Merge"],
  mergeInsPlans: ["POST", "/insplans/{PlanNum}/Merge"],
  mergeMedications: ["POST", "/medications/Merge"],
  mergeOperatories: ["POST", "/operatories/Merge"],
  mergePatFieldPickItems: ["POST", "/patfielddefs/{PatFieldDefNum}/MergePickItems"],
  mergePatients: ["POST", "/patients/Merge"],
  mergeProviders: ["POST", "/providers/Merge"],
  mergeReferrals: ["POST", "/referrals/Merge"],
  mergeRxDefs: ["POST", "/rxdefs/Merge"],
  moveAppointment: ["POST", "/appointments/{AptNum}/Move"],
  moveBlockout: ["POST", "/schedules/{ScheduleNum}/Move"],
  moveConversionIncomeTransfers: ["POST", "/payments/MoveToConversionDate"],
  moveCreditCard: ["POST", "/creditcards/{CreditCardNum}/Move"],
  moveImagesToPatient: ["POST", "/documents/MoveToPatient"],
  moveInsPlanSubscribers: ["POST", "/insplans/{PlanNum}/MoveSubscribers"],
  moveMedLabsToPatient: ["POST", "/medlabs/{MedLabNum}/Patient"],
  movePatient: ["POST", "/patients/{PatNum}/Move"],
  movePatientsToClinic: ["POST", "/patients/MoveToClinic"],
  movePatientsToProvider: ["POST", "/patients/MoveToProvider"],
  moveRefAttach: ["POST", "/refattaches/{RefAttachNum}/Move"],
  moveSupplies: ["POST", "/supplies/Move"],
  moveTaskList: ["POST", "/tasklists/{TaskListNum}/Move"],
  offsetOverchargedPayPlans: ["POST", "/payplans/OffsetOvercharged"],
  openErxPage: ["POST", "/rxpats/ErxPage"],
  openPdmpReport: ["POST", "/rxpats/PdmpReportOpen"],
  openPostcardDesign: ["POST", "/postcards/DesignEditor"],
  orderPostcards: ["POST", "/postcards/Orders"],
  placeMountImage: ["POST", "/mounts/{MountNum}/Place"],
  postSupplyCount: ["POST", "/supplycounts/{SupplyCountNum}/Post"],
  prepareDocumentImage: ["POST", "/documents/{DocNum}/Prepare"],
  previewClaimEstimates: ["POST", "/claimprocs/Preview"],
  previewEraClaim: ["POST", "/etranss/{EtransNum}/PreviewClaim"],
  previewSchedulingReleaseSlots: ["POST", "/scheduling/releases/Preview"],
  previewStatementEmail: ["GET", "/statements/{StatementNum}/EmailPreview"],
  previewWorkflowJob: ["POST", "/workflow/jobs/{JobNum}/Preview"],
  previewWorkflowTemplate: ["POST", "/workflow/templates/{TemplateNum}/Preview"],
  printClearinghouseMailings: ["GET", "/clearinghouse/mailings/Print"],
  printRxPats: ["POST", "/rxpats/Print"],
  punchClockEvent: ["POST", "/clockevents/Punch"],
  putCommContactInInbox: ["POST", "/comm/inbox"],
  putProcedureAttachments: ["PUT", "/procedurelogs/{ProcNum}/Attachments"],
  readWorkflowFrequencyCheck: ["POST", "/workflow/frequencychecks/{AptNum}/Read"],
  reassignClaimForm: ["POST", "/claimforms/{ClaimFormNum}/Reassign"],
  reassignPrimaryProviders: ["POST", "/patients/ReassignPrimaryProviders"],
  rebuildPatientPhoneIndex: ["POST", "/patients/RebuildPhoneIndex"],
  recalculateDroppedPlanEstimates: ["POST", "/databasemaintenances/DroppedPlanEstimates"],
  receiveClaimPayment: ["POST", "/claims/{ClaimNum}/ReceivePayment"],
  receiveEmailMessages: ["POST", "/emailmessages/Receive"],
  receiveEraClaim: ["POST", "/etranss/{EtransNum}/ReceiveClaim"],
  receiveSupplies: ["POST", "/supplies/Receive"],
  reconcileMedLabs: ["POST", "/medlabs/Reconcile"],
  recordSpeechConsent: ["POST", "/speech/consents"],
  reformatPhoneNumbers: ["POST", "/patients/ReformatPhoneNumbers"],
  refreshAppointmentDescriptions: ["POST", "/appointments/RefreshDescriptions"],
  refreshDatedTasks: ["POST", "/tasks/RefreshDated"],
  refreshErx: ["POST", "/rxpats/ErxRefresh"],
  refundPayment: ["POST", "/payments/{PayNum}/Refund"],
  registerErxClinic: ["POST", "/rxpats/ErxClinic"],
  releaseClaimEditLock: ["POST", "/claims/{ClaimNum}/ReleaseEditLock"],
  releaseClaimSeatHold: ["POST", "/claims/{ClaimNum}/ReleaseSeatHold"],
  removeFromSuperFamily: ["POST", "/patients/{PatNum}/RemoveFromSuperFamily"],
  removePayPlanProduction: ["POST", "/payplans/{PayPlanNum}/RemoveProduction"],
  removeRequiredFields: ["POST", "/requiredfields/Remove"],
  reopenCommInboxItem: ["POST", "/comm/inbox/items/{InboxItemNum}/Reopen"],
  reopenTask: ["POST", "/tasks/{TaskNum}/Reopen"],
  reorderApptFieldDefs: ["POST", "/apptfielddefs/Reorder"],
  reorderApptViews: ["POST", "/apptviews/Reorder"],
  reorderCerts: ["POST", "/certs/Reorder"],
  reorderClinics: ["POST", "/clinics/Reorder"],
  reorderCovCats: ["POST", "/covcats/Reorder"],
  reorderFeeScheds: ["POST", "/feescheds/Reorder"],
  reorderImagingDevices: ["POST", "/imagingdevices/Reorder"],
  reorderInsFilingCodes: ["POST", "/insfilingcodes/Reorder"],
  reorderMountDefs: ["POST", "/mountdefs/Reorder"],
  reorderOrthoHardwareSpecs: ["POST", "/orthohardwarespecs/Reorder"],
  reorderOrthoRxs: ["POST", "/orthorxs/Reorder"],
  reorderPatFieldDefs: ["POST", "/patfielddefs/Reorder"],
  reorderPlannedAppointments: ["POST", "/appointments/Planned/Reorder"],
  reorderProcButtons: ["POST", "/procbuttons/Reorder"],
  reorderProviders: ["POST", "/providers/Reorder"],
  reorderSigButDefs: ["POST", "/sigbutdefs/Reorder"],
  reorderSigElementDefs: ["POST", "/sigelementdefs/Reorder"],
  repairRecallTriggersWithBadCode: ["POST", "/recalltypes/RepairTriggers"],
  repairRecallsWithMissingType: ["POST", "/recalltypes/RepairMissing"],
  repairSupplyStock: ["POST", "/supplies/RepairStock"],
  replaceAppointmentTypes: ["PUT", "/appointmenttypes"],
  replaceCodeGroups: ["PUT", "/codegroups"],
  replaceDiseaseDefs: ["PUT", "/diseasedefs"],
  replaceFieldDefLinks: ["PUT", "/fielddeflinks"],
  replaceHieClinics: ["PUT", "/hieclinics"],
  replaceNullTexts: ["POST", "/databasemaintenances/NullTexts"],
  replaceOperatorys: ["PUT", "/operatories"],
  replaceOrthoChartTabs: ["POST", "/orthocharttabs/Replace"],
  replacePatientRaces: ["POST", "/patientraces/Replace"],
  replaceReqNeededs: ["PUT", "/reqneededs"],
  replaceSupplyProcCodes: ["POST", "/supplyproccodes/ReplaceForCode"],
  replaceTreatPlanNotes: ["POST", "/treatplans/ReplaceNotes"],
  reprocessCareCreditBatches: ["POST", "/carecredit/responses/Reprocess"],
  reprocessEmailMessage: ["POST", "/emailmessages/{EmailMessageNum}/Reprocess"],
  requestEligibility: ["POST", "/etranss/Eligibility"],
  requestPdmpReport: ["POST", "/rxpats/PdmpReport"],
  resendClaim: ["POST", "/claims/{ClaimNum}/Resend"],
  resetAccountsReceivableMonths: ["POST", "/graphs/AccountsReceivable/Reset"],
  resetAutoCodes: ["POST", "/autocodes/Reset"],
  resetCodeGroups: ["POST", "/codegroups/Reset"],
  resetComputerZoom: ["POST", "/computerprefs/{ComputerPrefNum}/ResetZoom"],
  resetCovCats: ["POST", "/covcats/Reset"],
  resetProcButtons: ["POST", "/procbuttons/Reset"],
  resizeAppointment: ["POST", "/appointments/{AptNum}/Resize"],
  resolvePostcardOrder: ["POST", "/postcards/OrderResolve"],
  resolveRecurringChargeInDoubt: ["POST", "/workflow/billingcharges/recurringcharges/{RecurringChargeNum}/Resolve"],
  resolveWorkflowAlert: ["POST", "/workflow/alerts/{AlertNum}/Resolve"],
  respondClearinghouseIntervention: ["POST", "/clearinghouse/interventions/{InterventionNum}/Respond"],
  restrictFamilySchedules: ["POST", "/patients/RestrictFamilySchedules"],
  resumeSupplyCount: ["POST", "/supplycounts/{SupplyCountNum}/Resume"],
  retakeMountImage: ["POST", "/mounts/{MountNum}/Retake"],
  retryClaim: ["POST", "/claims/{ClaimNum}/Retry"],
  retrySpeechJob: ["POST", "/speech/jobs/{JobNum}/Retry"],
  revokeFrontdeskDevice: ["POST", "/frontdesk/devices/{DeviceNum}/Revoke"],
  runAccountingMaintenanceCheck: ["POST", "/accounts/MaintenanceCheck"],
  runAging: ["POST", "/accountmodules/RunAging"],
  runAppointmentsMaintenanceCheck: ["POST", "/appointments/MaintenanceCheck"],
  runCardTransaction: ["POST", "/cardtransactions/{CardTransactionNum}/Run"],
  runClaimsMaintenanceCheck: ["POST", "/claims/MaintenanceCheck"],
  runClinicalMaintenanceCheck: ["POST", "/chartmodules/MaintenanceCheck"],
  runEmailMaintenance: ["POST", "/emailmessages/Maintenance"],
  runFamilyBalancer: ["POST", "/workflow/billingcharges/FamilyBalancer"],
  runFinanceCharges: ["POST", "/workflow/billingcharges/FinanceCharges"],
  runImagesMaintenanceCheck: ["POST", "/documents/MaintenanceCheck"],
  runInsuranceMaintenanceCheck: ["POST", "/insplans/MaintenanceCheck"],
  runLateCharges: ["POST", "/workflow/billingcharges/LateCharges"],
  runLedgerMaintenanceCheck: ["POST", "/payments/MaintenanceCheck"],
  runPatientsMaintenanceCheck: ["POST", "/patients/MaintenanceCheck"],
  runProceduresMaintenanceCheck: ["POST", "/procedurelogs/MaintenanceCheck"],
  runProgramLinksMaintenanceCheck: ["POST", "/programs/MaintenanceCheck"],
  runRecurringCharges: ["POST", "/workflow/billingcharges/RecurringCharges"],
  runRepeatingCharges: ["POST", "/workflow/billingcharges/RepeatingCharges"],
  runReport: ["POST", "/reports/{Report}/Run"],
  runSecurityMaintenanceCheck: ["POST", "/userods/MaintenanceCheck"],
  runSetupMaintenanceCheck: ["POST", "/definitions/MaintenanceCheck"],
  runSuppliesMaintenanceCheck: ["POST", "/supplies/MaintenanceCheck"],
  runTasksMaintenanceCheck: ["POST", "/tasks/MaintenanceCheck"],
  runTimeCardMaintenanceCheck: ["POST", "/clockevents/MaintenanceCheck"],
  runTreatPlansMaintenanceCheck: ["POST", "/treatplans/MaintenanceCheck"],
  runWorkflowJob: ["POST", "/workflow/jobs/{JobNum}/Run"],
  saveAccountingSetup: ["POST", "/accountingautopays/SaveSetup"],
  saveAlertCategory: ["POST", "/alertcategories/{AlertCategoryNum}/Save"],
  saveAppointmentEdit: ["POST", "/appointments/SaveEdit"],
  saveAppointmentRequirements: ["POST", "/reqstudents/SaveForAppointment"],
  saveApptView: ["POST", "/apptviews/Save"],
  saveAutoCode: ["POST", "/autocodes/Save"],
  saveAutomation: ["POST", "/automations/Save"],
  saveCdsPermissions: ["POST", "/cdspermissions/Save"],
  saveChartLetterVersion: ["POST", "/documents/{DocNum}/ChartLetter/Versions"],
  saveChartView: ["POST", "/chartviews/Save"],
  saveClaimEdit: ["POST", "/claims/{ClaimNum}/Save"],
  saveClaimForm: ["POST", "/claimforms/Save"],
  saveClaimProc: ["POST", "/claimprocs/{ClaimProcNum}/Save"],
  saveClearinghouse: ["POST", "/clearinghouses/Save"],
  saveClinic: ["POST", "/clinics/Save"],
  saveDeposit: ["POST", "/deposits/Save"],
  saveDiscountPlanSub: ["POST", "/discountplansubs/Save"],
  saveDocumentThumbnail: ["PUT", "/documents/{DocNum}/Thumbnail"],
  saveDynamicPayPlan: ["POST", "/payplans/SaveDynamic"],
  saveEForm: ["POST", "/eforms/Save"],
  saveEFormDef: ["POST", "/eformdefs/Save"],
  saveEhrAmendmentFile: ["POST", "/ehramendments/{EhrAmendmentNum}/File"],
  saveEhrLab: ["POST", "/ehrlabs/Save"],
  saveEvaluation: ["POST", "/evaluations/Save"],
  saveEvaluationDef: ["POST", "/evaluationdefs/Save"],
  saveFeeSchedGroup: ["POST", "/feeschedgroups/Save"],
  saveFees: ["POST", "/fees/Save"],
  saveGradingScale: ["POST", "/gradingscales/Save"],
  saveHL7Def: ["POST", "/hl7defs/Save"],
  saveImageAdjustments: ["POST", "/documents/Adjustments"],
  saveInsBlueBookRules: ["POST", "/insbluebookrules/Save"],
  saveInsPlanEdit: ["POST", "/insplans/Save"],
  saveLabCase: ["POST", "/labcases/Save"],
  saveLaboratory: ["POST", "/laboratories/Save"],
  saveLetterMerge: ["POST", "/lettermerges/Save"],
  saveMaintItemSetup: ["POST", "/maintitems/{MaintItemNum}/Setup"],
  saveMedicalHistory: ["POST", "/chartmodules/{PatNum}/MedicalHistory"],
  saveMountDef: ["POST", "/mountdefs/Save"],
  saveMountThumbnail: ["PUT", "/mounts/{MountNum}/Thumbnail"],
  saveOidInternals: ["POST", "/oidinternals/Save"],
  saveOrthoCase: ["POST", "/orthocases/Save"],
  saveOrthoChart: ["POST", "/orthocharts/Save"],
  saveOrthoChartColumns: ["POST", "/orthocharttabs/SaveColumns"],
  savePatFieldDef: ["POST", "/patfielddefs/Save"],
  savePatientEdit: ["POST", "/patients/{PatNum}/Save"],
  savePayment: ["POST", "/payments/Save"],
  savePerioExam: ["PUT", "/perioexams/{PerioExamNum}/Measures"],
  savePharmacy: ["POST", "/pharmacies/Save"],
  savePreferences: ["POST", "/preferences/Save"],
  saveProcButton: ["POST", "/procbuttons/Save"],
  saveProcedure: ["POST", "/procedurelogs/{ProcNum}/Save"],
  saveProcedureInsuranceHistory: ["POST", "/procedurelogs/InsuranceHistory/Save"],
  saveProcedureNote: ["POST", "/procedurelogs/{ProcNum}/Note"],
  saveProgramLink: ["POST", "/programs/Save"],
  saveProvider: ["POST", "/providers/Save"],
  saveReconcile: ["POST", "/reconciles/Save"],
  saveRepeatCharge: ["POST", "/repeatcharges/Save"],
  saveRxDef: ["POST", "/rxdefs/Save"],
  saveScheduleDay: ["POST", "/schedules/SaveDay"],
  saveScreenFromSheet: ["POST", "/screens/FromSheet"],
  saveScreenGroup: ["POST", "/screengroups/Save"],
  saveSheet: ["POST", "/sheets/Save"],
  saveSheetDef: ["POST", "/sheetdefs/Save"],
  saveStaticPayPlan: ["POST", "/payplans/SaveStatic"],
  saveSupply: ["POST", "/supplies/Save"],
  saveSupplyCountLine: ["POST", "/supplycountlines/Save"],
  saveTransaction: ["POST", "/transactions/Save"],
  saveTreatPlan: ["POST", "/treatplans/{TreatPlanNum}/Save"],
  saveTreatPlanEdit: ["POST", "/treatplans/{TreatPlanNum}/Edit"],
  saveUserod: ["POST", "/userods/Save"],
  saveVaccinePat: ["POST", "/vaccinepats/Save"],
  saveVitalsign: ["POST", "/vitalsigns/Save"],
  schedulePlannedAppointment: ["POST", "/appointments/{AptNum}/SchedulePlanned"],
  searchAppointmentOpenings: ["POST", "/appointments/SearchOpenings"],
  searchCommContacts: ["POST", "/comm/contacts/Search"],
  searchEmailMessages: ["POST", "/emailmessages/Search"],
  searchPatients: ["POST", "/patients/Search"],
  searchTasks: ["POST", "/tasks/Search"],
  sendClaims: ["POST", "/claims/Send"],
  sendClearinghouseDelivery: ["POST", "/clearinghouse/deliveries/{DeliveryNum}/Send"],
  sendCommText: ["POST", "/comm/texts"],
  sendEmailMessage: ["POST", "/emailmessages/Send"],
  sendStatements: ["POST", "/workflow/statements/Send"],
  sendTransworldPlacements: ["POST", "/transworld/placements"],
  setAccountingLockDate: ["POST", "/transactions/LockDate"],
  setAllInsPlans: ["POST", "/insplans/SetAll"],
  setAllInsSubsAssignBen: ["POST", "/inssubs/SetAllAssignBen"],
  setAppointmentField: ["POST", "/appointments/{AptNum}/SetField"],
  setAppointmentsPriority: ["POST", "/appointments/SetPriority"],
  setChartViewOrder: ["POST", "/chartviews/SetOrder"],
  setClaimPaymentRowOrder: ["POST", "/claimpayments/{ClaimPaymentNum}/PaymentRows"],
  setClaimsOwner: ["PUT", "/claims/Owner"],
  setClinicPrefs: ["POST", "/clinicprefs/Set"],
  setCreditCardOrder: ["POST", "/creditcards/Order"],
  setDashboardGroup: ["PUT", "/dashboardlayouts/Groups/{DashboardGroupName}"],
  setDefLinks: ["POST", "/deflinks/Set"],
  setDefaultCardProcedures: ["POST", "/creditcards/DefaultProcedures"],
  setDefinitionOrder: ["POST", "/definitions/SetOrder"],
  setDentalSchoolUserGroup: ["POST", "/usergroups/SetDentalSchool"],
  setDisplayFields: ["PUT", "/displayfields/Categories/{Category}"],
  setDisplayReports: ["PUT", "/displayreports"],
  setEbillCredentials: ["POST", "/ebills/{EbillNum}/Credentials"],
  setEhrLabImages: ["POST", "/ehrlabs/{EhrLabNum}/Images"],
  setEmailAddressPassword: ["POST", "/emailaddresses/{EmailAddressNum}/Password"],
  setEmailMessageAttachments: ["POST", "/emailmessages/{EmailMessageNum}/Attachments"],
  setEmailMessagePatient: ["POST", "/emailmessages/{EmailMessageNum}/Patient"],
  setEmailMessageRead: ["POST", "/emailmessages/{EmailMessageNum}/Read"],
  setFamilyBillingType: ["POST", "/patients/{PatNum}/SetFamilyBillingType"],
  setHL7MsgNote: ["PUT", "/hl7msgs/{HL7MsgNum}/Note"],
  setImageCategoryShownForClaimAttach: ["POST", "/definitions/{DefNum}/ShowForClaimAttach"],
  setInsPlanPreferences: ["POST", "/insplanpreferences/Set"],
  setItemPermissions: ["POST", "/grouppermissions/SetItems"],
  setLanguagePat: ["POST", "/languagepats/Set"],
  setMedLabProvider: ["POST", "/medlabs/{MedLabNum}/Provider"],
  setOrthoChartLock: ["POST", "/patientnotes/{PatNum}/SetOrthoLock"],
  setOrthoHardwaresHidden: ["POST", "/orthohardwares/SetHidden"],
  setPatientGuarantor: ["POST", "/patients/{PatNum}/SetGuarantor"],
  setPatientNoteFamilyFinancial: ["POST", "/patientnotes/{PatNum}/FamilyFinancial"],
  setPatientStatus: ["POST", "/patients/{PatNum}/SetStatus"],
  setPatientStatuses: ["POST", "/patients/SetStatuses"],
  setPayPeriodNote: ["POST", "/payperiods/{PayPeriodNum}/SetNote"],
  setPendingSupplementalClaimProc: ["POST", "/claimprocs/{ClaimProcNum}/PendingSupplemental"],
  setPerioExamSkippedTeeth: ["PUT", "/perioexams/{PerioExamNum}/SkippedTeeth"],
  setPlannedAppointmentsDone: ["POST", "/appointments/Planned/Done"],
  setProceduresCpoe: ["POST", "/procedurelogs/Cpoe"],
  setProgramLinkHiddenClinics: ["POST", "/programs/{ProgramNum}/SetHiddenClinics"],
  setProviderColors: ["POST", "/providers/SetColors"],
  setProviderErxEnabled: ["POST", "/providererxs/SetEnabled"],
  setQuickPasteNotes: ["PUT", "/quickpastecats"],
  setReactivationStatus: ["POST", "/reactivations/SetStatus"],
  setRecallStatuses: ["POST", "/recalls/SetStatus"],
  setRecallTypeTriggers: ["POST", "/recalltypes/{RecallTypeNum}/Triggers"],
  setRequiredFieldConditions: ["PUT", "/requiredfields/{RequiredFieldNum}/Conditions/{ConditionType}"],
  setSlotRotation: ["POST", "/mountitems/{MountItemNum}/RotateOnAcquire"],
  setSpeechDevices: ["PUT", "/speech/devices"],
  setSpeechReviewAssistants: ["PUT", "/speech/reviewassistants"],
  setSupplyOnHand: ["POST", "/supplies/{SupplyNum}/SetOnHand"],
  setSystemProgramLinkCredentials: ["POST", "/programlinks/{ProgramNum}/SetCredentials"],
  setToothMarks: ["POST", "/toothinitials/SetMarks"],
  setTreatPlanPriorities: ["POST", "/treatplans/Priorities"],
  setUserApptView: ["POST", "/userodapptviews/Set"],
  setUserGroupPermissions: ["POST", "/usergroups/{UserGroupNum}/Permissions"],
  setUserOdPrefs: ["POST", "/userodprefs/Set"],
  setUserodBadgeId: ["POST", "/userods/{UserNum}/SetBadgeId"],
  setUserodInboxes: ["POST", "/userods/SetInboxes"],
  settleCardTransaction: ["POST", "/cardtransactions/{CardTransactionNum}/Settle"],
  settleLedgerSave: ["POST", "/ledgersaves/{LedgerSaveNum}/Settle"],
  settleLegacyClaimSend: ["POST", "/claims/LegacySends/{LegacySendNum}/Settle"],
  shareErxMedicationHistory: ["POST", "/rxpats/ErxConsent"],
  showPatientField: ["POST", "/patients/{PatNum}/ShowField"],
  showSupplierPassword: ["POST", "/suppliers/{SupplierNum}/ShowPassword"],
  signCardTransaction: ["POST", "/cardtransactions/{CardTransactionNum}/Sign"],
  signDocument: ["POST", "/documents/{DocNum}/Sign"],
  signOutEmailAddress: ["POST", "/emailaddresses/{EmailAddressNum}/SignOut"],
  signProcedureNotes: ["POST", "/procedurelogs/SignNotes"],
  signTreatPlan: ["POST", "/treatplans/{TreatPlanNum}/Sign"],
  simplifyComputerGraphics: ["POST", "/computerprefs/{ComputerPrefNum}/SimpleGraphics"],
  splitClaim: ["POST", "/claims/{ClaimNum}/Split"],
  splitEraClaim: ["POST", "/etranss/{EtransNum}/SplitClaim"],
  splitMount: ["POST", "/mounts/{MountNum}/Split"],
  startBackup: ["POST", "/backups/Start"],
  startCardTransaction: ["POST", "/cardtransactions/Start"],
  startEmailAddressSignIn: ["POST", "/emailaddresses/{EmailAddressNum}/SignIn"],
  startFeeToolRun: ["POST", "/fees/ToolRuns"],
  startPatient: ["POST", "/patients/Start"],
  switchRecallType: ["POST", "/recalls/{RecallNum}/SwitchType"],
  syncPatientClones: ["POST", "/patients/{PatNum}/SyncClones"],
  synchAllRecalls: ["POST", "/recalls/SynchAll"],
  synchRecalls: ["POST", "/recalls/Synch"],
  synchronizeTreatPlans: ["POST", "/treatplans/Synchronize"],
  takeClaimEditLock: ["POST", "/claims/{ClaimNum}/TakeEditLock"],
  takeImageOutOfMount: ["POST", "/mounts/{MountNum}/TakeOut"],
  testErxClinic: ["POST", "/rxpats/ErxClinicTest"],
  testPdmpSetup: ["POST", "/programs/PdmpSetupTest"],
  testPostalAddressCheck: ["POST", "/programs/AddressCheckTest"],
  testPostcardAccount: ["POST", "/postcards/Test"],
  testSystemProgramLink: ["POST", "/programlinks/{ProgramNum}/Test"],
  transferClaimsPayAsTotal: ["POST", "/claimprocs/TransferPayAsTotal"],
  unarchiveTaskList: ["POST", "/tasklists/{TaskListNum}/Unarchive"],
  undoClaimSends: ["POST", "/etranss/UndoClaimSend"],
  undoFinanceCharges: ["POST", "/workflow/billingcharges/FinanceCharges/Undo"],
  undoLateCharges: ["POST", "/workflow/billingcharges/LateCharges/Undo"],
  undoRecallCommlogs: ["POST", "/commlogs/UndoRecall"],
  ungroupProcMultiVisits: ["POST", "/procmultivisits/Ungroup"],
  unlinkCommContactPatient: ["POST", "/comm/contacts/{ContactNum}/UnlinkPatient"],
  unlockFrontdeskDevice: ["POST", "/frontdesk/devices/{DeviceNum}/Unlock"],
  unlockUserod: ["POST", "/userods/{UserNum}/Unlock"],
  unscheduleAppointment: ["POST", "/appointments/{AptNum}/Unschedule"],
  updateAccount: ["PUT", "/accounts/{AccountNum}"],
  updateAdjustment: ["PUT", "/adjustments/{AdjNum}"],
  updateAllergy: ["PUT", "/allergies/{AllergyNum}"],
  updateAllergyDef: ["PUT", "/allergydefs/{AllergyDefNum}"],
  updateAppointmentRule: ["PUT", "/appointmentrules/{AppointmentRuleNum}"],
  updateAppointmentType: ["PUT", "/appointmenttypes/{AppointmentTypeNum}"],
  updateApptFieldDef: ["PUT", "/apptfielddefs/{ApptFieldDefNum}"],
  updateAutoNote: ["PUT", "/autonotes/{AutoNoteNum}"],
  updateAutoNoteControl: ["PUT", "/autonotecontrols/{AutoNoteControlNum}"],
  updateBlockout: ["POST", "/schedules/{ScheduleNum}/Blockout"],
  updateCarrier: ["PUT", "/carriers/{CarrierNum}"],
  updateCert: ["PUT", "/certs/{CertNum}"],
  updateCertEmployee: ["PUT", "/certemployees/{CertEmployeeNum}"],
  updateChartLetter: ["PUT", "/documents/{DocNum}/ChartLetter"],
  updateClaimPayment: ["PUT", "/claimpayments/{ClaimPaymentNum}"],
  updateClaimProc: ["PUT", "/claimprocs/{ClaimProcNum}"],
  updateClaimTracking: ["PUT", "/claimtrackings/{ClaimTrackingNum}"],
  updateClaimsCustomTracking: ["POST", "/claims/CustomTracking"],
  updateClearinghousePayer: ["PUT", "/clearinghouse/payers/{PayerNum}"],
  updateClockEvent: ["PUT", "/clockevents/{ClockEventNum}"],
  updateCommContact: ["PUT", "/comm/contacts/{ContactNum}"],
  updateCommNote: ["PUT", "/comm/notes/{NoteNum}"],
  updateCommlog: ["PUT", "/commlogs/{CommlogNum}"],
  updateContact: ["PUT", "/contacts/{ContactNum}"],
  updateCounty: ["PUT", "/counties/{CountyNum}"],
  updateCovCat: ["PUT", "/covcats/{CovCatNum}"],
  updateCovSpan: ["PUT", "/covspans/{CovSpanNum}"],
  updateCreditCard: ["PUT", "/creditcards/{CreditCardNum}"],
  updateDefinition: ["PUT", "/definitions/{DefNum}"],
  updateDiscountPlan: ["PUT", "/discountplans/{DiscountPlanNum}"],
  updateDisease: ["PUT", "/diseases/{DiseaseNum}"],
  updateDiseaseDef: ["PUT", "/diseasedefs/{DiseaseDefNum}"],
  updateDocument: ["PUT", "/documents/{DocNum}"],
  updateDrugManufacturer: ["PUT", "/drugmanufacturers/{DrugManufacturerNum}"],
  updateDrugUnit: ["PUT", "/drugunits/{DrugUnitNum}"],
  updateDunning: ["PUT", "/dunnings/{DunningNum}"],
  updateEbill: ["PUT", "/ebills/{EbillNum}"],
  updateEduResource: ["PUT", "/eduresources/{EduResourceNum}"],
  updateEhrAmendment: ["PUT", "/ehramendments/{EhrAmendmentNum}"],
  updateEhrAptObs: ["PUT", "/ehraptobses/{EhrAptObsNum}"],
  updateEhrCarePlan: ["PUT", "/ehrcareplans/{EhrCarePlanNum}"],
  updateEhrMeasureEvent: ["PUT", "/ehrmeasureevents/{EhrMeasureEventNum}"],
  updateEhrPatient: ["PUT", "/ehrpatients/{PatNum}"],
  updateEhrProvKey: ["PUT", "/ehrprovkeys/{EhrProvKeyNum}"],
  updateEhrTrigger: ["PUT", "/ehrtriggers/{EhrTriggerNum}"],
  updateElectID: ["PUT", "/electids/{ElectIDNum}"],
  updateEmailAddress: ["PUT", "/emailaddresses/{EmailAddressNum}"],
  updateEmailAutograph: ["PUT", "/emailautographs/{EmailAutographNum}"],
  updateEmailMessage: ["PUT", "/emailmessages/{EmailMessageNum}"],
  updateEmailTemplate: ["PUT", "/emailtemplates/{EmailTemplateNum}"],
  updateEmployee: ["PUT", "/employees/{EmployeeNum}"],
  updateEmployer: ["PUT", "/employers/{EmployerNum}"],
  updateEncounter: ["PUT", "/encounters/{EncounterNum}"],
  updateEquipment: ["PUT", "/equipments/{EquipmentNum}"],
  updateEtransNote: ["POST", "/etranss/{EtransNum}/Note"],
  updateFamiliesAging: ["POST", "/accountmodules/Aging"],
  updateFamilyHealth: ["PUT", "/familyhealths/{FamilyHealthNum}"],
  updateFee: ["PUT", "/fees/{FeeNum}"],
  updateFeeSched: ["PUT", "/feescheds/{FeeSchedNum}"],
  updateFeeSchedNote: ["PUT", "/feeschednotes/{FeeSchedNoteNum}"],
  updateFrontdeskDevice: ["PUT", "/frontdesk/devices/{DeviceNum}"],
  updateImageAdjustPreset: ["PUT", "/imageadjustpresets/{ImageAdjustPresetNum}"],
  updateImageDraw: ["PUT", "/imagedraws/{ImageDrawNum}"],
  updateImagingDevice: ["PUT", "/imagingdevices/{ImagingDeviceNum}"],
  updateInsFilingCode: ["PUT", "/insfilingcodes/{InsFilingCodeNum}"],
  updateInsFilingCodeSubtype: ["PUT", "/insfilingcodesubtypes/{InsFilingCodeSubtypeNum}"],
  updateInsPending: ["PUT", "/inspendings/{InsPendingNum}"],
  updateInstallmentPlan: ["PUT", "/installmentplans/{InstallmentPlanNum}"],
  updateIntervention: ["PUT", "/interventions/{InterventionNum}"],
  updateLanguageForeign: ["PUT", "/languageforeigns/{LanguageForeignNum}"],
  updateMaintenanceChecks: ["POST", "/databasemaintenances/ShowChecks"],
  updateMedication: ["PUT", "/medications/{MedicationNum}"],
  updateMedicationPat: ["PUT", "/medicationpats/{MedicationPatNum}"],
  updateMount: ["PUT", "/mounts/{MountNum}"],
  updateOperatory: ["PUT", "/operatories/{OperatoryNum}"],
  updateOperatoryAppointmentProviders: ["POST", "/operatories/{OperatoryNum}/UpdateProviders"],
  updateOrthoHardware: ["PUT", "/orthohardwares/{OrthoHardwareNum}"],
  updateOrthoHardwareSpec: ["PUT", "/orthohardwarespecs/{OrthoHardwareSpecNum}"],
  updateOrthoRx: ["PUT", "/orthorxs/{OrthoRxNum}"],
  updatePatField: ["PUT", "/patfields/{PatFieldNum}"],
  updatePatPlan: ["PUT", "/patplans/{PatPlanNum}"],
  updatePatient: ["PUT", "/patients/{PatNum}"],
  updatePatientNote: ["PUT", "/patientnotes/{PatNum}"],
  updatePayPeriod: ["PUT", "/payperiods/{PayPeriodNum}"],
  updatePayPlanCharge: ["PUT", "/payplancharges/{PayPlanChargeNum}"],
  updatePayPlanTemplate: ["PUT", "/payplantemplates/{PayPlanTemplateNum}"],
  updatePayTerminal: ["PUT", "/payterminals/{PayTerminalNum}"],
  updatePayorType: ["PUT", "/payortypes/{PayorTypeNum}"],
  updatePerioExam: ["PUT", "/perioexams/{PerioExamNum}"],
  updatePopup: ["PUT", "/popups/{PopupNum}"],
  updateProcApptColor: ["PUT", "/procapptcolors/{ProcApptColorNum}"],
  updateProcButtonQuick: ["PUT", "/procbuttonquicks/{ProcButtonQuickNum}"],
  updateProcCodeNote: ["PUT", "/proccodenotes/{ProcCodeNoteNum}"],
  updateProcTP: ["PUT", "/proctps/{ProcTPNum}"],
  updateProcedureCode: ["PUT", "/procedurecodes/{CodeNum}"],
  updateProcedureGroupNote: ["POST", "/procedurelogs/{ProcNum}/GroupNote"],
  updateProcedures: ["POST", "/procedurelogs/EditAll"],
  updateProgramSettings: ["POST", "/preferences/UpdateProgramSettings"],
  updateReactivation: ["PUT", "/reactivations/{ReactivationNum}"],
  updateRecall: ["PUT", "/recalls/{RecallNum}"],
  updateRecallType: ["PUT", "/recalltypes/{RecallTypeNum}"],
  updateRefAttach: ["PUT", "/refattaches/{RefAttachNum}"],
  updateReferral: ["PUT", "/referrals/{ReferralNum}"],
  updateReminderRule: ["PUT", "/reminderrules/{ReminderRuleNum}"],
  updateRepeatChargeAmounts: ["POST", "/repeatcharges/ChangeAmounts"],
  updateReqNeeded: ["PUT", "/reqneededs/{ReqNeededNum}"],
  updateReqStudent: ["PUT", "/reqstudents/{ReqStudentNum}"],
  updateRxPat: ["PUT", "/rxpats/{RxNum}"],
  updateScheduledProcess: ["PUT", "/scheduledprocesses/{ScheduledProcessNum}"],
  updateSchedulingRelease: ["PUT", "/scheduling/releases/{ReleaseNum}"],
  updateSchedulingRule: ["PUT", "/scheduling/rules/{RuleNum}"],
  updateSchoolClass: ["PUT", "/schoolclasses/{SchoolClassNum}"],
  updateSchoolCourse: ["PUT", "/schoolcourses/{SchoolCourseNum}"],
  updateScreen: ["PUT", "/screens/{ScreenNum}"],
  updateSettingValues: ["PUT", "/settings/values"],
  updateSigButDef: ["PUT", "/sigbutdefs/{SigButDefNum}"],
  updateSigElementDef: ["PUT", "/sigelementdefs/{SigElementDefNum}"],
  updateSite: ["PUT", "/sites/{SiteNum}"],
  updateStateAbbr: ["PUT", "/stateabbrs/{StateAbbrNum}"],
  updateStatement: ["PUT", "/statements/{StatementNum}"],
  updateStatements: ["POST", "/statements/UpdateMany"],
  updateSupplier: ["PUT", "/suppliers/{SupplierNum}"],
  updateSupply: ["PUT", "/supplies/{SupplyNum}"],
  updateSupplyLot: ["PUT", "/supplylots/{SupplyLotNum}"],
  updateSupplyNeeded: ["PUT", "/supplyneededs/{SupplyNeededNum}"],
  updateSupplyOrder: ["PUT", "/supplyorders/{SupplyOrderNum}"],
  updateSupplyOrderItem: ["PUT", "/supplyorderitems/{SupplyOrderItemNum}"],
  updateTask: ["PUT", "/tasks/{TaskNum}"],
  updateTaskAttachment: ["PUT", "/taskattachments/{TaskAttachmentNum}"],
  updateTaskList: ["PUT", "/tasklists/{TaskListNum}"],
  updateTaskNote: ["PUT", "/tasknotes/{TaskNoteNum}"],
  updateTimeAdjust: ["PUT", "/timeadjusts/{TimeAdjustNum}"],
  updateTimeCardRule: ["PUT", "/timecardrules/{TimeCardRuleNum}"],
  updateToothInitial: ["PUT", "/toothinitials/{ToothInitialNum}"],
  updateTransworldAccountStatus: ["POST", "/transworld/accounts/Status"],
  updateTreatPlan: ["PUT", "/treatplans/{TreatPlanNum}"],
  updateTreatPlanFees: ["POST", "/procedurelogs/UpdateFees"],
  updateUserGroup: ["PUT", "/usergroups/{UserGroupNum}"],
  updateVaccineDef: ["PUT", "/vaccinedefs/{VaccineDefNum}"],
  updateWorkflowCalendar: ["PUT", "/workflow/calendar"],
  updateWorkflowJob: ["PUT", "/workflow/jobs/{JobNum}"],
  updateWorkflowSending: ["PUT", "/workflow/sending"],
  updateWorkflowTemplate: ["PUT", "/workflow/templates/{TemplateNum}"],
  updateZipCode: ["PUT", "/zipcodes/{ZipCodeNum}"],
  uploadClaimAttach: ["POST", "/claimattaches/Files"],
  uploadDocumentFile: ["POST", "/documents/Files"],
  uploadEmailAttach: ["POST", "/emailattaches/Files"],
  uploadMaintFile: ["POST", "/maintitems/{MaintItemNum}/Files"],
  uploadPracticeFile: ["POST", "/practicefiles/Files"],
  validateClaims: ["POST", "/claims/Validate"],
  verifyInsVerify: ["POST", "/insverifies/{InsVerifyNum}/Verify"],
  waitClaimSeatHold: ["POST", "/claims/{ClaimNum}/WaitForSeat"],
  withdrawSchedulingRelease: ["POST", "/scheduling/releases/{ReleaseNum}/Withdraw"],
  zeroOutClaims: ["POST", "/claims/ZeroOut"],
};
