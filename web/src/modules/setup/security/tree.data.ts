// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/permissions.py from the Windows app. Never edit it here.

/** Each line one step deeper than the one it belongs to. In quotes a heading, otherwise a permission. */
export const treeText = `
"Main Menu"
  "File"
    GraphicsEdit
    ChooseDatabase
    PrinterSetup
  Setup
    "Chart - EHR"
      EhrEmergencyAccess
      EhrMeasureEventEdit
    "Advanced Setup"
      ReplicationSetup
      ShowFeatures
    AutoNoteQuickNoteEdit
    "Definitions"
      DefEdit
    "Dental School"
      AdminDentalInstructors
      AdminDentalStudents
      AdminDentalEvaluations
    PatientServicesSetup
    Schedules
    "Security"
      SecurityAdmin
      AddNewUser
      ManageHighSecurityProgProperties
      UpdateInstall
      BadgeIdEdit
  "Lists"
    ProcCodeEdit
    FeeSchedEdit
    AllowFeeEditWhileReceivingClaim
    ProviderFeeEdit
    MedicationDefEdit
    AllergyDefEdit
    AllergyMerge
    ProblemDefEdit
    "Providers"
      ProviderAdd
      ProviderEdit
      ProviderAlphabetize
    "Clinics"
      ClinicEdit
      UnrestrictedSearch
    "Referrals"
      ReferralAdd
      ReferralEdit
      RefAttachAdd
      RefAttachDelete
  Reports
    ReportProdIncAllProviders
    ReportDailyAllProviders
    GraphicalReportSetup
    GraphicalReports
    UserQuery
    UserQueryAdmin
    AnalyticsDrillDown
    CommandQuery
    NewClaimsProcNotBilled
  "Tools"
    "Misc Tools"
      MedicationMerge
      PatientMerge
      ProviderMerge
      ReferralMerge
    Advertising
    AuditTrail
    CertificationEmployee
    CertificationSetup
    RepeatChargeTool
    SetupWizard
    WebFormAccess
    Zoom
  "eServices"
    EServicesSetup
    WorkflowSetup
  "Help"
    QueryMonitor
"Main Toolbar"
  CommlogCreate
  CommlogEdit
  CommContacts
    CallRecordingListen
  EmailSend
  EmailMessageDelete
  TextMessageView
  TextMessageSend
  WebMailSend
  SheetEdit
    SheetDelete
  EFormEdit
    EFormDelete
  TaskEdit
  EditReadOnlyTasks
  TaskNoteEdit
  TaskDelete
  TaskListCreate
  PopupEdit
AppointmentsModule
  AppointmentCreate
  AppointmentMove
  AppointmentResize
  AppointmentEdit
    AppointmentDelete
  AppointmentCompleteEdit
    AppointmentCompleteDelete
  ViewAppointmentAuditTrail
  EcwAppointmentRevise
  InsPlanVerifyList
  ApptConfirmStatusEdit
  BlockoutAdd
  BlockoutDelete
  Blockouts
  BlockoutsFlagged
FamilyModule
  InsPlanEdit
    InsPlanPickListExisting
    InsuranceVerification
  InsPlanChangeAssign
  InsPlanChangeSubsc
  InsPlanOrthoEdit
  CarrierCreate
  CarrierEdit
  PatientBillingEdit
  PatPriProvEdit
  PatientApptRestrict
  ArchivedPatientSelect
  ArchivedPatientEdit
  PatientSSNView
  PatientDOBView
  PatientEdit
  SuperFamilyDisband
AccountModule
  "Claim"
    ClaimSend
    ClaimSentEdit
    ClaimDelete
    ClaimHistoryEdit
    ClaimView
    ClaimProcClaimAttachedProvEdit
    ClaimProcFieldsBilledToInsEdit
    ClaimProcReceivedEdit
    UpdateCustomTracking
    PreAuthSentEdit
  AccountProcsQuickAdd
  "Insurance Payment"
    InsPayCreate
    InsPayEdit
    InsWriteOffEdit
  "Payment"
    PaymentCreate
    PaymentEdit
    SplitCreatePastLockDate
  "Payment Plan"
    PayPlanEdit
    PayPlanUnlock
    PayPlanChargeDateEdit
  "Adjustment"
    AdjustmentCreate
    AdjustmentEdit
    AdjustmentEditZero
    AdjustmentTypeDeny
  "Statement"
    StatementCSV
TPModule
  TreatPlanEdit
  TreatPlanPresenterEdit
  TreatPlanSign
  PredeterminationDecide
ChartModule
  "Procedure"
    ProcExistingEdit
    ProcEditShowFee
    ProcTPEditFee
    ProcDelete
    ProcedureNoteFull
    ProcedureNoteUser
    GroupNoteEditSigned
  "Completed Procedure"
    ProcComplCreate
    ProcCompleteEdit
    ProcCompleteStatusEdit
    ProcCompleteNote
    ProcCompleteAddAdj
    ProcCompleteEditMisc
  SpeechDictate
  "Rx"
    RxCreate
    RxEdit
  OrthoChartEditFull
  OrthoChartEditUser
  PerioEdit
  PerioEditCopy
  "Anesthesia"
    AnesthesiaIntakeMeds
    AnesthesiaControlMeds
  PatMedicationListEdit
  PatAllergyListEdit
  PatProblemListEdit
  ChartViewsEdit
ImagingModule
  ImageCreate
  ImageDelete
  ImageEdit
  ImageSignatureCreate
  SignedImageEdit
  ImageExport
  ImageAdjustPresets
ManageModule
  Accounting
    AccountingCreate
    AccountingEdit
  Billing
  DepositSlips
  Backup
  "Time Card"
    TimecardsEditAll
    TimecardDeleteEntry
    ProtectedLeaveAdjustmentEdit
  "Supply Inventory"
    "Equipment"
      EquipmentSetup
      EquipmentDelete
    InventoryAdjust
    SupplierEdit
  "Routine Maintenance"
    MaintenanceSetup
    MaintenanceRecord
"Merge Tools"
  InsCarrierCombine
  InsPlanMerge
  RxMerge
"Web Applications"
  MobileWeb
ChildDaycareEdit
`;

/** They can go for what is newer than a date or so many days only. */
export const datedText =
  "AccountingCreate AccountingEdit AdjustmentCreate AdjustmentEdit ClaimDelete ClaimHistoryEdit ClaimProcReceivedEdit ClaimSentEdit CommlogEdit DepositSlips EFormEdit EquipmentDelete ImageDelete InsPayEdit InsWriteOffEdit NewClaimsProcNotBilled OrthoChartEditFull OrthoChartEditUser PaymentEdit PerioEdit PreAuthSentEdit ProcComplCreate ProcCompleteEdit ProcCompleteNote ProcCompleteEditMisc ProcCompleteStatusEdit ProcCompleteAddAdj ProcExistingEdit ProcDelete SheetEdit TimecardDeleteEntry TreatPlanEdit TreatPlanSign PaymentCreate ImageEdit ImageExport";

/** What the window says behind the name of some. */
export const abouts: Readonly<Record<string, string>> = {
  Setup: "Covers a wide variety of setup functions",
  Blockouts: "types without the NS or DC flag",
  AppointmentCreate: "Includes scheduling a planned appointment from the Pinboard",
  AppointmentMove: "Dragging, sending to the Pinboard, or setting unscheduled, for any appointment status",
  AppointmentEdit:
    "Includes breaking appointments and deleting appointments from the unscheduled list. Does not include moving or resizing. Also see Completed Appointment Edit",
  AppointmentCompleteEdit: "Includes breaking a completed appointment",
  InsWriteOffEdit: "Also needed to create or delete claim procedures",
};
