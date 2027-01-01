// SPDX-License-Identifier: AGPL-3.0-or-later
// What saving a claim sends: only what was changed, with the days and rows that go along with a new status. And what is said or asked before.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import type { Data } from "./claim-rows";

type Body = Schemas["ClaimEditSave"];
type Update = Schemas["ClaimUpdate"];
/** Beside the claim's own fields in the request. */
const beside = ["CorrectionType", "ClaimIdentifier", "OrigRefNum", "AttachedImages", "AttachedModels"] as const;
type Beside = Pick<Body, (typeof beside)[number]>;

/** What the fields of the page hold now. What isn't named is as it was read. */
export type Edit = Update & Beside & Pick<Body, "ValueCodes" | "ConditionCodes">;

/** No day and no record are `null`, nothing or 0, all the same. */
const isSame = (one: unknown, other: unknown): boolean =>
  one === other || (!one && !other && typeof one !== "boolean" && typeof other !== "boolean");

const now = ({ Claim }: Data, edit: Edit) => ({ ...Claim, ...edit });

/**
 * Nothing when there is nothing to save. `isNew`: the first save of a claim that New Claim just made; it is sent also without a change, as it
 * keeps the claim.
 */
export function saveBody(data: Data, edit: Edit, { today, isNew = false }: { today: Day; isNew?: boolean }) {
  const { Claim, ClaimProcs } = data;
  const after = now(data, edit);
  const isOut = after.ClaimStatus === "S" || after.ClaimStatus === "R";
  const isReceived = after.ClaimStatus === "R";
  const all: Edit = {
    ...edit,
    ...(isOut && !after.DateSentOrig && { DateSentOrig: today }),
    ...(isReceived && !after.DateReceived && { DateReceived: today }),
  };
  const { ValueCodes, ConditionCodes, ...fields } = all;
  const changed = Object.entries(fields).filter(
    ([name, value]) => value !== undefined && !isSame(value, Claim[name as keyof typeof Claim]),
  );
  const isBeside = ([name]: [string, unknown]) => (beside as readonly string[]).includes(name);

  // A claim is received with all its procedures, and another clinic is that of its rows too.
  const rows = ClaimProcs.flatMap((one) => {
    const ClinicNum = changed.some(([name]) => name === "ClinicNum") && one.ClinicNum !== after.ClinicNum;
    const isOpen = isReceived && one.Status === "NotReceived" && !one.IsOverpay;
    if ((!ClinicNum && !isOpen) || !one.ClaimProcNum) return [];
    return [
      {
        ClaimProcNum: one.ClaimProcNum,
        SecDateTEdit: one.SecDateTEdit ?? null,
        ...(isOpen && { Status: "Received" as const, DateCP: today }),
        ...(ClinicNum && { ClinicNum: after.ClinicNum ?? null }),
      },
    ];
  });
  const body: Body = {
    Claim: Object.fromEntries(changed.filter((one) => !isBeside(one))),
    ...Object.fromEntries(changed.filter(isBeside)),
    ...(rows.length > 0 && { ClaimProcs: rows }),
    ...(ValueCodes !== undefined && { ValueCodes }),
    ...(ConditionCodes !== undefined && { ConditionCodes }),
    ...(isNew && { IsNew: true }),
  };
  const isEmpty = changed.length + rows.length === 0 && ValueCodes === undefined && ConditionCodes === undefined;
  return isEmpty && !isNew ? undefined : body;
}

/** Recalculate Estimates: nothing else is changed by it. */
export const recalculateBody: Body = { Claim: {}, Recalculate: true };

/** What has to be put right first. */
export function saveFault(data: Data, edit: Edit, lists: Lists): string | undefined {
  const after = now(data, edit);
  const isPreAuth = after.ClaimType === "PreAuth";
  const isOut = after.ClaimStatus === "S" || after.ClaimStatus === "R";
  if (!after.DateService && !isPreAuth) return "Please enter a date of service";
  if (isOut && !after.DateSent) return "Please enter date sent.";
  const plan = data.InsPlans.find((one) => one.PlanNum === after.PlanNum);
  const needsNumber = lists.isOn("ClaimsValidateACN") && plan?.GroupName?.includes("ADDP");
  if (needsNumber && !/ACN\d{5,}/.test(after.ClaimNote ?? ""))
    return "For an ADDP claim, there must be an ACN number in the note. Example format: ACN12345";
  if (after.UniformBillType && after.CorrectionType !== "Original")
    return "Correction type must be original when type of bill is not blank.";
  if (after.ClaimStatus === "I" && data.Claim.ClaimStatus !== "I")
    return "Cannot change status to Hold for In Process.";
  return undefined;
}

/** What is asked before it is saved, one after the other. Somebody who says no to one goes back to the claim. */
export function saveQuestions(data: Data, edit: Edit, lists: Lists): readonly string[] {
  const { ClaimStatus, ClaimType } = now(data, edit);
  const rows = data.ClaimProcs;
  if (ClaimStatus !== "R")
    return rows.some((one) => one.Status === "Received")
      ? [
          "Some of the items are marked received. This is not a good idea since it will cause them to show in the Account as a 'payment'. Continue anyway?",
        ]
      : [];
  const isOpen = rows.some((one) => one.Status === "NotReceived" && !one.IsOverpay);
  const isUnfinished = lists.isOn("ClaimFinalizeWarning") && ClaimType !== "PreAuth" && data.Payments.length === 0;
  return [
    ...(isOpen ? ["All items will be marked received. Continue?"] : []),
    ...(isUnfinished ? ["The received claim has not been finalized. Are you sure you want to continue?"] : []),
  ];
}

/** The two answers of Resend Claim. */
export const resendChoices = [
  { AsReplacement: false, text: "The claim has not been accepted yet and I need to resend it." },
  { AsReplacement: true, text: "The claim was accepted and I need to replace it with updated information." },
] as const;
