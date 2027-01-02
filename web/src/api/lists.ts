// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/api_types.py from operations.txt and the API's specification. Not changed by hand.

interface Shapes {
  Account: { AccountNum?: number; Description?: string; AcctType?: Shapes["AccountType"]; BankNumber?: string; Inactive?: boolean; AccountColor?: number; IsRetainedEarnings?: boolean };
  AccountType: "Asset" | "Liability" | "Equity" | "Income" | "Expense";
  AccountingAutoPay: { AccountingAutoPayNum?: number; PayType?: number | null; PickList?: string };
  AlertCategory: { AlertCategoryNum?: number; IsHQCategory?: boolean; InternalName?: string; Description?: string };
  AlertCategoryLink: { AlertCategoryLinkNum?: number; AlertCategoryNum?: number | null; AlertType?: Shapes["AlertType"] };
  AlertType: "Generic" | "OnlinePaymentsPending" | "VoiceMailMonitor" | "RadiologyProcedures" | "CallbackRequested" | "WebSchedNewPat" | "WebSchedNewPatApptCreated" | "NumberBarredFromTexting" | "MaxConnectionsMonitor" | "WebSchedASAPApptCreated" | "AsteriskServerMonitor" | "MultipleEConnectors" | "EConnectorDown" | "EConnectorError" | "DoseSpotProviderRegistered" | "DoseSpotClinicRegistered" | "WebSchedRecallApptCreated" | "ClinicsChanged" | "ClinicsChangedInternal" | "MultipleOpenDentalServices" | "OpenDentalServiceDown" | "WebMailReceived" | "EconnectorEmailTooManySendFails" | "SupplementalBackups" | "EConnectorMySqlTime" | "CareCreditBatchError" | "PatientArrival" | "EmailSecure" | "WebSchedExistingPatApptCreated" | "CloudAlertWithinLimit" | "WebFormsReady" | "PushHubDown" | "Update" | "ReplicationMonitor" | "WebSchedRecallsNotSending" | "TenDlc" | "AddToCalendar" | "EConnectorRedistributableMissing" | "SMSThread" | "SignatureCleared" | "Pearl" | "BetterDiagnostics" | "MessageToPayTag" | "MassEmailUpload" | "MassEmailReceipt" | "HQNotification" | "TreatmentPlanImagesFolderInaccesible" | "PaymentPlanImagesFolderInaccesible" | "CannotCreateOrAccessPatientFolder" | "DefaultEmailNotSet" | "PaySuite" | "EServiceListenerError" | "MariaDbFullBackupError" | "MariaDbIncrementalBackupError" | "EConnectorCritical" | "MaintenanceDueSoon" | "MaintenanceOverdue" | "InventoryLowStock" | "InventoryExpiring" | "PredeterminationNotSent";
  AppointmentRule: { AppointmentRuleNum?: number; RuleDesc?: string; CodeStart?: string; CodeEnd?: string; IsEnabled?: boolean };
  AppointmentType: { AppointmentTypeNum?: number; AppointmentTypeName?: string; AppointmentTypeColor?: number; ItemOrder?: number; IsHidden?: boolean; Pattern?: string; CodeStr?: string; CodeStrRequired?: string; RequiredProcCodesNeeded?: Shapes["EnumRequiredProcCodesNeeded"]; BlockoutTypes?: string };
  ApptFieldDef: { ApptFieldDefNum?: number; FieldName?: string; FieldType?: Shapes["ApptFieldType"]; PickList?: string; ItemOrder?: number };
  ApptFieldType: "Text" | "PickList";
  ApptStatus: "None" | "Scheduled" | "Complete" | "UnschedList" | "ASAP" | "Broken" | "Planned" | "PtNote" | "PtNoteCompleted";
  ApptView: { ApptViewNum?: number; Description?: string; ItemOrder?: number; RowsPerIncr?: number; OnlyScheduledProvs?: boolean; OnlySchedBeforeTime?: string; OnlySchedAfterTime?: string; StackBehavUR?: Shapes["ApptViewStackBehavior"]; StackBehavLR?: Shapes["ApptViewStackBehavior"]; ClinicNum?: number | null; ApptTimeScrollStart?: string; IsScrollStartDynamic?: boolean; IsApptBubblesDisabled?: boolean; WidthOpMinimum?: number; WaitingRmName?: Shapes["EnumWaitingRmName"]; OnlyScheduledProvDays?: boolean; ShowMirroredAppts?: boolean };
  ApptViewAlignment: "Main" | "UR" | "LR";
  ApptViewItem: { ApptViewItemNum?: number; ApptViewNum?: number | null; OpNum?: number | null; ProvNum?: number | null; ElementDesc?: string; ElementOrder?: number; ElementColor?: number; ElementAlignment?: Shapes["ApptViewAlignment"]; ApptFieldDefNum?: number | null; PatFieldDefNum?: number | null; IsMobile?: boolean };
  ApptViewStackBehavior: "Vertical" | "Horizontal";
  AutoCode: { AutoCodeNum?: number; Description?: string; IsHidden?: boolean; LessIntrusive?: boolean };
  AutoCodeCond: { AutoCodeCondNum?: number; AutoCodeItemNum?: number | null; Cond?: Shapes["AutoCondition"] };
  AutoCodeItem: { AutoCodeItemNum?: number; AutoCodeNum?: number | null; CodeNum?: number | null };
  AutoCondComparison: "Equals" | "GreaterThan" | "LessThan" | "Contains" | "None";
  AutoCondField: "NeedsSheet" | "Problem" | "Medication" | "Allergy" | "Age" | "Gender" | "Labresult" | "InsuranceNotEffective" | "BillingType" | "IsProcRequired" | "IsControlled" | "IsPatientInstructionPresent" | "PlanNum" | "ClaimContainsProcCode" | "PatientProcedureClinicMismatch" | "CarriersMatch";
  AutoCondition: "Anterior" | "Posterior" | "Premolar" | "Molar" | "One_Surf" | "Two_Surf" | "Three_Surf" | "Four_Surf" | "Five_Surf" | "First" | "EachAdditional" | "Maxillary" | "Mandibular" | "Primary" | "Permanent" | "Pontic" | "Retainer" | "AgeOver18";
  AutoNote: { AutoNoteNum?: number; AutoNoteName?: string; MainText?: string; Category?: number | null; ProcCodes?: string };
  AutoNoteControl: { AutoNoteControlNum?: number; Descript?: string; ControlType?: string; ControlLabel?: string; ControlOptions?: string };
  Automation: { AutomationNum?: number; Description?: string; Autotrigger?: Shapes["EnumAutomationTrigger"]; ProcCodes?: string; AutoAction?: Shapes["AutomationAction"]; SheetDefNum?: number | null; CommType?: number | null; MessageContent?: string; AptStatus?: Shapes["ApptStatus"]; AppointmentTypeNum?: number | null; PatStatus?: Shapes["PatientStatus"] };
  AutomationAction: "PrintPatientLetter" | "CreateCommlog" | "PrintReferralLetter" | "ShowExamSheet" | "PopUp" | "SetApptASAP" | "ShowConsentForm" | "SetApptType" | "PopUpThenDisable10Min" | "PatRestrictApptSchedTrue" | "PatRestrictApptSchedFalse" | "PrintRxInstruction" | "ChangePatStatus";
  AutomationCondition: { AutomationConditionNum?: number; AutomationNum?: number | null; CompareField?: Shapes["AutoCondField"]; Comparison?: Shapes["AutoCondComparison"]; CompareString?: string };
  BypassLockStatus: "NeverBypass" | "BypassIfZero" | "BypassAlways";
  CanSupTransTypes: "None" | "EligibilityTransaction_08" | "EligibilityResponse_18" | "CobClaimTransaction_07" | "ClaimAckEmbedded_11e" | "ClaimEobEmbedded_21e" | "ClaimReversal_02" | "ClaimReversalResponse_12" | "PredeterminationSinglePage_03" | "PredeterminationMultiPage_03" | "PredeterminationAck_13" | "PredeterminationAckEmbedded_13e" | "RequestForOutstandingTrans_04" | "OutstandingTransAck_14" | "EmailTransaction_24" | "RequestForSummaryReconciliation_05" | "SummaryReconciliation_15" | "RequestForPaymentReconciliation_06" | "PaymentReconciliation_16" | "Attachment_09";
  CanadianNetwork: { CanadianNetworkNum?: number; Abbrev?: string; Descript?: string; CanadianTransactionPrefix?: string; CanadianIsRprHandler?: boolean };
  Carrier: { CarrierNum?: number; CarrierName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string; ElectID?: string; NoSendElect?: Shapes["NoSendElectType"]; IsCDA?: boolean; CDAnetVersion?: string; CanadianNetworkNum?: number | null; IsHidden?: boolean; CanadianEncryptionMethod?: number; CanadianSupportedTypes?: Array<Shapes["CanSupTransTypes"]>; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null; TIN?: string; CarrierGroupName?: number | null; ApptTextBackColor?: number; IsCoinsuranceInverted?: boolean; TrustedEtransFlags?: Array<Shapes["TrustedEtransTypes"]>; CobInsPaidBehaviorOverride?: Shapes["EclaimCobInsPaidBehavior"]; EraAutomationOverride?: Shapes["EraAutomationMode"]; OrthoInsPayConsolidate?: Shapes["EnumOrthoInsPayConsolidate"]; PaySuiteTransSup?: Shapes["EnumPaySuiteTransTypes"]; PreAuthCodes?: string };
  ChartView: { ChartViewNum?: number; Description?: string; ItemOrder?: number; ProcStatuses?: Array<Shapes["ChartViewProcStat"]>; ObjectTypes?: Array<Shapes["ChartViewObjs"]>; ShowProcNotes?: boolean; IsAudit?: boolean; SelectedTeethOnly?: boolean; DatesShowing?: Shapes["ChartViewDates"]; IsTpCharting?: boolean };
  ChartViewDates: "All" | "Today" | "Yesterday" | "ThisYear" | "LastYear";
  ChartViewObjs: "None" | "Appointments" | "CommLog" | "CommLogFamily" | "Tasks" | "Email" | "LabCases" | "Rx" | "Sheets" | "CommLogSuperFamily" | "All";
  ChartViewProcStat: "None" | "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "All";
  ClaimForm: { ClaimFormNum?: number; Description?: string; IsHidden?: boolean; FontName?: string; FontSize?: number; UniqueID?: string; PrintImages?: boolean; OffsetX?: number; OffsetY?: number; Width?: number; Height?: number };
  ClaimFormItem: { ClaimFormItemNum?: number; ClaimFormNum?: number; ImageFileName?: string; FieldName?: string; FormatString?: string; XPos?: number; YPos?: number; Width?: number; Height?: number };
  Clearinghouse: { ClearinghouseNum?: number; Description?: string; ExportPath?: string; Payors?: string; Eformat?: Shapes["ElectronicClaimFormat"]; ISA05?: string; SenderTIN?: string; ISA07?: string; ISA08?: string; ISA15?: string; ResponsePath?: string; LastBatchNumber?: number; SenderName?: string; SenderTelephone?: string; GS03?: string; ISA02?: string; ISA04?: string; ISA16?: string; SeparatorData?: string; SeparatorSegment?: string; ClinicNum?: number | null; HqClearinghouseNum?: number | null; IsEraDownloadAllowed?: Shapes["EraBehaviors"]; IsClaimExportAllowed?: boolean; IsAttachmentSendAllowed?: boolean; LocationID?: string; CommBridge?: Shapes["ClearinghouseBridge"]; HasLocationID?: boolean; HasISA02?: boolean; HasISA04?: boolean };
  ClearinghouseBridge: "None" | "WebMD" | "BCBSGA" | "Renaissance" | "ClaimConnect" | "RECS" | "Inmediata" | "AOS" | "PostnTrack" | "ITRANS" | "Tesia" | "MercuryDE" | "ClaimX" | "DentiCal" | "EmdeonMedical" | "Claimstream" | "NHS" | "EDS" | "Ramq" | "EdsMedical" | "Lantek" | "ITRANS2" | "VyneDental" | "OpenPmsApi";
  Clinic: { ClinicNum?: number; Description?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; BillingAddress?: string; BillingAddress2?: string; BillingCity?: string; BillingState?: string; BillingZip?: string; PayToAddress?: string; PayToAddress2?: string; PayToCity?: string; PayToState?: string; PayToZip?: string; Phone?: string; BankNumber?: string; DefaultPlaceService?: Shapes["PlaceOfService"]; InsBillingProv?: number | null; Fax?: string; EmailAddressNum?: number | null; DefaultProv?: number | null; IsMedicalOnly?: boolean; UseBillAddrOnClaims?: boolean; Region?: number | null; ItemOrder?: number; IsInsVerifyExcluded?: boolean; Abbr?: string; IsConfirmEnabled?: boolean; IsHidden?: boolean; ExternalID?: number; SchedNote?: string; HasProcOnRx?: boolean; TimeZone?: string; EmailAliasOverride?: string };
  ClinicPref: { ClinicPrefNum?: number; ClinicNum?: number | null; PrefName?: string; ValueString?: string };
  CodeGroup: { CodeGroupNum?: number; GroupName?: string; ProcCodes?: string; ItemOrder?: number; CodeGroupFixed?: Shapes["EnumCodeGroupFixed"]; IsHidden?: boolean; ShowInAgeLimit?: boolean; ShowInFrequency?: boolean; ShowInOther?: boolean; ShowInHistory?: boolean; HistProcCode?: string; IsPerioFourQuads?: boolean };
  Computer: { ComputerNum?: number; CompName?: string; LastHeartBeat?: string | null };
  ConditionOperator: "Equals" | "NotEquals" | "GreaterThan" | "LessThan" | "GreaterThanOrEqual" | "LessThanOrEqual";
  County: { CountyNum?: number; CountyName?: string; CountyCode?: string };
  CovCat: { CovCatNum?: number; Description?: string; DefaultPercent?: number; CovOrder?: number; IsHidden?: boolean; EbenefitCat?: Shapes["EbenefitCategory"] };
  CovSpan: { CovSpanNum?: number; CovCatNum?: number | null; FromCode?: string; ToCode?: string };
  DataTypeHL7: "CE" | "CNE" | "CP" | "CQ" | "CWE" | "CX" | "DR" | "DT" | "DTM" | "EI" | "EIP" | "FT" | "HD" | "ID" | "IS" | "MSG" | "NM" | "PL" | "PRL" | "PT" | "SI" | "ST" | "TQ" | "Varied" | "VID" | "XAD" | "XCN" | "XON" | "XPN" | "XTN";
  Def: { DefNum?: number; Category?: Shapes["DefCat"]; ItemOrder?: number; ItemName?: string; ItemValue?: string; ItemColor?: number; IsHidden?: boolean; Supp?: string };
  DefCat: "AccountColors" | "AdjTypes" | "ApptConfirmed" | "ApptProcsQuickAdd" | "BillingTypes" | "ClaimFormats" | "DunningMessages" | "FeeSchedNamesOld" | "MedicalNotes" | "OperatoriesOld" | "PaymentTypes" | "ProcCodeCats" | "ProgNoteColors" | "RecallUnschedStatus" | "ServiceNotes" | "DiscountTypes" | "Diagnosis" | "AppointmentColors" | "ImageCats" | "ApptPhoneNotes" | "TxPriorities" | "MiscColors" | "ChartGraphicColors" | "ContactCategories" | "LetterMergeCats" | "BlockoutTypes" | "ProcButtonCats" | "CommLogTypes" | "SupplyCats" | "PaySplitUnearnedType" | "Prognosis" | "ClaimCustomTracking" | "InsurancePaymentType" | "TaskPriorities" | "FeeColors" | "ProviderSpecialties" | "ClaimPaymentTracking" | "AccountQuickCharge" | "InsuranceVerificationStatus" | "Regions" | "ClaimPaymentGroups" | "AutoNoteCats" | "WebSchedNewPatApptTypes" | "ClaimErrorCode" | "ClinicSpecialty" | "JobPriorities" | "CarrierGroupNames" | "PayPlanCategories" | "AutoDeposit" | "InsuranceFilingCodeGroup" | "TimeCardAdjTypes" | "WebSchedExistingApptTypes" | "CertificationCategories" | "EClipboardImageCapture" | "TaskCategories" | "OperatoryTypes" | "EmployeeTitles" | "CommLogReferralTypes";
  DictCustom: { DictCustomNum?: number; WordText?: string };
  DiseaseDef: { DiseaseDefNum?: number; DiseaseName?: string; ItemOrder?: number; IsHidden?: boolean; DateTStamp?: string | null; ICD9Code?: string; SnomedCode?: string; Icd10Code?: string };
  DisplayField: { DisplayFieldNum?: number; InternalName?: string; ItemOrder?: number; Description?: string; ColumnWidth?: number; Category?: Shapes["DisplayFieldCategory"]; ChartViewNum?: number | null; PickList?: string; DescriptionOverride?: string };
  DisplayFieldCategory: "None" | "PatientSelect" | "PatientInformation" | "AccountModule" | "RecallList" | "ChartPatientInformation" | "ProcedureGroupNote" | "TreatmentPlanModule" | "OrthoChart" | "AppointmentBubble" | "AccountPatientInformation" | "StatementMainGrid" | "FamilyRecallGrid" | "AppointmentEdit" | "PlannedAppointmentEdit" | "OutstandingInsReport" | "CEMTSearchPatients" | "ArManagerSentGrid" | "ArManagerUnsentGrid" | "ArManagerExcludedGrid" | "LimitedCustomStatement" | "SuperFamilyGridCols" | "AccountModuleServiceDateView" | "ERA";
  DisplayReport: { DisplayReportNum?: number; InternalName?: string; ItemOrder?: number; Description?: string; Category?: Shapes["DisplayReportCategory"]; IsHidden?: boolean; IsVisibleInSubMenu?: boolean };
  DisplayReportCategory: "ProdInc" | "Daily" | "Monthly" | "Lists" | "PublicHealth" | "ArizonaPrimaryCare";
  DrugManufacturer: { DrugManufacturerNum?: number; ManufacturerName?: string; ManufacturerCode?: string };
  DrugUnit: { DrugUnitNum?: number; UnitIdentifier?: string; UnitText?: string };
  EFormDef: { EFormDefNum?: number; FormType?: Shapes["EnumEFormType"]; Description?: string; DateTCreated?: string | null; IsInternalHidden?: boolean; MaxWidth?: number; RevID?: number; ShowLabelsBold?: boolean; SpaceBelowEachField?: number; SpaceToRightEachField?: number; SaveImageCategory?: number | null };
  EFormFieldDef: { EFormFieldDefNum?: number; EFormDefNum?: number; FieldType?: Shapes["EnumEFormFieldType"]; DbLink?: string; ValueLabel?: string; ItemOrder?: number; PickListVis?: string; PickListDb?: string; IsHorizStacking?: boolean; IsTextWrap?: boolean; Width?: number; FontScale?: number; IsRequired?: boolean; ConditionalParent?: string; ConditionalValue?: string; LabelAlign?: Shapes["EnumEFormLabelAlign"]; SpaceBelow?: number; ReportableName?: string; IsLocked?: boolean; Border?: Shapes["EnumEFormBorder"]; IsWidthPercentage?: boolean; MinWidth?: number; WidthLabel?: number; SpaceToRight?: number; AutoImport?: boolean; PrefillFromGuar?: boolean };
  EFormImportRule: { EFormImportRuleNum?: number; FieldName?: string; Situation?: Shapes["EnumEFormImportSituation"]; Action?: Shapes["EnumEFormImportAction"] };
  EbenefitCategory: "None" | "General" | "Diagnostic" | "Periodontics" | "Restorative" | "Endodontics" | "MaxillofacialProsth" | "Crowns" | "Accident" | "Orthodontics" | "Prosthodontics" | "OralSurgery" | "RoutinePreventive" | "DiagnosticXRay" | "Adjunctive";
  Ebill: { EbillNum?: number; ClinicNum?: number | null; ClientAcctNumber?: string; PracticeAddress?: Shapes["EbillAddress"]; RemitAddress?: Shapes["EbillAddress"]; HasCredentials?: boolean };
  EbillAddress: "PracticePhysical" | "PracticeBilling" | "PracticePayTo" | "ClinicPhysical" | "ClinicBilling" | "ClinicPayTo";
  EclaimCobInsPaidBehavior: "Default" | "ClaimLevel" | "ProcedureLevel" | "Both";
  ElectID: { ElectIDNum?: number; PayorID?: string; CarrierName?: string; IsMedicaid?: boolean; ProviderTypes?: string; Comments?: string; Attributes?: string; CommBridge?: Shapes["ClearinghouseBridge"] };
  ElectronicClaimFormat: "None" | "x837D_4010" | "Renaissance" | "Canadian" | "Dutch" | "x837D_5010_dental" | "x837_5010_med_inst" | "Ramq";
  EmailAddress: { EmailAddressNum?: number; SMTPserver?: string; EmailUsername?: string; ServerPort?: number; UseSSL?: boolean; SenderAddress?: string; Pop3ServerIncoming?: string; ServerPortIncoming?: number; UserNum?: number | null; DownloadInbox?: boolean; QueryString?: string; AuthenticationType?: Shapes["OAuthType"]; CredentialState?: "None" | "Stored" | "NeedsSignIn"; SignedInAs?: string | null; CanReceive?: boolean; LastReceivedAt?: string | null; IsMailboxOfCaller?: boolean; LastReceiveError?: string | null };
  EmailAutograph: { EmailAutographNum?: number; Description?: string; EmailAddress?: string; AutographText?: string };
  EmailTemplate: { EmailTemplateNum?: number; Subject?: string; BodyText?: string; Description?: string; TemplateType?: Shapes["EmailType"] };
  EmailType: "Regular" | "Html" | "RawHtml";
  Employee: { EmployeeNum?: number; LName?: string; FName?: string; MiddleI?: string; IsHidden?: boolean; ClockStatus?: string; PhoneExt?: number; PayrollID?: string; WirelessPhone?: string; EmailWork?: string; EmailPersonal?: string; IsFurloughed?: boolean; IsWorkingHome?: boolean; ReportsTo?: number | null; Title?: number | null };
  Employer: { EmployerNum?: number; EmpName?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Phone?: string };
  EnumAutomationTrigger: "ProcedureComplete" | "ApptBreak" | "ApptNewPatCreate" | "PatientOpen" | "ApptCreate" | "ProcSchedule" | "BillingTypeSet" | "RxCreate" | "ClaimCreate" | "ClaimOpen" | "ApptComplete" | "DoNotBillInsuranceCheck";
  EnumCodeGroupFixed: "None" | "BW" | "PanoFMX" | "Exam" | "Perio" | "Prophy" | "SRP" | "FMDebride" | "Fluoride" | "Sealant";
  EnumEFormBorder: "None" | "ThreeD";
  EnumEFormFieldType: "TextField" | "Label" | "DateField" | "CheckBox" | "RadioButtons" | "SigBox" | "PageBreak" | "MedicationList" | "PatientList" | "InsPick";
  EnumEFormImportAction: "Overwrite" | "Review" | "Ignore" | "Fix";
  EnumEFormImportSituation: "New" | "Changed" | "Deleted" | "Invalid";
  EnumEFormLabelAlign: "TopLeft" | "LeftLeft" | "Right";
  EnumEFormType: "PatientForm" | "MedicalHistory" | "Consent";
  EnumImgDeviceType: "TwainRadiograph" | "XDR" | "TwainMulti";
  EnumOrthoHardwareType: "Bracket" | "Wire" | "Elastic";
  EnumOrthoInsPayConsolidate: "Global" | "ForceConsolidateOn" | "ForceConsolidateOff";
  EnumPaySuiteTransTypes: "None" | "ExtendedReversal" | "PlanDetails" | "Both";
  EnumPermType: "None" | "AppointmentsModule" | "FamilyModule" | "AccountModule" | "TPModule" | "ChartModule" | "ImagingModule" | "ManageModule" | "Setup" | "RxCreate" | "ProcComplEdit" | "ChooseDatabase" | "Schedules" | "Blockouts" | "ClaimSentEdit" | "PaymentCreate" | "PaymentEdit" | "AdjustmentCreate" | "AdjustmentEdit" | "UserQuery" | "StartupSingleUserOld" | "StartupMultiUserOld" | "Reports" | "ProcComplCreate" | "SecurityAdmin" | "AppointmentCreate" | "AppointmentMove" | "AppointmentEdit" | "Backup" | "TimecardsEditAll" | "DepositSlips" | "AccountingEdit" | "AccountingCreate" | "Accounting" | "AnesthesiaIntakeMeds" | "AnesthesiaControlMeds" | "InsPayCreate" | "InsPayEdit" | "TreatPlanEdit" | "ReportProdInc" | "TimecardDeleteEntry" | "EquipmentDelete" | "SheetEdit" | "CommlogEdit" | "ImageDelete" | "PerioEdit" | "ProcEditShowFee" | "AdjustmentEditZero" | "EhrEmergencyAccess" | "ProcDelete" | "EhrKeyAdd" | "ProviderEdit" | "EcwAppointmentRevise" | "ProcedureNoteFull" | "ReferralAdd" | "InsPlanChangeSubsc" | "RefAttachAdd" | "RefAttachDelete" | "CarrierCreate" | "GraphicalReports" | "AutoNoteQuickNoteEdit" | "EquipmentSetup" | "Billing" | "ProblemDefEdit" | "ProcFeeEdit" | "InsPlanChangeCarrierName" | "TaskNoteEdit" | "WikiListSetup" | "Copy" | "Printing" | "MedicalInfoViewed" | "PatProblemListEdit" | "PatMedicationListEdit" | "PatAllergyListEdit" | "PatFamilyHealthEdit" | "PatientPortal" | "RxEdit" | "AdminDentalStudents" | "AdminDentalInstructors" | "OrthoChartEditFull" | "PatientFieldEdit" | "AdminDentalEvaluations" | "TreatPlanDiscountEdit" | "UserLogOnOff" | "TaskEdit" | "EmailSend" | "WebMailSend" | "UserQueryAdmin" | "InsPlanChangeAssign" | "ImageEdit" | "EhrMeasureEventEdit" | "EServicesSetup" | "FeeSchedEdit" | "ProviderFeeEdit" | "PatientMerge" | "ClaimHistoryEdit" | "AppointmentCompleteEdit" | "WebMailDelete" | "RequiredFields" | "ReferralMerge" | "ProcEdit" | "ProviderMerge" | "MedicationMerge" | "AccountProcsQuickAdd" | "ClaimSend" | "TaskListCreate" | "PatientCreate" | "GraphicalReportSetup" | "PatientEdit" | "InsPlanCreate" | "InsPlanEdit" | "InsPlanCreateSub" | "InsPlanEditSub" | "InsPlanAddPat" | "InsPlanDropPat" | "InsPlanVerifyList" | "SplitCreatePastLockDate" | "ProcComplEditLimited" | "ClaimDelete" | "InsWriteOffEdit" | "ApptConfirmStatusEdit" | "GraphicsRemoteEdit" | "AuditTrail" | "TreatPlanPresenterEdit" | "ProviderAlphabetize" | "ClaimProcReceivedEdit" | "StatementPatNumMismatch" | "MobileWeb" | "PatPlanCreate" | "PatPriProvEdit" | "ReferralEdit" | "PatientBillingEdit" | "ReportProdIncAllProviders" | "ReportDaily" | "ReportDailyAllProviders" | "PatientApptRestrict" | "SheetDelete" | "UpdateCustomTracking" | "GraphicsEdit" | "InsPlanOrthoEdit" | "ClaimProcClaimAttachedProvEdit" | "InsPlanMerge" | "InsCarrierCombine" | "PopupEdit" | "InsPlanPickListExisting" | "OrthoChartEditUser" | "ProcedureNoteUser" | "GroupNoteEditSigned" | "WikiAdmin" | "PayPlanEdit" | "ClaimEdit" | "CommandQuery" | "ReplicationSetup" | "PreAuthSentEdit" | "LogFeeEdit" | "LogSubscriberEdit" | "RecallEdit" | "ProcCodeEdit" | "AddNewUser" | "ClaimView" | "RepeatChargeTool" | "DiscountPlanAddDrop" | "TreatPlanSign" | "ProcExistingEdit" | "UnrestrictedSearch" | "ArchivedPatientEdit" | "CommlogPersistent" | "VerifyPhoneOwnership" | "SalesTaxAdjEdit" | "InsuranceVerification" | "CreditCardMove" | "AgingRan" | "HeadmasterSetup" | "DashboardWidget" | "NewClaimsProcNotBilled" | "PatientPortalLogin" | "FAQEdit" | "FeatureRequestEdit" | "TaskReminderPopup" | "SupplementalBackup" | "WebSchedRecallManualSend" | "PatientSSNView" | "PatientDOBView" | "FamAgingTruncate" | "DiscountPlanMerge" | "ProcCompleteStatusEdit" | "ProcCompleteAddAdj" | "ProcCompleteEditMisc" | "ProcCompleteNote" | "ProcCompleteEdit" | "ProtectedLeaveAdjustmentEdit" | "TimeAdjustEdit" | "QueryMonitor" | "CommlogCreate" | "WebFormAccess" | "CloseOtherSessions" | "RepeatChargeCreate" | "RepeatChargeUpdate" | "RepeatChargeDelete" | "Zoom" | "FormAdded" | "ImageExport" | "ImageCreate" | "CertificationEmployee" | "CertificationSetup" | "EmployerCreate" | "AllowLoginFromAnyLocation" | "LogDoseSpotMedicationNoteEdit" | "PayPlanChargeDateEdit" | "DiscountPlanAdd" | "DiscountPlanEdit" | "AllowFeeEditWhileReceivingClaim" | "ManageHighSecurityProgProperties" | "CreditCardEdit" | "MedicationDefEdit" | "AllergyDefEdit" | "Advertising" | "TextMessageView" | "TextMessageSend" | "RxMerge" | "DefEdit" | "UpdateInstall" | "AdjustmentTypeDeny" | "StatementCSV" | "CarrierEdit" | "ApiSubscription" | "SecurityGlobal" | "EditReadOnlyTasks" | "TaskDelete" | "SetupWizard" | "ShowFeatures" | "PrinterSetup" | "ProviderAdd" | "ClinicEdit" | "ApiAccountEdit" | "RegistrationKeyCreate" | "RegistrationKeyEdit" | "AppointmentDelete" | "AppointmentCompleteDelete" | "AppointmentTypeEdit" | "TextingAccountEdit" | "WebChatEdit" | "SupplierEdit" | "SupplyPurchases" | "PreferenceEditBroadcastMonitor" | "AppointmentResize" | "CreditCardTerminal" | "ViewAppointmentAuditTrail" | "PayPlanChargeEdit" | "ArchivedPatientSelect" | "CloudCustomerEdit" | "ChanSpy" | "ClaimProcFieldsBilledToInsEdit" | "AllergyMerge" | "AiChatSession" | "BadgeIdEdit" | "ChildDaycareEdit" | "PerioEditCopy" | "LicenseAccept" | "EFormEdit" | "EFormDelete" | "MobileNotification" | "ChartViewsEdit" | "SuperFamilyDisband" | "ImageSignatureCreate" | "SignedImageEdit" | "BlockoutsFlagged" | "PayPlanUnlock" | "SendAlertsFromHQ" | "TextAllEmployees" | "ProcTPEditFee" | "EFormImport" | "BlockoutAdd" | "BlockoutDelete" | "PhoneExtension" | "PatientSelected" | "LogScraperHQ" | "AdvancedTextingAccountEdit" | "MaintenanceSetup" | "MaintenanceRecord" | "InventoryAdjust" | "SshHostKeys" | "ImageAdjustPresets" | "CommContacts" | "CallRecordingListen" | "WorkflowSetup" | "AnalyticsDrillDown" | "SpeechDictate" | "PredeterminationDecide" | "PatientServicesSetup" | "EmailMessageDelete" | "ImageShare";
  EnumRequiredProcCodesNeeded: "None" | "AtLeastOne" | "All";
  EnumToolBar: "AccountModule" | "ApptModule" | "ChartModule" | "ImagingModule" | "FamilyModule" | "TreatmentPlanModule" | "ClaimsSend" | "MainToolbar" | "ReportsMenu";
  EnumWaitingRmName: "LastFirst" | "FirstLastI" | "First";
  EraAutomationMode: "UseGlobal" | "ReviewAll" | "SemiAutomatic" | "FullyAutomatic";
  EraBehaviors: "None" | "DownloadDoNotReceive" | "DownloadAndReceive";
  ErxEnabledStatus: "Disabled" | "Enabled" | "EnabledWithLegacy";
  ErxOption: "NewCrop" | "DoseSpot" | "DoseSpotWithNewCrop";
  ErxStatus: "Disabled" | "Enabled" | "Undefined" | "PendingAccountId" | "NeedsManualAccountId" | "PendingEmail" | "Pending" | "PendingEconnTransmit" | "InTransitToEconn" | "NeedsManualOfficeContact" | "NeedsErxId";
  EventTypeHL7: "NotDefined" | "A04" | "A08" | "P03" | "PC1" | "PC2" | "S03" | "S04" | "S12" | "S13" | "S14" | "S15" | "S17";
  FeeSched: { FeeSchedNum?: number; Description?: string; FeeSchedType?: Shapes["FeeScheduleType"]; ItemOrder?: number; IsHidden?: boolean; IsGlobal?: boolean; SecUserNumEntry?: number | null; SecDateEntry?: string | null; SecDateTEdit?: string | null };
  FeeScheduleType: "Normal" | "CoPay" | "OutNetwork" | "FixedBenefit" | "ManualBlueBook";
  FieldDefLink: { FieldDefLinkNum?: number; FieldDefNum?: number | null; FieldDefType?: Shapes["FieldDefTypes"]; FieldLocation?: Shapes["FieldLocations"] };
  FieldDefTypes: "Appointment" | "Patient";
  FieldLocations: "Account" | "AppointmentEdit" | "Chart" | "Family" | "OrthoChart" | "GroupNote";
  GroupPermission: { GroupPermKey: string; NewerDate?: string | null; NewerDays?: number; UserGroupNum: number | null; PermType: Shapes["EnumPermType"]; FKey?: number };
  GrowthBehaviorEnum: "None" | "DownLocal" | "DownGlobal" | "FillRightDown" | "FillDown" | "FillRight" | "FillDownFitColumns";
  HL7Def: { HL7DefNum?: number; Description?: string; ModeTx?: Shapes["ModeTxHL7"]; IncomingFolder?: string; OutgoingFolder?: string; IncomingPort?: string; OutgoingIpPort?: string; FieldSeparator?: string; ComponentSeparator?: string; SubcomponentSeparator?: string; RepetitionSeparator?: string; EscapeCharacter?: string; IsInternal?: boolean; InternalType?: Shapes["HL7InternalType"]; InternalTypeVersion?: string; IsEnabled?: boolean; Note?: string; HL7Server?: string; HL7ServiceName?: string; ShowDemographics?: Shapes["HL7ShowDemographics"]; ShowAppts?: boolean; ShowAccount?: boolean; IsQuadAsToothNum?: boolean; LabResultImageCat?: number | null; SftpUsername?: string; SftpInSocket?: string; HasLongDCodes?: boolean; IsProcApptEnforced?: boolean };
  HL7DefField: { HL7DefFieldNum?: number; HL7DefSegmentNum?: number | null; OrdinalPos?: number; TableId?: string; DataType?: Shapes["DataTypeHL7"]; FieldName?: string; FixedText?: string };
  HL7DefMessage: { HL7DefMessageNum?: number; HL7DefNum?: number | null; MessageType?: Shapes["MessageTypeHL7"]; EventType?: Shapes["EventTypeHL7"]; InOrOut?: Shapes["InOutHL7"]; ItemOrder?: number; Note?: string; MessageStructure?: Shapes["MessageStructureHL7"] };
  HL7DefSegment: { HL7DefSegmentNum?: number; HL7DefMessageNum?: number | null; ItemOrder?: number; CanRepeat?: boolean; IsOptional?: boolean; SegmentName?: Shapes["SegmentNameHL7"]; Note?: string };
  HL7InternalType: "eCWFull" | "eCWStandalone" | "eCWTight" | "Centricity" | "HL7v2_6" | "MedLabv2_3";
  HL7ShowDemographics: "Hide" | "Show" | "Change" | "ChangeAndAdd";
  ICD9: { ICD9Num?: number; ICD9Code?: string; Description?: string; DateTStamp?: string | null };
  ImagingDevice: { ImagingDeviceNum?: number; Description?: string; ComputerName?: string; DeviceType?: Shapes["EnumImgDeviceType"]; TwainName?: string; ItemOrder?: number; ShowTwainUI?: boolean };
  InOutHL7: "Incoming" | "Outgoing";
  InsFilingCode: { InsFilingCodeNum?: number; Descript?: string; EclaimCode?: string; ItemOrder?: number; GroupType?: number | null; ExcludeOtherCoverageOnPriClaims?: boolean };
  InsFilingCodeSubtype: { InsFilingCodeSubtypeNum?: number; InsFilingCodeNum?: number | null; Descript?: string };
  Interval: { Years?: number; Months?: number; Weeks?: number; Days?: number };
  Language: { LanguageNum?: number; ClassType?: string; English?: string; IsObsolete?: boolean };
  LanguageForeign: { LanguageForeignNum?: number; ClassType?: string; English?: string; Culture?: string; Translation?: string; Comments?: string };
  LanguagePat: { LanguagePatNum?: number; PrefName?: string; Language?: string; Translation?: string; EFormFieldDefNum?: number | null };
  Letter: { LetterNum?: number; Description?: string; BodyText?: string };
  LetterMerge: { LetterMergeNum?: number; Description?: string; TemplateName?: string; DataFileName?: string; Category?: number | null; ImageFolder?: number | null };
  LetterMergeField: { FieldNum?: number; LetterMergeNum?: number | null; FieldName?: string };
  LogicalOperator: "None" | "And" | "Or";
  Medication: { MedicationNum?: number; MedName?: string; GenericNum?: number | null; Notes?: string; DateTStamp?: string | null; RxCui?: number | null; IsHidden?: boolean };
  MessageStructureHL7: "NotDefined" | "ADT_A01" | "DFT_P03" | "ORU_R01" | "PPR_PC1" | "SIU_S12" | "SRM_S01" | "SRR_S01";
  MessageTypeHL7: "NotDefined" | "ACK" | "ADT" | "DFT" | "ORU" | "PPR" | "SIU" | "SRM" | "SRR" | "VXU";
  ModeTxHL7: "File" | "TcpIp" | "Sftp";
  MountDef: { MountDefNum?: number; Description?: string; ItemOrder?: number; Width?: number; Height?: number; ColorBack?: number; ColorFore?: number; ColorTextBack?: number; ScaleValue?: string; DefaultCat?: number | null; FlipOnAcquire?: boolean; AdjModeAfterSeries?: boolean };
  MountItemDef: { MountItemDefNum?: number; MountDefNum?: number | null; Xpos?: number; Ypos?: number; Width?: number; Height?: number; ItemOrder?: number; RotateOnAcquire?: number; ToothNumbers?: string; TextShowing?: string; FontSize?: number };
  MountItemDefGuide: { MountItemDefGuideNum?: number; MountItemDefNum?: number | null; GuideLabel?: string; IsMirror?: boolean; SlotKind?: Shapes["MountSlotKind"] };
  MountSlotKind: "Radiograph" | "Intraoral" | "Extraoral";
  NoSendElectType: "SendElect" | "NoSendElect" | "NoSendSecondaryElect";
  OAuthType: "None" | "Google" | "Microsoft";
  Operatory: { OperatoryNum?: number; OpName?: string; Abbrev?: string; ItemOrder?: number; IsHidden?: boolean; ProvDentist?: number | null; ProvHygienist?: number | null; IsHygiene?: boolean; ClinicNum?: number | null; SetProspective?: boolean; DateTStamp?: string | null; IsWebSched?: boolean; OperatoryType?: number | null };
  OrthoChartTab: { OrthoChartTabNum?: number; TabName?: string; ItemOrder?: number; IsHidden?: boolean };
  OrthoChartTabLink: { OrthoChartTabLinkNum?: number; ItemOrder?: number; OrthoChartTabNum?: number | null; DisplayFieldNum?: number | null; ColumnWidthOverride?: number };
  OrthoHardwareSpec: { OrthoHardwareSpecNum?: number; OrthoHardwareType?: Shapes["EnumOrthoHardwareType"]; Description?: string; ItemColor?: number; IsHidden?: boolean; ItemOrder?: number };
  OrthoRx: { OrthoRxNum?: number; OrthoHardwareSpecNum?: number | null; Description?: string; ToothRange?: string; ItemOrder?: number };
  PatFieldDef: { PatFieldDefNum?: number; FieldName?: string; FieldType?: Shapes["PatFieldType"]; ItemOrder?: number; IsHidden?: boolean };
  PatFieldPickItem: { PatFieldPickItemNum?: number; PatFieldDefNum?: number | null; Name?: string; Abbreviation?: string; IsHidden?: boolean; ItemOrder?: number };
  PatFieldType: "Text" | "PickList" | "Date" | "Checkbox" | "Currency" | "InCaseOfEmergency" | "CareCreditStatus" | "CareCreditPreApprovalAmt" | "CareCreditAvailableCredit";
  PatientStatus: "Patient" | "NonPatient" | "Inactive" | "Archived" | "Deleted" | "Deceased" | "Prospective";
  PayPeriod: { PayPeriodNum?: number; DateStart?: string | null; DateStop?: string | null; DatePaycheck?: string | null };
  Pharmacy: { PharmacyNum?: number; PharmID?: string; StoreName?: string; Phone?: string; Fax?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; Note?: string; DateTStamp?: string | null };
  PlaceOfService: "Office" | "PatientsHome" | "InpatHospital" | "OutpatHospital" | "SkilledNursFac" | "CustodialCareFacility" | "OtherLocation" | "MobileUnit" | "School" | "MilitaryTreatFac" | "FederalHealthCenter" | "PublicHealthClinic" | "RuralHealthClinic" | "EmergencyRoomHospital" | "AmbulatorySurgicalCenter" | "TelehealthOutsideHome" | "TelehealthInHome" | "OutreachSiteOrStreet";
  Pref: { PrefNum?: number; PrefName?: string; ValueString?: string; Comments?: string };
  PrintSituation: "Default" | "Statement" | "LabelSingle" | "Claim" | "TPPerio" | "Rx" | "LabelSheet" | "Postcard" | "Appointments" | "RxControlled" | "Receipt" | "RxMulti";
  Printer: { PrinterNum?: number; ComputerNum?: number | null; PrintSit?: Shapes["PrintSituation"]; PrinterName?: string; DisplayPrompt?: boolean; FileExtension?: string; IsVirtualPrinter?: boolean };
  ProcApptColor: { ProcApptColorNum?: number; CodeRange?: string; ShowPreviousDate?: boolean; ColorText?: number };
  ProcButton: { ProcButtonNum?: number; Description?: string; ItemOrder?: number; Category?: number | null; ButtonImage?: string; IsMultiVisit?: boolean };
  ProcButtonItem: { ProcButtonItemNum?: number; ProcButtonNum?: number | null; AutoCodeNum?: number | null; CodeNum?: number | null; ItemOrder?: number; Visit?: number | null };
  ProcCodeNote: { ProcCodeNoteNum?: number; CodeNum?: number | null; ProvNum?: number | null; Note?: string; ProcTime?: string; ProcStatus?: Shapes["ProcStat"] | null };
  ProcMultiVisit: { ProcMultiVisitNum?: number; GroupProcMultiVisitNum?: number | null; ProcNum?: number | null; ProcStatus?: Shapes["ProcStat"]; IsInProcess?: boolean; SecDateTEntry?: string | null; SecDateTEdit?: string | null; PatNum?: number | null };
  ProcStat: "TP" | "C" | "EC" | "EO" | "R" | "D" | "Cn" | "TPi";
  ProcedureCode: { CodeNum?: number; ProcCode?: string; Descript?: string; AbbrDesc?: string; ProcTime?: string; ProcCat?: number; TreatArea?: Shapes["TreatmentArea"]; NoBillIns?: boolean; IsProsth?: boolean; DefaultNote?: string; IsHygiene?: boolean; GTypeNum?: number; AlternateCode1?: string; MedicalCode?: string; IsTaxed?: boolean; PaintType?: Shapes["ToothPaintingType"]; GraphicColor?: number; LaymanTerm?: string; IsCanadianLab?: boolean; PreExisting?: boolean; BaseUnits?: number; SubstitutionCode?: string; SubstOnlyIf?: Shapes["SubstitutionCondition"]; DateTStamp?: string | null; IsMultiVisit?: boolean; DrugNDC?: string; RevenueCodeDefault?: string; ProvNumDefault?: number | null; CanadaTimeUnits?: number; IsRadiology?: boolean; DefaultClaimNote?: string; DefaultTPNote?: string; BypassGlobalLock?: Shapes["BypassLockStatus"]; TaxCode?: string; PaintText?: string; AreaAlsoToothRange?: boolean; DiagnosticCodes?: string };
  Program: { ProgramNum?: number; ProgName?: string; ProgDesc?: string; Enabled?: boolean; Path?: string; CommandLine?: string; Note?: string; PluginDllName?: string; ButtonImage?: string; FileTemplate?: string; FilePath?: string };
  ProgramProperty: { ProgramPropertyNum?: number; ProgramNum?: number | null; PropertyDesc?: string; PropertyValue?: string; ComputerName?: string; ClinicNum?: number | null; IsMasked?: boolean; IsHighSecurity?: boolean; IsSet?: boolean };
  Provider: { ProvNum?: number; Abbr?: string; ItemOrder?: number; LName?: string; FName?: string; MI?: string; Suffix?: string; FeeSched?: number | null; Specialty?: number | null; SSN?: string; IsSecondary?: boolean; ProvColor?: number; IsHidden?: boolean; UsingTIN?: boolean; SigOnFile?: boolean; MedicaidID?: string; OutlineColor?: number; SchoolClassNum?: number | null; NationalProvID?: string; CanadianOfficeNum?: string; DateTStamp?: string | null; AnesthProvType?: number | null; TaxonomyCodeOverride?: string; IsCDAnet?: boolean; IsNotPerson?: boolean; EmailAddressNum?: number | null; IsInstructor?: boolean; EhrMuStage?: number; ProvNumBillingOverride?: number | null; CustomID?: string; ProvStatus?: Shapes["ProviderStatus"]; IsHiddenReport?: boolean; IsErxEnabled?: Shapes["ErxEnabledStatus"]; SchedNote?: string; Birthdate?: string | null; WebSchedDescript?: string; WebSchedImageLocation?: string; HourlyProdGoalAmt?: number; DateTerm?: string | null; PreferredName?: string; ClaimFormNum?: number | null };
  ProviderClinicLink: { ProviderClinicLinkNum?: number; ProvNum?: number | null; ClinicNum?: number | null };
  ProviderErx: { ProviderErxNum?: number; NationalProviderID?: string; IsEnabled?: Shapes["ErxStatus"]; IsIdentifyProofed?: boolean; IsEpcs?: boolean; ErxType?: Shapes["ErxOption"] };
  ProviderIdent: { ProviderIdentNum?: number; ProvNum?: number | null; PayorID?: string; SuppIDType?: Shapes["ProviderSupplementalID"]; IDNumber?: string };
  ProviderStatus: "Active" | "Deleted";
  ProviderSupplementalID: "BlueCross" | "BlueShield" | "SiteNumber" | "CommercialNumber";
  QuickPasteCat: { QuickPasteCatNum?: number; Description?: string; ItemOrder?: number; DefaultForTypes?: string };
  QuickPasteNote: { QuickPasteNoteNum?: number; QuickPasteCatNum?: number | null; ItemOrder?: number; Note?: string; Abbreviation?: string };
  RecallTrigger: { RecallTriggerNum?: number; RecallTypeNum?: number | null; CodeNum?: number | null };
  RecallType: { RecallTypeNum?: number; Description?: string; DefaultInterval?: Shapes["Interval"]; TimePattern?: string; Procedures?: string; AppendToSpecial?: boolean };
  ReferenceProgramSetting: { SettingKey: string; SettingValue: string };
  ReferenceUpdateHistory: { UpdateHistoryNum: number; DateTimeUpdated: string | null; ProgramVersion: string };
  Referral: { ReferralNum?: number; LName?: string; FName?: string; MName?: string; SSN?: string; UsingTIN?: boolean; Specialty?: number | null; ST?: string; Telephone?: string; Address?: string; Address2?: string; City?: string; Zip?: string; Note?: string; Phone2?: string; IsHidden?: boolean; NotPerson?: boolean; Title?: string; EMail?: string; PatNum?: number | null; NationalProvID?: string; Slip?: number | null; IsDoctor?: boolean; IsTrustedDirect?: boolean; DateTStamp?: string | null; IsPreferred?: boolean; BusinessName?: string; DisplayNote?: string };
  ReplicationServer: { ReplicationServerNum?: number; Descript?: string; ServerId?: number; RangeStart?: number; RangeEnd?: number; AtoZpath?: string; UpdateBlocked?: boolean; IsUserQueryServer?: boolean };
  RequiredField: { RequiredFieldNum?: number; FieldType?: Shapes["RequiredFieldType"]; FieldName?: Shapes["RequiredFieldName"] };
  RequiredFieldCondition: { RequiredFieldConditionNum?: number; RequiredFieldNum?: number | null; ConditionType?: Shapes["RequiredFieldName"]; Operator?: Shapes["ConditionOperator"]; ConditionValue?: string; ConditionRelationship?: Shapes["LogicalOperator"] };
  RequiredFieldName: "Address" | "Address2" | "AddressPhoneNotes" | "AdmitDate" | "AskArriveEarly" | "BatchNumber" | "BillingType" | "Birthdate" | "Carrier" | "ChartNumber" | "CheckDate" | "CheckNumber" | "City" | "Clinic" | "CollegeName" | "County" | "CreditType" | "DateFirstVisit" | "DateTimeDeceased" | "DepositAccountNumber" | "DepositDate" | "DischargeDate" | "EligibilityExceptCode" | "EmailAddress" | "EmergencyName" | "EmergencyPhone" | "Employer" | "Ethnicity" | "FeeSchedule" | "FirstName" | "Gender" | "GenderIdentity" | "GradeLevel" | "GroupName" | "GroupNum" | "HomePhone" | "InsPayEditClinic" | "InsurancePhone" | "InsuranceSubscriber" | "InsuranceSubscriberID" | "Language" | "LastName" | "PaymentAmount" | "PaymentType" | "Position" | "MedicaidID" | "MedicaidState" | "MiddleInitial" | "MothersMaidenFirstName" | "MothersMaidenLastName" | "PatientStatus" | "PreferConfirmMethod" | "PreferContactMethod" | "PreferRecallMethod" | "PreferredName" | "PrimaryProvider" | "Race" | "ReferredFrom" | "ResponsibleParty" | "Salutation" | "SecondaryProvider" | "SexualOrientation" | "Site" | "SocialSecurityNumber" | "State" | "StudentStatus" | "TextOK" | "Title" | "TreatmentUrgency" | "TrophyFolder" | "Ward" | "WirelessPhone" | "WorkPhone" | "Zip";
  RequiredFieldType: "PatientInfo" | "InsPayEdit";
  SchoolClass: { SchoolClassNum?: number; GradYear?: number; Descript?: string };
  SchoolCourse: { SchoolCourseNum?: number; CourseID?: string; Descript?: string; DateStart?: string | null; DateEnd?: string | null; SchoolClassNum?: number | null; GradingScaleNum?: number | null };
  SegmentNameHL7: "AIG" | "AIL" | "AIP" | "AL1" | "ARQ" | "DG1" | "EVN" | "FT1" | "GT1" | "IN1" | "MSA" | "MSH" | "NK1" | "NTE" | "OBR" | "OBX" | "ORC" | "PID" | "PD1" | "PR1" | "PRB" | "PV1" | "RGS" | "RXA" | "RXR" | "SCH" | "SPM" | "TQ1" | "Unknown" | "ZEF" | "ZPS" | "ZX1";
  SheetDef: { SheetDefNum?: number; Description?: string; SheetType?: Shapes["SheetTypeEnum"]; FontSize?: number; FontName?: string; Width?: number; Height?: number; IsLandscape?: boolean; PageCount?: number; IsMultiPage?: boolean; BypassGlobalLock?: Shapes["BypassLockStatus"]; HasMobileLayout?: boolean; DateTCreated?: string | null; RevID?: number; AutoCheckSaveImage?: boolean; AutoCheckSaveImageDocCategory?: number | null };
  SheetFieldDef: { SheetFieldDefNum?: number; SheetDefNum?: number | null; FieldType?: Shapes["SheetFieldType"]; FieldName?: string; FieldValue?: string; FontSize?: number; FontName?: string; FontIsBold?: boolean; XPos?: number; YPos?: number; Width?: number; Height?: number; GrowthBehavior?: Shapes["GrowthBehaviorEnum"]; RadioButtonValue?: string; RadioButtonGroup?: string; IsRequired?: boolean; TabOrder?: number; ReportableName?: string; TextAlign?: "Left" | "Center" | "Right"; IsPaymentOption?: boolean; IsLocked?: boolean; ItemColor?: number; TabOrderMobile?: number; UiLabelMobile?: string; UiLabelMobileRadioButton?: string; LayoutMode?: Shapes["SheetFieldLayoutMode"]; Language?: string; CanElectronicallySign?: boolean; IsSigProvRestricted?: boolean };
  SheetFieldLayoutMode: "Default" | "TreatPlan" | "Ecw" | "EcwTreatPlan" | "Orion" | "OrionTreatPlan" | "MedicalPractice" | "MedicalPracticeTreatPlan";
  SheetFieldType: "OutputText" | "InputField" | "StaticText" | "Parameter" | "Image" | "Drawing" | "Line" | "Rectangle" | "CheckBox" | "SigBox" | "PatImage" | "Special" | "Grid" | "ComboBox" | "ScreenChart" | "MobileHeader" | "SigBoxPractice" | "MobileStaticText";
  SheetTypeEnum: "LabelPatient" | "LabelCarrier" | "LabelReferral" | "ReferralSlip" | "LabelAppointment" | "Rx" | "Consent" | "PatientLetter" | "ReferralLetter" | "PatientForm" | "RoutingSlip" | "MedicalHistory" | "LabSlip" | "ExamSheet" | "DepositSlip" | "Statement" | "MedLabResults" | "TreatmentPlan" | "Screening" | "PaymentPlan" | "RxMulti" | "ERA" | "ERAGridHeader" | "RxInstruction" | "PatientDashboard" | "PatientDashboardWidget" | "ChartModule" | "None" | "Check";
  SigButDef: { SigButDefNum?: number; ButtonText?: string; ButtonIndex?: number; SynchIcon?: number; ComputerName?: string; SigElementDefNumUser?: number | null; SigElementDefNumExtra?: number | null; SigElementDefNumMsg?: number | null };
  SigElementDef: { SigElementDefNum?: number; LightRow?: number; LightColor?: number; SigElementType?: Shapes["SignalElementType"]; SigText?: string; Sound?: string; ItemOrder?: number };
  SignalElementType: "User" | "Extra" | "Message";
  Site: { SiteNum?: number; Description?: string; Note?: string; Address?: string; Address2?: string; City?: string; State?: string; Zip?: string; ProvNum?: number | null; PlaceService?: Shapes["PlaceOfService"] };
  Sop: { SopNum?: number; SopCode?: string; Description?: string };
  StateAbbr: { StateAbbrNum?: number; Description?: string; Abbr?: string; MedicaidIDLength?: number };
  SubstitutionCondition: "Always" | "Molar" | "SecondMolar" | "Never" | "Posterior";
  TimeCardRule: { TimeCardRuleNum?: number; EmployeeNum?: number | null; OverHoursPerDay?: string; AfterTimeOfDay?: string; BeforeTimeOfDay?: string; IsOvertimeExempt?: boolean; MinClockInTime?: string; HasWeekendRate3?: boolean };
  ToolButItem: { ToolButItemNum?: number; ProgramNum?: number | null; ToolBar?: Shapes["EnumToolBar"]; ButtonText?: string };
  ToothPaintingType: "None" | "Extraction" | "Implant" | "RCT" | "PostBU" | "FillingDark" | "FillingLight" | "CrownDark" | "CrownLight" | "BridgeDark" | "BridgeLight" | "DentureDark" | "DentureLight" | "Sealant" | "Veneer" | "Text" | "RetainedRoot" | "SpaceMaintainer" | "TextBelow";
  TreatmentArea: "None" | "Surf" | "Tooth" | "Mouth" | "Quad" | "Sextant" | "Arch" | "ToothRange";
  TrustedEtransTypes: "None" | "RealTimeEligibility";
  UserClinic: { UserClinicNum?: number; UserNum?: number | null; ClinicNum?: number | null };
  UserGroup: { UserGroupNum?: number; Description?: string; IsFromCentralManager?: boolean };
  UserGroupAttach: { UserGroupAttachNum?: number; UserNum?: number | null; UserGroupNum?: number | null };
  UserOdFkeyType: "ImageCategoryExpanded" | "ClinicLast" | "WikiHomePage" | "AutoNoteExpandedCats" | "TaskCollapse" | "CommlogPersistClearNote" | "CommlogPersistClearEndDate" | "CommlogPersistUpdateDateTimeWithNewPatient" | "PerioCurrentExamOnly" | "SmsGroupBy" | "TaskListBlock" | "Program" | "SuppressLogOffMessage" | "AcctProcBreakdown" | "ProgramUserName" | "ProgramPassword" | "Dashboard" | "UserTheme" | "DynamicChartLayout" | "PerioAutoAdvanceFacialsFirst" | "LogOffTimerOverride" | "ReceivedSupplyOrders" | "ToothChartUsesDiffColorByProv" | "ShowAutomatedCommlog" | "QueryMonitorHasStackTraces" | "WikiSearchIncludeContent" | "TaskBlockedMakeSound" | "ImageSelectorWidth" | "DefaultMapSetting" | "DefaultTestingTeamJM" | "PerioShowCurrentProbingOnly" | "PatientFormsView" | "ScreenSettings";
  UserOdPref: { UserOdPrefNum?: number; UserNum?: number | null; Fkey?: number; FkeyType?: Shapes["UserOdFkeyType"]; ValueString?: string; ClinicNum?: number | null };
  Userod: { UserNum?: number; UserName?: string; EmployeeNum?: number | null; ClinicNum?: number | null; ProvNum?: number | null; IsHidden?: boolean; TaskListInBox?: number | null; AnesthProvType?: number; DefaultHidePopups?: boolean; PasswordIsStrong?: boolean; ClinicIsRestricted?: boolean; InboxHidePopups?: boolean; DateTFail?: string | null; FailedAttempts?: number; DomainUser?: string; IsPasswordResetRequired?: boolean; DateTLastLogin?: string | null; DisplayName?: string; IsFromCentralManager?: boolean };
  VaccineDef: { VaccineDefNum?: number; CVXCode?: string; VaccineName?: string; DrugManufacturerNum?: number | null };
  WikiListHeaderWidth: { WikiListHeaderWidthNum?: number; ListName?: string; ColName?: string; ColWidth?: number; PickList?: string; IsHidden?: boolean };
  WikiPage: { WikiPageNum?: number; UserNum?: number | null; PageTitle?: string; KeyWords?: string; PageContent?: string; DateTimeSaved?: string | null; IsDeleted?: boolean; IsDraft?: boolean; IsLocked?: boolean; PageContentPlainText?: string };
  ZipCode: { ZipCodeNum?: number; ZipCodeDigits?: string; City?: string; State?: string; IsFrequent?: boolean };
}

/** A row of each list of `getReferenceData`, with the fields that it has there. */
export interface ReferenceRows {
  AccountingAutoPays: Shapes["AccountingAutoPay"];
  Accounts: Omit<Shapes["Account"], "BankNumber">;
  AlertCategories: Shapes["AlertCategory"];
  AlertCategoryLinks: Shapes["AlertCategoryLink"];
  AppointmentRules: Shapes["AppointmentRule"];
  AppointmentTypes: Shapes["AppointmentType"];
  ApptFieldDefs: Shapes["ApptFieldDef"];
  ApptViewItems: Shapes["ApptViewItem"];
  ApptViews: Shapes["ApptView"];
  AutoCodeConds: Shapes["AutoCodeCond"];
  AutoCodeItems: Shapes["AutoCodeItem"];
  AutoCodes: Shapes["AutoCode"];
  AutoNoteControls: Shapes["AutoNoteControl"];
  AutoNotes: Shapes["AutoNote"];
  AutomationConditions: Shapes["AutomationCondition"];
  Automations: Shapes["Automation"];
  CanadianNetworks: Shapes["CanadianNetwork"];
  Carriers: Shapes["Carrier"];
  ChartViews: Shapes["ChartView"];
  ClaimFormItems: Shapes["ClaimFormItem"];
  ClaimForms: Shapes["ClaimForm"];
  Clearinghouses: Omit<Shapes["Clearinghouse"], "LastBatchNumber" | "SenderTIN" | "ISA02" | "ISA04">;
  ClinicPrefs: Shapes["ClinicPref"];
  Clinics: Omit<Shapes["Clinic"], "BankNumber">;
  CodeGroups: Shapes["CodeGroup"];
  Computers: Omit<Shapes["Computer"], "LastHeartBeat">;
  Counties: Shapes["County"];
  CovCats: Shapes["CovCat"];
  CovSpans: Shapes["CovSpan"];
  Defs: Shapes["Def"];
  DictCustoms: Shapes["DictCustom"];
  DiseaseDefs: Shapes["DiseaseDef"];
  DisplayFields: Shapes["DisplayField"];
  DisplayReports: Shapes["DisplayReport"];
  DrugManufacturers: Shapes["DrugManufacturer"];
  DrugUnits: Shapes["DrugUnit"];
  EFormDefs: Shapes["EFormDef"];
  EFormFieldDefs: Shapes["EFormFieldDef"];
  EFormImportRules: Shapes["EFormImportRule"];
  Ebills: Shapes["Ebill"];
  ElectIDs: Shapes["ElectID"];
  EmailAddresses: Omit<Shapes["EmailAddress"], "LastReceivedAt" | "LastReceiveError">;
  EmailAutographs: Shapes["EmailAutograph"];
  EmailTemplates: Shapes["EmailTemplate"];
  Employees: Omit<Shapes["Employee"], "PayrollID" | "WirelessPhone" | "EmailPersonal">;
  Employers: Pick<Shapes["Employer"], "EmployerNum" | "EmpName">;
  FeeScheds: Shapes["FeeSched"];
  FieldDefLinks: Shapes["FieldDefLink"];
  ForkSettings: Shapes["ReferenceProgramSetting"];
  GroupPermissions: Shapes["GroupPermission"];
  HL7DefFields: Shapes["HL7DefField"];
  HL7DefMessages: Shapes["HL7DefMessage"];
  HL7DefSegments: Shapes["HL7DefSegment"];
  HL7Defs: Shapes["HL7Def"];
  ICD9s: Shapes["ICD9"];
  ImagingDevices: Shapes["ImagingDevice"];
  InsFilingCodeSubtypes: Shapes["InsFilingCodeSubtype"];
  InsFilingCodes: Shapes["InsFilingCode"];
  LanguageForeigns: Shapes["LanguageForeign"];
  LanguagePats: Shapes["LanguagePat"];
  Lans: Shapes["Language"];
  LetterMergeFields: Shapes["LetterMergeField"];
  LetterMerges: Shapes["LetterMerge"];
  Letters: Shapes["Letter"];
  Medications: Shapes["Medication"];
  MountDefs: Shapes["MountDef"];
  MountItemDefGuides: Shapes["MountItemDefGuide"];
  MountItemDefs: Shapes["MountItemDef"];
  Operatories: Shapes["Operatory"];
  OrthoChartTabLinks: Shapes["OrthoChartTabLink"];
  OrthoChartTabs: Shapes["OrthoChartTab"];
  OrthoHardwareSpecs: Shapes["OrthoHardwareSpec"];
  OrthoRxs: Shapes["OrthoRx"];
  PatFieldDefs: Shapes["PatFieldDef"];
  PatFieldPickItems: Shapes["PatFieldPickItem"];
  PayPeriods: Shapes["PayPeriod"];
  Pharmacies: Shapes["Pharmacy"];
  Prefs: Shapes["Pref"];
  PrefsOfJobs: Shapes["Pref"];
  Printers: Shapes["Printer"];
  ProcApptColors: Shapes["ProcApptColor"];
  ProcButtonItems: Shapes["ProcButtonItem"];
  ProcButtons: Shapes["ProcButton"];
  ProcCodeNotes: Shapes["ProcCodeNote"];
  ProcMultiVisits: Omit<Shapes["ProcMultiVisit"], "PatNum" | "SecDateTEntry" | "SecDateTEdit">;
  ProcedureCodes: Shapes["ProcedureCode"];
  ProgramProperties: Shapes["ProgramProperty"];
  Programs: Shapes["Program"];
  ProviderClinicLinks: Shapes["ProviderClinicLink"];
  ProviderErxs: Shapes["ProviderErx"];
  ProviderIdents: Shapes["ProviderIdent"];
  Providers: Omit<Shapes["Provider"], "SSN" | "Birthdate" | "MedicaidID" | "HourlyProdGoalAmt">;
  QuickPasteCats: Shapes["QuickPasteCat"];
  QuickPasteNotes: Shapes["QuickPasteNote"];
  RecallTriggers: Shapes["RecallTrigger"];
  RecallTypes: Shapes["RecallType"];
  Referrals: Omit<Shapes["Referral"], "SSN">;
  ReplicationServers: Shapes["ReplicationServer"];
  RequiredFieldConditions: Shapes["RequiredFieldCondition"];
  RequiredFields: Shapes["RequiredField"];
  SchoolClasses: Shapes["SchoolClass"];
  SchoolCourses: Shapes["SchoolCourse"];
  SheetDefs: Shapes["SheetDef"];
  SheetFieldDefs: Shapes["SheetFieldDef"];
  SigButDefs: Shapes["SigButDef"];
  SigElementDefs: Shapes["SigElementDef"];
  Sites: Shapes["Site"];
  Sops: Shapes["Sop"];
  StateAbbrs: Shapes["StateAbbr"];
  TimeCardRules: Shapes["TimeCardRule"];
  ToolButItems: Shapes["ToolButItem"];
  UpdateHistories: Shapes["ReferenceUpdateHistory"];
  UserClinics: Shapes["UserClinic"];
  UserGroupAttaches: Shapes["UserGroupAttach"];
  UserGroups: Shapes["UserGroup"];
  UserOdPrefs: Shapes["UserOdPref"];
  Userods: Omit<Shapes["Userod"], "PasswordIsStrong" | "DateTFail" | "FailedAttempts" | "DomainUser" | "IsPasswordResetRequired" | "DateTLastLogin">;
  VaccineDefs: Shapes["VaccineDef"];
  WikiListHeaderWidths: Shapes["WikiListHeaderWidth"];
  WikiPages: Pick<Shapes["WikiPage"], "WikiPageNum" | "PageTitle" | "PageContent">;
  ZipCodes: Shapes["ZipCode"];
}

export type ReferenceListName = keyof ReferenceRows;

/** Events after which a list may have changed: their types (`provider.*` is a family). */
export const LIST_EVENTS: { readonly [Name in ReferenceListName]: readonly string[] } = {
  AccountingAutoPays: ["accountingautopay.*"],
  Accounts: ["account.*"],
  AlertCategories: ["alertcategory.*"],
  AlertCategoryLinks: ["alertcategorylink.*"],
  AppointmentRules: ["appointmentrule.*"],
  AppointmentTypes: ["appointmenttype.*"],
  ApptFieldDefs: ["apptfielddef.*"],
  ApptViewItems: ["apptview.*"],
  ApptViews: ["apptview.*"],
  AutoCodeConds: ["autocode.*"],
  AutoCodeItems: ["autocode.*"],
  AutoCodes: ["autocode.*"],
  AutoNoteControls: ["autonotecontrol.*"],
  AutoNotes: ["autonote.*"],
  AutomationConditions: ["automation.*"],
  Automations: ["automation.*"],
  CanadianNetworks: ["referencedata.canadiannetworks.changed"],
  Carriers: ["referencedata.carriers.changed"],
  ChartViews: ["chartview.*"],
  ClaimFormItems: ["claimformitem.*"],
  ClaimForms: ["claimform.*"],
  Clearinghouses: ["clearinghouse.created", "clearinghouse.updated", "clearinghouse.deleted"],
  ClinicPrefs: ["clinicpref.*"],
  Clinics: ["clinic.*", "preference.updated"],
  CodeGroups: ["codegroup.*"],
  Computers: ["computer.*"],
  Counties: ["county.*"],
  CovCats: ["covcat.*"],
  CovSpans: ["covspan.*"],
  Defs: ["definition.*"],
  DictCustoms: ["dictcustom.*"],
  DiseaseDefs: ["diseasedef.*"],
  DisplayFields: ["displayfield.*"],
  DisplayReports: ["displayreport.*"],
  DrugManufacturers: ["drugmanufacturer.*"],
  DrugUnits: ["drugunit.*"],
  EFormDefs: ["eformdef.*"],
  EFormFieldDefs: ["eformfielddef.*"],
  EFormImportRules: ["eformimportrule.*"],
  Ebills: ["referencedata.ebills.changed"],
  ElectIDs: ["electid.*"],
  EmailAddresses: ["emailaddress.*"],
  EmailAutographs: ["emailautograph.*"],
  EmailTemplates: ["emailtemplate.*"],
  Employees: ["employee.*"],
  Employers: ["employer.*"],
  FeeScheds: ["feesched.*"],
  FieldDefLinks: ["fielddeflink.*"],
  ForkSettings: ["referencedata.forksettings.changed"],
  GroupPermissions: ["referencedata.grouppermissions.changed"],
  HL7DefFields: ["hl7def.*"],
  HL7DefMessages: ["hl7def.*"],
  HL7DefSegments: ["hl7def.*"],
  HL7Defs: ["hl7def.*"],
  ICD9s: ["referencedata.icd9s.changed"],
  ImagingDevices: ["imagingdevice.*"],
  InsFilingCodeSubtypes: ["insfilingcodesubtype.*"],
  InsFilingCodes: ["insfilingcode.*"],
  LanguageForeigns: ["languageforeign.*"],
  LanguagePats: ["languagepat.*"],
  Lans: ["language.*"],
  LetterMergeFields: ["lettermerge.*"],
  LetterMerges: ["lettermerge.*"],
  Letters: ["letter.*"],
  Medications: ["medication.*"],
  MountDefs: ["referencedata.mountdefs.changed"],
  MountItemDefGuides: ["referencedata.mountdefs.changed"],
  MountItemDefs: ["referencedata.mountdefs.changed"],
  Operatories: ["operatory.*"],
  OrthoChartTabLinks: ["orthocharttablink.*"],
  OrthoChartTabs: ["orthocharttab.*"],
  OrthoHardwareSpecs: ["orthohardwarespec.*"],
  OrthoRxs: ["orthorx.*"],
  PatFieldDefs: ["patfielddef.*"],
  PatFieldPickItems: ["patfielddef.*"],
  PayPeriods: ["payperiod.*"],
  Pharmacies: ["pharmacy.*"],
  Prefs: ["preference.*"],
  PrefsOfJobs: ["preference.*"],
  Printers: ["printer.*"],
  ProcApptColors: ["procapptcolor.*"],
  ProcButtonItems: ["procbutton.*"],
  ProcButtons: ["procbutton.*"],
  ProcCodeNotes: ["proccodenote.*"],
  ProcMultiVisits: ["referencedata.procmultivisits.changed"],
  ProcedureCodes: ["procedurecode.*"],
  ProgramProperties: ["referencedata.programproperties.changed"],
  Programs: ["program.*"],
  ProviderClinicLinks: ["providercliniclink.*"],
  ProviderErxs: ["referencedata.providererxs.changed"],
  ProviderIdents: ["providerident.*"],
  Providers: ["provider.*"],
  QuickPasteCats: ["quickpastecat.*"],
  QuickPasteNotes: ["quickpastenote.*"],
  RecallTriggers: ["recalltrigger.*"],
  RecallTypes: ["recalltype.*"],
  Referrals: ["referral.*"],
  ReplicationServers: ["replicationserver.*"],
  RequiredFieldConditions: ["requiredfieldcondition.*"],
  RequiredFields: ["requiredfield.*"],
  SchoolClasses: ["schoolclass.*"],
  SchoolCourses: ["schoolcourse.*"],
  SheetDefs: ["sheetdef.*"],
  SheetFieldDefs: ["sheetfielddef.*"],
  SigButDefs: ["sigbutdef.*"],
  SigElementDefs: ["sigelementdef.*"],
  Sites: ["site.*"],
  Sops: ["referencedata.sops.changed"],
  StateAbbrs: ["stateabbr.*"],
  TimeCardRules: ["timecardrule.*"],
  ToolButItems: ["toolbutitem.*"],
  UpdateHistories: ["referencedata.updatehistories.changed"],
  UserClinics: ["userclinic.*"],
  UserGroupAttaches: ["userod.*", "usergroup.*"],
  UserGroups: ["usergroup.*"],
  UserOdPrefs: ["userodpref.*"],
  Userods: ["userod.*"],
  VaccineDefs: ["vaccinedef.*"],
  WikiListHeaderWidths: ["wikilistheaderwidth.*"],
  WikiPages: ["wikipage.*"],
  ZipCodes: ["zipcode.*"],
};
