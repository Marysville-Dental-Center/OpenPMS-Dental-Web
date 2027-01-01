// SPDX-License-Identifier: AGPL-3.0-or-later
// Which parts of Edit Procedure are closed, and why: what the window of the Windows app turns off (SetControlsEnabled, SetControlsAttachedToClaim,
// butEditAnyway_Click of FormProcEdit). The API decides at the save; this only saves a vain try.
import type { Schemas } from "../../../api/types";
import type { Rights } from "../../../app/rights";
import { blockedText } from "../../../ui/Button";
import { dayOf } from "../rows";

export type Part =
  | "code"
  /** Tooth, surfaces, quadrant, sextant, arch, teeth of a range. */
  | "place"
  | "date"
  | "fee"
  | "status"
  | "provider"
  | "clinic"
  | "priority"
  | "discount"
  | "diagnosis"
  | "billing"
  | "claimNote"
  | "medical"
  | "insurance";

type Estimate = Pick<Schemas["ClaimProc"], "ClaimNum" | "Status">;
type Claim = Pick<Schemas["Claim"], "ClaimNum" | "ClaimStatus" | "ClaimType" | "DateSent">;

const claimed: ReadonlySet<Schemas["ClaimProcStatus"]> = new Set([
  "CapClaim",
  "NotReceived",
  "Received",
  "Supplemental",
]);
/** A preauthorization counts only for some things. */
export const isOnClaim = (estimates: readonly Estimate[], { withPreauth }: { withPreauth: boolean }): boolean =>
  estimates.some(
    ({ ClaimNum, Status }) =>
      (ClaimNum ?? 0) > 0 && Status !== undefined && (claimed.has(Status) || (withPreauth && Status === "Preauth")),
  );

/** The day that a limit of a permission is measured by: of what is done the day it was done, of everything else the day it was entered. */
export const dayForRights = ({
  ProcStatus,
  ProcDate,
  DateEntryC,
}: Pick<Schemas["Procedure"], "ProcStatus" | "ProcDate" | "DateEntryC">): string | undefined =>
  dayOf(["EO", "EC", "TP", "TPi"].includes(ProcStatus ?? "") ? DateEntryC : ProcDate) ?? undefined;

/** Why what stands on a claim that was sent may not be changed all the same. */
export function whyNotAnyway(claims: readonly Claim[], { missing }: Pick<Rights, "missing">): string | undefined {
  const sent = claims.filter(({ ClaimStatus }) => ClaimStatus === "S" || ClaimStatus === "R");
  const reason = (permission: "PreAuthSentEdit" | "ClaimSentEdit", isPreauth: boolean) => {
    const days = sent
      .filter(({ ClaimType }) => (ClaimType === "PreAuth") === isPreauth)
      .map(({ DateSent }) => dayOf(DateSent));
    if (days.length === 0) return undefined;
    const day = days.flatMap((one) => one ?? []).sort()[0];
    return blockedText(missing(permission, { ...(day && { day }) }));
  };
  return reason("PreAuthSentEdit", true) ?? reason("ClaimSentEdit", false);
}

export function closingOf({
  procedure,
  status,
  estimates,
  isOrtho,
  isAnyway,
  discountType,
  rights: { missing },
  today,
}: {
  /** As stored. */
  procedure: Pick<Schemas["Procedure"], "ProcStatus" | "ProcDate" | "DateEntryC" | "IsLocked">;
  /** As it is chosen now. */
  status: Schemas["ProcStat"] | null | undefined;
  estimates: readonly Estimate[];
  isOrtho: boolean;
  /** Somebody pressed Edit Anyway. */
  isAnyway: boolean;
  /** The practice's adjustment type for discounts. */
  discountType: number;
  rights: Pick<Rights, "missing">;
  today: string;
}): (part: Part) => string | undefined {
  const { ProcStatus } = procedure;
  const day = dayForRights(procedure);
  const about = { ...(day && { day }) };
  const need = (permission: Parameters<Rights["missing"]>[0], more: object = about) =>
    blockedText(missing(permission, more));
  const isDone = ProcStatus === "C";
  const isExisting = ProcStatus === "EC" || ProcStatus === "EO";
  const isClaimed = isOnClaim(estimates, { withPreauth: true });
  const onClaim = "It is on a claim, so this is better left as it is.";

  const byRight = (part: Part): string | undefined => {
    if (isExisting) return need("ProcExistingEdit");
    if (!isDone) return undefined;
    const [edit, misc] = ["ProcCompleteEdit", "ProcCompleteEditMisc"] as const;
    switch (part) {
      case "code":
      case "date":
      case "fee":
      case "provider":
      case "priority":
        return need(edit);
      case "place":
      case "clinic":
        return need(edit) ?? need(misc);
      case "status":
        return need("ProcCompleteStatusEdit");
      case "claimNote":
        return need("ProcCompleteNote");
      case "diagnosis":
      case "billing":
      case "medical":
      case "insurance":
        return need(misc);
      case "discount":
        return undefined;
    }
  };
  const byClaim = (part: Part): string | undefined => {
    if (!isClaimed) return undefined;
    // What was done and is on a claim stays done, whoever asks.
    if (part === "status" && isDone && isOnClaim(estimates, { withPreauth: false }))
      return "It is on a claim: first it is taken off there.";
    if (part === "code" || part === "place") return isAnyway ? "Not while it is on a claim." : onClaim;
    return (part === "date" || part === "fee" || part === "status" || part === "insurance") && !isAnyway
      ? onClaim
      : undefined;
  };
  const byKind = (part: Part): string | undefined => {
    if (isOrtho && (part === "code" || part === "fee" || part === "insurance" || part === "discount"))
      return "It belongs to an ortho case, which decides this.";
    if (part === "fee" && (status === "TP" || status === "TPi")) return need("ProcTPEditFee", {});
    if (part === "insurance") {
      const entered = dayOf(procedure.DateEntryC);
      return need("InsWriteOffEdit", { ...(entered && { day: entered }) });
    }
    if (part === "discount")
      return isDone
        ? "Once it is complete, a discount is an adjustment."
        : need("AdjustmentCreate", { day: today, ...(discountType && { key: discountType }) });
    if (part === "status" && ProcStatus === "TPi") return "It is on an inactive treatment plan.";
    return undefined;
  };
  return (part) => {
    if (ProcStatus === "D") return "It isn't valid any more.";
    if (procedure.IsLocked) return "It is locked.";
    return byRight(part) ?? byClaim(part) ?? byKind(part);
  };
}
