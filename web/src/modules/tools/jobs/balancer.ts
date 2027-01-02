// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Family Balancer asks for, and what is wrong with it (FamilyBalancerRuns.Check).
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";

export type Run = Schemas["WorkflowBillingChargeRun"];
export type Request = Schemas["WorkflowFamilyBalancerRequest"];

export interface Draft {
  transferDate: Day | null;
  asOf: Day | null;
  deletes: boolean;
  /** Nothing: every family. */
  changedSince: Day | null;
  recreateAsOf: Day | null;
  recreateDeletes: boolean;
  payDate: Day | null;
  payType: number | null;
}

export const isGoing = ({ State }: Pick<Run, "State">): boolean => State === "Queued" || State === "Running";

export function faultOf(tool: Request["Tool"], draft: Draft, today: Day): string | undefined {
  if (tool === "RecreateSplits") return draft.recreateAsOf ? undefined : "Pick the As of Date.";
  if (tool === "InsuranceOverpayments")
    return !draft.payDate ? "Pick the Pay Date." : draft.payType ? undefined : "Select a valid Pay Type.";
  if (!draft.transferDate || !draft.asOf) return "Pick the Income Transfer Date and the As of Date.";
  return draft.transferDate > today ? "The Income Transfer Date cannot be after today." : undefined;
}

export const deletes = (tool: Request["Tool"], draft: Draft): boolean =>
  tool === "RecreateSplits" ? draft.recreateDeletes : tool !== "InsuranceOverpayments" && draft.deletes;

/** What is deleted, in numbers, before anybody says yes. */
export function previewText({
  Families,
  TransfersToDelete,
  PaymentsKept,
}: Schemas["WorkflowFamilyBalancerPreview"]): string {
  const many = (count: number, one: string, more: string) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
  return [
    `${many(TransfersToDelete, "income transfer", "income transfers")} of ${many(Families, "family", "families")} would be deleted now.`,
    PaymentsKept > 0 &&
      `${many(PaymentsKept, "payment that looks like one stays", "payments that look like one stay")}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Only what the tool has: the server refuses anything else. */
export function requestOf(Tool: Request["Tool"], draft: Draft, PatNum: number | null): Request {
  const own = { Tool, ...(PatNum && { PatNum }) };
  if (Tool === "RecreateSplits")
    return { ...own, DateAsOf: draft.recreateAsOf, DeleteTransfers: draft.recreateDeletes };
  if (Tool === "InsuranceOverpayments") return { ...own, DatePay: draft.payDate, PayTypeDefNum: draft.payType };
  return {
    ...own,
    DateIncomeTransfer: draft.transferDate,
    DateAsOf: draft.asOf,
    DeleteTransfers: draft.deletes,
    ...(draft.changedSince && !PatNum && { DateChangedSince: draft.changedSince }),
  };
}

export const stateText: Readonly<Record<Run["State"], string>> = {
  Queued: "Waiting",
  Running: "Running",
  Succeeded: "Done",
  PartlySucceeded: "Done, but not for all families",
  Failed: "Failed",
  Cancelled: "Stopped",
};
