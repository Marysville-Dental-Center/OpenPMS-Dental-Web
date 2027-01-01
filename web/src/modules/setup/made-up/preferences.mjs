// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up settings of a practice: what a new database has, and a few others.
const on = `
  ShowIDinTitleBar PatientSelectShowInactive EnterpriseAllowRefreshWhileTyping PatientSelectWindowShowGetAll
  BackupIndexesDisabled BrokenApptCommLog AppointmentSearchBehavior ApptsRequireProc ApptAllowEmptyComplete
  ApptsAllowOverlap ApptModuleRefreshesEveryMinute AddFamilyInheritsEmail ShowPreferredPronounsForPats
  AddressVerifyWithUSPS FamPhiAccess PatientSSNMasked ClaimSnapshotEnabled CoPay_FeeSchedule_BlankLikeZero
  InsDefaultAssignBen ClaimCobInsPaidBehavior ShowAccountFamilyCommEntries InvoicePaymentsGridShowNetProd
  PriClaimAllowSetToHoldUntilPriReceived ClaimMedProvTreatmentAsOrdering PromptForSecondaryClaim
  ClaimEditShowPayTracking ClaimEditShowPatResponsibility InsAutoReceiveNoAssign
  ClaimPrimaryReceivedRecalcSecondary InsPayNoWriteoffMoreThanProc ClaimMedReceivedPromptForPrimaryClaim
  StoreCCtokens PaymentClinicSetting AllowEmailCCReceipt PaymentsCompletedDisableMerchantButtons
  PayPlanRequireLockForAPR RecurringChargesShowInactive RecurringChargesAllowedWhenNoPatBal
  RecurringChargesInactivateDeclinedCards RepeatingChargesRunAging RepeatingChargesAllowBackdating
  TreatPlanShowCompleted TreatPlanItemized TreatPlanPromptSave TreatPlanSortByTooth InsChecksFrequency
  ChartNonPatientWarn ShowPlannedAppointmentPrompt PerioSkipMissingTeeth PerioTreatImplantsAsNotMissing
  AutoResetTPEntryStatus ChartOrthoTabAutomaticCheckboxes ProcProvChangesClaimProcWithClaim
  ProcPromptForAutoNote SignatureAllowDigital EraIncludeWOPercCoPay EraAllowTotalPayments EraAutoPostWriteOff
  EraAutomationBehavior ClaimPaymentNoShowZeroDate ScheduleProvEmpSelectAll StatementShowReturnAddress
  OrthoShowInChart PatientSelectSearchMinChars PatientSelectSearchPauseMs EnableEmailAddressAutoComplete
  EraRefreshOnLoad EraShowStatusAndClinic ScheduleProvUnassigned EasyNoClinics`;
const off = `
  TitleBarShowSpecialty TitleBarShowSite TitleBarClinicUseAbbr PatientSelectUsesSearchButton
  PatientSelectUseFNameForPreferred PatientSelectFilterRestrictedClinics SignalInactiveMinutes
  AlertInactiveMinutes ImeCompositionCompatibility AuditTrailUseReportingServer BrokenApptAdjustment
  BrokenApptRequiredOnMove AppointmentClinicTimeReset AppointmentTimeIsLocked ApptAllowFutureComplete
  ApptPreventChangesToCompleted ApptModuleProviderPrompt ApptMirrorSecondary ApptModuleAdjustmentsInProd
  ApptModuleProductionUsesOps AppointmentBubblesNoteLength AppointmentBubblesDisabled ApptBubbleDelay
  SolidBlockouts ReplaceExistingBlockout WaitingRoomFilterByView WaitingRoomAlertTime
  ApptSecondaryProviderConsiderOpOnly ApptSchedEnforceSpecialty ApptExclamationShowForUnsentIns
  ApptModuleDefaultToWeek ApptWeekViewStartDay TextMsgOkStatusTreatAsNo TextOptOutSendNotification
  PriProvDefaultToSelectProv ShowPreferedReferrals ClinicAllowPatientsAtHeadquarters
  SameForFamilyCheckboxesUnchecked PatientPhoneUsePhonenumberTable PatientDOBMasked PatientAllSuperFamilySync
  SuperFamNewPatAddIns CloneCreateSuperFamily InsurancePlansShared InsDefaultPPOpercent
  FixedBenefitBlankLikeZero InsOutOfNetworkBlankLikeZero InsPPOsecWriteoffs PatInitBillingTypeFromPriInsPlan
  InsDefaultShowUCRonClaims InsPlanUseUcrFeeForExclusions InsPlanExclusionsMarkDoNotBillIns
  InsPlansZeroWriteOffsOnAnnualMax InsPlansZeroWriteOffsOnFreqOrAging ClaimPrintProcChartedDesc
  ClaimTrackingRequiresError InsDefaultCobRule CommLogAutoSave BalancesDontSubtractIns AccountShowPaymentNums
  AgingProcLifo FutureTransDatesAllowed AllowFutureInsPayments AccountAllowFutureDebits
  FinanceChargeAdjustmentType BillingChargeAdjustmentType LateChargeAdjustmentType PayPlanAdjType
  AdjustmentBlockNegativeExceedingPatPortion SalesTaxPercentage SalesTaxAdjustmentType SalesTaxDoAutomate
  InsPpoAlwaysUseUcrFee EclaimsSeparateTreatProv EclaimsSubscIDUsesPatID ClaimZeroDollarProcBehavior
  ClaimFormTreatDentSaysSigOnFile ClaimsValidateACN ClaimEditRequireNoMissingData
  ClaimMedTypeIsInstWhenInsPlanIsMedical ClaimTrackingStatusExcludesNone InsEstRecalcReceived
  ClaimPrimaryRecievedForceSecondaryStatus ClaimFinalizeWarning AllowProcAdjFromClaim
  ClaimProcAllowCreditsGreaterThanProcFee InsPayNoInitialPrimaryMoreThanProc ClaimPaymentPickStatementType
  ClaimMedReceivedForcePrimaryStatus PaymentsPromptForPayType OnlinePaymentsMarkAsProcessed
  PayPlansExcludePastActivity PayPlansUseSheets PayPlanHideDueNow DynamicPayPlanPrepaymentUnearnedType
  PayPlanItemDateShowProc RecurringChargesUsePriProv RecurringChargesUseTransDate
  RecurringChargesAutomatedEnabled RecurringChargesPayTypeCC RecurringChargesFailEmailEnabled
  RepeatingChargesAutomated TreatPlanSaveSignedToPdf TreatPlanDiscountAdjustmentType TreatPlanDiscountPercent
  MedicalFeeUsedForNewProcs ScreeningsUseSheets IsAlertRadiologyProcsEnabled UseInternationalToothNumbers
  UseProviderColorsInChart ProcCodeListSortOrder ElectronicRxClinicUseSelected AllowSettingProcsComplete
  ProcLockingIsAllowed ProcEditRequireAutoCodes ClaimProcsAllowedToBackdate ProcFeeUpdatePrompt
  ProcGroupNoteDoesAggregate ProcNoteConcurrencyMerge NotesProviderSignatureOnly
  ProcNoteSigsBlockedAutoNoteIncomplete ImageCategoryDefault VideoImageCategoryDefault PdfLaunchWindow
  ImagingOrderDescending ImagingAllowPdfJavascript EraPrintOneClaimPerPage EraChkPaymentType EraAchPaymentType
  EraFwtPaymentType EraDefaultPaymentType ClaimsSendWindowValidatesOnLoad ClaimPaymentBatchOnly
  RxHideProvsWithoutDEA ShowAutoDeposit StatementShowNotes StatementShowAdjNotes StatementShowProcBreakdown
  StatementAccountsUseChartNumber IntermingleFamilyDefault BillingElectBatchMax PrintStatementsAlphabetically
  OrthoEnabled OrthoCaseInfoInOrthoChart OrthoClaimMarkAsOrtho OrthoClaimUseDatePlacement
  OrthoDebondProcCompletedSetsMonthsTreat ApptModuleShowOrthoChartItem OrthoAutoProcCodeNum
  OrthoInsPayConsolidated OrthoChartLoggingOn PatientSelectSearchWithEmptyParams EnterpriseExactMatchPhone
  EnterpriseCommlogOmitDefaults AgingCalculateOnBatchClaimReceipt EnterpriseApptList
  EnterpriseNoneApptViewDefaultDisabled EnterpriseHygProcUsePriProvFee EraStrictClaimMatching
  SalesTaxDefaultProvider`;
const others = {
  MainWindowTitle: "Example Practice",
  ProcessSigsIntervalInSecs: "10",
  AlertCheckFrequencySeconds: "180",
  WebServiceServerName: "",
  ClinicTrackLast: "Workstation",
  AuditTrailEntriesDisplayed: "500",
  BrokenApptProcedure: "3",
  BrokenAppointmentAdjustmentType: "3102",
  ApptAutoRefreshRange: "-1",
  AppointmentWithoutProcsDefaultLength: "30",
  ApptFontSize: "8",
  ApptProvbarWidth: "11",
  AppointmentTimeArrivedTrigger: "22",
  AppointmentTimeSeatedTrigger: "25",
  AppointmentTimeDismissedTrigger: "246",
  FormClickDelay: "0.2",
  SuperFamSortStrategy: "2",
  ClaimSnapshotTriggerType: "ClaimCreate",
  ClaimSnapshotRunTime: "1881-01-01 23:30:00",
  PerVisitPatAmountProcCode: "",
  PerVisitInsAmountProcCode: "",
  AgingServiceTimeDue: "2026-01-01 02:00:00",
  ClaimIdPrefix: "[PatNum]/",
  InsWriteoffDescript: "",
  DynamicPayPlanRunTime: "2019-01-01 09:00:00",
  PayPlanTermsAndConditions: "I agree to the terms of this payment plan.",
  RecurringChargesAutomatedTime: "2018-01-01 09:00:00",
  RecurringChargesFailEmailSubject: "We could not process your payment",
  RecurringChargesFailEmailBody: "Hello [NameF], your card ending in [CardLast4] was declined.",
  RepeatingChargesAutomatedTime: "2018-01-01 08:00:00",
  TreatmentPlanNote: "An estimate. Your insurance may pay more or less.",
  DiscountPlanExamCodes: "",
  DiscountPlanProphyCodes: "",
  DiscountPlanFluorideCodes: "",
  DiscountPlanPerioCodes: "",
  DiscountPlanLimitedCodes: "",
  DiscountPlanXrayCodes: "",
  DiscountPlanPACodes: "",
  DxIcdVersion: "9",
  ICD9DefaultForNewProcs: "",
  MedDefaultStopDays: "7",
  EraNoAutoProcessCarcCodes: "97,16",
  StatementsCalcDueDate: "-1",
  PayPlansBillInAdvanceDays: "10",
  OrthoDefaultMonthsTreat: "24",
  OrthoPlacementProcsList: "",
  OrthoBandingCodes: "",
  OrthoVisitCodes: "",
  OrthoDebondCodes: "",
  EnterpriseExactMatchPhoneNumDigits: "10",
  PopupsDisableTimeSpan: "3.00:00:00",
  LanguagesUsedByPatients: "spa,Declined to Specify",
  AppointmentTimeLineColor: "-65536",
  WaitingRoomAlertColor: "-16777216",
  BadDebtAdjustmentTypes: "",
  ImagingDefaultScaleValue: "",
  ProblemsIndicateNone: "",
  MedicationsIndicateNone: "",
  AllergiesIndicateNone: "",
  LanguagesIndicateNone: "Declined to Specify",
  PayPlansVersion: "2",
  RedirectShortURLsFromHQ: "example.short/1,example.short/2",
  PracticeTitle: "Example Dental Practice",
  PracticePhone: "5555550100",
  PracticeFax: "",
  PracticeAddress: "1 Example Street",
  PracticeCity: "Sampletown",
  PracticeST: "EX",
  PracticeZip: "00000",
  PracticeDefaultProv: "1",
  InsBillingProv: "0",
  PracticeDefaultBillType: "3901",
  DefaultProcedurePlaceService: "0",
  EasyHidePublicHealth: "0",
  PracticeIsMedicalOnly: "0",
  UseBillingAddressOnClaims: "0",
  RecallEmailSubject: "Time for your visit",
  RecallEmailMessage: "Dear [NameF], you are due since [DueDate].",
  RecallPostcardMessage: "It is time for your visit. Please call us.",
  RecallGroupByFamily: "1",
  RecallDaysPast: "545",
  RecallDaysFuture: "-1",
  RecallExcludeIfAnyFutureAppt: "0",
  RecallTypesShowingInList: "91",
  RecallShowIfDaysFirstReminder: "30",
  RecallShowIfDaysSecondReminder: "60",
  RecallMaxNumberReminders: "3",
  RecallMaxNumberAutoReminders: "-1",
  RecallStatusMailed: "3801",
  RecallStatusEmailed: "3802",
  RecallStatusTexted: "3802",
  RecallStatusEmailedTexted: "3802",
  RecallPostcardsPerSheet: "3",
  RecallUseEmailIfHasEmailAddress: "1",
  ReactivationPostcardsPerSheet: "3",
  ReactivationDaysPast: "1095",
  ReactivationContactInterval: "-1",
  ReactivationCountContactMax: "-1",
  ReactivationStatusMailed: "3801",
  ReactivationStatusEmailed: "3802",
  ConfirmStatusEmailed: "3002",
  ConfirmStatusTextMessaged: "3003",
  ConfirmTextMessage: "[NameF], we see you on [date] at [time].",
};

const each = (names, value) =>
  names
    .trim()
    .split(/\s+/)
    .map((name) => [name, value]);
export const preferences = Object.fromEntries([...each(on, "1"), ...each(off, "0"), ...Object.entries(others)]);
