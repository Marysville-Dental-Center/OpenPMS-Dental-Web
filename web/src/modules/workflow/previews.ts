// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of jobs that have a preview, as the Windows app lists them (JobPreviews.cs). No answer of the server says it.
const has: ReadonlySet<string> = new Set([
  "AppointmentReminder",
  "AttendancePolicy",
  "BookingConfirmation",
  "CareCreditQuickScreen",
  "CareCreditResults",
  "ClaimSnapshot",
  "ClaimsSentCheck",
  "ClearinghouseCollection",
  "EmailInbox",
  "FollowUpSequence",
  "MergeDuplicateCharts",
  "MetricsDigest",
  "MissedCallFollowUp",
  "PredeterminationFollowUp",
  "RecallReminder",
  "RecallSync",
  "SchedulingReleaseNotice",
  "SignalPurge",
  "StaffList",
]);

export const hasPreview = (jobType: string): boolean => has.has(jobType);

/** Why there is none for the others, also for a kind that this page doesn't know. */
export const whyNoPreview = (jobType: string): string | undefined =>
  hasPreview(jobType)
    ? undefined
    : "Preview isn't offered for this kind of job: it isn't certain that it would change nothing.";
