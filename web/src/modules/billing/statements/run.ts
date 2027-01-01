// SPDX-License-Identifier: AGPL-3.0-or-later
// Statements are made and sent by a run of the server. How far it is, what it did, and what was left out.
import type { Schemas } from "../../../api/types";
import { momentOf, momentText } from "../moments";
import type { Batch, Mode } from "./list";

export type Run = Schemas["WorkflowStatementRun"];

export const isGoing = ({ State }: Run): boolean => State === "Queued" || State === "Running";
export const isDone = ({ State }: Run): boolean => State === "Succeeded" || State === "PartlySucceeded";

export function progressText({ State, Waiting, Step, StatementsDone, StatementsTotal }: Run): string {
  if (State === "Queued") return Waiting?.trim() ? `Waiting for the run of ${Waiting}` : "Waiting to start";
  const count = StatementsTotal > 0 ? `: ${StatementsDone} of ${StatementsTotal}` : "";
  const steps: Partial<Record<NonNullable<Run["Step"]>, string>> = {
    Aging: "Calculating aging for all patients",
    Create: `Creating statements${count}`,
    Send: `Sending statements${count}`,
  };
  return (Step && steps[Step]) || "Working";
}

export const failureText = ({ State, Message }: Run): string =>
  [
    State === "Cancelled" ? "The run was canceled. What it did before stays done." : "The run failed.",
    Message?.trim() ?? "",
  ]
    .filter(Boolean)
    .join(" ");

export const nothingMade = "No account fits these choices, so no statement was made.";

/** How many were made, by clinic where there are any. Empty when none was. */
export function createdLines(run: Run, clinics: ((num: number) => string) | null): string[] {
  if (run.Created === 0) return [];
  if (!clinics || !run.CreatedByClinic?.length) return [`Statements created: ${run.Created}`];
  return run.CreatedByClinic.toSorted((a, b) => a.ClinicNum - b.ClinicNum).map(
    ({ ClinicNum, Created }) => `${ClinicNum === 0 ? "Unassigned" : clinics(ClinicNum)}: ${Created || "none"}`,
  );
}

const reasons: Partial<Record<Schemas["WorkflowItemReason"], string>> = {
  NoAddress: "No email address",
  InvalidAddress: "The email address is not valid",
  NoEmailConsent: "The patient does not want email",
  OptedOut: "The patient does not want email",
  DoNotContact: "The patient does not want email",
  NotEligible: "The statement can no longer be sent",
  PatientInactive: "The patient is inactive",
  Deceased: "The patient is deceased",
  AlreadySent: "Already sent",
  SendingDisabled: "Sending is turned off",
  ChannelUnavailable: "The sending service is not set up",
  ProviderRejected: "The sending service refused it",
  ProviderUnavailable: "The sending service could not be reached",
  RenderFailed: "The statement could not be drawn",
  ValidationFailed: "The statement's data is not valid",
  NeedsPerson: "A person must act",
  InternalError: "The server had a fault",
};
export function reasonText(reason: Schemas["WorkflowItemReason"], mode: Mode | undefined): string {
  if (reason === "ChannelUnavailable" && mode === "Email") return "Not emailed: email is not set up";
  if (reason === "ChannelUnavailable" && mode === "Electronic")
    return "Not sent electronically: the statement service is not set up";
  if (reason === "AlreadySent" && (mode === "Mail" || mode === "InPerson"))
    return "Waits in Print Batches, or was sent already";
  return reasons[reason] ?? reason;
}

/** Several parts of one send are told as one. */
export const sumOfRuns = (runs: readonly Run[]) => ({
  printed: runs.reduce((sum, { Printed }) => sum + Printed, 0),
  emailed: runs.reduce((sum, { Emailed }) => sum + Emailed, 0),
  electronic: runs.reduce((sum, { SentElectronically }) => sum + SentElectronically, 0),
  skipped: runs.flatMap(({ Skipped }) => Skipped),
  mailings: runs.flatMap(({ MailingNum, Printed }) => (MailingNum && Printed > 0 ? [MailingNum] : [])),
  files: runs.flatMap(({ RunNum, Files = [] }) => Files.map((file) => ({ ...file, RunNum }))),
  failed: runs.filter((run) => !isDone(run)).map(failureText),
});

/** "12/31/2026 9:10 AM, Main Street, 8 statements, 11 pages" */
export const batchText = (
  { DateTimeCreated, ClinicNum, StatementNums, Pages }: Batch,
  clinic: (num: number) => string,
) =>
  [
    momentText(momentOf(DateTimeCreated)),
    ClinicNum === null || ClinicNum === undefined ? "" : ClinicNum === 0 ? "" : clinic(ClinicNum),
    `${StatementNums.length} ${StatementNums.length === 1 ? "statement" : "statements"}`,
    `${Pages} ${Pages === 1 ? "page" : "pages"}`,
  ]
    .filter(Boolean)
    .join(", ");

export type AutoSend = "Never" | "Ask" | "Always";
/** The preferences StatementAutoSendEmail and StatementAutoSendSMS. */
export const autoSendOf = (value: string): AutoSend =>
  value.trim() === "1" ? "Ask" : value.trim() === "2" ? "Always" : "Never";
/** "Always" counts only once the setup was saved in Open PMS; until then it asks. */
export const emailModeOf = (value: string, isSetupSaved: boolean): AutoSend => {
  const mode = autoSendOf(value);
  return mode === "Always" && !isSetupSaved ? "Ask" : mode;
};
export const emailQuestion = (count: number): string => `Send the new email statements now? (${count})`;
export const noTexting =
  "The new statements were not texted. Texting statements needs a texting provider. None is set up, so no statement is texted.";
