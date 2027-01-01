// SPDX-License-Identifier: AGPL-3.0-or-later
// The tools of Database Maintenance that are run as a check is, and those that are somewhere else (FormDatabaseMaintenance.FillGridTools).

export const viaChecks = [
  {
    name: "Active TP's",
    does: "Creates an active treatment plan for all patients with treatment planned procedures.",
    check: "CreateMissingActiveTPs",
    area: "TreatPlans",
  },
  {
    name: "Base64 Documents",
    does: "Creates the files of documents that are still stored as text in the document's note.",
    check: "CreateDocumentsFromBase64Notes",
    area: "Images",
  },
  {
    name: "Clean Attachments",
    does: "Deletes all attachments that are not linked to an e-mail.",
    check: "CleanUpUnattachedAttachments",
    area: "Email",
  },
  {
    name: "Email Attaches",
    does: "Moves attachment files into the folder that they belong to.",
    check: "CleanUpAttachmentsRootDirectory",
    area: "Email",
  },
  {
    name: "Email Duplicates",
    does: "Deletes e-mails that were received twice.",
    check: "CleanUpDuplicateEmails",
    area: "Email",
  },
  {
    name: "Ortho Duplicates",
    does: "Removes all duplicate ortho chart entries.",
    check: "OrthoChartDeleteDuplicates",
    area: "Clinical",
    hasNoLook: true,
  },
  {
    name: "Patient Missing",
    does: "Creates patients again whom other records still name.",
    check: "PatientMissing",
    area: "Patients",
    /** The server takes it with Fix only. */
    hasNoLook: true,
  },
  {
    name: "Raw Emails",
    does: "Takes attachments out of the raw text of received e-mails.",
    check: "CleanUpRawEmails",
    area: "Email",
  },
] as const;

const inWindows = "In the Windows app: Tools > Database Maintenance > Tools";
const byServer = "The server looks after its tables itself";

export const elsewhere: readonly { name: string; where: string; address?: string }[] = [
  { name: "Balance Families", where: "Tools > Family Balancer", address: "/tools/family-balancer" },
  { name: "Appt Procs", where: inWindows },
  { name: "Conversion Payment Dates", where: inWindows },
  { name: "Ins Pay Fix", where: inWindows },
  { name: "Insurance Plan Type", where: inWindows },
  { name: "Pay Plan Payments", where: inWindows },
  { name: "Repeat Charge", where: inWindows },
  { name: "Spec Char", where: "Among the checks: SpecialCharactersInNotes" },
  { name: "Tokens", where: inWindows },
  { name: "InnoDB, Optimize, Redundant Indexes", where: byServer },
];
