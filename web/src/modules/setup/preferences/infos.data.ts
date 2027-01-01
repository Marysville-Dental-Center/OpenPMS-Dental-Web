// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Windows app says about its preferences when one points at them (PrefInfos.xml), by the name of the setting, each in paragraphs.
// Where it speaks of a window, it is that of the Windows app. It is large, so it is loaded by itself (infos.ts).
export const infos: Readonly<Record<string, readonly string[]>> = {
  AccountShowPaymentNums: ["In the payment description, useful for foreign offices."],
  AdjustmentBlockNegativeExceedingPatPortion: ["When adjustment amount exceed remaining patient portion."],
  AgingCalculateOnBatchClaimReceipt: [
    "Determines whether aging is run after entering a Batch Insurance Payment or Processing an ERA. Only updates family balances of patients associated to the insurance payments. Useful for keeping patient balances current if entering claim payments after generating the billing list.",
  ],
  AgingProcLifo: [
    "Recommended is checked, as it is until somebody changes it. Adjustment and payment plan credits attached to a procedure are summed by date. If the sum of the attached charges and credits results in a credit, the credit is applied to the balance of the procedure's aging category. Any remaining credit is aged normally. This is a LIFO strategy.",
  ],
  AgingServiceTimeDue: ["Aging Service Time Due: The time of day at which aging is calculated for all patients."],
  AlertCheckFrequencySeconds: ["Leave blank to disable."],
  AlertInactiveMinutes: ["Leave this blank to disable."],
  AllowSettingProcsComplete: ["Not usually recommended, it's better to only set appointments complete."],
  AppointmentBubblesNoteLength: ["In characters, 0 for no limit."],
  AppointmentMakeRecallSearchesOpenings: [
    "When checked, Make Recall puts the recall appointment on the Pinboard and then searches for openings. When unchecked, it only puts the appointment on the Pinboard.",
  ],
  AppointmentSearchBehavior: [
    "ProviderTime: searches availability using only the provider time bar at the very left.",
    "ProviderTimeOperatory: searches availability using both the provider time bar and space in the provider's operatories. This will prevent overlap of appointments.",
  ],
  AppointmentTimeArrivedTrigger: [
    "Select the confirmed status that will trigger an automatic time entry in the Time Arrived field of the Edit Appointment window, and add the patient to the Waiting Room. Customize the confirmation statuses in Definitions, Appt Confirmed.",
  ],
  AppointmentTimeLineColor: ["Horizontal line that indicates current time."],
  ApptAutoRefreshRange: ["-1 for all, only for large offices experiencing slowness."],
  ApptFontSize: ["Default is 8; decimals allowed; in addition to Zoom."],
  ApptMirrorSecondary: [
    "Default for the Mirror checkbox on new appointments. A mirrored appointment also shows in the operatory of its secondary provider (the hygienist, or the dentist for a hygiene appointment), sized by that provider's time. Appointment views choose whether mirrors are shown.",
  ],
  ApptModuleAdjustmentsInProd: ["Adjustments, discount plan adjustments, and TP procedure discounts will be included."],
  ApptModuleProductionUsesOps: ["Uses operatories showing instead of provider bars at left."],
  ApptModuleRefreshesEveryMinute: ["Keeps waiting room times refreshed."],
  ApptModuleShowOrthoChartItem: ["Show 'Go to Ortho Chart' option in the appointment right-click menu."],
  ApptProvbarWidth: ["In pixels; enter 0 to remove; does not affect bars to the left of the operatories."],
  ApptSchedEnforceSpecialty: ["When the patient's specialty does not match the clinic's."],
  ApptSecondaryProviderConsiderOpOnly: [
    "Checked: The hygienist of the operatory is always assigned as the hygienist on the appointment, even if none.",
    "Unchecked: The hygienist of the operatory is assigned as the hygienist unless it is none. In that case, the patient's secondary provider is assigned.",
  ],
  BalancesDontSubtractIns: [
    "When enabled, total balances in the Account Module and Statements do not consider insurance estimates. The Balances Due area in the Account Module displays Balance (bold red), Ins Pending, After Ins, and Pat Est Bal. Claim line items in the Account include Estimated Payment Pending and Est Patient Portion.",
    "When disabled, total balances in the Account Module and Statements consider insurance estimates. The Balances Due area in the Account Module displays Total, Ins Est, =Est Bal (bold red), and Pat Est Bal. Claim line items in the Account exclude Estimated Payment Pending and Est Patient Portion.",
  ],
  BillingElectBatchMax: ["Max number of statements per batch (0 for no limit)."],
  BrokenApptProcedure: [
    "None: Do not prompt user to add any procedure. If grayed out, the database does not have a D9986 or D9987 procedure code (example: foreign user). Procedure codes must already exist to use this preference.",
    "Missed: User will be prompted to add completed procedure D9986 (missed appointment).",
    "Cancelled: User will be prompted to add completed procedure D9987 (cancelled appointment).",
    "Both: Give user the option to add a completed D9986 or D9987.",
  ],
  BrokenApptRequiredOnMove: ['Even if Broken appointment procedure type is set to "None".'],
  ChartNonPatientWarn: ["When opened from the Chart Module."],
  ClaimCobInsPaidBehavior: [
    "Claim Level means just the total for the claim, Procedure Level means the amount for each procedure.",
  ],
  ClaimEditRequireNoMissingData: [
    "Prevents claims from being created if there is missing data. Does not affect preauthorizations.",
  ],
  ClaimIdPrefix: [
    "Default is [PatNum]/. This prefix is followed by an auto-generated claim number. Useful for internal tracking of claims.",
  ],
  ClaimMedReceivedForcePrimaryStatus: [
    "Receiving a medical claim will make primary dental claims with ClaimStatus 'Hold Until Pri Received' or 'Unsent' display a popup of actions for those primary claims. When checked, this preference will remove the 'Do Nothing' option from that popup so the user has to change the status to 'Waiting to Send' or send the primary claim.",
  ],
  ClaimMedReceivedPromptForPrimaryClaim: [
    'When checked, upon receiving a medical claim, system will look for "Unsent" or "Hold Until Pri Received" primary dental claims and prompt user to choose action on those claims.',
  ],
  ClaimPaymentBatchOnly: ["Otherwise, users can also finalize payments from the Edit Claim window."],
  ClaimPaymentNoShowZeroDate: [
    "Blank field hides $0 claim payments from the Outstanding Claims area of the Batch Insurance Payment window. When a number of days is entered, $0 claims show until the entered number of days has passed.",
  ],
  ClaimPrintProcChartedDesc: [
    "Useful when charting custom procedures, otherwise uses base procedure code description.",
  ],
  ClaimProcsAllowedToBackdate: [
    "Not recommended. Determines whether or not insurance estimates are created when a procedure is entered with a previous date (earlier than today) and an entry status of Complete. Typically only used by those who regularly enter completed procedures for previous dates.",
  ],
  ClaimReportReceiveInterval: [
    "Set a time interval, in minutes, to check for and download new clearinghouse reports. Allows values between 5 and 60. 30 is the default.",
  ],
  ClaimReportReceiveTime: ["Set a specific time to check for and download new clearinghouse reports."],
  ClaimSnapshotEnabled: [
    "If checked, snapshots of Claim Procedures (claimprocs) are created when a claim is created (Claim Snapshot).",
  ],
  ClaimSnapshotTriggerType: [
    "Determines when a Claim Snapshot is created.",
    "Claim Created: By default the snapshot is created at the time the claim is created.",
    "Service - Specific Time: Snapshots are generated by a service at the Service Run Time set below.",
    "Insurance Payment Received: Snapshot is created when the Insurance payment is received.",
  ],
  ClinicTrackLast: [
    "For Clinics only. Affects which clinic is selected in the Main Menu, Clinics when a user logs on to a workstation.",
    "None: Select the user's default clinic.",
    "Workstation: Select the clinic last selected on the workstation, if the user has access to it. If not, select the user's default clinic.",
    "User: Select the clinic that was active the last time the user logged off.",
  ],
  ClockEventAllowBreak: [
    "Checked: Count up to 30 minutes of break time as paid. Enables View Breaks button from the Manage Module and Breaks radio button in Time Card. Allows clock-out status of Lunch for unpaid breaks.",
    "Unchecked: All break time is considered unpaid. Disables Lunch clock-out status, View Breaks button, and Breaks radio button.",
    "All employees should be clocked out and time card adjustments made prior to changing this preference. Changing this preference does not affect historical time card breaks.",
  ],
  CoPay_FeeSchedule_BlankLikeZero: [
    "Set how blank entries in copay fee schedules are handled.",
    "Checked: Blank entries are treated as 0.",
    "Example: Standard provider fee = $200, Contracted = $150, Write-off = 50, Copay = blank, Percentage = 100%, Patient Portion = $0.",
    "Unchecked: Blank entries are treated as 100% copay.",
    "Example: Standard provider fee = $200, Contracted = $150, Write-off = 50, Copay = blank, Percentage = 100%, Patient Portion = $150.",
  ],
  CommLogAutoSave: ["Every ten seconds."],
  DxIcdVersion: ["Uncheck for ICD-9."],
  DynamicPayPlanPrepaymentUnearnedType: [
    "Hides prepayments from income transfer system. Only PaySplit unearned types marked as Do Not Show on Account are listed here.",
  ],
  DynamicPayPlanRunTime: ["This should be set to run before Recurring charges run time."],
  EnableEmailAddressAutoComplete: [
    "In the Email Message Edit window, suggestions, based on historical emails sent, appear when typing an email address.",
  ],
  EnterpriseAllowRefreshWhileTyping: [
    "Allow Refresh While Typing in Select Patient Window: Determines whether the Refresh While Typing checkbox in the Select Patient window can be used.",
  ],
  EnterpriseApptList: [
    "Setting to reduce unnecessary server traffic. If enabled, some windows will not automatically load information while 'Headquarters' is the active Clinic, 'All' option will not be available in Clinic selection boxes, and server load will be reduced.",
  ],
  EnterpriseExactMatchPhone: [
    "Only used when the 'Store patient phone numbers in a separate table for patient search' preference is also enabled. Useful to speed up the patient search for large databases.",
  ],
  EnterpriseExactMatchPhoneNumDigits: [
    "Enter a number to determine when to run the exact match if 'Only match patients by exact phone number' is enabled. 10 is the default.",
  ],
  EraAllowTotalPayments: ["Otherwise, must be allocated to procedures."],
  EraAutoPostWriteOff: [
    "Primary from ERA - Write-offs are posted if the ERA primary indicator is marked. Always - Write-offs are always posted, regardless of if the claim is primary, secondary etc. Primary From Plan - Write-offs are posted when the insurance plan is marked as primary.",
  ],
  EraAutomationBehavior: [
    "Determines if ERAs are processed automatically or manually.",
    "Review All: All ERAs must be processed manually.",
    "Semi-automatic: ERAs can be processed with a single click of the Auto Process button on the ERA window. This will receive the claims associated with the ERA and finalize the payment. They can also be processed manually, if needed.",
    "Fully-automatic: ERAs will be automatically processed when imported, receiving the claims associated with the ERA, and finalizing the payment. If an ERA does not get automatically processed while being imported for any reason, the user can still attempt to process them by clicking the Auto Process button on the ERA window, or process them manually.",
    "Note: This preference can also be set on a Carrier level. See Carriers.",
  ],
  EraNoAutoProcessCarcCodes: [
    "Claims with these CARCs must be manually processed. The default CARCs are: 97,16,252,242,50,251,B7,226,250.",
  ],
  EraRefreshOnLoad: [
    "Determines if ERAs are pre-loaded or if the user must manually refresh data to populate results. When checked, the ERAs window will refresh data automatically. For larger offices concerned about speed, we recommend leaving this unchecked.",
  ],
  EraShowStatusAndClinic: [
    "Determines the filter options in the ERAs window. When enabled, Clinics and Status filters and 'Automatable Carriers Only' checkbox are available in addition to standard filter options. When disabled, these options are hidden, a 'Finalized Only' checkbox is shown, and the ERAs list cannot be sorted by Status or Clinic.",
  ],
  EraStrictClaimMatching: [
    "Determines how dates are matched for ERA processing. If checked, ERA matching will be based on a list of dates. Otherwise, it is based upon a date range. For larger offices concerned about speed, we recommend having this checked.",
  ],
  FixedBenefitBlankLikeZero: [
    "Set how blank entries in fixed benefit fee schedules are handled.",
    "Checked: Blank entries are treated as 0.",
    "Example: Standard provider fee = $200, PPO Fee = $150, Write-off = 50, Fixed = blank, Percentage = 100%, Patient Portion = $150.",
    "Unchecked: Blank entries are treated as 100% the PPO fee.",
    "Example: Standard provider fee = $200, PPO Fee = $150, Write-off = 50, Fixed = blank, Percentage = 100%, Patient Portion = $0.",
  ],
  FormClickDelay: ["Or a triple click could accidentally cause a procedure to be added."],
  FutureTransDatesAllowed: ["Including patient payments, insurance payments, adjustments, and procedures."],
  ImageCategoryDefault: ["For new images when no category selected."],
  ImagingAllowPdfJavascript: [
    "Off by default, so scripts inside PDFs shown in the Imaging module do not run. Turn it on only if fillable or calculating PDFs need their scripts. Takes effect the next time a PDF is opened. PDFs opened in another viewer are not affected.",
  ],
  ImagingCameraButtonOpens: [
    "What a plain click on the Imaging module's Camera button (or Ctrl+Shift+P) starts, on every computer: Quick photos (the default), the last session used on that computer since the program started, or a new photo mount of the layout picked under it. A photo mount of today that is selected and has an empty slot is always continued. The arrow beside Camera still starts any of them.",
  ],
  ImagingDefaultScaleValue: ["For new single images, does not apply to mounts."],
  ImeCompositionCompatibility: [
    "Determines composition if users are typing in a foreign language that uses an IME keyboard (e.g., Korean, Arabic). Spell Check is disabled when this preference is enabled.",
  ],
  IncomeTransfersLimitToPatPayments: [
    "A manual income transfer can then only move money that came from patient payments, and never more than a payment still holds. Insurance income and adjustments cannot be moved into patient credit. The automatic transfer tools are not affected.",
  ],
  IncomeTransfersTreatNegativeProductionAsIncome: [
    "Applies to the Income Transfer Manager. Not recommended for offices that pay providers based on collections. If using the FIFO button (rare), then this will also reallocate overpayments.",
  ],
  InsAutoReceiveNoAssign: ["Only applies to claims with no payments entered and no received claim procedures."],
  InsChecksFrequency: ["When calculating insurance estimates."],
  InsDefaultCobRule: [
    "The default rule that decides which insurance pays first when a patient has more than one plan (Coordination of Benefits).",
  ],
  InsDefaultPPOpercent: ["Otherwise, default to 'Category Percentage'."],
  InsPPOsecWriteoffs: ["Not recommended."],
  InsPlanExclusionsMarkDoNotBillIns: ['Only used when "exclusions use standard provider fee" above is checked.'],
  InsPlanUseUcrFeeForExclusions: [
    "Can be overridden by insurance plan. For in-network insurance plans where certain procedures are allowed to be billed using the standard provider fee rather than the negotiated rate.",
    "Exclusions are defined using an Other Benefits Exclusions type, or by setting any benefit set to a 0% coverage level.",
  ],
  InsPlansZeroWriteOffsOnAnnualMax: ["Can be overridden by plan."],
  InsPlansZeroWriteOffsOnFreqOrAging: ["Can be overridden by plan."],
  IsAlertRadiologyProcsEnabled: [
    "The OpenPMS API raises the alerts (its Radiology orders alert check, every 10 minutes): one for each user of a provider with scheduled radiology procedures not ordered through CPOE. Open opens that user's EHR Radiology Order List.",
  ],
  MedDefaultStopDays: ["0 for no automatic stop date."],
  MedicalFeeUsedForNewProcs: ["When cross-coding."],
  OnlinePaymentsMarkAsProcessed: ["Otherwise review manually."],
  OrthoAutoProcCodeNum: [
    "Required if using the Ortho Auto Claims tool. This is generally D8670.auto, but any procedure code can be used.",
    'If using a code longer than 5 characters (e.g., D8670.auto), only the first 5 characters (e.g., D8670) are included on claims. Using a procedure code with ".auto" is optional, but doing so is useful to track codes used on auto-generated claims.',
    "The Default Ortho Auto Proc cannot be a banding procedure. This prevents supplemental payments from being applied to the original claim.",
  ],
  OrthoBandingCodes: ["Codes associated to procedures for placement date of orthodontic appliances."],
  OrthoCaseInfoInOrthoChart: ["Shows the Auto Ortho information in the Ortho Chart."],
  OrthoClaimMarkAsOrtho: [
    "The 'Is Ortho' checkbox in the Edit Claim - General Tab is automatically checked when a claim or preauthorization includes a procedure in the Orthodontics Insurance Category.",
  ],
  OrthoDebondCodes: ["Codes associated to procedures for removal of orthodontic appliances."],
  OrthoDebondProcCompletedSetsMonthsTreat: [
    "When a Debond procedure is set complete, the Tx Months Total is updated and Months in Treatment and Months Rem stop calculating.",
  ],
  OrthoDefaultMonthsTreat: [
    "Set a default total treatment amount, in months, that shows on the Auto Ortho tab (Tx Months Total). If a patient's insurance plan is set to an ortho claim type of Initial Plus Periodic (Edit Insurance Plan - Ortho tab), this amount is used to determine the end date for generating periodic orthodontic claims using Ortho Auto Claims.",
  ],
  OrthoEnabled: ["Shows Auto Ortho in the Account module."],
  OrthoInsPayConsolidated: [
    "When using the Ortho Auto Claims tool, payments must be made on the original ortho claim. Payments cannot be added to claims made using the Ortho Auto Claims tool.",
  ],
  OrthoPlacementProcsList: [
    "Define which procedures can be considered as the initial orthodontic procedure to calculate the Date Start for Auto Ortho. If the 'Use the first ortho procedure date as the Date of Placement' preference is enabled this also affects 'Date of Placement' on claims.",
    "If no procedures are defined, Open PMS - Dental attempts to use the first procedure within the code span D8000-D8999 as the initial orthodontic procedure.",
  ],
  OrthoVisitCodes: ["Codes associated to procedures for periodic maintenance visits."],
  PatInitBillingTypeFromPriInsPlan: [
    "But changing an existing insurance plan's billing type will not change the patient's billing type.",
  ],
  PatientAllSuperFamilySync: ['Show "Same for entire super family" checkbox in Edit Patient Information window.'],
  PatientPhoneUsePhonenumberTable: [
    "Strips out non-digit characters, useful to speed up the search in large databases.",
  ],
  PatientSelectSearchMinChars: ["This is 1 to 10 characters. We recommend to try starting with 3."],
  PatientSelectSearchPauseMs: ["Must be between 1 to 10000 milliseconds. We recommend to try starting with 1500."],
  PatientSelectSearchWithEmptyParams: [
    "Three-state checkbox. When indeterminate (filled) it behaves as enabled. Opening the Select Patient window populates the grid before any search fields are entered. Disable to reduce server load by requiring users to click 'Search' before populating the grid if no search terms have been entered.",
  ],
  PayPlanRequireLockForAPR: [
    "Disabling this preference allows all Terms of a saved Payment Plan to change even when an APR has been entered.",
  ],
  PayPlansBillInAdvanceDays: [
    "Usually 10 or 15, causes statements to be triggered to print, cannot be used with Dynamic Payment Plans.",
  ],
  PayPlansUseSheets: ["See Setup, Forms and Notes, Sheets."],
  PaymentClinicSetting: [
    "Patient Payments Use: Determines the default clinic for patient Payments. There are three options.",
    "Selected Clinic: Use the clinic selected in the Main Menu under Clinics.",
    "Patient Default Clinic: Use the patient's default clinic set in Edit Patient Information. If the patient's clinic is Unassigned, the default clinic is None.",
    "Selected Except HQ: Use the clinic selected in the Main Menu, unless it is Headquarters. In that case, use the patient's clinic.",
  ],
  PaymentWindowDefaultHideSplits: ["The Payment window opens without its list of paysplits; a button shows it."],
  PaymentsPromptForPayType: [
    "Determines whether or not a Payment Type is automatically selected when entering a patient payment. If unchecked, the first Payment Type in the list will be selected by default.",
  ],
  PdfLaunchWindow: ["Can help with Remote Desktop."],
  PerVisitPatAmountProcCode: [
    "Amounts are entered in the 'Edit Insurance Plan' window. The patient procedure code is usually set to default to \"Do Not Bill to Ins\", while the Insurance procedure code is set for 100% coverage. When an appointment is scheduled or set complete, one or two new procedures get created with these codes.",
  ],
  PriProvDefaultToSelectProv: ["Require user to select a provider."],
  ProcEditRequireAutoCodes: ["Otherwise, a user is allowed to chart the mismatched code."],
  ProcFeeUpdatePrompt: [
    "When changing the provider on a procedure, set the behavior for updating the procedure fee, if different. Fees are not updated on completed procedures if the date is earlier than today.",
  ],
  ProcLockingIsAllowed: ["Allows completed procedures to be locked so that they can no longer be changed."],
  ProcPromptForAutoNote: ["If auto note prompts were not completed, be prompted when the procedure is next opened."],
  ProcProvChangesClaimProcWithClaim: [
    "Leave this checked to prevent provider mismatches between procedures and their claim procedures.",
    "Claim procedures not attached to a claim (e.g. for insurance estimates) always inherit the procedure provider.",
  ],
  ProcessSigsIntervalInSecs: [
    "Process signal interval in seconds. Leave blank to disable autorefresh. The interval, in seconds, that Open PMS - Dental will automatically refresh the Appointments Module, task lists, and text notifications. This is usually every 6 to 20 seconds. Leave blank to disable auto refresh.",
  ],
  RecurringChargesAllowedWhenNoPatBal: [
    "Determines whether or not the 'Run charge even if no family balance present' checkbox is an available option in the Credit Card Edit window.",
  ],
  RecurringChargesAutomatedTime: ["This should be set to run after Repeating charges run time and Pay Plan run time."],
  RecurringChargesFailEmailEnabled: [
    "Each recurring charge the card processor declines (the card itself was refused) sends one e-mail to the patient, or to the guarantor when the patient has no address, from the office's own e-mail address. The same card is not e-mailed again for 7 days. A charge that fails for another reason (a setup or credential problem, a processor outage, a duplicate charge, or no answer from the processor) sends no e-mail. Patients who opted out of e-mail are skipped. Edit Template sets the subject and text.",
  ],
  RecurringChargesInactivateDeclinedCards: ["Recommend checked."],
  RecurringChargesUsePriProv: ["Only used when the Allocations setting for Paysplits is set to 'Manual'."],
  RecurringChargesUseTransDate: ["Otherwise, use the date the charge is scheduled to process."],
  RepeatingChargesAllowBackdating: [
    "When checked, running repeating charges also posts billing dates that were missed, dated on those past dates. When unchecked, no charge is posted with a date before the day the tool runs: a missed billing date is skipped, and the next billing date posts normally.",
  ],
  RepeatingChargesAutomated: ["This should be set to run before Recurring charges."],
  RigorousAccounting: [
    "Determines whether or not users are forced to allocate patient payments to procedures and unearned income.",
    "Rigorous: Open PMS - Dental automatically suggests payment splits (paysplits) allocated to procedures, procedure treating provider, default clinic, and default unearned income types. Users can modify suggested paysplits, but are required to allocate to production (procedures or adjustments) or an unearned income type. Pay Plan Credits are also required to be attached to procedures.",
    "Auto-Split Only: Open PMS - Dental automatically suggests paysplits allocated to procedure treating provider, default clinic, and default unearned income types, but user can modify splits or choose to remove allocations to procedures or unearned income types.",
    "Manual: Paysplits must be manually created and may optionally be allocated to production or unearned income. If no paysplits are added, a single, unallocated paysplit is automatically created when the payment is posted to the account. The provider assigned to the paysplit defaults to the patients' primary provider and the Clinic is determined by 'Default Clinic for patient payments', found in Account - Payments, which may differ from the Clinic and provider of outstanding charges.",
  ],
  RigorousAdjustments: [
    "Determines whether clinic and provider of adjustments match clinic and provider of attached procedures. Also determines whether attaching adjustments to procedures is required or optional. Setting only applies when creating new adjustments or editing existing adjustments. Attaching adjustments through the Procedure Edit Window always assigns the procedure clinic and provider to the adjustment.",
    "Rigorous: Attaching procedures to adjustments is required. Clinic and provider assigned are the same as procedure. Users with the Setup security permission may edit the adjustment to assign a different clinic and provider than the attached procedure.",
    "Link Only: Clinic and provider assigned are the same as procedure. Users may edit the adjustment to assign a different clinic and provider than the attached procedure.",
    "Manual: The patient's default clinic and provider are assigned to the adjustment. Users may edit the adjustment to assign to the same clinic and provider as the procedure.",
  ],
  SalesTaxDefaultProvider: ["For sales tax adjustments."],
  SalesTaxDoAutomate: ["As procedures are completed, if the Procedure Code is marked 'Auto Tax', then add sales tax."],
  ScheduleProvUnassigned: ["Used for appointments and schedules in operatories that have no provider assigned."],
  ShowAutoDeposit: ["When Finalizing an Insurance Payment, automatically create deposits."],
  ShowIDinTitleBar: [
    "None: No ID is displayed.",
    "PatNum: Patient Number automatically assigned in Edit Patient Information.",
    "ChartNumber: Usually blank. Alternative and supplemental to PatNum. Can be alphanumeric. Usually set during conversion or when bridging to imaging software.",
    "Birthdate: Patient's date of birth.",
  ],
  ShowPlannedAppointmentPrompt: [
    "When leaving the Chart Module and a patient has procedures that were treatment planned today.",
  ],
  SignalInactiveMinutes: [
    "Leave blank to disable. This setting is designed to limit the load on database from idle users. Enter the minutes of workstation inactivity that will cause Open PMS - Dental to stop sending automatic signals to refresh information. To continue to update the Appointments Module on an idle workstation, enable the preference, ‘Refresh every 60 seconds’.",
  ],
  StatementShowProcBreakdown: [
    "Shows in the Description column as patient portion, insurance paid, write-off, adjustment, etc.",
  ],
  StatementsCalcDueDate: ['Usually 10 or 15, leave blank to show "Due on Receipt".'],
  StoreCCtokens: ["For use with XCharge, PayConnect, PaySimple, and EdgeExpress."],
  SuperFamSortStrategy: [
    "Determines the order of super family names as they appear in the Family Module.",
    "NameAsc: Sort by last names in ascending alphabetical order (A-Z).",
    "NameDesc: Sort by last names in descending alphabetical order (Z-A).",
    "PatNumAsc: Sort by patient numbers in ascending order. The patient with the lowest number will be first, followed by patients with higher numbers.",
    "PatNumDesc: Sort by patient numbers in descending order. The patient with the highest number will be first, followed by patients with lower numbers.",
  ],
  TaskCategoryShow: [
    "Shows a Category drop-down on tasks and a Category column in task lists. The choices come from the Task Categories definitions.",
  ],
  TitleBarClinicUseAbbr: ["Enable Clinics in Show Features."],
  TitleBarShowSite: [
    "Shows the patient's site in the title bar. Public Health must also be turned on in Show Features.",
  ],
  TreatPlanDiscountAdjustmentType: [
    "When a procedure with a Discount attached is set complete.",
    "Set in Definitions: Adj Types.",
  ],
  TreatPlanItemized: ["Only when printing."],
  TreatPlanPromptSave: ["Otherwise, it uses a default name."],
  UseProviderColorsInChart: ["Background color in grid for completed procedures."],
  VideoImageCategoryDefault: [
    "Every camera photo and video, quick or in a photo mount, goes to this category. When it is empty, the next Camera click asks for one.",
  ],
  WaitingRoomAlertTime: ["In minutes, 0 to disable."],
  WebServiceServerName: [
    "This is the name of the Update Server machine. Version updates can only be performed from this computer. For Middle Tier, this identifies which computer is running the middle tier. If the server name exceeds 15 characters, users may receive an error when attempting check for updates or install services. If the server name exceeds 15 characters, only type the first 15 characters.",
  ],
};
