// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/api_types.py from operations.txt and the API's specification. Not changed by hand.

/** What the API's specification calls its schemas. */
export interface Schemas {
  Appointment: {
    AptNum?: number;
    PatNum?: number | null;
    AptStatus?: Schemas["ApptStatus"];
    Pattern?: string;
    Confirmed?: number | null;
    TimeLocked?: boolean;
    Op?: number | null;
    Note?: string;
    ProvNum?: number | null;
    ProvHyg?: number | null;
    AptDateTime?: string | null;
    NextAptNum?: number | null;
    UnschedStatus?: number | null;
    IsNewPatient?: boolean;
    ProcDescript?: string;
    Assistant?: number | null;
    ClinicNum?: number | null;
    IsHygiene?: boolean;
    DateTStamp?: string | null;
    DateTimeArrived?: string | null;
    DateTimeSeated?: string | null;
    DateTimeDismissed?: string | null;
    InsPlan1?: number | null;
    InsPlan2?: number | null;
    DateTimeAskedToArrive?: string | null;
    ProcsColored?: string;
    ColorOverride?: number;
    AppointmentTypeNum?: number | null;
    SecUserNumEntry?: number | null;
    SecDateTEntry?: string | null;
    Priority?: Schemas["ApptPriority"];
    ProvBarText?: string;
    PatternSecondary?: string;
    ItemOrderPlanned?: number;
    IsMirrored?: boolean;
  };
  AppointmentAnswers: Record<string, "Yes" | "No">;
  AppointmentBroken: {
    BreakType?: "Missed" | "Cancelled" | null;
    IsProcedureCharted?: boolean;
    ProcDate?: string;
    ProcFee?: number;
    ProvNum?: number | null;
    ClinicNum?: number | null;
    Note?: string;
    BillingNote?: string;
  };
  AppointmentEditComm: {
    CommlogNum: number | null;
    EmailMessageNum: number | null;
    DateTime: string | null;
    CommType: number | null;
    CommSource: Schemas["CommItemSource"] | null;
    Text: string;
  };
  AppointmentEditPatient: {
    PatNum: number;
    Guarantor: number | null;
    LName: string;
    FName: string;
    MiddleI: string;
    Preferred: string;
    Birthdate?: string | null;
    AgeYears: number | null;
    HmPhone: string;
    WkPhone: string;
    WirelessPhone: string;
    TxtMsgOk: Schemas["YN"];
    Email: string;
    CreditType: string;
    BillingType: number | null;
    AddrNote: string;
    SiteNum: number | null;
    PriProv: number | null;
    SecProv: number | null;
    ClinicNum: number | null;
    PatStatus: Schemas["PatientStatus"];
    AskToArriveEarly: number;
    Position: Schemas["PatientPosition"];
    Gender: Schemas["PatientGender"];
    IsNewPatient?: boolean;
  };
  AppointmentEditPlan: { PlanNum: number; CarrierName: string };
  AppointmentEditProcedure: Schemas["Procedure"] & {
    ETag: string;
    Note: string;
    NoteUserNum: number | null;
    IsNoteSigned: boolean;
    PatientPortion?: number;
  };
  AppointmentEditWindow: {
    Appointment?: Schemas["Appointment"] & { ETag: string; IsRecallAppointment: boolean | null };
    ApptInsPlan1?: Schemas["AppointmentEditPlan"] | null;
    ApptInsPlan2?: Schemas["AppointmentEditPlan"] | null;
    PatInsPlan1: Schemas["AppointmentEditPlan"] | null;
    PatInsPlan2: Schemas["AppointmentEditPlan"] | null;
    HasInvalidPatPlans: boolean;
    InvalidPatPlans: Array<{ PatPlanNum: number; PatNum: number; InsSubNum: number; IsSubscriptionGone: boolean }>;
    IsHL7MessageSent?: boolean;
    Patient: Schemas["AppointmentEditPatient"];
    Balances?: { EstBalance: number; FamilyBalance: number };
    PatientPortion?: number;
    PrepaidAmount?: number;
    Procedures: Array<Schemas["AppointmentEditProcedure"]>;
    OtherAppointments: Array<{
      AptNum: number;
      AptStatus: Schemas["ApptStatus"];
      AptDateTime: string | null;
      NextAptNum: number | null;
      ProcDescript: string;
      ProcedureCount: number;
    }>;
    ApptFields: Array<{ FieldName: string; ApptFieldNum: number | null; FieldValue: string }>;
    Comms?: Array<Schemas["AppointmentEditComm"]>;
    HasMoreComms?: boolean;
    LabCases?: Array<{
      LabCaseNum: number;
      LaboratoryNum: number | null;
      Laboratory: string;
      ProvNum: number | null;
      Instructions: string;
      DateTimeDue: string | null;
      DateTimeSent: string | null;
      DateTimeRecd: string | null;
      DateTimeChecked: string | null;
    }>;
    Requirements?: Array<{
      ReqStudentNum: number;
      ProvNum: number | null;
      Descript: string;
      DateCompleted: string | null;
    }>;
    Covers: Schemas["Covers"];
  };
  AppointmentInPeriod: Schemas["Appointment"] & {
    ETag: string;
    CodeNums: Array<number>;
    CarrierNum1: number | null;
    CarrierNum2: number | null;
    Production: number;
    NetProduction: number;
    PatientPortion: number;
    LabCases: Array<{
      LabCaseNum: number;
      LaboratoryNum: number | null;
      Laboratory: string;
      DateTimeDue: string | null;
      DateTimeSent: string | null;
      DateTimeRecd: string | null;
      DateTimeChecked: string | null;
    }>;
    ApptFields: Array<Schemas["AppointmentPeriodField"]>;
    IsProphyOrPerioPastDue: boolean;
    IsRecallPastDue: boolean;
    IsRecallAppointment: boolean | null;
    IsInsuranceToVerify?: boolean;
    PreAuths: Array<{
      ProcNum: number;
      ProcCode: string;
      PlanNum: number;
      CarrierNum: number;
      Ordinal: number;
      IsPracticeListOnly: boolean;
    }>;
  };
  AppointmentPeriod: {
    DateFrom: string;
    DateTo: string;
    Appointments?: Array<Schemas["AppointmentInPeriod"]>;
    Patients?: Array<Schemas["AppointmentPeriodPatient"]>;
    Schedules?: Array<Schemas["ScheduleBlock"] & { ETag: string }>;
    Employees?: Array<Schemas["AppointmentPeriodHours"]>;
    Providers?: Array<Schemas["AppointmentPeriodHours"]>;
    LabCases?: Array<{ OperatoryNum: number | null; NotReceived: number }>;
    OperatoriesNotShown?: Array<number>;
    WaitingRoom?: Array<Schemas["WaitingPatient"]>;
    MedicalAlertsShown?: boolean;
    MedicalAlerts?: Array<Schemas["AppointmentPeriodMedicalAlerts"]>;
    ProductionGoal?: number;
    Covers: Schemas["Covers"];
  };
  AppointmentPeriodField: { FieldName: string; FieldValue: string };
  AppointmentPeriodHours: {
    ScheduleNum: number;
    SchedDate: string;
    ProvNum: number | null;
    EmployeeNum: number | null;
    StartTime: string;
    StopTime: string;
    Note: string;
  };
  AppointmentPeriodMedicalAlerts: {
    PatNum: number;
    AllergiesState: Schemas["MedicalListState"];
    Allergies: Array<{ Description: string; Reaction: string; IsUnknown: boolean }>;
    ProblemsState: Schemas["MedicalListState"];
    Problems: Array<{ DiseaseName: string; IsUnknown: boolean }>;
  };
  AppointmentPeriodPatient: {
    PatNum: number;
    PictureDocNum?: number | null;
    Guarantor: number | null;
    LName: string;
    FName: string;
    MiddleI: string;
    Preferred: string;
    Birthdate?: string | null;
    AgeYears: number | null;
    AgeMonths: number | null;
    Address: string;
    Address2: string;
    City: string;
    State: string;
    Zip: string;
    AddrNote: string;
    HmPhone: string;
    WkPhone: string;
    WirelessPhone: string;
    Email: string;
    PreferConfirmMethod: Schemas["ContactMethod"];
    PreferContactMethod: Schemas["ContactMethod"];
    PreferRecallMethod: Schemas["ContactMethod"];
    AskToArriveEarly: number;
    IsSchedulingRestricted: boolean;
    Language: string;
    Ward: string;
    BillingType: number | null;
    CreditType: string;
    ImageFolder: string;
    ApptModNote: string;
    MedUrgNote: string;
    Premed: boolean;
    HasMedicalAlert: boolean;
    FamFinUrgNote: string;
    HasFamilyBalance: boolean;
    HasInsurance: boolean;
    HasUnsentInsurance: boolean | null;
    DiscountPlanNum: number | null;
    DiscountPlan: string;
    Guardians: Array<{
      PatNumGuardian: number;
      FName: string;
      Preferred: string;
      Relationship: Schemas["GuardianRelationship"];
    }>;
    Referrals: Array<{ ReferralNum: number; RefType: Schemas["ReferralType"] }>;
    PatFields: Array<Schemas["AppointmentPeriodField"]>;
  };
  AppointmentPlaced: {
    Appointment: Schemas["Appointment"] | null;
    Placement: "Kept" | "Shortened" | "Unscheduled" | "Deleted";
    PlacementReason: "Blockout" | "StartTaken" | "TooLong" | null;
    DeletedAptNums: Array<number>;
    ProcNumsCompleted: Array<number>;
    ProcNumsScheduled: Array<number>;
    ProcNumsElsewhere: Array<number>;
    Warnings: Array<string>;
  };
  AppointmentUpdate: {
    PatNum?: number | null;
    AptStatus?: Schemas["ApptStatus"];
    Pattern?: string;
    Confirmed?: number | null;
    TimeLocked?: boolean;
    Op?: number | null;
    Note?: string;
    ProvNum?: number | null;
    ProvHyg?: number | null;
    AptDateTime?: string | null;
    NextAptNum?: number | null;
    UnschedStatus?: number | null;
    IsNewPatient?: boolean;
    Assistant?: number | null;
    ClinicNum?: number | null;
    IsHygiene?: boolean;
    DateTimeArrived?: string | null;
    DateTimeSeated?: string | null;
    DateTimeDismissed?: string | null;
    DateTimeAskedToArrive?: string | null;
    ColorOverride?: number;
    AppointmentTypeNum?: number | null;
    Priority?: Schemas["ApptPriority"];
    ProvBarText?: string;
    PatternSecondary?: string;
    IsMirrored?: boolean;
  };
  ApptPriority: "Normal" | "ASAP";
  ApptStatus:
    | "None"
    | "Scheduled"
    | "Complete"
    | "UnschedList"
    | "ASAP"
    | "Broken"
    | "Planned"
    | "PtNote"
    | "PtNoteCompleted";
  AuthClientKind: "Workstation" | "Service" | "Integration" | "PatientApplication" | "Device";
  AuthMe: {
    Kind: Schemas["AuthSessionKind"];
    User?: {
      UserNum?: number;
      UserName?: string;
      EmployeeNum?: number | null;
      ProvNum?: number | null;
      UserGroupNums?: Array<number>;
      IsSecurityAdmin?: boolean;
      DateTLastLogin?: string | null;
    } | null;
    Employee?: { EmployeeNum?: number; FName?: string; LName?: string } | null;
    Patient?: { PatNum?: number | null; PatNums?: Array<number>; Scopes?: Array<Schemas["AuthPatientScope"]> } | null;
    Client: { ClientNum: number; Name: string; Kind: Schemas["AuthClientKind"]; CertificateNotAfter?: string | null };
    Device?: { DeviceNum?: number; Name?: string; ClinicNum?: number | null } | null;
    Session: { SessionNum: number | null; ExpiresAt: string | null; IdleTimeout?: string | null };
    Permissions: Array<Schemas["AuthPermission"]>;
    Locks?: {
      SecurityLockDate?: string | null;
      SecurityLockDays?: number | null;
      SecurityLockIncludesAdmin?: boolean;
      AccountingLockDate?: string | null;
    };
    Clinics: { Enabled: boolean; IsRestricted?: boolean; ClinicNums: Array<number>; DefaultClinicNum?: number | null };
  };
  AuthPatientScope: "read" | "write" | "book" | "forms" | "pay" | "intake";
  AuthPermission: {
    PermType: string;
    FKey?: number;
    NewerDate?: string | null;
    NewerDays?: number | null;
    DateLimit?: string | null;
  };
  AuthSessionKind: "Staff" | "Service" | "Patient" | "DeviceStaff" | "DevicePatient" | "DeviceEmployee";
  CommItemSource:
    | "User"
    | "WebSched"
    | "ProgramLink"
    | "ApptReminder"
    | "EServices"
    | "SupplementalBackup"
    | "ApptThankYou"
    | "FHIR"
    | "NewPatThankYou"
    | "MsgToPay"
    | "MassEmail";
  ConfirmationSource: "Schedule" | "ConfirmationList" | "ConfirmationListMessage" | "ScheduleMessage";
  ContactMethod:
    | "None"
    | "DoNotCall"
    | "HmPhone"
    | "WkPhone"
    | "WirelessPh"
    | "Email"
    | "SeeNotes"
    | "Mail"
    | "TextMessage";
  Covers: { PatNums: Array<number> };
  EnumProcDrugUnit: "None" | "InternationalUnit" | "Gram" | "Milligram" | "Milliliter" | "Unit";
  FieldError: { field: string; code: string; message?: string };
  GuardianRelationship:
    | "None"
    | "Mother"
    | "Stepfather"
    | "Stepmother"
    | "Grandfather"
    | "Grandmother"
    | "Father"
    | "Brother"
    | "CareGiver"
    | "FosterChild"
    | "Guardian"
    | "Grandparent"
    | "Other"
    | "Parent"
    | "Stepchild"
    | "Self"
    | "Sibling"
    | "Sister"
    | "Spouse"
    | "Child"
    | "LifePartner"
    | "Friend"
    | "Grandchild"
    | "Sitter";
  ImageAnalysis: {
    DocNum: number;
    MountNum?: number | null;
    Status: Schemas["ImageAnalysisStatus"] | null;
    RequestId?: string | null;
    DateTSent?: string | null;
    DateTChecked?: string | null;
    Findings: Array<Schemas["ImageFinding"]>;
  };
  ImageAnalysisStatus:
    | "Polling"
    | "Received"
    | "Error"
    | "TimedOut"
    | "Uploading"
    | "ErrorUploading"
    | "ErrorProcessing"
    | "NoResults";
  ImageDrawType: "Text" | "Line" | "Pen" | "ScaleValue" | "Polygon";
  ImageFinding: {
    DrawType: Schemas["ImageDrawType"];
    ColorDraw?: number;
    ColorBack?: number;
    DrawingSegment?: string;
    DrawText?: string;
    FontSize?: number;
    Details?: string;
    Layer: number;
  };
  MedicalListState: "Listed" | "None" | "NoneActive" | "NotEntered";
  PatientGender: "Male" | "Female" | "Unknown" | "Other";
  PatientPosition: "Single" | "Married" | "Child" | "Widowed" | "Divorced";
  PatientSearch: {
    LName?: string;
    LNameAnywhere?: boolean;
    FName?: string;
    Phone?: string;
    Address?: string;
    City?: string;
    State?: string;
    Country?: string;
    Birthdate?: string | null;
    SSN?: string;
    PatNum?: number | null;
    ChartNumber?: string;
    Email?: string;
    SubscriberID?: string;
    InvoiceNumber?: number | null;
    ClaimNumber?: string;
    BillingType?: number | null;
    SiteNum?: number | null;
    ClinicNums?: Array<number>;
    AllClinics?: boolean;
    PatNums?: Array<number>;
    Members?: Array<{ LName?: string | null; FName?: string | null; Birthdate?: string | null }> | null;
    IncludeInactive?: boolean;
    IncludeArchived?: boolean;
    IncludeMerged?: boolean;
    GuarantorsOnly?: boolean;
    InitialPatNum?: number | null;
    Sort?: "PatNum" | "LName" | "FName" | "Age" | "PatStatus" | "HmPhone" | "WkPhone" | "WirelessPhone" | null;
    SortDescending?: boolean;
    Parts?: Array<"Visits" | "Specialty" | "Discharge" | "Admission">;
    Offset?: number;
    Limit?: number;
  };
  PatientSearchResult: {
    Items: Array<Schemas["PatientSearchRow"]>;
    HasMore: boolean;
    Matches?: Array<{ PatNums: Array<number> }>;
    ServerDateTime: Schemas["ServerDateTime"];
  };
  PatientSearchRow: Schemas["PatientSimple"] & {
    IsExactMatch?: boolean;
    MayOpen?: boolean;
    Age?: number | null;
    SSN?: string;
    Address2?: string;
    Country?: string;
    BillingType?: number;
    SecProv?: number | null;
    SiteNum?: number | null;
    Ward?: string;
    AdmitDate?: string | null;
    StatementNum?: number | null;
    NextVisit?: string | null;
    LastVisit?: string | null;
    Specialty?: number | null;
    DischargeDate?: string | null;
    AdmissionExamDone?: boolean;
    RecallTypeNumDue?: number | null;
  };
  PatientSimple: {
    PatNum: number;
    LName: string;
    FName: string;
    MiddleI?: string;
    Preferred?: string;
    PatStatus: Schemas["PatientStatus"];
    Birthdate?: string | null;
    Gender?: Schemas["PatientGender"];
    Guarantor: number;
    HmPhone?: string;
    WkPhone?: string;
    WirelessPhone?: string;
    Email?: string;
    Address?: string;
    City?: string;
    State?: string;
    Zip?: string;
    ChartNumber?: string;
    PriProv?: number | null;
    ClinicNum?: number | null;
    TxtMsgOk?: Schemas["YN"];
  };
  PatientStatus: "Patient" | "NonPatient" | "Inactive" | "Archived" | "Deleted" | "Deceased" | "Prospective";
  PlaceOfService:
    | "Office"
    | "PatientsHome"
    | "InpatHospital"
    | "OutpatHospital"
    | "SkilledNursFac"
    | "CustodialCareFacility"
    | "OtherLocation"
    | "MobileUnit"
    | "School"
    | "MilitaryTreatFac"
    | "FederalHealthCenter"
    | "PublicHealthClinic"
    | "RuralHealthClinic"
    | "EmergencyRoomHospital"
    | "AmbulatorySurgicalCenter"
    | "TelehealthOutsideHome"
    | "TelehealthInHome"
    | "OutreachSiteOrStreet";
  Problem: {
    type: string;
    title: string;
    status: number;
    detail?: string;
    instance?: string;
    code: string;
    errors?: Array<Schemas["FieldError"]>;
    count?: number;
    UsedBy?: Array<{ Kind: string; Count: number }>;
    Reason?: string;
    CompanyName?: string;
    Appointments?: Array<{ AptNum: number; AptDateTime: string }>;
    Accounts?: Array<{ PatNum: number; SentAt: string; IsUnsettled: boolean }>;
    Permissions?: Array<string>;
    DateLimit?: string;
    PregnancyExams?: { Count: number; Dates: Array<string> };
    MayBeWithPayer?: Array<{
      DeliveryNum: number;
      ClaimNum: number | null;
      ClaimIdentifier: string;
      LookedForUntil: string | null;
    }>;
    LegacySendNum?: number;
    Clients?: Array<string>;
    BatchNum?: number;
    OperatoryNums?: Array<number>;
    EhrLabNum?: number;
    AccountState?: string;
    AdjNums?: Array<number>;
    Analysis?: Schemas["ImageAnalysis"];
    AptNums?: Array<number>;
    ClaimNum?: number;
    ClaimProcNum?: number;
    CodeNum?: number;
    DocNum?: number;
    Entry?: number | null;
    FeeNums?: Array<number>;
    Field?: string;
    GroupNames?: Array<string>;
    ImportStatus?: string;
    InFlight?: { ClaimsQueued: number; DeliveriesOpen: number; ImportsRunning: boolean; LegacySendsOpen?: number };
    InstallmentPlanNum?: number;
    JournalEntryNum?: number;
    Kinds?: Array<{ Kind: string; Count: number }>;
    LedgerSaveNum?: number;
    NotBefore?: string;
    PatNumClone?: number;
    PatNums?: Array<number>;
    payments?: { PayNums: Array<number>; ClaimPaymentNums: Array<number> };
    PayPlanChargeNums?: Array<number>;
    PayPlanLinkNums?: Array<number>;
    ProcNoteNum?: number;
    ProcNum?: number;
    ProcNums?: Array<number>;
    provNums?: Array<number>;
    Reasons?: Array<string>;
    Resource?: string;
    RunNum?: number;
    State?: string;
    stopped?: {
      LedgerSaveNum?: number;
      StepsDone?: Array<string>;
      StepsMissing?: Array<string>;
      Finished?: Array<string>;
      Failed?: string | null;
      CarrierNum?: number | null;
      EmployerNum?: number | null;
      FeeSchedNum?: number | null;
      PlanNum?: number | null;
      IsNewPlan?: boolean;
      BenefitsAdded?: number;
      DeletedPlanNum?: number | null;
      InsSubNum?: number | null;
      PatPlanNum?: number | null;
    };
    Until?: string;
    question?: {
      code: string;
      text: string;
      choices: Array<{ value: string; label: string }>;
      claimNums?: Array<number>;
      deliveryNums?: Array<number>;
    };
    references?: Array<{
      kind: Schemas["RecordKind"];
      num: number;
      text: string;
      name?: string;
      withheld?: boolean;
      short?: string;
      subject?: string;
      patNum?: number;
      isGone?: boolean;
    }>;
  };
  ProcStat: "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "TPi";
  ProcUnitQtyType: "MultProcs" | "MinutesAnesth" | "ServiceUnits" | "Days";
  ProcUrgency: "Normal" | "Emergency";
  Procedure: {
    ProcNum?: number;
    PatNum?: number | null;
    AptNum?: number | null;
    ProcDate?: string | null;
    ProcFee?: number;
    Surf?: string;
    ToothNum?: string;
    ToothRange?: string;
    Priority?: number | null;
    ProcStatus?: Schemas["ProcStat"] | null;
    ProvNum?: number | null;
    Dx?: number | null;
    PlannedAptNum?: number | null;
    PlaceService?: Schemas["PlaceOfService"];
    Prosthesis?: string;
    DateOriginalProsth?: string | null;
    ClaimNote?: string;
    DateEntryC?: string | null;
    ClinicNum?: number | null;
    MedicalCode?: string;
    DiagnosticCode?: string;
    IsPrincDiag?: boolean;
    ProcNumLab?: number | null;
    BillingTypeOne?: number | null;
    BillingTypeTwo?: number | null;
    CodeNum?: number | null;
    CodeMod1?: string;
    CodeMod2?: string;
    CodeMod3?: string;
    CodeMod4?: string;
    RevCode?: string;
    UnitQty?: number;
    BaseUnits?: number;
    StartTime?: number;
    StopTime?: number;
    DateTP?: string | null;
    SiteNum?: number | null;
    HideGraphics?: boolean;
    CanadianTypeCodes?: string;
    ProcTime?: string;
    ProcTimeEnd?: string;
    DateTStamp?: string | null;
    Prognosis?: number | null;
    DrugUnit?: Schemas["EnumProcDrugUnit"];
    DrugQty?: number;
    UnitQtyType?: Schemas["ProcUnitQtyType"];
    StatementNum?: number | null;
    IsLocked?: boolean;
    BillingNote?: string;
    RepeatChargeNum?: number | null;
    DiagnosticCode2?: string;
    DiagnosticCode3?: string;
    DiagnosticCode4?: string;
    Discount?: number;
    SnomedBodySite?: string;
    ProvOrderOverride?: number | null;
    IsDateProsthEst?: boolean;
    IcdVersion?: number;
    IsCpoe?: boolean;
    SecUserNumEntry?: number | null;
    SecDateEntry?: string | null;
    DateComplete?: string | null;
    OrderingReferralNum?: number | null;
    TaxAmt?: number;
    Urgency?: Schemas["ProcUrgency"];
    DiscountPlanAmt?: number;
    NoBillIns?: boolean;
    HasPaySplits?: boolean;
    HasReceivedClaimProc?: boolean;
    IsLingualClassV?: boolean | null;
  };
  RecordKind:
    | "Claim"
    | "Patient"
    | "Procedure"
    | "Appointment"
    | "Task"
    | "TaskList"
    | "Delivery"
    | "Mailing"
    | "Era"
    | "Payment"
    | "InsPlan"
    | "Carrier"
    | "Provider"
    | "User"
    | "Clearinghouse"
    | "ClearinghouseTransaction"
    | "ClearinghouseReport"
    | "ClearinghouseBatch"
    | "EligibilityInquiry"
    | "WorkflowJob"
    | "WorkflowRun"
    | "PayPlan"
    | "Deposit"
    | "EForm"
    | "Document"
    | "Statement"
    | "StatementMailing"
    | "Adjustment"
    | "Clinic"
    | "RecallType"
    | "SchedulingRule"
    | "CardTransaction"
    | "Supply"
    | "Mount"
    | "InsPayment"
    | "Sheet";
  ReferenceList: { Name: string; Version: string; Rows?: Array<Record<string, unknown>> };
  ReferenceListName:
    | "AccountingAutoPays"
    | "Accounts"
    | "AlertCategories"
    | "AlertCategoryLinks"
    | "AppointmentRules"
    | "AppointmentTypes"
    | "ApptFieldDefs"
    | "ApptViewItems"
    | "ApptViews"
    | "AutoCodeConds"
    | "AutoCodeItems"
    | "AutoCodes"
    | "AutoNoteControls"
    | "AutoNotes"
    | "AutomationConditions"
    | "Automations"
    | "CanadianNetworks"
    | "Carriers"
    | "ChartViews"
    | "ClaimFormItems"
    | "ClaimForms"
    | "Clearinghouses"
    | "ClinicPrefs"
    | "Clinics"
    | "CodeGroups"
    | "Computers"
    | "Counties"
    | "CovCats"
    | "CovSpans"
    | "Defs"
    | "DictCustoms"
    | "DiseaseDefs"
    | "DisplayFields"
    | "DisplayReports"
    | "DrugManufacturers"
    | "DrugUnits"
    | "EFormDefs"
    | "EFormFieldDefs"
    | "EFormImportRules"
    | "Ebills"
    | "ElectIDs"
    | "EmailAddresses"
    | "EmailAutographs"
    | "EmailTemplates"
    | "Employees"
    | "Employers"
    | "FeeScheds"
    | "FieldDefLinks"
    | "ForkSettings"
    | "GroupPermissions"
    | "HL7DefFields"
    | "HL7DefMessages"
    | "HL7DefSegments"
    | "HL7Defs"
    | "ICD9s"
    | "ImagingDevices"
    | "InsFilingCodeSubtypes"
    | "InsFilingCodes"
    | "LanguageForeigns"
    | "LanguagePats"
    | "Lans"
    | "LetterMergeFields"
    | "LetterMerges"
    | "Letters"
    | "Medications"
    | "MountDefs"
    | "MountItemDefGuides"
    | "MountItemDefs"
    | "Operatories"
    | "OrthoChartTabLinks"
    | "OrthoChartTabs"
    | "OrthoHardwareSpecs"
    | "OrthoRxs"
    | "PatFieldDefs"
    | "PatFieldPickItems"
    | "PayPeriods"
    | "Pharmacies"
    | "Prefs"
    | "PrefsOfJobs"
    | "Printers"
    | "ProcApptColors"
    | "ProcButtonItems"
    | "ProcButtons"
    | "ProcCodeNotes"
    | "ProcMultiVisits"
    | "ProcedureCodes"
    | "ProgramProperties"
    | "Programs"
    | "ProviderClinicLinks"
    | "ProviderErxs"
    | "ProviderIdents"
    | "Providers"
    | "QuickPasteCats"
    | "QuickPasteNotes"
    | "RecallTriggers"
    | "RecallTypes"
    | "Referrals"
    | "ReplicationServers"
    | "RequiredFieldConditions"
    | "RequiredFields"
    | "SchoolClasses"
    | "SchoolCourses"
    | "SheetDefs"
    | "SheetFieldDefs"
    | "SigButDefs"
    | "SigElementDefs"
    | "Sites"
    | "Sops"
    | "StateAbbrs"
    | "TimeCardRules"
    | "ToolButItems"
    | "UpdateHistories"
    | "UserClinics"
    | "UserGroupAttaches"
    | "UserGroups"
    | "UserOdPrefs"
    | "Userods"
    | "VaccineDefs"
    | "WikiListHeaderWidths"
    | "WikiPages"
    | "ZipCodes";
  ReferenceLists: { Items: Array<Schemas["ReferenceList"]>; ServerDateTime: Schemas["ServerDateTime"] };
  ReferralType: "RefTo" | "RefFrom" | "RefCustom";
  SchedStatus: "Open" | "Override" | "Holiday";
  Schedule: {
    ScheduleNum?: number;
    SchedDate?: string | null;
    StartTime?: string;
    StopTime?: string;
    SchedType?: Schemas["ScheduleType"];
    ProvNum?: number | null;
    BlockoutType?: number | null;
    Note?: string;
    Status?: Schemas["SchedStatus"];
    EmployeeNum?: number | null;
    DateTStamp?: string | null;
    ClinicNum?: number | null;
  };
  ScheduleBlock: Schemas["Schedule"] & { OperatoryNums: Array<number> };
  ScheduleType: "Practice" | "Provider" | "Blockout" | "Employee" | "WebSchedASAP";
  ServerDateTime: string;
  SystemCapabilities: {
    Implementation: string;
    Version: string;
    ApiVersion: string;
    TimeZone: string;
    SchemaVersion?: string | null;
    Parts: Array<Schemas["SystemPart"]>;
    Limits: { MaxPageSize?: number; MaxUploadBytes?: number; EventRetentionDays?: number };
    Clinics?: boolean;
  };
  SystemEvent: {
    EventNum: number;
    Type: string;
    Resource?: string;
    Key?: number | null;
    PatNum?: number | null;
    ClinicNum?: number | null;
    ServerDateTime: Schemas["ServerDateTime"];
    Types?: Array<string> | null;
    Days?: Array<string> | null;
    TaskListNums?: Array<number> | null;
    EmailAddressNums?: Array<number> | null;
    UserNum?: number | null;
  };
  SystemPart: {
    Name:
      | "core"
      | "scheduling"
      | "forms"
      | "patient"
      | "frontdesk"
      | "comm"
      | "clearinghouse"
      | "workflow"
      | "speech"
      | "auth"
      | "audit"
      | "payments"
      | "analytics"
      | "system"
      | "reference"
      | "reports";
    Enabled?: boolean;
    Resources: Array<{ Path: string; Since: string; Operations?: Array<string>; Features?: Array<string> }>;
  };
  SystemPosition: { Series: string; EventNum: number; ServerDateTime: Schemas["ServerDateTime"] };
  WaitingPatient: {
    AptNum: number;
    PatNum: number;
    LName: string;
    FName: string;
    Preferred: string;
    Op: number | null;
    AptDateTime: string;
    DateTimeArrived: string;
  };
  WaitingRoom: { Items: Array<Schemas["WaitingPatient"]>; Covers: Schemas["Covers"] };
  YN: "Unknown" | "Yes" | "No";
}

/** The operations that the page may use. */
export interface Operations {
  arriveAppointment: { Path: { AptNum: number }; Body: { DateTime?: string | null }; Answer: Schemas["Appointment"] };
  confirmAppointment: {
    Path: { AptNum: number };
    Body: { Confirmed: number; Source?: Schemas["ConfirmationSource"] };
    Answer: Schemas["Appointment"];
  };
  getAppointmentEdit: {
    Path: { AptNum: number };
    Query?: { Parts?: Array<"Comms" | "LabCases" | "Requirements" | "Balances" | "EstPatientPortion" | "Prepaid"> };
    Answer: Schemas["AppointmentEditWindow"];
  };
  getAppointmentPeriod: {
    Query: {
      DateFrom: string;
      DateTo: string;
      ApptViewNum?: number;
      ClinicNum?: number;
      OperatoryNums?: Array<number>;
      ProvNums?: Array<number>;
      PinnedAptNums?: Array<number>;
      Parts?: Array<
        | "Appointments"
        | "Schedules"
        | "Employees"
        | "Providers"
        | "LabCases"
        | "ProductionGoal"
        | "VerifyInsurance"
        | "WaitingRoom"
        | "PatientPictures"
        | "MedicalAlerts"
      >;
    };
    Answer: Schemas["AppointmentPeriod"];
  };
  getAuthMe: { Answer: Schemas["AuthMe"] };
  getCapabilities: { Answer: Schemas["SystemCapabilities"] };
  getReferenceData: {
    Query?: { Lists?: Array<Schemas["ReferenceListName"]>; Have?: Array<string> };
    Answer: Schemas["ReferenceLists"];
  };
  getWaitingRoom: { Answer: Schemas["WaitingRoom"] };
  moveAppointment: {
    Path: { AptNum: number };
    Body: {
      AptDateTime: string;
      Op: number;
      ProvNum?: number | null;
      ProvHyg?: number | null;
      Pattern?: string;
      DateTimeAskedToArrive?: string | null;
      Source?: "Schedule" | "Pinboard";
      FitPlace?: boolean;
      Broken?: Schemas["AppointmentBroken"];
      Answers?: Schemas["AppointmentAnswers"];
    };
    Answer: Schemas["AppointmentPlaced"];
  };
  saveAppointmentEdit: {
    Body: {
      AptNum?: number | null;
      Appointment: Schemas["AppointmentUpdate"];
      ProcNums: Array<number>;
      InsPlan1?: number | null;
      InsPlan2?: number | null;
      LabCaseNums?: Array<number>;
      Broken?: Schemas["AppointmentBroken"];
      Then?: "Stay" | "Unscheduled" | "Pinboard";
      FitPlace?: boolean;
      FitFrom?: "Schedule" | "Chart";
      IsDraft?: boolean;
      IsPinned?: boolean;
      IsNew?: boolean;
      Answers?: Schemas["AppointmentAnswers"];
    };
    Answer: Schemas["AppointmentPlaced"];
  };
  searchPatients: { Body: Schemas["PatientSearch"]; Answer: Schemas["PatientSearchResult"] };
}

/** Method and path of each. */
export const PATHS: { readonly [Name in keyof Operations]: readonly [method: string, path: string] } = {
  arriveAppointment: ["POST", "/appointments/{AptNum}/Arrive"],
  confirmAppointment: ["POST", "/appointments/{AptNum}/Confirm"],
  getAppointmentEdit: ["GET", "/appointments/{AptNum}/Edit"],
  getAppointmentPeriod: ["GET", "/appointments/Period"],
  getAuthMe: ["GET", "/auth/me"],
  getCapabilities: ["GET", "/capabilities"],
  getReferenceData: ["GET", "/referencedata"],
  getWaitingRoom: ["GET", "/appointments/WaitingRoom"],
  moveAppointment: ["POST", "/appointments/{AptNum}/Move"],
  saveAppointmentEdit: ["POST", "/appointments/SaveEdit"],
  searchPatients: ["POST", "/patients/Search"],
};
