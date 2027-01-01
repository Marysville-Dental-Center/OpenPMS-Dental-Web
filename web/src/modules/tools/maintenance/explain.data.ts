// SPDX-License-Identifier: AGPL-3.0-or-later
// What a check means, how a person puts it right, and why it happens: the words of the Windows app (DbmInfo.cs).
export interface Explanation {
  text: string;
  fix: string;
  why: string;
}
export const explanations: Readonly<Record<string, Explanation>> = {
  SpecialCharactersInNotes: {
    text: "Looks through all appointment notes and procedure descriptions and shows the number of special characters.",
    fix: "Run the Spec Char tool to remove special characters from appt notes and appt proc descriptions.",
    why: "Can occur when copying/pasting Extended ASCII, unicode characters, or extra spaces into the textbox.",
  },
  AppointmentCompleteWithTpAttached: {
    text: "Completed appointments have treatment planned procedures attached.",
    fix: "Manually delete the procedures, set them complete, or detach them from appointment.",
    why: "A completed appointment was opened, procedures were highlighted, then Cancel was clicked instead of OK. Cancel does not undo the selection of procedures, so they may remain treatment-planned.",
  },
  AppointmentScheduledWithCompletedProcs: {
    text: "Scheduled appointments have completed procedures attached.",
    fix: "If the appointments are in the past, manually set each appointment complete or set each procedure's status to treatment planned. If the appointments are in the future, the procedures will detach from the appointment once the notification is received. Manually revisit each appointment and reattach the procedures.",
    why: "Procedures were set complete from the Chart Module but the appointments they were attached to were not set complete.",
  },
  BenefitsWithPartialDuplicatesForInsPlan: {
    text: "Multiple benefits on a single insurance plan are nearly identical except they have differing Percent or MonetaryAmts.",
    fix: "In Lists, Insurance Plans double-click the matching insurance plan to open it, then double-click benefit information to open the Edit Benefits window. Check that the box in the top left called Simplified View is unchecked, then look through the benefits list to find any duplicates, double clicking and deleting them. Click OK twice to close the windows.",
    why: "Either a duplicate benefit was entered manually, or in an older version a bug sometimes created a duplicate benefit when adding a plan to a patient and changing benefit information.",
  },
  ClaimMissingProcedures: {
    text: "Claims missing all claim procedure information (e.g., codes, descriptions, etc).",
    fix: "Note any necessary claim information (e.g., date sent, etc.), delete the claim, recreate the claim with the correct procedures, re-enter any information from the deleted claim.",
    why: "A bug in an older version caused this issue to occur sometimes when processing payments for ERAs.",
  },
  ClaimPaymentCheckAmt: {
    text: "Insurance payments amounts do not match the amounts of the claims they are attached to.",
    fix: "Edit the claim's Ins Pay or insurance payment amount so that they match.",
    why: "After an insurance payment has been finalized, a user has re-opened the insurance payment window and manually adjusted the Ins Pay amount so that it no longer matches the sum of payment amounts from the attached claim(s). Edits to insurance payments are logged in the audit trail under Permission InsPayEdit.",
  },
  ClaimPaymentsNotPartialWithNoClaimProcs: {
    text: "Insurance payments are not marked as Partial, yet they have no insurance claims attached.",
    fix: "In Batch Insurance, find the insurance payment and delete it.",
    why: "",
  },
  ClaimProcEstimateAttachedToGroupNote: {
    text: "It is impossible to attach a group note to a claim, because group notes always have status EC, but status C is required to attach to a claim, or status TP for a preauth. Since the group note cannot be attached to a claim, it also cannot be attached to a claim payment.",
    fix: "No manual fix. Run the ClaimProcEstimateAttachedToGroupNote DBM method or call support.",
    why: "Sometimes claimprocs get attached to GroupNotes when running bulk tools, or recalculating.",
  },
  ClaimProcPreauthNotMatchClaim: {
    text: "Insurance estimates attached to a preauthorization do not have a status of PreAuthorization.",
    fix: "Find the preauthorization and open it. Click OK. A message should appear saying Status of procedures was changed back to preauth to match status of claim.",
    why: "The status of the insurance estimate was manually changed.",
  },
  ClaimProcStatusNotMatchClaim: {
    text: "Insurance estimates attached to a claim have a status that does not match the claim status.",
    fix: "In the Account Module, double-click the claim. If the claim is marked as received but the insurance estimate isn't, click OK to mark all procedures as received. If the claim isn't marked as received, open the insurance estimate and change its status to match the claim.",
    why: "The claim has a received status, but not all procedures in the claim have a received status. In most cases, the status of the insurance estimate was manually changed.",
  },
  ClaimProcWriteOffNegative: {
    text: "Patients with procedures have negative write-off amounts.",
    fix: "Go to the patients listed and manually correct the write-off amounts on the insurance estimates.",
    why: "A negative write-off amount was entered.",
  },
  ClinicNumMissingInvalid: {
    text: "There are invalid clinics associated to patients or procedures. New clinics are created for the invalid clinics.",
    fix: "Update the newly created clinics by referencing the patients and procedures.",
    why: "Past issue that could cause procedures with invalid clinics.",
  },
  DepositsWithIncorrectAmount: {
    text: "Deposits amounts do not match the payments they are attached to.",
    fix: "Edit the deposit so that its amount matches the payments it is attached to.",
    why: "",
  },
  PatientNoClinicSet: {
    text: "The office has clinics enabled, but there are patients with no clinic set.",
    fix: "Edit the patient's info to assign them a clinic.",
    why: "No clinic was assigned to the patient.",
  },
  PatientPriProvHidden: {
    text: "There are patients whose primary provider has been marked as hidden from the list of providers.",
    fix: "Either unhide the provider, or go to Lists, Providers to move all patients from the hidden provider to another provider.",
    why: "A provider was marked as hidden before reassigning patients.",
  },
  PatPlanOrdinalDuplicates: {
    text: "Insurance plan entries for a patient have the same ordinal.",
    fix: "Go into each account's Family Module, double-click the secondary insurance plan and set Order to 2.",
    why: "",
  },
  PaymentAmtNotMatchPaySplitTotal: {
    text: "Paysplits and/or ClaimPayments are attached to payment plan with the incorrect type.",
    fix: "Find problem payments and detach them from payment plans.",
    why: "Paysplits or ClaimPayments accidentally got attached to a payment plan with the incorrect type.",
  },
  PayPlanChargeProvNum: {
    text: "Payment plan charges do not have a provider set.",
    fix: "Open the payment plan and double-click on the charge. Set the provider on the charge.",
    why: "",
  },
  PaySplitAttachedToInsurancePaymentPlan: {
    text: "Paysplits and/or ClaimPayments are attached to payment plan with the incorrect type.",
    fix: "Find problem payments and detach them from payment plans.",
    why: "Paysplits or ClaimPayments accidentally got attached to a payment plan with the incorrect type.",
  },
  PaySplitWithInvalidPrePayNum: {
    text: "A prepayment was deleted after it was allocated to a pay split.",
    fix: "In the Account Module, double-click the allocated pay split (transfer) and delete it.",
    why: "In past versions we allowed users to delete prepayments that were allocated.",
  },
  PreferenceDateDepositsStarted: {
    text: "If the program locks up when trying to create a deposit slip, it's because someone removed the start date from the deposit edit window.",
    fix: "Deposit start date needs to be reset.",
    why: "",
  },
  UserodDuplicateUser: {
    text: "Multiple user accounts that are not hidden have the same username.",
    fix: "Go to Setup, Users and Security, Security and hide all but one of each unique user.",
    why: "Duplicate user accounts were created but one of them was not hidden.",
  },
  PaymentIncomeTransferIssues: {
    text: "Income transfers (payments with no payment type) that do not balance: transfers with an amount other than zero, or ",
    fix: "Double click the method to see the patients and dates. Open each income transfer from the patient's account. An ",
    why: "The payment was written outside the payment window (an import, a conversion or a query), or a split was changed ",
  },
};
