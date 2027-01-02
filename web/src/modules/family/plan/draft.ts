// SPDX-License-Identifier: AGPL-3.0-or-later
// What one may change of an insurance plan and of a patient's coverage by it, what follows from a change, and what a save sends.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { isPrefOn, prefOf } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import { clashes } from "../useDraft";
import { toStore } from "./benefits";
import { hasDoubles } from "./substitutions";

type Edit = Schemas["InsPlanEdit"];
export type Benefit = Schemas["InsPlanEditBenefit"];
export type Substitution = Schemas["InsPlanSubstitution"];
export type Body = Operations["saveInsPlanEdit"]["Body"];
type PlanFields = Required<Omit<Schemas["InsPlanUpdate"], "EmployerNum" | "DentaideCardSequence" | "SopCode">>;
export type CarrierTyped = Required<Schemas["InsPlanEditCarrier"]>;
type PrefRows = readonly ListRows["Prefs"][];

export interface Draft {
  /** With `CarrierNum`: the carrier that was picked, before anything was typed over it. */
  Plan: PlanFields;
  /** "PPO Fixed Benefit" is stored as PPO with a fee schedule of fixed benefits. */
  isFixed: boolean;
  EmployerName: string;
  Carrier: CarrierTyped;
  Benefits: readonly Benefit[];
  SubstitutionLinks: readonly Substitution[];
  Sub: {
    Subscriber: number | null;
    SubscriberID: string;
    DateEffective: Day | null;
    DateTerm: Day | null;
    ReleaseInfo: boolean;
    AssignBen: boolean;
    SubscNote: string;
    BenefitNotes: string;
  };
  Pat: {
    /** `null`: not chosen yet. */
    Relationship: Schemas["Relat"] | null;
    Ordinal: number;
    IsPending: boolean;
    PatID: string;
  };
  DateBenefitsVerified: Day | null;
  DateEligibilityVerified: Day | null;
}

/** What was opened. */
export interface Opened {
  /** 0: nothing is stored yet. */
  PlanNum: number;
  /** The coverage of a patient, or nobody's: then it is the plan from the list of plans. */
  PatPlanNum: number | null;
  /** The plan is being made for this patient, and nobody has it yet. */
  isNewPlan: boolean;
  /** The coverage is being made, and its first save finishes it. */
  isNewCoverage: boolean;
}

/** Somebody is covered by what is open, or will be with the first save. */
export const isCovered = ({ PatPlanNum, isNewCoverage }: Opened): boolean => PatPlanNum !== null || isNewCoverage;

const real = (day: Day | null | undefined): Day | null => (day && day >= "1880" ? day : null);

export const carrierOf = (one: Edit["Carrier"]): CarrierTyped => ({
  CarrierName: one?.CarrierName ?? "",
  Phone: one?.Phone ?? "",
  Address: one?.Address ?? "",
  Address2: one?.Address2 ?? "",
  City: one?.City ?? "",
  State: one?.State ?? "",
  Zip: one?.Zip ?? "",
  ElectID: one?.ElectID ?? "",
  NoSendElect: one?.NoSendElect ?? "SendElect",
});

const planOf = (plan: Schemas["InsPlan"]): PlanFields => ({
  GroupName: plan.GroupName ?? "",
  GroupNum: plan.GroupNum ?? "",
  PlanNote: plan.PlanNote ?? "",
  FeeSched: plan.FeeSched || null,
  PlanType: plan.PlanType ?? "",
  ClaimFormNum: plan.ClaimFormNum || null,
  UseAltCode: plan.UseAltCode ?? false,
  ClaimsUseUCR: plan.ClaimsUseUCR ?? false,
  CopayFeeSched: plan.CopayFeeSched || null,
  CarrierNum: plan.CarrierNum || null,
  AllowedFeeSched: plan.AllowedFeeSched || null,
  TrojanID: plan.TrojanID ?? "",
  DivisionNo: plan.DivisionNo ?? "",
  IsMedical: plan.IsMedical ?? false,
  FilingCode: plan.FilingCode || null,
  ShowBaseUnits: plan.ShowBaseUnits ?? false,
  CodeSubstNone: plan.CodeSubstNone ?? false,
  IsHidden: plan.IsHidden ?? false,
  MonthRenew: plan.MonthRenew ?? 0,
  FilingCodeSubtype: plan.FilingCodeSubtype || null,
  CanadianPlanFlag: plan.CanadianPlanFlag ?? "",
  CanadianDiagnosticCode: plan.CanadianDiagnosticCode ?? "",
  CanadianInstitutionCode: plan.CanadianInstitutionCode ?? "",
  RxBIN: plan.RxBIN ?? "",
  CobRule: plan.CobRule ?? "Basic",
  HideFromVerifyList: plan.HideFromVerifyList ?? false,
  OrthoType: plan.OrthoType ?? "InitialClaimOnly",
  OrthoAutoProcFreq: plan.OrthoAutoProcFreq ?? "Monthly",
  OrthoAutoProcCodeNumOverride: plan.OrthoAutoProcCodeNumOverride ?? 0,
  OrthoAutoFeeBilled: plan.OrthoAutoFeeBilled ?? 0,
  OrthoAutoClaimDaysWait: plan.OrthoAutoClaimDaysWait ?? 0,
  BillingType: plan.BillingType || null,
  HasPpoSubstWriteoffs: plan.HasPpoSubstWriteoffs ?? true,
  ExclusionFeeRule: plan.ExclusionFeeRule ?? "PracticeDefault",
  ManualFeeSchedNum: plan.ManualFeeSchedNum || null,
  IsBlueBookEnabled: plan.IsBlueBookEnabled ?? false,
  InsPlansZeroWriteOffsOnAnnualMaxOverride: plan.InsPlansZeroWriteOffsOnAnnualMaxOverride ?? "Unknown",
  InsPlansZeroWriteOffsOnFreqOrAgingOverride: plan.InsPlansZeroWriteOffsOnFreqOrAgingOverride ?? "Unknown",
  PerVisitPatAmount: plan.PerVisitPatAmount ?? 0,
  PerVisitInsAmount: plan.PerVisitInsAmount ?? 0,
});

export const isFixedSchedule = (FeeSchedNum: number | null, schedules: readonly ListRows["FeeScheds"][]): boolean =>
  schedules.some((one) => one.FeeSchedNum === FeeSchedNum && one.FeeSchedType === "FixedBenefit");

export const draftOf = (edit: Edit, schedules: readonly ListRows["FeeScheds"][]): Draft => {
  const { Plan, InsSub, PatPlan } = edit;
  const plan = planOf(Plan);
  return {
    Plan: plan,
    isFixed: plan.PlanType === "p" && isFixedSchedule(plan.CopayFeeSched, schedules),
    EmployerName: edit.EmployerName ?? "",
    Carrier: carrierOf(edit.Carrier),
    Benefits: edit.Benefits,
    SubstitutionLinks: edit.SubstitutionLinks,
    Sub: {
      Subscriber: InsSub?.Subscriber ?? null,
      SubscriberID: InsSub?.SubscriberID ?? "",
      DateEffective: real(InsSub?.DateEffective),
      DateTerm: real(InsSub?.DateTerm),
      ReleaseInfo: InsSub?.ReleaseInfo ?? false,
      AssignBen: InsSub?.AssignBen ?? false,
      SubscNote: InsSub?.SubscNote ?? "",
      BenefitNotes: InsSub?.BenefitNotes ?? "",
    },
    Pat: {
      Relationship: PatPlan?.Relationship ?? null,
      Ordinal: PatPlan?.Ordinal ?? 1,
      IsPending: PatPlan?.IsPending ?? false,
      PatID: PatPlan?.PatID ?? "",
    },
    DateBenefitsVerified: real(edit.DateBenefitsVerified),
    DateEligibilityVerified: real(edit.DateEligibilityVerified),
  };
};

/** What the practice wants of a plan that is new, and whom it has to ask for. */
export function startOf(draft: Draft, edit: Edit, { isNewPlan, isNewCoverage }: Opened, prefs: PrefRows): Draft {
  const { Plan, Sub, Pat } = draft;
  let next = draft;
  if (isNewPlan) {
    const PlanType = isPrefOn(prefs, "InsDefaultPPOpercent") ? "p" : Plan.PlanType;
    const rules: readonly Schemas["EnumCobRule"][] = ["Basic", "Standard", "CarveOut", "SecondaryMedicaid"];
    next = {
      ...next,
      Plan: {
        ...Plan,
        PlanType,
        ClaimFormNum: Plan.ClaimFormNum ?? (Number(prefOf(prefs, "DefaultClaimForm")) || null),
        CobRule: rules[Number(prefOf(prefs, "InsDefaultCobRule"))] ?? "Basic",
        ClaimsUseUCR: Plan.ClaimsUseUCR || (PlanType === "" && isPrefOn(prefs, "InsDefaultShowUCRonClaims")),
      },
      Sub: { ...Sub, AssignBen: Sub.AssignBen && isPrefOn(prefs, "InsDefaultAssignBen") },
    };
  }
  // The API begins with Self, which is wrong for everybody but the subscriber.
  if (isNewCoverage && Pat.Relationship === "Self" && Sub.Subscriber !== (edit.PatPlan?.PatNum ?? null))
    next = { ...next, Pat: { ...Pat, Relationship: null } };
  return next;
}

/** "Blank" in the list of plans: the plan begins anew. Who is covered stays as it is, and the filing code too. */
export function blankOf(draft: Draft): Draft {
  const { FilingCode, FilingCodeSubtype } = draft.Plan;
  return {
    ...draft,
    Plan: { ...planOf({}), FilingCode, FilingCodeSubtype },
    isFixed: false,
    EmployerName: "",
    Carrier: carrierOf(null),
    Benefits: [],
    SubstitutionLinks: [],
    DateBenefitsVerified: null,
  };
}

// ---- The type of the plan ----

export const planTypes = ["percentage", "ppo", "fixed", "flat", "capitation"] as const;
export type PlanType = (typeof planTypes)[number];
export const planTypeNames: Readonly<Record<PlanType, string>> = {
  percentage: "Category Percentage",
  ppo: "PPO Percentage",
  fixed: "PPO Fixed Benefit",
  flat: "Medicaid or Flat Co-pay",
  capitation: "Capitation",
};
const storedTypes: Readonly<Record<PlanType, string>> = {
  percentage: "",
  ppo: "p",
  fixed: "p",
  flat: "f",
  capitation: "c",
};

export function planTypeOf({ Plan, isFixed }: Draft): PlanType {
  if (Plan.PlanType === "p") return isFixed ? "fixed" : "ppo";
  return Plan.PlanType === "f" ? "flat" : Plan.PlanType === "c" ? "capitation" : "percentage";
}

/** What is asked before the type changes, or nothing. */
export function typeQuestion({ Plan }: Draft, next: PlanType): string | undefined {
  if (next === "fixed") return "This will set all percentages to 100%. Continue?";
  const clears = (next === "flat" || next === "capitation") && (Plan.PlanType === "" || Plan.PlanType === "p");
  return clears ? "This will clear all percentages. Continue?" : undefined;
}

export function changeType(draft: Draft, next: PlanType, prefs: PrefRows): Draft {
  const clears = typeQuestion(draft, next);
  const PlanType = storedTypes[next];
  const isPercentage = (one: Benefit) => one.BenefitType === "CoInsurance";
  return {
    ...draft,
    isFixed: next === "fixed",
    Plan: {
      ...draft.Plan,
      PlanType,
      ...(isPrefOn(prefs, "InsDefaultShowUCRonClaims") && { ClaimsUseUCR: PlanType === "" }),
    },
    Benefits: !clears
      ? draft.Benefits
      : next === "fixed"
        ? draft.Benefits.map((one) => (isPercentage(one) ? { ...one, Percent: 100 } : one))
        : draft.Benefits.filter((one) => !isPercentage(one)),
  };
}

// ---- Fee schedules ----

/** The practice uses Trojan, whose number for a plan stands with the plan then. */
export const hasTrojan = (programs: readonly { ProgName: string; Enabled: boolean }[]): boolean =>
  programs.some((one) => one.ProgName === "Trojan" && one.Enabled);

/** The practice uses the Blue Book, and this plan can: its own estimates from what the carrier paid before. */
export const canBlueBook = ({ Plan }: Draft, prefs: PrefRows): boolean =>
  Plan.PlanType === "" && prefOf(prefs, "AllowedFeeSchedsAutomate") === "2";

export const usesBlueBook = (draft: Draft, prefs: PrefRows): boolean =>
  canBlueBook(draft, prefs) && draft.Plan.IsBlueBookEnabled;

/** With a fee schedule of its own a plan of percentages leaves the Blue Book, without one it is back in it. */
export const chooseFeeSchedule = (draft: Draft, FeeSched: number | null): Draft => ({
  ...draft,
  Plan: { ...draft.Plan, FeeSched, ...(draft.Plan.PlanType === "" && { IsBlueBookEnabled: FeeSched === null }) },
});

/** The schedules of a kind, in the practice's order. What the plan has is there in any case, also a hidden one and one of another kind. */
export const schedulesOf = (
  schedules: readonly ListRows["FeeScheds"][],
  kinds: readonly Schemas["FeeScheduleType"][],
  now: number | null,
): readonly { value: number; text: string }[] =>
  schedules
    .filter((one) => (kinds.includes(one.FeeSchedType) && !one.IsHidden) || one.FeeSchedNum === now)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({ value: one.FeeSchedNum, text: `${one.Description}${one.IsHidden ? " (hidden)" : ""}` }));

// ---- Carrier ----

/** One from the practice's list: what it has stands in the fields, to be used as it is or typed over. */
export const pickCarrier = (draft: Draft, carrier: ListRows["Carriers"]): Draft => ({
  ...draft,
  Plan: { ...draft.Plan, CarrierNum: carrier.CarrierNum },
  Carrier: carrierOf(carrier),
});

export type PayerNames = { names: readonly string[]; isUnknown: boolean };

/** Whose the electronic ID is. The Windows app asks about one that nobody knows; here it is said below the field. */
export function payersOf(
  ElectID: string,
  ids: readonly ListRows["ElectIDs"][],
  carriers: readonly ListRows["Carriers"][],
): PayerNames {
  if (!ElectID) return { names: [], isUnknown: false };
  const names = ids.filter((one) => one.PayorID === ElectID).map((one) => one.CarrierName);
  return { names, isUnknown: names.length === 0 && !carriers.some((one) => one.ElectID === ElectID) };
}

// ---- Saving ----

/** Why it isn't saved yet, in the order in which the Windows app looks. */
export function faultOf(
  draft: Draft,
  opened: Opened,
  hasSub: boolean,
  hasFault: boolean,
  schedules: readonly ListRows["FeeScheds"][],
): string | undefined {
  const { Plan, Sub, Pat, Carrier, isFixed } = draft;
  const flag = Plan.CanadianPlanFlag;
  const isCode = (text: string) => /^[A-Za-z0-9]{1,6}$/.test(text);
  if (hasFault) return "Please fix data entry errors first.";
  if (flag && !["A", "V", "N"].includes(flag)) return "Plan flag must be A, V, N, or blank.";
  if (flag === "A" && !isCode(Plan.CanadianDiagnosticCode))
    return "When plan flag is set to A, diagnostic code must be set and must be 6 characters or less in length.";
  if (flag === "A" && !isCode(Plan.CanadianInstitutionCode))
    return "When plan flag is set to A, institution code must be set and must be 6 characters or less in length.";
  if (hasSub && !Sub.SubscriberID.trim()) return "Subscriber ID not allowed to be blank.";
  if (!Carrier.CarrierName.trim()) return "Carrier not allowed to be blank.";
  if (isCovered(opened) && !Pat.Relationship) return "Relationship to Subscriber is not allowed to be blank.";
  if (isFixed && !Plan.CopayFeeSched)
    return "Fixed Benefit insurance plans require a Fixed Benefit Amounts fee schedule to be selected.";
  if (Plan.CopayFeeSched && isFixed !== isFixedSchedule(Plan.CopayFeeSched, schedules))
    return `PPO Fixed Benefits Fee Schedules can only be assigned to PPO Fixed Benefits plan types. Please make a valid selection from ${isFixed ? "Fixed Benefit Amounts" : "Patient Co-pay Amounts"}, under Fee schedules.`;
  if (hasDoubles(draft.SubstitutionLinks))
    return "You have made a duplicate substitution code and need to fix this before continuing.";
  return undefined;
}

export const isSame = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

/** The members that differ, or nothing. */
function changed<T extends object>(now: T, before: T): Partial<T> | undefined {
  const all = Object.entries(now).filter(([name, value]) => !isSame(value, before[name as keyof T]));
  return all.length > 0 ? (Object.fromEntries(all) as Partial<T>) : undefined;
}

/** Only what was changed. `null`: nothing was, and nothing has to be finished either. */
export function bodyOf(
  draft: Draft,
  before: Draft,
  opened: Opened,
  {
    InsSubNum,
    isPicked,
    isBlank,
    ForAll,
    picked,
  }: {
    InsSubNum: number | null;
    /** Another plan than the one that was opened was chosen from the list. */
    isPicked: boolean;
    isBlank: boolean;
    ForAll: boolean;
    /** The carrier as it was when it was picked from the list. */
    picked: CarrierTyped | null;
  },
): Omit<Body, "Answers"> | null {
  const { PlanNum, PatPlanNum, isNewPlan, isNewCoverage } = opened;
  const Plan = changed(draft.Plan, before.Plan);
  // What stands in the fields since it was picked has to be said only when it was typed over.
  const isTyped = !isSame(draft.Carrier, picked ?? before.Carrier);
  const Pat = changed(draft.Pat, before.Pat);
  const Sub = changed(draft.Sub, before.Sub);
  const isOtherYear = draft.Plan.MonthRenew !== before.Plan.MonthRenew;
  // Untouched benefits go back as they came, even where one was entered for the other kind of year.
  const Benefits =
    isOtherYear || !isSame(draft.Benefits, before.Benefits)
      ? [...toStore(draft.Benefits, draft.Plan.MonthRenew)]
      : before.Benefits;
  const parts: Omit<Body, "PlanNum"> = {
    ...(Plan && { Plan }),
    ...((isTyped || (isBlank && !picked)) && { Carrier: draft.Carrier }),
    ...(draft.EmployerName !== before.EmployerName && { EmployerName: draft.EmployerName }),
    ...(!isSame(Benefits, before.Benefits) && { Benefits: [...Benefits] }),
    ...(!isSame(draft.SubstitutionLinks, before.SubstitutionLinks) && {
      SubstitutionLinks: [...draft.SubstitutionLinks],
    }),
    ...(Sub && { InsSub: Sub }),
    ...(Pat && { PatPlan: Pat as Schemas["PatPlanUpdate"] }),
    ...(draft.DateBenefitsVerified !== before.DateBenefitsVerified && {
      DateBenefitsVerified: draft.DateBenefitsVerified,
    }),
    ...(draft.DateEligibilityVerified !== before.DateEligibilityVerified && {
      DateEligibilityVerified: draft.DateEligibilityVerified,
    }),
  };
  if (Object.keys(parts).length === 0 && !isPicked && !isBlank && !isNewPlan && !isNewCoverage) return null;
  return {
    PlanNum,
    ...(PatPlanNum !== null ? { PatPlanNum } : InsSubNum !== null && { InsSubNum }),
    ...(isNewPlan && { IsNewPlan: true }),
    ...(isNewCoverage && { IsNewPatPlan: true }),
    ...(isBlank && { IsBlankPlan: true }),
    ForAll,
    ...parts,
  };
}

/**
 * A list that is saved as a whole, row by row: what a colleague has added, changed or deleted stays so, and what was typed goes over it.
 * `numberOf`: what tells the stored rows apart; a new one has none.
 */
function mergeRows<Row>(
  mine: readonly Row[],
  before: readonly Row[],
  newer: readonly Row[],
  numberOf: (row: Row) => number | null | undefined,
): readonly Row[] {
  const byNumber = (rows: readonly Row[]) => new Map(rows.map((one) => [numberOf(one), one]));
  const [own, was, now] = [byNumber(mine), byNumber(before), byNumber(newer)];
  const isOwn = (row: Row) => !isSame(row, was.get(numberOf(row)));
  return [
    ...newer.flatMap((theirs) => {
      const number = numberOf(theirs);
      const row = own.get(number);
      // Mine was deleted, or it was never there.
      if (row === undefined) return was.has(number) ? [] : [theirs];
      return [isOwn(row) ? row : theirs];
    }),
    // New ones; and what was typed into one that a colleague has deleted is a new one.
    ...mine.flatMap((row) => {
      const number = numberOf(row);
      // One that was sent with a save is among the newer ones, with its number.
      if (!number) return before.some((one) => isSame(one, row)) ? [] : [row];
      return now.has(number) || !isOwn(row) ? [] : [{ ...row, BenefitNum: undefined, SubstitutionLinkNum: undefined }];
    }),
  ];
}

/** What both have changed, each in another way. Of the lists it is the same row. */
export function clashesOf(draft: Draft, before: Draft, newer: Draft): readonly string[] {
  const { Plan, Carrier, Sub, Pat, Benefits, SubstitutionLinks, ...others } = draft;
  const [was, now] = [before, newer].map(({ EmployerName, DateBenefitsVerified, DateEligibilityVerified }) => ({
    EmployerName,
    DateBenefitsVerified,
    DateEligibilityVerified,
  })) as [Partial<Draft>, Partial<Draft>];
  const inRows = <Row>(name: string, rows: readonly (readonly Row[])[], numberOf: (row: Row) => unknown) => {
    const [mine, old, theirs] = rows.map((all) => new Map(all.map((one) => [numberOf(one), one])));
    const isBoth = [...(old ?? [])].some(
      ([number, row]) =>
        !isSame(mine?.get(number), row) &&
        !isSame(theirs?.get(number), row) &&
        !isSame(mine?.get(number), theirs?.get(number)),
    );
    return isBoth ? [name] : [];
  };
  return [
    ...clashes<Partial<Draft>>(others, was, now),
    ...clashes(Plan, before.Plan, newer.Plan),
    ...clashes(Carrier, before.Carrier, newer.Carrier),
    ...clashes(Sub, before.Sub, newer.Sub),
    ...clashes(Pat, before.Pat, newer.Pat),
    ...inRows("Benefits", [Benefits, before.Benefits, newer.Benefits], (one) => one.BenefitNum),
    ...inRows(
      "Subst Codes",
      [SubstitutionLinks, before.SubstitutionLinks, newer.SubstitutionLinks],
      (one) => one.SubstitutionLinkNum,
    ),
  ];
}

/** What was typed over the stored one, put on a newer one: field by field, so that only what both have changed is the typed one. */
export function mergeOf(draft: Draft, before: Draft, newer: Draft): Draft {
  const over = <T extends object>(now: T, was: T, next: T): T => ({ ...next, ...changed(now, was) });
  return {
    ...over(draft, before, newer),
    Plan: over(draft.Plan, before.Plan, newer.Plan),
    Carrier: over(draft.Carrier, before.Carrier, newer.Carrier),
    Sub: over(draft.Sub, before.Sub, newer.Sub),
    Pat: over(draft.Pat, before.Pat, newer.Pat),
    Benefits: mergeRows(draft.Benefits, before.Benefits, newer.Benefits, (one) => one.BenefitNum),
    SubstitutionLinks: mergeRows(
      draft.SubstitutionLinks,
      before.SubstitutionLinks,
      newer.SubstitutionLinks,
      (one) => one.SubstitutionLinkNum,
    ),
  };
}

export const isSameDraft = (one: Draft, other: Draft): boolean => isSame(one, other);
