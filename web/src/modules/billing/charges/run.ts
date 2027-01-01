// SPDX-License-Identifier: AGPL-3.0-or-later
// A run of finance, billing, late or repeating charges on the server: how far it is, what it did, and what can be done when it did not get to
// its end.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { dollars } from "../../../ui/money";

export type Run = Schemas["WorkflowBillingChargeRun"];

const number = new Intl.NumberFormat("en-US");
const count = (value: number | undefined): string => number.format(Math.max(0, value ?? 0));

export const isGoing = ({ State }: Run): boolean => State === "Queued" || State === "Running";
export const isUndo = ({ IsUndo }: Run): boolean => IsUndo === true;
export const isLate = ({ JobType }: Run): boolean => JobType === "LateCharges";
/** Finance, billing and late charges can go on and be undone. Others have no such way. */
export const isOfCharges = ({ JobType }: Run): boolean => JobType === "LateCharges" || JobType === "FinanceCharges";

/** "12 of 90 accounts". `things`: what it goes through. */
export function progressText({ State, Waiting, Done, Total }: Run, things: string): string {
  if (State === "Queued") return Waiting?.trim() ? `Waiting for the run of ${Waiting.trim()}` : "Waiting to start";
  return `${count(Done)} of ${count(Total)} ${things}`;
}

/** The charge was made or deleted. Only the balances are still to be worked out, which the server does by itself. */
const isAgingOnly = ({ Code }: NonNullable<Run["Failures"]>[number]): boolean => Code === "aging_unfinished";
const notDone = ({ Failures = [] }: Run) => Failures.filter((one) => !isAgingOnly(one));
const agingCount = ({ Failures = [] }: Run): number => Failures.filter(isAgingOnly).length;
/** The server counts also those that it doesn't list. */
const notDoneCount = (run: Run): number => Math.max((run.Failed ?? 0) - agingCount(run), notDone(run).length);

/** It ended, and somebody has to do something about it. */
export const isUnfinished = (run: Run): boolean =>
  !isGoing(run) &&
  (run.CanContinue === true || run.State === "Failed" || run.State === "Cancelled" || notDoneCount(run) > 0);

export const nameOf = (run: Run): string =>
  isLate(run) ? "late charges" : run.Kind === "Billing" ? "billing charges" : "finance charges";

export function firstText(run: Run): string {
  const subject = `The ${nameOf(run)}${run.ChargeDate ? ` of ${shortDate(run.ChargeDate)}` : ""}`;
  if (isGoing(run)) return `${subject} are being ${isUndo(run) ? "deleted" : "made"} at the moment.`;
  if (!isUnfinished(run)) return `${subject} were ${isUndo(run) ? "deleted" : "made"}.`;
  return `${subject} ${isUndo(run) ? "were not all deleted" : "are not finished"}.`;
}

/** How far it came, and what can be done now. */
export function linesOf(run: Run): string[] {
  if (isGoing(run)) return [progressText(run, "accounts")];
  const undo = isUndo(run);
  const failed = notDoneCount(run);
  const paid = undo ? 0 : Math.max(run.PaidSince ?? 0, run.PaidSincePatNums?.length ?? 0);
  const sum = !undo && run.AdjustmentsTotal ? `, ${dollars(run.AdjustmentsTotal)}` : "";
  const message = run.Message?.trim() ?? "";
  const aging = agingCount(run);
  const balances =
    aging > 0 ? `The server is still working out the balances of these accounts, by itself: ${count(aging)}.` : "";
  const how = [
    undo ? `Charges deleted: ${count(run.AdjustmentsDeleted)}.` : `Charges made: ${count(run.AdjustmentsMade)}${sum}.`,
    failed > 0 && `Could not be ${undo ? "deleted" : "made"}: ${count(failed)}.`,
    paid > 0 && `Not made, because nothing is owed any more: ${count(paid)}.`,
    run.State === "Cancelled" && "It was stopped before its end.",
  ];
  const lines = [how.filter(Boolean).join(" ")];
  if (failed === 0 && run.State === "Failed") lines.push(message || "The run failed.");
  if (balances) lines.push(balances);
  if (!isUnfinished(run)) {
    if (run.State === "PartlySucceeded" && !balances && message) lines.push(message);
    return lines;
  }
  if (undo)
    lines.push(
      "Undo Again deletes the rest. Until then no new ones can be made with this date, and the run that made them can't go on.",
    );
  else if (run.CanContinue)
    lines.push(
      "Go On makes those that are missing, with the settings that the run was started with. No family is charged twice.",
      "The amounts are those of its start, also where a part was paid since. A family that owes nothing any more is left out.",
      `Undo deletes all ${nameOf(run)} of this date${isLate(run) ? "." : ", also those that were entered by hand."}`,
    );
  else
    lines.push(
      "This run can't go on any more: it went on since, or its charges were deleted since, or an undo of them did not get to its end. Look at the accounts.",
    );
  return lines;
}

export const canGoOn = (run: Run): boolean => !isGoing(run) && !isUndo(run) && run.CanContinue === true;
/** One that went on since may be complete by now, so its charges are not undone from here. */
export const canUndo = (run: Run): boolean =>
  Boolean(run.ChargeDate) && (isLate(run) || Boolean(run.Kind)) && (canGoOn(run) || (isUndo(run) && isUnfinished(run)));

export interface Row {
  PatNum: number;
  why: string;
  /** A save that stopped part-way. It is settled in Card Transactions. */
  LedgerSaveNum: number | null;
}
const most = 1000;
/** Whose charge could not be made or deleted; then whose charge stays after an undo, or who owed nothing any more. */
export function rowsOf(run: Run): Row[] {
  const plain = (PatNums: readonly number[] | undefined, why: string): Row[] =>
    (PatNums ?? [])
      .filter((num) => num > 0)
      .slice(0, most)
      .map((PatNum) => ({ PatNum, why, LedgerSaveNum: null }));
  return [
    ...notDone(run)
      .filter(({ PatNum }) => PatNum > 0)
      .slice(0, most)
      .map(({ PatNum, Reason, LedgerSaveNum }) => ({ PatNum, why: Reason, LedgerSaveNum: LedgerSaveNum || null })),
    ...(isUndo(run)
      ? plain(run.SkippedPatNums, "The charge stays: something is paid on it, or it is on a payment plan.")
      : plain(run.PaidSincePatNums, "Nothing is owed any more, so no charge was made.")),
    ...(run.LeftOut ?? []).slice(0, most).map(({ PatNum, Reason }) => ({ PatNum, why: Reason, LedgerSaveNum: null })),
  ];
}
/** The names that came with the run. Empty: a patient whom one may not see. */
export function namesOf({ SkippedPatients = [], LeftOut = [], References = [] }: Run): Map<number, string> {
  const names = new Map<number, string>();
  const all = [...SkippedPatients, ...LeftOut].flatMap((one) => one.References).concat(References);
  for (const { Kind, Num, Name, Withheld } of all)
    if (Kind === "Patient" && (Name || Withheld)) names.set(Num, Withheld ? "" : (Name ?? ""));
  return names;
}

/** Repeating charges make procedures and claims. */
export function repeatingLines(run: Run): string[] {
  const added = `${count(run.ProceduresAdded)} procedures added. ${count(run.ClaimsAdded)} claims added.`;
  const message = run.Message?.trim();
  return [
    added,
    run.State === "Cancelled" && "The run was stopped before every repeating charge was posted.",
    run.State === "Failed" && "The run failed before every repeating charge was posted.",
    // Of a run that went well the server says the same.
    message !== added && message,
  ].filter((line): line is string => Boolean(line));
}

/** Saved cards that were charged. Of one in doubt nobody knows yet whether it was. */
export function recurringLines(run: Run): string[] {
  const inDoubt = run.InDoubt ?? 0;
  const [sent, notSent] = [run.FailEmailsSent ?? 0, run.FailEmailsNotSent ?? 0];
  return [
    `${count(run.Charged)} charged, ${dollars(run.AmountCharged ?? 0)}. ${count((run.Failed ?? 0) + (run.Declined ?? 0))} failed. ${count(inDoubt)} in doubt.`,
    isGoing(run)
      ? progressText(run, "cards")
      : run.State === "Cancelled"
        ? "Charging stopped. Cards not reached were not charged."
        : "Done charging cards. Handle each one that is still in the list by hand.",
    run.State === "Failed" && "The run failed before every card was reached.",
    inDoubt > 0 &&
      `${count(inDoubt)} may have reached the card processor without an answer. They are not charged again: settle each at the next Charge, after looking it up in the processor's portal.`,
    sent + notSent > 0 && `Failure emails sent: ${count(sent)}, not sent: ${count(notSent)}.`,
    run.Message?.trim(),
  ].filter((line): line is string => Boolean(line));
}

/** The run that stands in the way of a new one, from the server's refusal. */
export function stoppedRun(problem: Schemas["Problem"] | undefined): number | null {
  if (problem?.code !== "run_stopped") return null;
  return problem.references?.find(({ num }) => num > 0)?.num ?? null;
}
/** From the alerts: the runs that did not get to their end. */
export const stoppedRuns = (alerts: readonly Schemas["WorkflowAlert"][]): number[] =>
  alerts.flatMap(({ Code }) => /^charges_stopped\.(\d+)$/.exec(Code ?? "")?.[1] ?? []).map(Number);
